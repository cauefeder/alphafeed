"""Read-only, fixed BTCUSDT history for the volatility chart and QuantDesk."""
from http.client import HTTPException, HTTPSConnection
from http.server import BaseHTTPRequestHandler
import json
from math import isfinite
import re
import time

HOUR = 3_600_000
COUNT = 721  # 720 hourly returns
MAX_BYTES = 256 * 1024


def _read(end):
    client = HTTPSConnection("data-api.binance.vision", timeout=4)
    try:
        client.request("GET", f"/api/v3/klines?symbol=BTCUSDT&interval=1h&limit={COUNT}&endTime={end}",
                       headers={"Accept": "application/json"})
        response = client.getresponse()
        if response.status != 200 or response.headers.get_content_type() != "application/json":
            raise ValueError("history unavailable")
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("oversize history")
        return json.loads(raw)
    finally:
        client.close()


def _decimal(value):
    if not isinstance(value, str) or len(value) > 40 or not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", value):
        raise ValueError("expected a nonnegative decimal string")
    number = float(value)
    if not isfinite(number):
        raise ValueError("invalid decimal")
    return number


def collect(*, fetch=_read, clock=lambda: time.time_ns() // 1_000_000):
    start = clock()
    end = start // HOUR * HOUR
    rows = fetch(end - 1)
    if not isinstance(rows, list) or len(rows) != COUNT:
        raise ValueError("incomplete history")
    bars = []
    for i, row in enumerate(rows):
        opening = end - (COUNT - i) * HOUR
        if (not isinstance(row, list) or len(row) != 12 or type(row[0]) is not int
                or type(row[6]) is not int or row[0] != opening or row[6] != opening + HOUR - 1):
            raise ValueError("unexpected candle time")
        o, h, low, c, volume = map(_decimal, row[1:6])
        if not 0 < low <= min(o, c) <= max(o, c) <= h:
            raise ValueError("invalid OHLC")
        bars.append([opening, o, h, low, c, volume])
    observed = clock()
    if not start <= observed < end + HOUR:
        raise ValueError("hour changed during collection")
    # CDN lifetime cannot extend into a later window. Consumers also verify through.
    ttl = max(0, (end + HOUR - observed) // 1000 - 1)
    return dict(schema="btc-hourly-v1", provider="Binance", symbol="BTCUSDT", instrument="spot",
                interval="1h", through=end, observedAt=observed, bars=bars), ttl


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            packet, ttl = collect()
            body = json.dumps(packet, allow_nan=False, separators=(",", ":")).encode()
            self.send_response(200)
            cache = f"public, max-age=0, s-maxage={ttl}, must-revalidate" if ttl else "no-store"
        except (OSError, HTTPException, TypeError, ValueError, OverflowError, RecursionError):
            body = b'{"status":"unavailable"}'
            self.send_response(503)
            cache = "no-store"
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body)
