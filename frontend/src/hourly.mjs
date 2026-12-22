const HOUR = 3_600_000;
const COUNT = 721;

function validBar(row, start) {
  if (!Array.isArray(row) || row.length !== 6 || row[0] !== start || !row.every(Number.isFinite)) return false;
  const [, open, high, low, close, volume] = row;
  return volume >= 0 && low > 0 && low <= Math.min(open, close) && high >= Math.max(open, close);
}

export async function loadHourly(read, direct, clock = Date.now) {
  const result = await Promise.resolve().then(read).catch(() => null);
  const now = clock();
  const end = Math.floor(now / HOUR) * HOUR;
  if (result?.schema !== 'btc-hourly-v1' || result.provider !== 'Binance' || result.symbol !== 'BTCUSDT' ||
      result.instrument !== 'spot' || result.interval !== '1h' || result.through !== end ||
      !Number.isSafeInteger(result.observedAt) || result.observedAt < end || result.observedAt > now ||
      !Array.isArray(result.bars) || result.bars.length !== COUNT ||
      !result.bars.every((row, i) => validBar(row, end - (COUNT - i) * HOUR))) return direct();
  const data = result.bars.slice(-168).map(([openTime, , , , close]) => ({
    openTime, closeTime: openTime + HOUR - 1, close,
    hour: new Date(openTime).getUTCHours(), dayOfWeek: new Date(openTime).getUTCDay(),
  }));
  return { data, asOf: new Date(end - 1).toISOString(), source: 'Binance spot via AlphaFeed' };
}
