import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marketFeeds, eligibleTrend } from '../src/briefing.mjs';

const boundary = 1797926400;
const now = (boundary + 900) * 1000;
const trend = { provider: 'Binance.US', symbol: 'BTCUSDT', observedAt: boundary + 100,
  barClose: boundary, close: 100, ema20: 99, ema50: 101, fundingAt: boundary + 120, fundingRate: 0 };
const context = { version: 1, trend, dvolHourly: [[(boundary-3600)*1000, 40], [boundary*1000, 42]] };
const wrap = ctx => ({ data: { marketContext: ctx } });

test('Overview uses one briefing request, without fetching the same DVOL separately', async () => {
  let reads = 0;
  const get = marketFeeds(['briefing', 'dvol'], async () => { reads++; return wrap(context); },
    () => assert.fail('duplicate request'), () => now);
  const [vol, brief] = await Promise.all([get.dvol(), get.briefing()]);
  assert.equal(reads, 1);
  assert.equal(brief.data.marketContext, context);
  assert.equal(vol.data.at(-1).close, 42);
  assert.equal(vol.data.at(-1).hour, new Date(boundary*1000).getUTCHours());
  assert.equal(Date.parse(vol.asOf), boundary*1000);
});

test('Volatility-only page never downloads headlines to get prices', async () => {
  const get = marketFeeds(['dvol'], () => assert.fail('extra briefing'), () => 7);
  assert.equal(await get.dvol(), 7);
});

test('Old deployments, outages, reversed series and stale DVOL keep direct fallback', async () => {
  const row = context.dvolHourly[1];
  for (const value of [undefined, {version:2}, {...context,dvolHourly:[row,row]},
    {...context,dvolHourly:[[row[0]+3600000,50]]}, {...context,dvolHourly:[[row[0]-14400000,50]]},
    {...context,dvolHourly:[null]}]) {
    const get = marketFeeds(['briefing', 'dvol'], async () => wrap(value), () => 42, () => now);
    assert.equal(await get.dvol(), 42);
  }
  const failed = marketFeeds(['briefing','dvol'], async () => {throw Error('offline');}, () => 4);
  assert.equal(await failed.dvol(), 4);
});

test('Cached context expires at bar roll, expiry is independent for funding', () => {
  assert.equal(eligibleTrend(context,now).fundingRate, 0);
  assert.equal(eligibleTrend(context,(boundary+14400)*1000), null);
  for (const change of [{symbol:'ETHUSDT'}, {observedAt:boundary+1000}, {ema50:0}, {close:null}]) {
    assert.equal(eligibleTrend({...context,trend:{...trend,...change}},now), null);
  }
  const aged = eligibleTrend({...context, trend:{...trend, fundingAt:boundary-3500}}, now);
  assert.equal(aged.close, 100);
  assert.equal(aged.fundingRate, null);
});
