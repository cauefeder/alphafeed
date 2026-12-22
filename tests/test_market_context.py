"""The cloud bridge exports market data only, with independent freshness checks."""
from datetime import datetime, timezone
import json
import pytest

from api import briefing

BAR = 1797926400
NOW = datetime.fromtimestamp(BAR + 600, timezone.utc)


def packet():
    return {
        "schema": "btc-trend-model-context-v1", "status": "ready", "snapshot_id": 23,
        "captured_at": BAR + 510,
        "market": {
            "symbol": "BTCUSDT", "instrument": "spot", "interval": "4h",
            "provider": "Binance.US", "bar_close_at": BAR, "observed_at": BAR + 510,
            "status": "ready", "features": {"ema20": 102., "ema50": 98., "price": 100.,
                                           "rsi14": 53, "extra": "never forward"},
        },
        "perpetual": {"provider": "Deribit", "instrument": "BTC-PERPETUAL",
                      "status": "ready", "observed_at": BAR + 300, "features": {"funding_rate": 0.}},
        "instructions": "never forward", "orders": ["never forward"],
    }


def test_filter_public_context_and_keep_zero():
    trend = briefing.public_trend(packet(), NOW)
    assert trend["barClose"] == BAR
    assert trend["close"] == 100
    assert trend["fundingRate"] == 0.
    assert trend["fundingAt"] == BAR + 300
    assert "never forward" not in json.dumps(trend)
    src = packet()
    src["perpetual"]["observed_at"] = BAR - 3600
    assert "fundingRate" not in briefing.public_trend(src, NOW)


@pytest.mark.parametrize(("key", "value"), [
    ("symbol","ETHUSDT"), ("provider","other"), ("instrument","perpetual"),
    ("status","stale"), ("observed_at",BAR+601), ("bar_close_at",BAR-14400),
    ("interval","1h"), ("observed_at",BAR-1), ("features",{"price":True}),
])
def test_drops_incompatible_spot(key, value):
    src = packet()
    src["market"][key] = value
    assert briefing.public_trend(src, NOW) is None


def test_old_bar_expires_at_rollover_and_no_future_vol():
    assert briefing.public_trend(packet(), datetime.fromtimestamp(BAR+14400, timezone.utc)) is None
    row = [BAR*1000, 55., 56., 53., 54.]
    assert briefing.hourly_dvol({"result":{"data":[row]}}, NOW) == [[BAR*1000, 54.]]
    for bad in ([row, row], [[(BAR+3600)*1000, 1,1,1,1]], [row[:4]+[float("nan")]], [[]]):
        assert briefing.hourly_dvol({"result":{"data":bad}}, NOW) is None


def test_partial_failure_cannot_remove_the_briefing(monkeypatch):
    seen = []
    def fake(url):
        seen.append(url)
        if url == briefing.GAMMA_URL:
            return b"[]"
        if url.startswith("https://www.deribit.com/"):
            return b"{}"
        if url == briefing.TREND_URL:
            raise TimeoutError()
        return b"<rss><channel/></rss>"
    monkeypatch.setattr(briefing, "_read", fake)
    data = briefing.collect()
    assert data["coverage"]["status"] == "complete"
    assert data["marketContext"] == {"version": 1, "trend": None, "dvolHourly": None}
    assert seen.count(briefing.TREND_URL) == 1
    assert len(seen) == len(set(seen))
