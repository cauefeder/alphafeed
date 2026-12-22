import { optionTerm } from './options.mjs';
import { REPORT_FILES, resolveReport } from './snapshot.mjs';
import { marketFeeds, normalizeBtcTicker } from './briefing.mjs';
import { loadHourly } from './hourly.mjs';

const API_BASE = (import.meta.env.VITE_API_BASE || (window.location.hostname === 'localhost'
  ? 'http://localhost:8000' : 'https://alphafeed-api.onrender.com')).replace(/\/$/, '');
const BINANCE = 'https://api.binance.com/api/v3';
const DERIBIT = 'https://www.deribit.com/api/v2/public';
const iso = ms => Number.isFinite(ms) && ms > 0 && ms < 8.64e15 ? new Date(ms).toISOString() : null;

export async function tryFetch(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBtcPrice() {
  const ticker = await tryFetch(`${BINANCE}/ticker/24hr?symbol=BTCUSDT`, 5000);
  const quote = normalizeBtcTicker(ticker);
  if (quote) return quote;
  const trades = await tryFetch(`${BINANCE}/trades?symbol=BTCUSDT&limit=1`);
  const last = trades?.[0];
  return { data: Number(last?.price), asOf: iso(last?.time), source: 'Binance spot' };
}

async function fetchBriefing() {
  const data = await tryFetch('/api/briefing', 10_000);
  return { data, asOf: data?.generatedAt, source: 'AlphaFeed briefing', timeLabel: 'Checked' };
}

async function fetchKlines() {
  return loadHourly(() => tryFetch('/api/btc_hourly', 5500), directKlines);
}

async function directKlines() {
  const response = await tryFetch(`${BINANCE}/klines?symbol=BTCUSDT&interval=1h&limit=169`);
  if (!Array.isArray(response)) return null;
  const now = Date.now();
  const data = response.filter(row => Array.isArray(row) && row[6] < now)
    .map(([openTime, , , , close, , closeTime]) => ({
      openTime, closeTime, close: Number(close), hour: new Date(openTime).getUTCHours(),
      dayOfWeek: new Date(openTime).getUTCDay(),
    }));
  return { data, asOf: iso(data.at(-1)?.closeTime), source: 'Binance spot' };
}

async function fetchDvol() {
  const end = Date.now();
  const response = await tryFetch(`${DERIBIT}/get_volatility_index_data?currency=BTC&resolution=3600&start_timestamp=${end - 172_800_000}&end_timestamp=${end}`);
  const rows = response?.result?.data;
  if (!Array.isArray(rows)) return null;
  const data = rows.map(([timestamp, , , , close]) => ({
    timestamp, hour: new Date(timestamp).getUTCHours(), close,
  }));
  return { data, asOf: iso(data.at(-1)?.timestamp), source: 'Deribit' };
}

async function fetchHistVol() {
  const response = await tryFetch(`${DERIBIT}/get_historical_volatility?currency=BTC`);
  if (!Array.isArray(response?.result)) return null;
  const now = Date.now();
  const data = response.result.filter(row => Array.isArray(row) && Number.isFinite(row[0]) && row[0] <= now && Number.isFinite(row[1]))
    .map(([timestamp, vol]) => ({ timestamp, vol, date: iso(timestamp)?.slice(5, 16).replace('T', ' ') }))
    .sort((a, b) => a.timestamp - b.timestamp);
  return { data, asOf: iso(data.at(-1)?.timestamp), source: 'Deribit' };
}

async function fetchOptionsBook() {
  const response = await tryFetch(`${DERIBIT}/get_book_summary_by_currency?currency=BTC&kind=option`);
  return optionTerm(response?.result);
}

async function fetchPolymarket() {
  const backend = await tryFetch(`${API_BASE}/api/polymarket`, 6000);
  if (Array.isArray(backend?.markets)) {
    return { data: backend.markets, asOf: backend.fetchedAt, source: 'Polymarket Gamma via AlphaFeed', timeLabel: 'Snapshot' };
  }
  const direct = await tryFetch('https://gamma-api.polymarket.com/markets?closed=false&limit=50&order=volume24hr&ascending=false');
  if (!Array.isArray(direct)) return null;
  const data = direct.flatMap(market => {
    try {
      const raw = market.outcomePrices;
      const prices = Array.isArray(raw) ? raw : JSON.parse(raw);
      if (!Array.isArray(prices) || prices.length !== 2 || prices.some(p => p == null || p === '' || Number(p) < 0 || Number(p) > 1 || !Number.isFinite(Number(p)))) return [];
      const [yesPrice, noPrice] = prices.map(Number);
      let outcomes = market.outcomes;
      if (typeof outcomes === 'string') {
        try { outcomes = JSON.parse(outcomes); } catch { outcomes = null; }
      }
      const liquidity = Number(market.liquidity) || 0;
      const volume24hr = Number(market.volume24hr) || 0;
      const uncertainty = +(1 - Math.abs(yesPrice - 0.5) * 2).toFixed(2);
      const edgeScore = +(uncertainty * Math.min(1, liquidity / 200_000) * (volume24hr > 50_000 ? 1 : 0.5)).toFixed(3);
      const closes = Date.parse(market.endDate);
      return [{ question: market.question, slug: market.slug, yesPrice, noPrice, liquidity, volume24hr, uncertainty, edgeScore,
        outcomes: Array.isArray(outcomes) ? outcomes.slice(0, 2) : null,
        spread: market.spread == null ? null : Number(market.spread),
        resolvesIn: Number.isFinite(closes) ? Math.max(0, (closes - Date.now()) / 86_400_000) : null }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.edgeScore - a.edgeScore);
  return direct.length && !data.length ? null : { data, source: 'Polymarket Gamma' };
}

const REPORT_ENDPOINTS = { alpha: 'kelly-signals', smart: 'smart-money', macro: 'macro-report', quant: 'quant-report' };

export function feedRequests(requested = []) {
  let bundle;
  const reports = Object.keys(REPORT_FILES).map(key => [key, async showCached => {
    const snapshot = await (bundle ??= tryFetch('/report-snapshots/latest.json', 4500));
    const published = snapshot?.version === 1 ? snapshot.reports?.[key] : null;
    return resolveReport(key, published, () => tryFetch(`${API_BASE}/api/${REPORT_ENDPOINTS[key]}`, 35_000), showCached);
  }]);
  return { price: fetchBtcPrice, ...marketFeeds(requested, fetchBriefing, fetchDvol), klines: fetchKlines, histVol: fetchHistVol,
    book: fetchOptionsBook, poly: fetchPolymarket, ...Object.fromEntries(reports) };
}
