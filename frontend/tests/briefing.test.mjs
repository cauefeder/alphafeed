import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankMarketActivity, normalizeBtcTicker } from '../src/briefing.mjs';

test('24-hour movers use absolute change and a volume floor while volume has its own sort', () => {
  const market = (slug, volume24h, change24h) => ({ slug, volume24h, change24h });
  const rows = [market('heavy', 91000, null), market('thin', 500, .35),
    market('down', 29000, -.16), market('up', 81000, .12), market('flat', 40000, 0)];
  const { volume, movers } = rankMarketActivity(rows);
  assert.deepEqual(volume.map(row => row.slug), ['heavy', 'up', 'flat']);
  assert.deepEqual(movers.map(row => row.slug), ['down', 'up']);
});

test('BTC uses the rolling ticker window timestamp and preserves zero volume and change', () => {
  const quote = normalizeBtcTicker({ lastPrice: '82000.10', closeTime: 1797523200000,
    priceChangePercent: '0.00', quoteVolume: '0' });
  assert.equal(quote.data, 82000.10);
  assert.equal(quote.asOf, new Date(1797523200000).toISOString());
  assert.equal(quote.change24hPct, 0);
  assert.equal(quote.quoteVolume24h, 0);
  assert.equal(normalizeBtcTicker({ lastPrice: '0', closeTime: 1797523200000 }), null);
});
