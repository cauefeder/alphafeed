import { Panel } from '../components/primitives.jsx';
import { PolyTable } from '../components/PolyTable.jsx';

export function OverviewTab({ price, dvol, markets, notes }) {
  return <>
    <div className="overview-grid">
      <section className="metric-card">
        <h2>Bitcoin <span>BTC / USDT</span></h2>
        <strong>{price == null ? '—' : `${price.toLocaleString(undefined, { maximumFractionDigits: 0 })} USDT`}</strong>
        {notes.price}
      </section>
      <section className="metric-card">
        <h2>BTC DVOL <span>30-day implied volatility</span></h2>
        <strong>{dvol == null ? '—' : `${dvol.toFixed(1)}%`}</strong>
        {notes.dvol}
      </section>
    </div>
    <Panel title="Polymarket highlights" sub="Ranked by market attention">
      {notes.poly}
      {markets?.length > 0 && <PolyTable markets={markets} limit={3} compact />}
      {markets?.length === 0 && <p className="empty-copy">The source returned zero markets.</p>}
      <a className="text-link" href="?view=markets">Browse markets</a>
    </Panel>
  </>;
}
