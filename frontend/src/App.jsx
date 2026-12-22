import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { feedRequests } from './api.js';
import { acceptFeed, feedState } from './snapshot.mjs';
import { calcRealizedVol, calcWeekdayVol } from './math.js';
import { globalCss } from './styles.js';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { FeedNote, FEED_NAMES } from './components/FeedNote.jsx';
import { OverviewTab } from './tabs/Overview.jsx';
import { PolymarketTab } from './tabs/Polymarket.jsx';
import { MacroReportTab } from './tabs/MacroReport.jsx';
import { AlphaTab } from './tabs/Alpha.jsx';

const VolCurve = lazy(() => import('./tabs/VolCurve.jsx').then(module => ({ default: module.VolCurveTab })));
const TermStructure = lazy(() => import('./tabs/TermStructure.jsx').then(module => ({ default: module.TermStructureTab })));
const QuantReport = lazy(() => import('./tabs/QuantReport.jsx').then(module => ({ default: module.QuantReportTab })));

const PAGES = {
  overview: { label: 'Overview', feeds: ['price', 'dvol', 'briefing'] },
  markets: { label: 'Markets', feeds: ['poly', 'macro'] },
  volatility: { label: 'BTC Volatility', feeds: ['dvol', 'klines', 'histVol', 'book'] },
  research: { label: 'Research', feeds: ['alpha', 'smart', 'quant'] },
  status: { label: 'Data status', feeds: Object.keys(FEED_NAMES) },
};

function activePage() {
  const view = new URLSearchParams(window.location.search).get('view');
  return Object.hasOwn(PAGES, view) ? view : 'overview';
}

function pageUrl(name) {
  const url = new URL(window.location.href);
  if (name === 'overview') url.searchParams.delete('view');
  else url.searchParams.set('view', name);
  return url.pathname + url.search;
}

export default function AlphaFeed() {
  const [page, setPage] = useState(activePage);
  const [snapshot, setSnapshot] = useState({});
  const [now, setNow] = useState(Date.now);
  const cache = useRef({});
  const pending = useRef(new Set());
  const [loading, setLoading] = useState([]);

  const load = useCallback((keys, refresh = false) => {
    const requested = keys.filter(key => !pending.current.has(key) && (refresh || !cache.current[key]));
    if (!requested.length) return;
    const providers = feedRequests(requested);
    requested.forEach(key => pending.current.add(key));
    setLoading([...pending.current]);
    for (const key of requested) {
      function update(data, provisional = false) {
        const finished = Date.now();
        const previous = cache.current[key];
        if (!provisional || !previous?.asOf || Date.parse(data.asOf) >= Date.parse(previous.asOf)) {
          cache.current = { ...cache.current, [key]: acceptFeed(key, data, previous, finished) };
          setSnapshot(cache.current);
          setNow(finished);
        }
        if (!provisional) {
          pending.current.delete(key);
          setLoading([...pending.current]);
        }
      }
      Promise.resolve().then(() => providers[key](data => update(data, true)))
        .catch(() => null).then(data => update(data));
    }
  }, []);

  useEffect(() => { load(PAGES[page].feeds); }, [load, page]);
  useEffect(() => {
    if (page !== 'overview') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load(PAGES.overview.feeds, true);
    }, 300_000);
    return () => window.clearInterval(timer);
  }, [load, page]);
  useEffect(() => {
    const onHistory = () => setPage(activePage());
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    window.addEventListener('popstate', onHistory);
    return () => {
      window.removeEventListener('popstate', onHistory);
      window.clearInterval(clock);
    };
  }, []);

  function link(name) {
    return <a key={name} href={pageUrl(name)} aria-current={page === name ? 'page' : undefined}
      className={page === name ? 'nav-link selected' : 'nav-link'} onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (page !== name) {
          window.history.pushState(null, '', pageUrl(name));
          setPage(name);
        }
      }}>{PAGES[name].label}</a>;
  }

  const feeds = PAGES[page].feeds;
  const refreshing = feeds.some(key => loading.includes(key));
  const get = key => snapshot[key]?.data;
  const state = key => feedState(key, snapshot[key], now, !snapshot[key]);
  const note = key => <FeedNote key={key} name={FEED_NAMES[key]} item={snapshot[key]} state={state(key)} />;
  const dvol = get('dvol') ?? [];
  const klines = get('klines');
  const hourlyVol = page === 'volatility' ? (calcRealizedVol(klines) ?? []).map(hour => {
    const matches = state('dvol') === 'current' && state('klines') === 'current' ? dvol.filter(row => row.hour === hour.hour) : [];
    return { ...hour, realizedVol: hour.count ? hour.realizedVol : null,
      impliedVol: matches.length ? +(matches.reduce((sum, row) => sum + row.close, 0) / matches.length).toFixed(1) : null };
  }) : [];

  return <div className="app-shell">
    <style>{globalCss}</style>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="/" aria-label="AlphaFeed home">
          <img src="/logo.png" alt="" width="34" height="34" />
          <span>Alpha<span>Feed</span></span>
        </a>
        <div className="header-actions">
          {link('status')}
          <button className="btn-refresh" onClick={() => load(feeds, true)} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>
      <nav className="primary-nav" aria-label="Main navigation">
        {['overview', 'markets', 'volatility', 'research'].map(link)}
      </nav>
    </header>

    <main id="main-content" className="main-view" tabIndex={-1}>
      <h1>{PAGES[page].label}</h1>
      <ErrorBoundary key={page}>
        {page === 'overview' && <OverviewTab now={now} quote={snapshot.price} dvol={dvol.at(-1)?.close}
          briefing={get('briefing')} notes={{ price: note('price'), dvol: note('dvol'), briefing: note('briefing') }} />}
        {page === 'markets' && <>
          <PolymarketTab polyAnalysis={get('poly')} note={note('poly')} />
          {note('macro')}
          {get('macro') && <MacroReportTab macroReport={get('macro')} />}
        </>}
        {page === 'volatility' && <Suspense fallback={<p role="status">Loading charts…</p>}>
          <div className="feed-list">{feeds.map(note)}</div>
          {(dvol.length > 0 || hourlyVol.length > 0 || get('histVol')) && <VolCurve hourlyVol={hourlyVol}
            weekdayVol={calcWeekdayVol(klines) ?? []} histVol={get('histVol') ?? []}
            dvol={dvol} nowUTC={new Date(now).getUTCHours()} />}
          {get('book') && <TermStructure volSurface={get('book')} />}
        </Suspense>}
        {page === 'research' && <>
          <AlphaTab kellySignals={get('alpha')} smartMoney={get('smart')} notes={{ alpha: note('alpha'), smart: note('smart') }} />
          {note('quant')}
          {get('quant') && <Suspense fallback={<p role="status">Loading model research…</p>}>
            <QuantReport quantReport={get('quant')} />
          </Suspense>}
        </>}
        {page === 'status' && <div className="status-grid">{feeds.map(note)}</div>}
      </ErrorBoundary>
    </main>
  </div>;
}
