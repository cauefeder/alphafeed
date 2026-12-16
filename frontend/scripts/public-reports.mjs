import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { REPORT_FILES, validateReport } from '../src/snapshot.mjs';

const pick = (row, fields) => Object.fromEntries(fields.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
const marketFields = ['question', 'slug', 'url', 'yes_price', 'firstOutcome', 'volume_24h', 'liquidity', 'days_left'];

export function publicReport(key, report) {
  if (!validateReport(key, report)) throw Error(`Invalid report: ${key}`);
  const base = { generatedAt: report.generatedAt };
  if (report.coverage?.status) base.coverage = pick(report.coverage, ['status', 'pagesRequested', 'pagesFetched', 'marketsFetched']);
  switch (key) {
    case 'alpha':
      return { ...base, ...pick(report, ['tradersChecked', 'positionsScanned']),
        opportunities: report.opportunities.map(row => pick(row, ['title', 'outcome', 'nSmartTraders', 'curPrice', 'url'])) };
    case 'smart':
      return { ...base, signals: report.signals.map(row => pick(row, ['question', 'side', 'traderCount', 'url'])) };
    case 'macro':
      return { ...base, totalMarkets: report.totalMarkets,
        categories: Object.fromEntries(Object.entries(report.categories).map(([name, cat]) => [name, {
          ...pick(cat, ['name', 'count']), markets: cat.markets.map(row => ({ ...pick(row, marketFields),
            ...(row.missingEnrichment?.includes('liquidity') ? { liquidity: null } : {}),
          })),
        }])) };
    case 'quant':
      return { ...base, ...pick(report, ['weekOf', 'modelVersion', 'modelAuc']),
        summary: pick(report.summary, ['totalScored', 'tierA', 'tierB', 'tierC', 'skippedMissingEnrichment']),
        categoryReport: Object.fromEntries(Object.entries(report.categoryReport ?? {}).map(([name, cat]) =>
          [name, pick(cat, ['avgQuantScore', 'tierACount'])])),
        opportunities: report.opportunities.map(row => pick(row,
          ['title', 'url', 'curPrice', 'quantScore', 'convergentScore', 'contraryFlag', 'signalTier', 'days_left', 'infoRatio'])) };
  }
}

export async function buildPublicReports(directory = new URL('../../reports/', import.meta.url)) {
  const reports = {};
  for (const [key, file] of Object.entries(REPORT_FILES)) {
    const report = JSON.parse(await readFile(new URL(`${file}.json`, directory), 'utf8'));
    reports[key] = publicReport(key, report);
  }
  return { version: 1, reports };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bundle = await buildPublicReports();
  const out = new URL('../dist/report-snapshots/', import.meta.url);
  await mkdir(out, { recursive: true });
  await writeFile(new URL('latest.json', out), JSON.stringify(bundle) + '\n');
}
