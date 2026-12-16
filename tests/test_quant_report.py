"""Integration tests for quant_report.py — uses fixtures, mocks the model."""
import json
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "backend/adapters"))
from quant_features import FEATURE_NAMES


@pytest.fixture(autouse=True)
def _no_win_prob_model(monkeypatch):
    import quant_report
    monkeypatch.setattr(quant_report, "_WIN_PROB_MODEL", None, raising=False)


# ── Fixtures ──────────────────────────────────────────────────────────────────

def _make_calibration():
    return {"platt_a": 0.0, "platt_b": 1.0, "feature_names": FEATURE_NAMES}


def _make_model(score: float = 0.7):
    m = MagicMock()
    m.predict_proba.return_value = np.array([[1 - score, score]])
    return m


def _make_opp(**kwargs):
    """Minimal valid opportunity with all new fields defaulted."""
    base = {
        "title": "Test Market",
        "slug": "test-slug",
        "curPrice": 0.55,
        "kellyBet": 3.0,
        "nSmartTraders": 2,
        "totalExposure": 10000,
        "countSignal": 0.05,
        "sizeSignal": 1.0,
        "estimatedEdge": 0.05,
        "url": "https://polymarket.com/event/test",
    }
    return {**base, **kwargs}


SAMPLE_POLYTRADERS = {
    "opportunities": [
        _make_opp(title="BTC 90k?", slug="btc-90k", curPrice=0.62,
                  countSignal=0.08, kellyBet=4.2, totalExposure=20000),
        _make_opp(title="ETH flip?", slug="eth-flip", curPrice=0.25,
                  countSignal=0.03, kellyBet=1.5, totalExposure=8000),
    ]
}

SAMPLE_POLY2 = {
    "categories": {
        "crypto": {
            "markets": [
                {"question": "BTC hits 90k?", "slug": "btc-90k",
                 "yes_price": 0.62, "volume_24h": 50000, "volume_total": 500000,
                 "liquidity": 200000, "days_left": 14,
                 "url": "https://polymarket.com/event/btc-90k"},
            ]
        }
    }
}

SAMPLE_METRICS = {"modelVersion": "2026-03-30", "testAuc": 0.628}


def _observed_enrichment(polytraders):
    return {row["slug"]: {"volume_24h": 1000, "volume_total": 10_000, "liquidity": 5000, "days_left": 2}
            for row in polytraders["opportunities"]}


# ── score_opportunity — base behaviour ────────────────────────────────────────

def test_score_opportunity_returns_quant_score():
    from quant_report import score_opportunity
    result = score_opportunity(_make_opp(curPrice=0.6, volume_24h=10000,
                                         volumeTotal=100000, liquidity=50000,
                                         days_left=14),
                               _make_model(0.75), _make_calibration())
    assert result["quantScore"] == pytest.approx(0.75, rel=1e-3)


def test_research_only_candidates_cannot_be_promoted_by_focus_filter(monkeypatch):
    import quant_report

    monkeypatch.setattr(quant_report, "is_focus_eligible", lambda *args: True)
    monkeypatch.setattr(quant_report, "FOCUS_REQUIRE_POINT_MARKET", False)
    row = quant_report.score_opportunity(
        _make_opp(curPrice=0.25, tradeEligible=False), _make_model(), _make_calibration(),
    )
    assert row["betEligible"] is False
    assert row["kellyBet"] == 0


def test_score_opportunity_tier_a(monkeypatch):
    """Tier A when the shrunk score is confidently away from 0.5.

    With SHRINKAGE_ALPHA=1.0 (pass-through) and raw=0.85, confidence
    = |0.85 - 0.5| * 2 = 0.70 → A (>= 0.30).
    """
    import quant_features
    monkeypatch.setattr(quant_features, "SHRINKAGE_ALPHA", 1.0)
    from quant_report import score_opportunity
    result = score_opportunity(_make_opp(curPrice=0.5), _make_model(0.85), _make_calibration())
    assert result["signalTier"] == "A"


