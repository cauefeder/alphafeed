import test from 'node:test';
import assert from 'node:assert/strict';
import * as options from '../src/options.mjs';

const instrument = (expiry, strike, side, iv) => ({
  instrument_name: `BTC-${expiry}-${strike}-${side}`,
  underlying_price: 100_000,
  mark_iv: iv,
  open_interest: 2,
  volume: 1,
  creation_timestamp: Date.parse('2026-12-16T20:00:00Z'),
});

test('term structure sorts real expiry dates and uses the nearest paired strike', () => {
  const result = options.optionTerm([
    instrument('1JAN27', 100_000, 'C', 50), instrument('1JAN27', 100_000, 'P', 54),
    instrument('25DEC26', 140_000, 'C', 110), instrument('25DEC26', 140_000, 'P', 115),
    instrument('25DEC26', 100_000, 'C', 41), instrument('25DEC26', 100_000, 'P', 43),
    instrument('25DEC26', 101_000, 'C', 80), instrument('25DEC26', 106_000, 'P', 0),
    instrument('31FEB27', 100_000, 'C', 40), instrument('31FEB27', 100_000, 'P', 44),
  ]);
  assert.deepEqual(result.data.map(row => [row.expiry, row.atmStrike, row.avgIv, row.totalOI]), [
    ['25DEC26', 100_000, 42, 12], ['1JAN27', 100_000, 52, 4],
  ]);
  assert.equal(result.asOf, '2026-12-16T20:00:00.000Z');
});
