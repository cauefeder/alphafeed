import test from 'node:test';
import assert from 'node:assert/strict';
import { publicReport, buildPublicReports } from '../scripts/public-reports.mjs';

test('public snapshot exposes only dashboard fields from a populated wallet report', () => {
  const data = { generatedAt: '2026-12-16T09:00:00Z', bankroll: 100, privateMetadata: 'omit',
    opportunities: [{ title: 'Example', smartTraderNames: ['wallet'], walletAddress: 'wallet', kellyBet: 4 }],
  };
  assert.deepEqual(publicReport('alpha', data), { generatedAt: data.generatedAt, opportunities: [{ title: 'Example' }] });
});

test('the deployment bundle validates all four committed reports', async () => {
  const bundle = await buildPublicReports();
  assert.equal(bundle.version, 1);
  assert.deepEqual(Object.keys(bundle.reports), ['alpha', 'smart', 'macro', 'quant']);
  assert.ok(bundle.reports.macro.categories);
  assert.ok(Array.isArray(bundle.reports.quant.opportunities));
  assert.doesNotMatch(JSON.stringify(bundle), /"(?:smartTraderNames|kellyBet|bankroll)"/);
});

test('non-numeric model metrics are rejected before the dashboard reads them', () => {
  assert.throws(() => publicReport('quant', { generatedAt: '2026-12-16T09:00:00Z',
    modelAuc: '0.60', opportunities: [], summary: {} }), /Invalid report/);
});