def test_score_opportunity_tier_b(monkeypatch):
    """Tier B when confidence is moderate.

    raw=0.60, alpha=1 → confidence 0.20 → B (in [0.10, 0.30)).
    """
    import quant_features
    monkeypatch.setattr(quant_features, "SHRINKAGE_ALPHA", 1.0)
    from quant_report import score_opportunity
    result = score_opportunity(_make_opp(curPrice=0.5), _make_model(0.60), _make_calibration())
    assert result["signalTier"] == "B"


def test_score_opportunity_tier_c(monkeypatch):
    """Tier C when the model has effectively no opinion.

    raw=0.52, alpha=1 → confidence 0.04 → C (< 0.10).
    """
    import quant_features
    monkeypatch.setattr(quant_features, "SHRINKAGE_ALPHA", 1.0)
    from quant_report import score_opportunity
    result = score_opportunity(_make_opp(curPrice=0.5), _make_model(0.52), _make_calibration())
    assert result["signalTier"] == "C"


def test_score_opportunity_shrinkage_alpha_zero_silences_all_signals():
    """Regression for N3: production SHRINKAGE_ALPHA=0 means every
    prediction shrinks to 0.5, confidence=0, tier=C. Even a very
    confident raw prediction gets routed to the silent bucket."""
    from quant_report import score_opportunity
    for raw in [0.05, 0.30, 0.50, 0.70, 0.95]:
        result = score_opportunity(
            _make_opp(curPrice=0.5), _make_model(raw), _make_calibration(),
        )
        assert result["signalTier"] == "C", (
            f"raw={raw} produced tier {result['signalTier']} — "
            f"SHRINKAGE_ALPHA=0 must silence the channel"
        )


def test_score_opportunity_uses_feature_names_order():
    """Model must receive features in FEATURE_NAMES canonical order."""
    from quant_report import score_opportunity
    captured = []

    def capture_proba(X):
        captured.append(X.tolist())
        return np.array([[0.3, 0.7]])

    model = MagicMock()
    model.predict_proba.side_effect = capture_proba
    score_opportunity(_make_opp(curPrice=0.6, volume_24h=10000, days_left=14),
                      model, _make_calibration())
    X = captured[0][0]
    # New canonical order: info_ratio, log_volume_total, days_left
    # info_ratio = 10000 / sqrt(14+1) / 10000 = 1/sqrt(15)
    from math import sqrt
    assert X[0] == pytest.approx(1.0 / sqrt(15), rel=1e-3)
    assert X[-1] == pytest.approx(14.0)  # days_left, clamped >= 0.5


# ── score_opportunity — convergentScore ───────────────────────────────────────

def test_score_opportunity_convergent_score_is_product():
    """convergentScore = quantScore × countSignal."""
    from quant_report import score_opportunity
    opp = _make_opp(curPrice=0.55, countSignal=0.12)
    result = score_opportunity(opp, _make_model(0.80), _make_calibration())
    assert result["convergentScore"] == pytest.approx(0.80 * 0.12, rel=1e-3)


def test_score_opportunity_convergent_score_zero_when_no_count():
    """No countSignal → convergentScore = 0."""
    from quant_report import score_opportunity
    opp = _make_opp(curPrice=0.55, countSignal=0.0)
    result = score_opportunity(opp, _make_model(0.85), _make_calibration())
    assert result["convergentScore"] == pytest.approx(0.0)


def test_score_opportunity_convergent_score_bounded():
    """convergentScore is always <= quantScore (countSignal ∈ [0, 1])."""
    from quant_report import score_opportunity
    opp = _make_opp(curPrice=0.55, countSignal=0.20)
    result = score_opportunity(opp, _make_model(0.90), _make_calibration())
    assert result["convergentScore"] <= result["quantScore"] + 1e-9


# ── score_opportunity — contraryFlag ──────────────────────────────────────────

def test_score_opportunity_contrary_flag_fires():
    """contraryFlag = True when quantScore < 0.20 and countSignal > 0.10."""
    from quant_report import score_opportunity
    # Low quantScore (crowd certain), high countSignal (many traders disagree)
    opp = _make_opp(curPrice=0.05, countSignal=0.15)
    result = score_opportunity(opp, _make_model(0.05), _make_calibration())
    assert result["contraryFlag"] is True


