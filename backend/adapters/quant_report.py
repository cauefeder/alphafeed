"""
quant_report.py — Weekly XGBoost inference script.

Reads reports/polytraders.json + reports/poly2.json,
scores every polytraders opportunity with the committed model,
writes reports/quant_report.json.

Usage (invoked by the scheduled report publisher):
  python backend/adapters/quant_report.py
"""
from __future__ import annotations

import sys
from pathlib import Path

_MONOREPO_ROOT = Path(__file__).resolve().parents[3]
# quant_report.py -> adapters -> backend -> AlphaFeed -> Projetos
if str(_MONOREPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_MONOREPO_ROOT))

try:
    from signal_tracker import log_signal as _log_signal
except ImportError:
    def _log_signal(*args, **kwargs):  # type: ignore[no-redef]
        return -1

import json
import logging
from math import isfinite
import time
from datetime import datetime, timezone

import httpx
import numpy as np

_HERE = Path(__file__).resolve()
REPO_ROOT = _HERE.parent.parent.parent
sys.path.insert(0, str(_HERE.parent))

from quant_features import (
    FEATURE_NAMES,
    SHRINKAGE_ALPHA,
    apply_shrinkage,
    build_category_trends,
    calibrate,
    compute_edge_ranking,
    compute_features,
    compute_focus_stake,
    compute_kelly_bet,
    expected_value,
    FOCUS_REQUIRE_POINT_MARKET,
    focus_score,
    focus_win_prob,
    generate_insights,
    in_live_bet_price_range,
    infer_category_from_slug as _infer_category_from_slug,
    is_focus_eligible,
    is_point_market as _is_point_market,
)
from model_store import load_current, model_paths_for
from win_prob import WinProbModel

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("quant_report")

POLYTRADERS_PATH = REPO_ROOT / "reports/polytraders.json"
POLY2_PATH       = REPO_ROOT / "reports/poly2.json"
MODELS_ROOT      = REPO_ROOT / "models"
OUTPUT_PATH      = REPO_ROOT / "reports/quant_report.json"

_WIN_PROB_ARTIFACT = REPO_ROOT / "models" / "win_prob_model.json"


_WIN_PROB_MAX_AGE_DAYS = 30      # stale artifact -> fall back to lookup


def _load_win_prob_model():
    try:
        import json
        from datetime import datetime, timezone
        from win_prob import FEATURES as _WP_FEATURES
        with open(_WIN_PROB_ARTIFACT, encoding="utf-8") as fh:
            doc = json.load(fh)
        if not doc.get("gate_passed"):
            return None
        # Schema guard: a stored feature list that disagrees with the current
        # code would raise KeyError inside score_opportunity — fall back instead.
        if doc.get("features") != _WP_FEATURES:
            logger.warning("win_prob artifact feature mismatch — using fallback")
            return None
        # Staleness guard: don't trust a model that stopped being refit.
        try:
            age = datetime.now(timezone.utc) - datetime.fromisoformat(doc["fit_date"])
            if age.days > _WIN_PROB_MAX_AGE_DAYS:
                logger.warning("win_prob artifact is %d days old — using fallback", age.days)
                return None
        except Exception:
            pass  # missing/unparseable fit_date -> tolerate, keep model
        return WinProbModel.from_dict(doc)
    except Exception as exc:                    # missing/corrupt -> fallback
        logger.info("win_prob model unavailable (%s) — using fallback", exc)
        return None


_WIN_PROB_MODEL = _load_win_prob_model()

GAMMA_URL = "https://gamma-api.polymarket.com/markets"


ENRICHMENT_FIELDS = ("volume_24h", "volume_total", "liquidity", "days_left")


def _days_left(end_date_str: str | None) -> float | None:
    if not end_date_str:
        return None
    try:
        dt = datetime.fromisoformat(end_date_str.replace("Z", "+00:00"))
        delta = (dt - datetime.now(timezone.utc)).total_seconds()
        return max(round(delta / 86400, 1), 0.0)
    except (AttributeError, TypeError, ValueError):
        return None


def _complete_enrichment(market: dict) -> bool:
    return not market.get("missingEnrichment") and all(isinstance(value, (float, int)) and isfinite(value) and value >= 0
               for value in (market.get(key) for key in ENRICHMENT_FIELDS))


