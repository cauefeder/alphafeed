const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function expiryTime(label) {
  const parts = /^(\d{1,2})([A-Z]{3})(\d{2})$/.exec(label);
  if (!parts) return null;
  const [, day, name, year] = parts;
  const month = MONTHS.indexOf(name);
  const time = Date.UTC(2000 + Number(year), month, Number(day), 8);
  return month >= 0 && new Date(time).getUTCDate() === Number(day) ? time : null;
}

export function optionTerm(instruments) {
  if (!Array.isArray(instruments)) return null;
  const expiries = new Map();
  for (const option of instruments) {
    const [currency, expiry, strikeText, side] = (option.instrument_name ?? '').split('-');
    const time = expiryTime(expiry);
    const strike = Number(strikeText);
    if (currency !== 'BTC' || time == null || !(strike > 0) || !['C', 'P'].includes(side)) continue;
    if (!expiries.has(expiry)) expiries.set(expiry, { expiry, time, totalOI: 0, totalVol: 0, pairs: new Map() });
    const row = expiries.get(expiry);
    row.totalOI += Number(option.open_interest) || 0;
    row.totalVol += Number(option.volume) || 0;
    if (!(option.mark_iv > 0 && option.underlying_price > 0)) continue;
    if (!row.pairs.has(strike)) row.pairs.set(strike, {});
    row.pairs.get(strike)[side] = option;
  }

  const rows = [];
  for (const { pairs, ...row } of expiries.values()) {
    const paired = Array.from(pairs).filter(([, { C, P }]) => C && P);
    const distance = ([strike, { C, P }]) => Math.abs(Math.log(strike / ((Number(C.underlying_price) + Number(P.underlying_price)) / 2)));
    paired.sort((a, b) => distance(a) - distance(b) || a[0] - b[0]);
    if (!paired.length) continue;
    const [atmStrike, { C, P }] = paired[0];
    rows.push({ ...row, atmStrike, callIv: Number(C.mark_iv), putIv: Number(P.mark_iv),
      avgIv: +((Number(C.mark_iv) + Number(P.mark_iv)) / 2).toFixed(1),
      asOf: Math.min(C.creation_timestamp, P.creation_timestamp) });
  }
  const data = rows.sort((a, b) => a.time - b.time).slice(0, 12);
  const oldest = Math.min(...data.map(row => row.asOf));
  return { data, source: 'Deribit', asOf: Number.isFinite(oldest) && oldest > 0 ? new Date(oldest).toISOString() : null };
}