def test_score_opportunity_contrary_flag_false_high_count_but_uncertain():
    """Not contrary when quantScore >= 0.20 (crowd is uncertain)."""
    from quant_report import score_opportunity
    opp = _make_opp(curPrice=0.55, countSignal=0.20)
    result = score_opportunity(opp, _make_model(0.80), _make_calibration())
    assert result["contraryFlag"] is False


def test_score_opportunity_contrary_flag_false_low_count():
    """Not contrary when countSignal <= 0.10 even if crowd is certain."""
    from quant_report import score_opportunity
    opp = _make_opp(curPrice=0.02, countSignal=0.05)
    result = score_opportunity(opp, _make_model(0.02), _make_calibration())
    assert result["contraryFlag"] is False


def test_score_opportunity_contrary_flag_exact_boundary():
    """Boundary conditions: countSignal=0.10 is NOT > 0.10 (strict inequality)."""
    from quant_report import score_opportunity
    opp = _make_opp(curPrice=0.05, countSignal=0.10)
    result = score_opportunity(opp, _make_model(0.10), _make_calibration())
    assert result["contraryFlag"] is False  # 0.10 is not > 0.10


# ── _infer_category_from_slug ─────────────────────────────────────────────────

def test_infer_category_nba_slug():
    from quant_report import _infer_category_from_slug
    assert _infer_category_from_slug("nba-lal-gsw-2026-03-31") == "sports"


def test_infer_category_uef_slug():
    from quant_report import _infer_category_from_slug
    assert _infer_category_from_slug("uef-cze-den-2026-03-31-den") == "sports"


def test_infer_category_atp_slug():
    from quant_report import _infer_category_from_slug
    assert _infer_category_from_slug("atp-ellis-honda-2026-03-29") == "sports"


def test_infer_category_crypto_from_slug():
    from quant_report import _infer_category_from_slug
    assert _infer_category_from_slug("will-bitcoin-hit-100k-in-2026") == "crypto"


def test_infer_category_politics_from_title():
    from quant_report import _infer_category_from_slug
    # 'vance' keyword should map to politics
    assert _infer_category_from_slug("some-random-slug", title="Will JD Vance win 2028") == "politics"


def test_infer_category_geopolitics_from_slug():
    from quant_report import _infer_category_from_slug
    assert _infer_category_from_slug("will-the-us-acquire-any-part-of-greenland-in-2026") == "geopolitics"


def test_infer_category_falls_back_to_other():
    from quant_report import _infer_category_from_slug
    assert _infer_category_from_slug("will-aliens-confirm-existence-2027") == "other"


# ── fetch_gamma_enrichment ────────────────────────────────────────────────────

def test_fetch_gamma_enrichment_returns_expected_fields():
    """When Gamma API returns a valid market, all enrichment fields are present."""
    from quant_report import fetch_gamma_enrichment
    fake_market = [{
        "volume24hr": 12345.0,
        "volumeNum": 987654.0,
        "liquidity": 55000.0,
        "endDate": "2026-06-30T00:00:00Z",
        "events": [],
        "slug": "test-slug",
    }]
    with patch("quant_report.httpx.get") as mock_get:
        mock_resp = MagicMock()
        mock_resp.json.return_value = fake_market
        mock_resp.raise_for_status.return_value = None
        mock_get.return_value = mock_resp

        result = fetch_gamma_enrichment(["test-slug"])

    assert "test-slug" in result
    entry = result["test-slug"]
    assert entry["volume_24h"] == pytest.approx(12345.0)
    assert entry["volume_total"] == pytest.approx(987654.0)
    assert entry["liquidity"] == pytest.approx(55000.0)
    assert "_category" in entry
    assert "days_left" in entry


def test_fetch_gamma_enrichment_skips_on_http_error():
    """Network or HTTP errors are silently swallowed — returns empty dict."""
    from quant_report import fetch_gamma_enrichment
    with patch("quant_report.httpx.get") as mock_get:
        mock_get.side_effect = Exception("timeout")
        result = fetch_gamma_enrichment(["bad-slug"])
    assert result == {}


