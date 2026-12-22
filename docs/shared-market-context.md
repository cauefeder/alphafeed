# Public market context

An Overview refresh uses the existing BTC spot ticker and the same-origin
`/api/briefing` request. The server reads BTC Trend's public model context
and the Deribit BTC hourly volatility series concurrently with news and Gamma.
No additional service, account credentials or application database is required.

The optional `marketContext` object is version 1.

| Field | Source and limits |
|---|---|
| trend | The current completed BTCUSDT four-hour spot bar, its provider, EMA 20 and EMA 50. Observations expire after an hour or at the next four-hour boundary. Times are Unix seconds. |
| trend.fundingRate | Optional BTC-PERPETUAL fractional funding from Deribit, with its own observation time. Expires after one hour. |
| dvolHourly | Pairs of Deribit hourly timestamps in Unix milliseconds and index values for the existing two-day chart window. The latest observation must be at most three hours old. |

The projection omits instructions, orders and all account details. The price
card retains its independent spot source. EMA comparisons describe two moving
averages. They do not represent trade instructions. DVOL uses the hourly series
even though the BTC Trend service also calculates a daily volatility statistic.

The browser rechecks timing when rendering. News and market coverage keep
their original meaning. If a briefing lacks a usable hourly series, the browser
uses the existing direct provider. Opening the volatility page alone does not
load news. Refreshes do not share rejected promises.

Run `python -m pytest tests` from the repository root and `npm test` and
`npm run build` from the frontend folder. Check the Overview at a candle
boundary and while the briefing is unavailable. A working shared response
uses one briefing and one ticker request with no direct Deribit request.

## Shared hourly spot history

The BTC Volatility page and the QuantDesk ModelTelegra worker can also request
`GET /api/btc_hourly`. The only upstream is the fixed [Binance market data
endpoint](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md).
There are no client-selected URLs, symbols or credentials. One request asks for
721 BTCUSDT spot candles ending one millisecond before the current UTC hour.
This supplies 720 hourly returns. The chart consumes the last 168 candles.
This route is independent of the news briefing and the 4h BTC Trend source.

The `btc-hourly-v1` response identifies Binance spot, BTCUSDT and 1h.
`through` is the exclusive end of the closed window. `observedAt` records
when the server checked the result. Both timestamps are Unix milliseconds.
Each bar contains start milliseconds, open, high, low, close and base volume.
Successes are eligible for CDN caching until the next UTC hour. Providers may
revise history inside that hour. Consumers check the UTC window again on use.
An incomplete or malformed window produces an uncached 503. Consumers can fall
back to their existing independent market reads. No order or account data is used.