def fetch_gamma_enrichment(slugs: list[str]) -> dict[str, dict]:
    """
    Fetch volume / liquidity / category for a list of slugs from the Gamma API.
    Returns {slug: {volume_24h, volume_total, liquidity, days_left, _category}}.
    Silently skips any slug that errors (network, 404, etc.).
    """
    enrichment: dict[str, dict] = {}
    for slug in dict.fromkeys(slugs):
        try:
            resp = httpx.get(GAMMA_URL, params={"slug": slug}, timeout=12)
            resp.raise_for_status()
            data = resp.json()
            if data:
                m = data[0]
                volume_total = m.get("volumeNum")
                if volume_total is None:
                    volume_total = m.get("volume")
                values = (m.get("volume24hr"), volume_total, m.get("liquidity"))
                enrichment[slug] = {
                    **dict(zip(ENRICHMENT_FIELDS[:3], (float(x) if x not in (None, "") else None for x in values))),
                    "conditionId":  m.get("conditionId"),
                    "days_left":    _days_left(m.get("endDate")),
                    "_category":    _infer_category_from_slug(slug, m),
                }
            time.sleep(0.1)
        except Exception as exc:
            logger.debug("Gamma enrichment failed for %s: %s", slug, exc)
    logger.info("Gamma enrichment: %d/%d slugs resolved", len(enrichment), len(slugs))
    return enrichment


def _market_index(poly2: dict) -> tuple[dict, dict]:
    slugs: dict = {}
    identities: dict = {}
    for category, data in poly2.get("categories", {}).items():
        for market in data.get("markets", []):
            if not _complete_enrichment(market):
                continue
            row = {**market, "_category": category}
            if market.get("slug"):
                slugs.setdefault(market["slug"], row)
            if market.get("conditionId"):
                identities.setdefault(market["conditionId"].lower(), row)
    return slugs, identities


def _compatible_market(opp: dict, row: dict | None) -> dict | None:
    if row is None or not _complete_enrichment(row):
        return None
    expected = str(opp.get("conditionId") or "").lower()
    actual = str(row.get("conditionId") or "").lower()
    return None if expected and actual and expected != actual else row


def score_opportunity(opp: dict, model, calibration: dict) -> dict:
    """Score one enriched opportunity dict. Returns opp + quantScore/signalTier/infoRatio.

    Also computes:
      convergentScore = quantScore × countSignal  (crowd uncertain AND many traders agree)
      contraryFlag    = True when crowd is certain (quantScore < 0.20) but many traders
                        disagree (countSignal > 0.10) — potential contrarian play
    """
    features = compute_features(opp)
    feat_order = calibration.get("feature_names", FEATURE_NAMES)
    X = np.array([[features[f] for f in feat_order]])
    raw_score = float(model.predict_proba(X)[0][1])
    calibrated_prob = calibrate(raw_score, calibration)

    # N3 shrinkage: pull the raw score toward 0.5 by (1 - SHRINKAGE_ALPHA).
    # The N2 calibration report found the raw score has Brier 0.50 on
    # historical outcomes — worse than random. Grid search picked α = 0.0
    # as best, meaning any positive weight on the raw score hurts predictive
    # accuracy. That flattens shrunk_score to 0.5 and the confidence-based
    # tier logic below routes everything to tier C (silent).
    shrunk_score = apply_shrinkage(raw_score)
    # Confidence = distance from 0.5 mapped to [0, 1]. Zero means "model has
    # no opinion." Was: hardcoded thresholds on raw_score (0.65 A / 0.40 B);
    # replaced so α = 0 correctly silences the channel rather than flooding
    # tier B.
    confidence = abs(shrunk_score - 0.5) * 2.0

    cur_price = float(opp.get("curPrice") or 0)
    in_range = in_live_bet_price_range(cur_price)
    if not in_range:
        # Force Skip: model is poorly calibrated at price tails and Kelly
        # compounding amplifies the resulting losses. See backtest/no_leakage.
        tier = "Skip"
    elif confidence >= 0.30:
        tier = "A"
    elif confidence >= 0.10:
        tier = "B"
    else:
        tier = "C"

    # Evidence-based focus filter (docs/top5-accuracy-report-2026-07-28.md).
    # betEligible now reflects the validated staked-book gate — sports markets
    # in the [0.15, 0.45) price band — not the loose legacy [0.10, 0.90] range.
    # focusScore ranks eligible bets by drivers that empirically raised hit
    # rate (same-day, deep value, point markets); it deliberately does NOT use
    # quantScore, which the accuracy report found to be anti-predictive.
    category = opp.get("category", "other")
    point_market = _is_point_market(opp.get("slug", ""))
    focus_eligible = opp.get("tradeEligible", True) is True and is_focus_eligible(category, cur_price) and (
        point_market or not FOCUS_REQUIRE_POINT_MARKET
    )
    focus_pts = focus_score(
        category,
        cur_price,
        days_left=opp.get("days_left"),
        point_market=point_market,
    )
    # Expected ROI from the EMPIRICAL win probability (not the broken model
    # prob). This is the metric the traders' edge actually optimises — a low
    # hit rate at a cheap price can still be strongly +EV. Only meaningful for
    # eligible bets; 0.0 otherwise so they sort to the bottom.
    if _WIN_PROB_MODEL is not None:
        win_prob = _WIN_PROB_MODEL.predict(opp)
        q_source = "model"
    elif focus_eligible:
        win_prob = focus_win_prob(cur_price)
        q_source = "lookup"
    else:
        win_prob = cur_price
        q_source = "price"
    exp_value = expected_value(win_prob, cur_price)

    count_signal = float(opp.get("countSignal") or 0)
    convergent = round(raw_score * count_signal, 4)
    contrary = raw_score < 0.20 and count_signal > 0.10

    # Direction still comes from compute_kelly_bet (which, under
    # SHRINKAGE_ALPHA=0, picks the cheaper/underdog side — the convention the
    # forward-test hit rates were measured under, so we keep it). We DISCARD
    # its stake: with a flat 0.5 probability it sizes off a spurious 0.5-vs-
    # price "edge" and maxes the 5% cap on every in-range market. Instead we
    # stake a flat fraction ONLY on the focus-eligible book, and zero elsewhere.
    _kelly_stake_unused, bet_direction = compute_kelly_bet(
        calibrated_prob_crowd_wrong=apply_shrinkage(calibrated_prob),
        market_price=cur_price,
    )
    kelly_bet = compute_focus_stake() if focus_eligible else 0.0

    return {
        **opp,
        "quantScore":       round(raw_score, 4),
        "shrunkScore":      round(shrunk_score, 4),
        "shrinkageAlpha":   SHRINKAGE_ALPHA,
        "confidence":       round(confidence, 4),
        "signalTier":       tier,
        "calibratedProb":   round(calibrated_prob, 4),
        "infoRatio":        round(features["info_ratio"], 4),
        "convergentScore":  convergent,
        "contraryFlag":     contrary,
        "betEligible":      focus_eligible,
        "focusScore":       focus_pts,
        "winProbEst":       round(win_prob, 4),
        "qSource":          q_source,
        "expectedValue":    exp_value,
        "kellyBet":         round(kelly_bet, 4),
        "betDirection":     bet_direction,
    }