def test_fetch_gamma_enrichment_skips_empty_response():
    """Empty list response → slug not included in enrichment."""
    from quant_report import fetch_gamma_enrichment
    with patch("quant_report.httpx.get") as mock_get:
        mock_resp = MagicMock()
        mock_resp.json.return_value = []
        mock_resp.raise_for_status.return_value = None
        mock_get.return_value = mock_resp
        result = fetch_gamma_enrichment(["no-market"])
    assert "no-market" not in result


# ── run_inference ─────────────────────────────────────────────────────────────

def test_skip_opportunity_missing_cur_price():
    from quant_report import run_inference
    polytraders = {"opportunities": [{"slug": "no-price", "title": "Missing"}]}
    result = run_inference(polytraders, {"categories": {}}, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS)
    assert result["summary"]["totalScored"] == 0


def test_poly2_slug_merge():
    """Opportunity matched by slug gets poly2 volume/liquidity enrichment."""
    from quant_report import run_inference
    result = run_inference(SAMPLE_POLYTRADERS, SAMPLE_POLY2, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS)
    opp = next((o for o in result["opportunities"] if o["slug"] == "btc-90k"), None)
    assert opp is not None
    assert opp["volume_24h"] == 50000


def test_gamma_enrichment_used_when_poly2_misses():
    """Opportunity with slug missing from poly2 receives gamma_enrichment data."""
    from quant_report import run_inference
    polytraders = {"opportunities": [_make_opp(slug="sports-slug", curPrice=0.55)]}
    gamma = {"sports-slug": {
        "volume_24h": 99000, "volume_total": 500000,
        "liquidity": 30000, "days_left": 3, "_category": "sports",
    }}
    result = run_inference(polytraders, {"categories": {}}, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS,
                           gamma_enrichment=gamma)
    opp = result["opportunities"][0]
    assert opp["volume_24h"] == 99000
    assert opp["category"] == "sports"


def test_missing_market_enrichment_is_excluded_from_inference():
    from quant_report import run_inference
    model = _make_model(0.7)
    polytraders = {"opportunities": [_make_opp(slug="missing-data", curPrice=0.55)]}
    result = run_inference(polytraders, {"categories": {}}, model, _make_calibration(), SAMPLE_METRICS)

    model.predict_proba.assert_not_called()
    assert result["opportunities"] == []
    assert result["summary"]["skippedMissingEnrichment"] == 1
    assert result["coverage"]["status"] == "partial"


def test_market_identity_survives_a_slug_change_and_refuses_a_conflicting_id():
    from quant_report import run_inference
    candidates = {"opportunities": [
        _make_opp(title="Same market", slug="new-slug", conditionId="0xABC"),
        _make_opp(title="Different market", slug="old-slug", conditionId="0xDEF"),
    ]}
    market = {**SAMPLE_POLY2["categories"]["crypto"]["markets"][0], "slug": "old-slug", "conditionId": "0xabc"}
    report = run_inference(candidates, {"categories": {"crypto": {"markets": [market]}}},
                           _make_model(), _make_calibration(), SAMPLE_METRICS)
    assert [row["title"] for row in report["opportunities"]] == ["Same market"]
    assert report["summary"]["skippedMissingEnrichment"] == 1


def test_poly2_takes_priority_over_gamma_enrichment():
    """When both poly2 and gamma have data for a slug, poly2 wins."""
    from quant_report import run_inference
    gamma = {"btc-90k": {
        "volume_24h": 1,  # should be overridden by poly2 value of 50000
        "volume_total": 1, "liquidity": 1, "days_left": 1, "_category": "other",
    }}
    result = run_inference(SAMPLE_POLYTRADERS, SAMPLE_POLY2, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS,
                           gamma_enrichment=gamma)
    opp = next(o for o in result["opportunities"] if o["slug"] == "btc-90k")
    assert opp["volume_24h"] == 50000  # poly2 value, not gamma's 1


def test_run_inference_empty_opportunities():
    from quant_report import run_inference
    result = run_inference({"opportunities": []}, SAMPLE_POLY2, _make_model(),
                           _make_calibration(), SAMPLE_METRICS)
    assert result["summary"]["totalScored"] == 0
    assert result["opportunities"] == []


