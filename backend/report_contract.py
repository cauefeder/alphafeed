"""Validate the four reports before publication and when reporting health."""

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

REPORT_FIELDS = {
    "polytraders": {"opportunities": list},
    "poly2": {"categories": dict},
    "quant_report": {"summary": dict, "opportunities": list},
    "hedgepoly": {"signals": list},
}


def report_health(name: str, report: dict, now: datetime, max_age_hours: float) -> dict:
    if not isinstance(report, dict):
        return {"status": "error", "detail": "invalid_document"}
    coverage = report.get("coverage")
    covered = coverage.get("status") if isinstance(coverage, dict) else None
    if report.get("error") or report.get("status") == "error" or covered == "error":
        return {"status": "error", "detail": "provider_error"}
    generated = report.get("generatedAt")
    if not generated:
        return {"status": "unknown", "age_hours": None}
    if not isinstance(generated, str) or not all(isinstance(report.get(field), kind)
                                                 for field, kind in REPORT_FIELDS[name].items()):
        return {"status": "error", "detail": "invalid_fields"}
    try:
        timestamp = datetime.fromisoformat(generated.replace("Z", "+00:00"))
        age = (now - timestamp).total_seconds() / 3600
    except (TypeError, ValueError):
        return {"status": "error", "detail": "invalid_timestamp"}
    if age < -5 / 60:
        status = "error"
    elif age > max_age_hours:
        status = "stale"
    else:
        status = "partial" if covered == "partial" else "ok"
    return {"status": status, "age_hours": round(age, 1), "generatedAt": generated}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-age-hours", type=float, required=True)
    parser.add_argument("--report", choices=REPORT_FIELDS, action="append")
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    for name in args.report or REPORT_FIELDS:
        report = json.loads(Path(f"reports/{name}.json").read_text(encoding="utf-8"))
        health = report_health(name, report, now, args.max_age_hours)
        if health["status"] not in ("ok", "partial"):
            raise SystemExit(f"{name}: {health['status']}")
        print(f"{name}: {health['status']}")


if __name__ == "__main__":
    main()
