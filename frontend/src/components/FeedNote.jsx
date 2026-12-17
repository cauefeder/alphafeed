export const FEED_NAMES = {
  briefing: 'News and market activity',
  price: 'BTC / USDT', dvol: 'BTC DVOL', klines: 'Hourly BTC candles', histVol: 'Historical volatility',
  book: 'BTC options', poly: 'Polymarket catalogue', macro: 'Macro categories', alpha: 'PolyTraders scan',
  smart: 'HedgePoly consensus', quant: 'Quant research report',
};

const LABELS = {
  loading: 'Loading', current: 'Current', stale: 'Stale · last available', unavailable: 'Unavailable',
  observed: 'Retrieved · source time unavailable', partial: 'Partial coverage',
};

const dateLabel = time => `${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

export function FeedNote({ name, item, state }) {
  const time = item?.asOf ?? item?.readAt;
  const coverage = item?.data?.coverage;
  return <div className="feed-note">
    <span className="sr-only">{name}. </span>
    <span className={`feed-state ${state}`} role="status">{LABELS[state]}</span>
    {item?.source && <span>{item.source}</span>}
    {time && <span>{item.asOf ? item.timeLabel ?? 'As of' : 'Retrieved'}{' '}
      <time dateTime={new Date(time).toISOString()}>{dateLabel(time)}</time></span>}
    {coverage?.status === 'partial' && state !== 'partial' && <span>Partial coverage</span>}
    {Number.isInteger(coverage?.pagesFetched) && <span>
      {coverage.pagesFetched}/{coverage.pagesRequested} pages requested successfully
    </span>}
  </div>;
}