def _build_category_report(scored_opps: list) -> dict:
    """Aggregate scored opportunities by category."""
    cats: dict = {}
    for opp in scored_opps:
        cat = opp.get("category", "other")
        cats.setdefault(cat, []).append(opp)
    report = {}
    for cat, opps in cats.items():
        scores = [o["quantScore"] for o in opps]
        tier_a = sum(1 for o in opps if o["signalTier"] == "A")
        report[cat] = {
            "count":         len(opps),
            "avgQuantScore": round(sum(scores) / len(scores), 4),
            "tierACount":    tier_a,
        }
    return report


def run_inference(
    polytraders: dict,
    poly2: dict,
    model,
    calibration: dict,
    metrics: dict,
    gamma_enrichment: dict | None = None,
) -> dict:
    """Core inference logic (pure function — no file I/O). Called by main() and tests.

    gamma_enrichment: optional dict {slug -> enrichment} fetched from Gamma API for
    slugs not covered by poly2. When provided, it fills in volume/liquidity/category
    for markets outside the poly2 macro universe (e.g., sports, crypto).
    """
    # Build poly2 lookup by slug across all categories
    poly2_by_slug, poly2_by_id = _market_index(poly2)

    gamma_enrichment = gamma_enrichment or {}

    # Score each opportunity
    scored: list = []
    missing_enrichment = 0
    for opp in polytraders.get("opportunities", []):
        if "curPrice" not in opp:
            logger.warning("Skipping opportunity missing curPrice: %s", opp.get("slug"))
            continue
        slug = opp.get("slug", "")
        # poly2 wins (macro/geopolitics/crypto already enriched); Gamma fills the gaps
        condition = str(opp.get("conditionId") or "").lower()
        enrich = (poly2_by_id.get(condition) or _compatible_market(opp, poly2_by_slug.get(slug))
                  or _compatible_market(opp, gamma_enrichment.get(slug)))
        if enrich is None:
            missing_enrichment += 1
            continue
        enriched = {
            **opp,
            "volume_24h":  enrich["volume_24h"],
            "volumeTotal": enrich["volume_total"],
            "liquidity":   enrich["liquidity"],
            "days_left":   enrich["days_left"],
            "category":    enrich.get("_category", _infer_category_from_slug(slug, title=opp.get("title", ""))),
        }
        opp_scored = score_opportunity(enriched, model, calibration)
        scored.append(opp_scored)
        try:
            _log_signal(
                system="alphafeed",
                signal_type="polymarket",
                # betDirection is computed by compute_kelly_bet from the
                # calibrated probability vs market price. Falling back to
                # opp_scored.get("direction") for back-compat with callers
                # that supply a directional opp dict.
                direction=opp_scored.get("betDirection")
                          or opp_scored.get("direction", "YES"),
                estimated_edge=float(opp_scored.get("quantScore", 0)),
                estimated_prob=float(opp_scored.get("quantScore", 0)),
                market_price=float(opp_scored.get("curPrice", 0.5)),
                market_slug=opp_scored.get("slug"),
                condition_id=opp_scored.get("conditionId"),
                signal_tier=opp_scored.get("signalTier"),
                kelly_bet=float(opp_scored.get("kellyBet", 0.0)),
                raw_features={
                    k: v for k, v in opp_scored.items()
                    if k in ("countSignal", "sizeSignal", "info_ratio", "infoRatio",
                            "volume_24h", "liquidity", "days_left", "contraryFlag",
                            "calibratedProb", "betEligible")
                },
            )
        except Exception as exc:
            logger.debug("log_signal failed: %s", exc)

    # Rank the STAKED (focus-eligible) book to the top, ordered by expected ROI
    # — the metric the traders' edge actually optimises. Ineligible markets rank
    # below regardless of their EV: the win-prob model extrapolates overconfidently
    # on rare non-focus categories, so their EV is informational only ($0 stake)
    # and must not bury the actionable book. Tiebreaks: focusScore, quantScore.
    scored.sort(
        key=lambda o: (bool(o.get("betEligible")), o.get("expectedValue", 0.0),
                       o.get("focusScore", 0.0), o["quantScore"]),
        reverse=True,
    )

    tier_a = sum(1 for o in scored if o["signalTier"] == "A")
    tier_b = sum(1 for o in scored if o["signalTier"] == "B")
    tier_c = sum(1 for o in scored if o["signalTier"] == "C")

    cat_report = _build_category_report(scored)
    edge_ranking = compute_edge_ranking(cat_report)
    category_trends = build_category_trends(poly2)

    # Top category: require >= 3 markets to avoid single-market outliers dominating
    substantial = [r for r in edge_ranking if r["count"] >= 3]
    top_cat = substantial[0] if substantial else (edge_ranking[0] if edge_ranking else None)
    model_version = metrics.get("modelVersion", "unknown")
    insights = generate_insights(edge_ranking, scored, model_version)

    return {
        "generatedAt":   datetime.now(timezone.utc).isoformat(),
        "coverage": {"status": "partial" if missing_enrichment or poly2.get("coverage", {}).get("status") == "partial" else "complete"},
        "weekOf":        datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "modelVersion":  model_version,
        "modelAuc":      metrics.get("testAuc", 0),
        "summary": {
            "totalScored":         len(scored),
            "skippedMissingEnrichment": missing_enrichment,
            "tierA":               tier_a,
            "tierB":               tier_b,
            "tierC":               tier_c,
            "topSignalCategory":   top_cat["category"] if top_cat else None,
            "topCategoryAvgScore": top_cat["edgeScore"] if top_cat else None,
        },
        "opportunities":  scored,
        "categoryReport": cat_report,
        "edgeRanking":    edge_ranking,
        "insights":       insights,
        "categoryTrends": category_trends,
    }


