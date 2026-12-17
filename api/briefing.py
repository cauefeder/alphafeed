"""Public, cached AlphaFeed briefing from primary sources and Polymarket Gamma."""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from http.server import BaseHTTPRequestHandler
from math import isfinite
from typing import NamedTuple
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

NEWS_HOURS = 72
MARKET_LIMIT = 50
MAX_BODY = 1_500_000
GAMMA_URL = "https://gamma-api.polymarket.com/markets?" + urlencode({
    "active": "true", "closed": "false", "order": "volume24hr", "ascending": "false",
    "limit": MARKET_LIMIT,
})


class Feed(NamedTuple):
    name: str
    url: str


SOURCES = (
    Feed("Federal Reserve", "https://www.federalreserve.gov/feeds/press_monetary.xml"),
    Feed("Bureau of Economic Analysis", "https://www.bea.gov/news/rss"),
    Feed("European Central Bank", "https://www.ecb.europa.eu/rss/press.html"),
    Feed("CFTC", "https://www.cftc.gov/RSS/RSSGP/rssgp.xml"),
    Feed("Bitcoin Core", "https://bitcoincore.org/en/rss.xml"),
)

TOPICS = (
    (5, "Crypto fund flows", r"\betfs?\b|\bfund flows?\b|\bspot bitcoin fund\b",
     "Fund flows help track demand for listed crypto exposure."),
    (5, "Rates and inflation", r"\bfomc\b|\bfederal reserve\b|\binterest rates?\b|\binflation\b|\bpce\b|\bcpi\b|personal income and outlays|monetary policy|deposit facility|policy rates?",
     "Rates and inflation releases inform expectations for monetary policy."),
    (4, "Economic growth", r"\bgdp\b|gross domestic product|consumer spending|\bjobs report\b|\bpayrolls\b|\bunemployment\b",
     "Growth and employment releases provide context for rates and broader risk appetite."),
    (4, "Central-bank leadership", r"(?:\becb\b|federal reserve).+(?:appointment|nomination|successor|future president)",
     "Leadership changes matter for future policy communication."),
    (4, "Futures positioning", r"commitments of traders|\bcot report\b",
     "The COT release schedule affects when traders can see how futures positioning has changed."),
    (4, "Bitcoin network", r"bitcoin core|bitcoin protocol|\bbitcoin network\b",
     "Software releases and advisories are relevant to the Bitcoin network."),
    (4, "Digital asset policy", r"\bstablecoins?\b|\bdigital assets?\b|\bcrypto regulation\b|\btokenization\b",
     "Policy and infrastructure changes can affect how market participants access digital assets."),
    (3, "Bitcoin markets", r"\bbitcoin\b|\bbtc\b",
     "Read alongside BTC's spot move and trading volume for market context."),
)


def _timestamp(value: str) -> datetime | None:
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        try:
            stamp = parsedate_to_datetime(value)
        except (TypeError, ValueError, OverflowError):
            return None
    return stamp.astimezone(timezone.utc) if stamp.tzinfo else None


def _story_link(value: str, feed: Feed) -> str | None:
    parsed = urlsplit(value)
    feed_host = urlsplit(feed.url).hostname.removeprefix("www.")
    if (parsed.scheme not in ("http", "https") or not parsed.hostname
            or parsed.hostname.removeprefix("www.") != feed_host or parsed.username or parsed.password):
        return None
    query = urlencode([(key, val) for key, val in parse_qsl(parsed.query)
                       if not key.lower().startswith("utm_")])
    return urlunsplit(("https", parsed.hostname, parsed.path, query, ""))


def parse_headlines(body: bytes, feed: Feed, now: datetime) -> list[dict]:
    if b"<!DOCTYPE" in body.upper():
        raise ValueError("unsupported RSS format")
    root = ElementTree.fromstring(body)
    if root.tag.split("}")[-1] not in ("rss", "feed"):
        raise ValueError("not an RSS or Atom feed")
    items = []
    for row in root.findall(".//{*}item") + root.findall(".//{*}entry"):
        title = " ".join(row.findtext("{*}title", default="").split())
        stamp = (row.findtext("{*}pubDate") or row.findtext("{*}published")
                 or row.findtext("{*}updated") or row.findtext("{*}date") or "")
        published = _timestamp(stamp)
        if not published or not now - timedelta(hours=NEWS_HOURS) <= published <= now + timedelta(minutes=5):
            continue
        link = next((node.get("href") or node.text for node in row.findall("{*}link")
                     if (node.get("href") or node.text) and node.get("rel", "alternate") == "alternate"), "")
        try:
            url = _story_link(link.strip(), feed)
        except ValueError:
            continue
        if not url or not title or len(title) > 240:
            continue
        for weight, topic, pattern, relevance in TOPICS:
            if re.search(pattern, title, re.IGNORECASE):
                age_hours = max(0, (now - published).total_seconds() / 3600)
                items.append({"title": title, "url": url, "source": feed.name, "topic": topic,
                              "relevance": relevance, "publishedAt": published.isoformat(),
                              "score": weight - age_hours / 24})
                break
    return items


