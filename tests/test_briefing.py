from datetime import datetime, timezone
from email.utils import format_datetime
from http.client import IncompleteRead
import json

from api import briefing
from api.briefing import Feed, market_rows, parse_headlines, rank_headlines


NOW = datetime(2026, 12, 17, 15, tzinfo=timezone.utc)
FEED = Feed("Example news", "https://example.com/rss")


def test_recent_material_headlines_are_attributed_and_deduplicated():
    items = parse_headlines(b"""<rss><channel>
      <item><title>Bitcoin ETF inflows climb</title><link>https://example.com/btc?utm_source=feed</link>
        <pubDate>Thu, 17 Dec 2026 14:00:00 GMT</pubDate></item>
      <item><title>Bitcoin ETF inflows climb!</title><link>https://example.com/btc</link>
        <pubDate>Thu, 17 Dec 2026 13:00:00 GMT</pubDate></item>
      <item><title>Fed policy announcement</title><link>https://example.com/old</link>
        <pubDate>Mon, 14 Dec 2026 13:00:00 GMT</pubDate></item>
      <item><title>Bitcoin roadmap</title><link>https://unrelated.invalid/story</link>
        <pubDate>Thu, 17 Dec 2026 13:00:00 GMT</pubDate></item>
      <item><title>Latest celebrity interview</title><link>https://example.com/lifestyle</link>
        <pubDate>Thu, 17 Dec 2026 13:00:00 GMT</pubDate></item>
      <item><title>Bitcoin ETF future release</title><link>https://example.com/future</link>
        <pubDate>Fri, 18 Dec 2026 13:00:00 GMT</pubDate></item>
    </channel></rss>""", FEED, NOW)
    result = rank_headlines(items)
    assert len(result) == 1
    assert result[0]["title"] == "Bitcoin ETF inflows climb"
    assert result[0]["source"] == "Example news"
    assert result[0]["topic"] == "Crypto fund flows"
    assert result[0]["url"] == "https://example.com/btc"
    assert result[0]["publishedAt"] == "2026-12-17T14:00:00+00:00"


def test_quotes_keep_real_zero_distinct_from_missing_and_label_nonbinary_sides():
    rows = market_rows([
        {"question": "Team A vs Team B", "slug": "match", "volume24hr": 42_000,
         "outcomePrices": '["0.41", "0.59"]', "outcomes": '["Team A","Team B"]', "oneDayPriceChange": 0},
        {"question": "Rate cut?", "slug": "rates", "volume24hr": 50_000,
         "outcomePrices": '["0.34", "0.66"]', "outcomes": '["Yes","No"]'},
        {"question": "Invalid", "slug": "invalid", "volume24hr": "nan"},
    ])
    assert len(rows) == 2
    assert rows[0]["outcome"] == "Team A"
    assert rows[0]["change24h"] == 0
    assert rows[1]["change24h"] is None


def test_broken_transport_and_unknown_rss_encoding_leave_healthy_sources(monkeypatch):
    feeds = (Feed("Truncated", "https://example.com/truncated"),
             Feed("Unknown encoding", "https://example.com/unknown"),
             Feed("Healthy", "https://example.com/healthy"))
    date = format_datetime(datetime.now(timezone.utc))

    def fetch(url):
        if url == briefing.GAMMA_URL:
            return json.dumps([{"question": "Rate cut?", "slug": "rates", "volume24hr": 25000}]).encode()
        if url == feeds[0].url:
            raise IncompleteRead(b"<rss>")
        if url == feeds[1].url:
            return b'<?xml version="1.0" encoding="unknown-test-codec"?><rss><channel/></rss>'
        return (f"<rss><channel><item><title>Fed monetary policy</title>"
                f"<link>https://example.com/rates</link><pubDate>{date}</pubDate></item></channel></rss>").encode()

    monkeypatch.setattr(briefing, "SOURCES", feeds)
    monkeypatch.setattr(briefing, "_read", fetch)
    result = briefing.collect()
    assert result["coverage"]["status"] == "partial"
    assert [item["available"] for item in result["newsSources"]] == [False, False, True]
    assert len(result["headlines"]) == len(result["markets"]) == 1