def test_run_inference_output_has_required_keys():
    from quant_report import run_inference
    result = run_inference(SAMPLE_POLYTRADERS, SAMPLE_POLY2, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS)
    for key in ["generatedAt", "weekOf", "modelVersion", "modelAuc", "summary",
                "opportunities", "categoryReport", "edgeRanking", "insights",
                "categoryTrends"]:
        assert key in result, f"Missing key: {key}"


def test_run_inference_opportunities_have_new_fields():
    """Every scored opportunity must expose convergentScore and contraryFlag."""
    from quant_report import run_inference
    result = run_inference(SAMPLE_POLYTRADERS, SAMPLE_POLY2, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS)
    for opp in result["opportunities"]:
        assert "convergentScore" in opp, "Missing convergentScore"
        assert "contraryFlag" in opp, "Missing contraryFlag"


def test_run_inference_category_report_aggregation():
    from quant_report import run_inference
    result = run_inference(SAMPLE_POLYTRADERS, SAMPLE_POLY2, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS)
    cat_report = result["categoryReport"]
    for cat_data in cat_report.values():
        assert 0 <= cat_data["avgQuantScore"] <= 1


def test_topSignalCategory_requires_min_3_markets():
    """topSignalCategory must come from a category with >= 3 opportunities."""
    from quant_report import run_inference
    # Build 5 opps: 1 in "tiny" (very high q) and 4 in "geopolitics" (lower q)
    opps = [_make_opp(slug=f"geo-{i}", title=f"Ukraine {i}", curPrice=0.55,
                      countSignal=0.08)
            for i in range(4)]
    opps.append(_make_opp(slug="one-off", title="Singleton market", curPrice=0.55))
    polytraders = {"opportunities": opps}
    # Tiny category has 1 market; geopolitics has 4
    gamma = {f"geo-{i}": {"volume_24h": 0, "volume_total": 0, "liquidity": 0,
                           "days_left": 30, "_category": "geopolitics"}
             for i in range(4)}
    gamma["one-off"] = {"volume_24h": 0, "volume_total": 0, "liquidity": 0,
                        "days_left": 30, "_category": "tiny_category"}

    def model_fn(score_map):
        """Returns different scores depending on category."""
        m = MagicMock()
        def proba(X):
            # "tiny_category" slug returns 0.99, geopolitics 0.60
            return np.array([[0.01, 0.99]])
        m.predict_proba.side_effect = proba
        return m

    result = run_inference(polytraders, {"categories": {}}, _make_model(0.99),
                           _make_calibration(), SAMPLE_METRICS,
                           gamma_enrichment=gamma)
    # topSignalCategory should NOT be tiny_category (only 1 market)
    # It should be whatever has >= 3 markets (geopolitics in this case)
    assert result["summary"]["topSignalCategory"] != "tiny_category"


# ── Telegram ──────────────────────────────────────────────────────────────────

def test_telegram_message_under_4096_chars():
    """Full report message must fit Telegram's 4096-char limit."""
    sys.path.insert(0, str(Path(__file__).parent.parent / "backend/adapters"))
    from quant_telegram import format_message
    from quant_report import run_inference

    polytraders = {
        "opportunities": [
            _make_opp(title=f"Market {i}", slug=f"slug-{i}",
                      curPrice=0.5 + i * 0.01, countSignal=0.05)
            for i in range(20)
        ]
    }
    result = run_inference(polytraders, SAMPLE_POLY2, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS)
    msg = format_message(result)
    assert len(msg) <= 4096, f"Message too long: {len(msg)} chars"


# ── score_opportunity — focus filter (evidence-based, 2026-07-28) ──────────────

def test_focus_eligible_for_sports_in_band():
    from quant_report import score_opportunity
    r = score_opportunity(_make_opp(curPrice=0.30, category="sports", days_left=5,
                                     slug="mlb-nyy-bos-2026-08-05-total-8pt5"),
                          _make_model(0.7), _make_calibration())
    assert r["betEligible"] is True
    assert r["focusScore"] > 0.0


def test_focus_excludes_politics_theme():
    from quant_report import score_opportunity
    r = score_opportunity(_make_opp(curPrice=0.30, category="politics", days_left=5),
                          _make_model(0.7), _make_calibration())
    assert r["betEligible"] is False
    assert r["focusScore"] == 0.0