def main() -> None:
    logger.info("Loading input files...")
    polytraders = json.loads(POLYTRADERS_PATH.read_text(encoding="utf-8"))
    poly2       = json.loads(POLY2_PATH.read_text(encoding="utf-8"))

    logger.info("Loading model...")
    version_dir, metrics = load_current(MODELS_ROOT)
    model_path, calibration_path, _ = model_paths_for(version_dir)
    logger.info("Active model version: %s", version_dir.name)

    import xgboost as xgb
    model = xgb.XGBClassifier()
    model.load_model(str(model_path))
    calibration = json.loads(calibration_path.read_text(encoding="utf-8"))

    # Build poly2 slug set to find uncovered opportunities
    poly2_slugs, poly2_ids = _market_index(poly2)

    uncovered = [
        opp["slug"] for opp in polytraders.get("opportunities", [])
        if opp.get("slug") and str(opp.get("conditionId") or "").lower() not in poly2_ids
        and not _compatible_market(opp, poly2_slugs.get(opp["slug"]))
    ]
    gamma_enrichment: dict = {}
    if uncovered:
        logger.info("Fetching Gamma enrichment for %d uncovered slugs...", len(uncovered))
        gamma_enrichment = fetch_gamma_enrichment(uncovered)

    result = run_inference(polytraders, poly2, model, calibration, metrics, gamma_enrichment)

    OUTPUT_PATH.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    n = result["summary"]["totalScored"]
    logger.info("Quant report: %d opportunities scored → %s", n, OUTPUT_PATH)


if __name__ == "__main__":
    main()
