import { Panel } from '../components/primitives.jsx';
import { eligibleTrend, MARKET_VOLUME_FLOOR, rankMarketActivity } from '../briefing.mjs';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const dollars = value => `$${compact.format(value)}`;
const changeTone = value => value > 0 ? 'briefing-gain' : value < 0 ? 'briefing-loss' : undefined;
const signed = (value, unit, digits = 1) => `${value > 0 ? '+' : ''}${value.toFixed(digits)}${unit}`;
const utc = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: '2-digit',
  minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC', timeZoneName: 'short' });

function HeadlineList({ briefing }) {
  if (!briefing) return null;
  const available = briefing.newsSources.filter(feed => feed.available);
  const unavailable = briefing.newsSources.filter(feed => !feed.available);
  return <>
    {briefing.headlines.length ? <ul className="briefing-list">
      {briefing.headlines.map(item => <li key={item.url}>
        <div className="briefing-meta">
          <span>{item.topic}</span>
          <span>{item.source}</span>
          <time dateTime={item.publishedAt}>{utc.format(new Date(item.publishedAt))}</time>
        </div>
        <a className="briefing-link" href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
        <p className="briefing-why">{item.relevance}</p>
      </li>)}
    </ul> : <p className="empty-copy">{available.length ? 'No matching announcements in this window.' : 'The news sources are temporarily unavailable.'}</p>}
    {unavailable.length > 0 && available.length > 0 && <p className="empty-copy">Unavailable sources: {unavailable.map(feed => feed.name).join(', ')}.</p>}
  </>;
}

function MarketList({ rows }) {
  return <ul className="briefing-list">
    {rows.map(row => <li key={row.slug}>
      <a className="briefing-link" href={`https://polymarket.com/market/${encodeURIComponent(row.slug)}`} target="_blank" rel="noreferrer">
        {row.question}
      </a>
      <div className="briefing-meta">
        <span>{dollars(row.volume24h)} traded</span>
        {row.outcome && <span>
          {row.outcome}{Number.isFinite(row.price) && ` at ${(row.price * 100).toFixed(0)}¢`}
          {Number.isFinite(row.change24h) && <> · <strong className={changeTone(row.change24h)}>
            {signed(row.change24h * 100, ' pp')}
          </strong></>}
        </span>}
      </div>
    </li>)}
  </ul>;
}

function MarketActivity({ briefing }) {
  if (!briefing) return null;
  if (briefing.markets == null) return <p className="empty-copy">Polymarket data is temporarily unavailable.</p>;
  const { volume, movers } = rankMarketActivity(briefing.markets);
  return <>
    <section className="briefing-section">
      <h3 className="briefing-subtitle">Highest 24h volume</h3>
      {volume.length ? <MarketList rows={volume} /> : <p className="empty-copy">No reported volume in this sample.</p>}
    </section>
    <section className="briefing-section">
      <h3 className="briefing-subtitle">Biggest 24h price moves</h3>
      {movers.length ? <MarketList rows={movers} /> : <p className="empty-copy">No moves met the filter.</p>}
      <p className="briefing-why">Moves of at least 1 percentage point on markets with {dollars(MARKET_VOLUME_FLOOR)} or more traded.</p>
    </section>
  </>;
}

function SpotTrend({ data }) {
  if (!data) return <section className="metric-card">
    <h2>BTC Trend <span>4h spot</span></h2>
    <p className="empty-copy">Waiting for a fresh, completed 4h candle.</p>
  </section>;
  const direction = Math.sign(data.ema20 - data.ema50);
  const label = direction > 0 ? '>' : direction < 0 ? '<' : '=';
  return <section className="metric-card">
    <h2>BTC Trend <span>4h spot · {data.provider}</span></h2>
    <strong className={changeTone(direction) ?? 'trend-flat'}>EMA 20 {label} EMA 50</strong>
    <div className="briefing-stats">
      <span>EMA 20 <b>{data.ema20.toFixed(0)}</b></span>
      <span>EMA 50 <b>{data.ema50.toFixed(0)}</b></span>
    </div>
    <div className="feed-note">
      <span>4h close {data.close.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT</span>
      <time dateTime={new Date(data.barClose * 1000).toISOString()}>{utc.format(new Date(data.barClose * 1000))}</time>
    </div>
    {data.fundingRate != null && <div className="feed-note">
      <span>Deribit funding {signed(data.fundingRate * 100, '%', 4)}</span>
      <time dateTime={new Date(data.fundingAt * 1000).toISOString()}>{utc.format(new Date(data.fundingAt * 1000))}</time>
    </div>}
  </section>;
}

export function OverviewTab({ quote, dvol, briefing, notes, now }) {
  const price = quote?.data;
  return <>
    <div className="overview-grid">
      <section className="metric-card">
        <h2>Bitcoin <span>BTC / USDT</span></h2>
        <strong>{price == null ? '—' : `${price.toLocaleString(undefined, { maximumFractionDigits: 0 })} USDT`}</strong>
        <div className="briefing-stats">
          <span>24h change <b className={changeTone(quote?.change24hPct)}>{Number.isFinite(quote?.change24hPct) ? signed(quote.change24hPct, '%', 2) : '—'}</b></span>
          <span>24h volume <b>{Number.isFinite(quote?.quoteVolume24h) ? `${compact.format(quote.quoteVolume24h)} USDT` : '—'}</b></span>
        </div>
        {notes.price}
      </section>
      <section className="metric-card">
        <h2>BTC DVOL <span>30-day implied volatility</span></h2>
        <strong>{dvol == null ? '—' : `${dvol.toFixed(1)}%`}</strong>
        {notes.dvol}
      </section>
      <SpotTrend data={eligibleTrend(briefing?.marketContext, now)} />
    </div>
    {notes.briefing}
    <div className="briefing-grid">
      <Panel title="Market news" sub={briefing ? `Primary-source announcements from the last ${briefing.newsHours} hours, ranked by relevance and recency.` : undefined}>
        <HeadlineList briefing={briefing} />
      </Panel>
      <Panel title="Polymarket activity" sub={briefing ? `From the ${briefing.marketLimit} active markets ranked highest by 24h volume.` : undefined}>
        <MarketActivity briefing={briefing} />
        <a className="text-link" href="?view=markets">Browse markets</a>
      </Panel>
    </div>
  </>;
}