def test_focus_excludes_favorite_price():
    from quant_report import score_opportunity
    r = score_opportunity(_make_opp(curPrice=0.85, category="sports", days_left=5),
                          _make_model(0.7), _make_calibration())
    assert r["betEligible"] is False
    assert r["focusScore"] == 0.0


def test_focus_sameday_outranks_multiday():
    from quant_report import score_opportunity
    soon = score_opportunity(_make_opp(curPrice=0.30, category="sports", days_left=0.5),
                             _make_model(0.7), _make_calibration())
    later = score_opportunity(_make_opp(curPrice=0.30, category="sports", days_left=6),
                              _make_model(0.7), _make_calibration())
    assert soon["focusScore"] > later["focusScore"]


# ── run_inference — focus ranking (2026-07-28) ────────────────────────────────

def test_run_inference_ranks_focus_bets_first():
    """Eligible sports bets rank above ineligible favorites, best focusScore first.

    With a mocked constant model every quantScore is equal, so ordering must be
    driven by focusScore, not the (anti-predictive) model score.
    """
    from quant_report import run_inference
    polytraders = {"opportunities": [
        # ineligible favorite (politics @ 0.85) — must sink to the bottom
        _make_opp(title="Election favorite", slug="presidential-election-winner-2026",
                  curPrice=0.85, countSignal=0.05),
        # eligible sports moneyline, mid-band price
        _make_opp(title="MLB ML", slug="mlb-nyy-bos-2026-08-05",
                  curPrice=0.40, countSignal=0.05),
        # eligible sports point-market, deep value — highest focusScore
        _make_opp(title="NBA total", slug="nba-lal-bos-2026-08-05-total-8pt5",
                  curPrice=0.30, countSignal=0.05),
    ]}
    result = run_inference(polytraders, {"categories": {}}, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS, _observed_enrichment(polytraders))
    ops = result["opportunities"]
    assert ops[0]["slug"] == "nba-lal-bos-2026-08-05-total-8pt5"
    assert ops[-1]["slug"] == "presidential-election-winner-2026"
    assert ops[-1]["betEligible"] is False


# ── score_opportunity — flat 2% staking on the focus book (2026-07-28) ─────────

def test_focus_eligible_bet_gets_flat_two_percent_stake():
    from quant_report import score_opportunity
    r = score_opportunity(_make_opp(curPrice=0.30, category="sports", days_left=5,
                                     slug="mlb-nyy-bos-2026-08-05-total-8pt5"),
                          _make_model(0.7), _make_calibration())
    assert r["kellyBet"] == 2.0  # 2% of the $100 reference bankroll


def test_ineligible_bet_gets_zero_stake():
    # Previously every in-range market got the spurious $5 cap stake.
    from quant_report import score_opportunity
    r = score_opportunity(_make_opp(curPrice=0.85, category="politics", days_left=5),
                          _make_model(0.7), _make_calibration())
    assert r["kellyBet"] == 0.0


# ── score_opportunity — point-market accuracy requirement (2026-07-28) ─────────

def test_focus_requires_point_market():
    """Moneyline sports bets in-band are no longer staked; spread/total are.

    Point markets hit 67.9% vs the 59% blended rule (out-of-sample robust),
    so eligibility now requires a spread/total/handicap slug.
    """
    from quant_report import score_opportunity
    moneyline = score_opportunity(
        _make_opp(curPrice=0.30, category="sports", days_left=0.5,
                  slug="mlb-nyy-bos-2026-08-05"),
        _make_model(0.7), _make_calibration())
    point = score_opportunity(
        _make_opp(curPrice=0.30, category="sports", days_left=0.5,
                  slug="mlb-nyy-bos-2026-08-05-total-8pt5"),
        _make_model(0.7), _make_calibration())
    assert moneyline["betEligible"] is False
    assert point["betEligible"] is True


# ── Expected-value ranking (2026-07-28) ───────────────────────────────────────

def test_focus_eligible_bet_has_positive_expected_value():
    from quant_report import score_opportunity
    r = score_opportunity(
        _make_opp(curPrice=0.30, category="sports", days_left=0.5,
                  slug="mlb-nyy-bos-2026-08-05-total-8pt5"),
        _make_model(0.7), _make_calibration())
    assert r["expectedValue"] > 0


