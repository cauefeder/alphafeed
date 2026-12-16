const HOUR = 3600_000;
const MAX_AGE = {
  price: 5 * 60_000,
  klines: 3 * HOUR,
  dvol: 3 * HOUR,
  histVol: 72 * HOUR,
  book: HOUR,
  poly: HOUR,
  alpha: 26 * HOUR,
  smart: 26 * HOUR,
  macro: 26 * HOUR,
  quant: 26 * HOUR,
};

const records = value => Array.isArray(value) && value.every(x => x && typeof x === 'object' && !Array.isArray(x));
const finite = Number.isFinite;

export const REPORT_FILES = {
  alpha: 'polytraders', smart: 'hedgepoly', macro: 'poly2', quant: 'quant_report',
};

export function validateReport(key, report) {
  if (!report || report.error || report.status === 'error' || report.coverage?.status === 'error' ||
      typeof report.generatedAt !== 'string' || !/(?:Z|[+-]\d\d:\d\d)$/.test(report.generatedAt) || !finite(Date.parse(report.generatedAt))) return false;
  switch (key) {
    case 'alpha':
      return records(report.opportunities);
    case 'smart':
      return records(report.signals);
    case 'macro':
      return report.categories != null && typeof report.categories === 'object' && !Array.isArray(report.categories) &&
        Object.values(report.categories).every(cat => records(cat?.markets));
    case 'quant':
      return records(report.opportunities) && report.summary != null &&
        typeof report.summary === 'object' && !Array.isArray(report.summary);
    default:
      return false;
  }
}

const series = (data, field) => records(data) && data.length > 0 && data.every(row => finite(row[field]));
const validators = {
  price: value => finite(value) && value > 0,
  klines: rows => series(rows, 'openTime') && rows.length >= 2 && rows.every((row, i) =>
    finite(row.close) && row.close > 0 && (!i || row.openTime > rows[i - 1].openTime)),
  dvol: rows => series(rows, 'close'),
  histVol: rows => series(rows, 'vol'),
  book: rows => series(rows, 'avgIv'),
  poly: rows => records(rows) && rows.every(row => typeof row.question === 'string' && finite(row.edgeScore)),
};

export function acceptFeed(key, incoming, previous, now = Date.now()) {
  const valid = validators[key] ? validators[key](incoming?.data) : validateReport(key, incoming?.data);
  const asOf = Date.parse(incoming?.asOf);
  const invalidTime = incoming?.asOf != null && (!finite(asOf) || asOf > now + 300_000);
  const replay = previous?.asOf && (!finite(asOf) || asOf < Date.parse(previous.asOf));
  if (!valid || invalidTime || replay) {
    return previous?.data != null ? { ...previous, state: 'stale' } : { state: 'unavailable' };
  }
  return { ...incoming, readAt: now, state: 'received' };
}

export function feedState(key, item, now, pending) {
  if (!item) return pending ? 'loading' : 'unavailable';
  if (item.state !== 'received') return item.state;
  if (!item.asOf) return 'observed';
  if (now - Date.parse(item.asOf) > MAX_AGE[key]) return 'stale';
  if (item.data?.coverage?.status === 'partial') return 'partial';
  return 'current';
}