def rank_headlines(items: list[dict]) -> list[dict]:
    seen_urls = set()
    seen_titles = set()
    output = []
    for item in sorted(items, key=lambda row: (row["score"], row["publishedAt"]), reverse=True):
        text_key = re.sub(r"\W+", " ", item["title"].lower()).strip()
        if item["url"] in seen_urls or text_key in seen_titles:
            continue
        seen_urls.add(item["url"])
        seen_titles.add(text_key)
        output.append({key: value for key, value in item.items() if key != "score"})
        if len(output) == 6:
            break
    return output


def _number(value) -> float | None:
    if value in (None, "") or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if isfinite(number) else None


def _first(value):
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return None
    return value[0] if isinstance(value, list) and value else None


def market_rows(raw) -> list[dict]:
    if not isinstance(raw, list):
        raise ValueError("invalid Gamma response")
    rows = []
    for row in raw:
        if not isinstance(row, dict):
            continue
        title, slug = row.get("question"), row.get("slug")
        volume = _number(row.get("volume24hr"))
        if not isinstance(title, str) or not title.strip() or not isinstance(slug, str) or not slug or volume is None or volume < 0:
            continue
        outcome = _first(row.get("outcomes"))
        price = _number(_first(row.get("outcomePrices")))
        change = _number(row.get("oneDayPriceChange"))
        if not isinstance(outcome, str) or not outcome.strip():
            outcome, price, change = None, None, None
        rows.append({"question": title.strip(), "slug": slug, "volume24h": volume, "outcome": outcome,
                     "price": price if price is not None and 0 <= price <= 1 else None,
                     "change24h": change if change is not None and abs(change) <= 1 else None})
    if raw and not rows:
        raise ValueError("no usable Gamma rows")
    return rows


def _read(url: str) -> bytes:
    request = Request(url, headers={"User-Agent": "AlphaFeed Market Briefing (alphafeed.vercel.app)"})
    with urlopen(request, timeout=4) as response:
        body = response.read(MAX_BODY + 1)
    if len(body) > MAX_BODY:
        raise ValueError("upstream response exceeded size limit")
    return body


def collect() -> dict:
    now = datetime.now(timezone.utc)
    items = []
    sources = []
    with ThreadPoolExecutor(max_workers=len(SOURCES) + 1) as pool:
        feeds = [(feed, pool.submit(_read, feed.url)) for feed in SOURCES]
        market = pool.submit(_read, GAMMA_URL)
        for feed, future in feeds:
            try:
                items.extend(parse_headlines(future.result(), feed, now))
                sources.append({"name": feed.name, "available": True})
            except (OSError, HTTPException, LookupError, ValueError, ElementTree.ParseError):
                sources.append({"name": feed.name, "available": False})
        try:
            markets = market_rows(json.loads(market.result()))
        except (OSError, HTTPException, ValueError):
            markets = None
    online = sum(source["available"] for source in sources)
    state = ("unavailable" if online == 0 and markets is None else
             "complete" if online == len(SOURCES) and markets is not None else "partial")
    return {"generatedAt": now.isoformat(), "headlines": rank_headlines(items), "newsHours": NEWS_HOURS,
            "newsSources": sources, "markets": markets, "marketLimit": MARKET_LIMIT, "coverage": {"status": state}}


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        payload = collect()
        state = payload["coverage"]["status"]
        self.send_response(503 if state == "unavailable" else 200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        if state == "complete":
            self.send_header("Cache-Control", "public, max-age=30, s-maxage=300, stale-while-revalidate=120")
        elif state == "partial":
            self.send_header("Cache-Control", "public, max-age=0, s-maxage=60")
        else:
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8"))