def test_run_inference_ranks_focus_book_by_expected_value():
    """Among equal-focusScore point-market bets, the cheaper (higher-EV) ranks first."""
    from quant_report import run_inference
    polytraders = {"opportunities": [
        # both deep-value point markets -> identical focusScore; EV must break the tie
        _make_opp(title="dearer", slug="mlb-aaa-bbb-2026-08-05-total-9pt5",
                  curPrice=0.30, countSignal=0.05),
        _make_opp(title="cheaper", slug="nba-ccc-ddd-2026-08-05-total-8pt5",
                  curPrice=0.17, countSignal=0.05),
    ]}
    result = run_inference(polytraders, {"categories": {}}, _make_model(0.7),
                           _make_calibration(), SAMPLE_METRICS, _observed_enrichment(polytraders))
    ops = result["opportunities"]
    assert ops[0]["curPrice"] == 0.17
    assert ops[0]["expectedValue"] > ops[1]["expectedValue"]


# ── score_opportunity — win-prob model integration (qSource) ───────────────────

def test_uses_model_q_when_artifact_present(monkeypatch):
    from win_prob import WinProbModel, FEATURES as WP_FEATURES
    params = {"features": WP_FEATURES,
              "standardizer": {"mean":[0]*len(WP_FEATURES),"std":[1]*len(WP_FEATURES)},
              "coefficients":[0]*len(WP_FEATURES), "intercept": 0.4, "isotonic": None, "clip":[0.02,0.98]}
    import quant_report
    monkeypatch.setattr(quant_report, "_WIN_PROB_MODEL", WinProbModel.from_dict(params))
    r = quant_report.score_opportunity(
        _make_opp(curPrice=0.30, category="sports", days_left=0.5,
                  slug="mlb-a-b-2026-08-06-total-8pt5"),
        _make_model(0.7), _make_calibration())
    assert r["qSource"] == "model"
    assert 0.02 <= r["winProbEst"] <= 0.98
    from quant_features import LIVE_BET_COST
    assert r["expectedValue"] == pytest.approx(r["winProbEst"]/0.30 - 1 - LIVE_BET_COST, abs=1e-4)

def test_falls_back_to_lookup_when_no_model(monkeypatch):
    import quant_report
    monkeypatch.setattr(quant_report, "_WIN_PROB_MODEL", None)
    r = quant_report.score_opportunity(
        _make_opp(curPrice=0.30, category="sports", days_left=0.5,
                  slug="mlb-a-b-2026-08-06-total-8pt5"),
        _make_model(0.7), _make_calibration())
    assert r["qSource"] == "lookup"
    assert r["winProbEst"] > 0


def test_run_inference_ranks_eligible_bets_above_higher_ev_ineligible(monkeypatch):
    """Staked (eligible) bets lead the table even when an unstaked market shows
    higher raw EV — prevents overconfident non-focus longshots from burying the
    focus book."""
    from quant_report import run_inference
    from win_prob import WinProbModel, FEATURES as WP
    params = {"features": WP, "standardizer": {"mean": [0]*len(WP), "std": [1]*len(WP)},
              "coefficients": [0]*len(WP), "intercept": 6.0, "isotonic": None, "clip": [0.02, 0.98]}
    import quant_report
    monkeypatch.setattr(quant_report, "_WIN_PROB_MODEL", WinProbModel.from_dict(params))
    polytraders = {"opportunities": [
        _make_opp(title="pol", slug="presidential-election-2026", curPrice=0.10, countSignal=0.05),
        _make_opp(title="mlb", slug="mlb-a-b-2026-08-06-total-8pt5", curPrice=0.40, countSignal=0.05),
    ]}
    r = run_inference(polytraders, {"categories": {}}, _make_model(0.7), _make_calibration(), SAMPLE_METRICS,
                      _observed_enrichment(polytraders))
    ops = r["opportunities"]
    assert ops[0]["betEligible"] is True and ops[0]["slug"] == "mlb-a-b-2026-08-06-total-8pt5"
    assert ops[-1]["betEligible"] is False
