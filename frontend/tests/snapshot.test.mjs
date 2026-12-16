import test from 'node:test';
import assert from 'node:assert/strict';
import * as snapshots from '../src/snapshot.mjs';

const now = Date.parse('2026-12-16T20:00:00Z');
const date = hours => new Date(now - hours * 3600_000).toISOString();
const quote = hours => ({ data: 82001, asOf: date(hours), source: 'Binance' });
const alpha = generatedAt => ({ generatedAt, tradersChecked: 25, positionsScanned: 125, opportunities: [] });

test('first failure is unavailable and a later failure preserves the original quote', () => {
  assert.equal(snapshots.acceptFeed('price', null, null, now).state, 'unavailable');
  const current = snapshots.acceptFeed('price', quote(0), null, now);
  const retained = snapshots.acceptFeed('price', null, current, now + 1000);
  assert.equal(snapshots.feedState('price', retained, now, false), 'stale');
  assert.equal(retained.readAt, current.readAt);
  assert.equal(retained.asOf, current.asOf);
  assert.equal(retained.data, 82001);
});

test('source age and unknown time determine display state independently of receipt', () => {
  const old = snapshots.acceptFeed('price', quote(2), null, now);
  assert.equal(snapshots.feedState('price', old, now, false), 'stale');
  const undated = snapshots.acceptFeed('price', { data: 82001 }, null, now);
  assert.equal(snapshots.feedState('price', undated, now, false), 'observed');
  const fresh = snapshots.acceptFeed('price', quote(0), null, now);
  assert.equal(snapshots.feedState('price', fresh, now, false), 'current');
  assert.equal(snapshots.feedState('price', fresh, now + 600_000, false), 'stale');
});

test('an error payload cannot replace a healthy empty scan', () => {
  const report = alpha(date(1));
  assert.equal(snapshots.validateReport('alpha', report), true);
  assert.equal(snapshots.validateReport('alpha', { ...report, error: 'provider unavailable' }), false);
  assert.equal(snapshots.validateReport('alpha', { ...report, generatedAt: null }), false);
  assert.equal(snapshots.validateReport('alpha', { ...report, opportunities: [null] }), false);
});

test('report replay and future timestamps do not replace a more recent accepted report', () => {
  const wrap = hours => ({ data: alpha(date(hours)), asOf: date(hours), source: 'AlphaFeed' });
  const first = snapshots.acceptFeed('alpha', wrap(1), null, now);
  for (const hours of [2, -1]) {
    assert.equal(snapshots.acceptFeed('alpha', wrap(hours), first, now).data, first.data);
  }
  assert.equal(snapshots.feedState('alpha', first, now + 26 * 3600_000, false), 'stale');
});

test('a stale bundle is available immediately while the API refreshes it', async () => {
  const displayed = [];
  const stale = alpha(date(27));
  const fresh = alpha(date(1));
  const selected = await snapshots.resolveReport('alpha', stale, async () => fresh, item => displayed.push(item), now);
  assert.equal(displayed[0].data, stale);
  assert.equal(selected.data, fresh);
  assert.equal(selected.source, 'AlphaFeed API');
});

test('a current bundle needs no API call and a failed fallback keeps the most recent usable report', async () => {
  const fresh = alpha(date(1));
  assert.equal((await snapshots.resolveReport('alpha', fresh, () => assert.fail('unexpected API call'), () => {}, now)).data, fresh);
  const stale = alpha(date(27));
  const older = alpha(date(30));
  assert.equal((await snapshots.resolveReport('alpha', stale, async () => older, () => {}, now)).data, stale);
});
