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
