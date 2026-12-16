import { Panel, Badge } from '../components/primitives.jsx';

function Observations({ rows, empty }) {
  if (!rows) return null;
  if (!rows.length) return <p className="empty-copy">{empty}</p>;
  return <ul className="observations">
    {rows.slice(0, 12).map(({ title, side, count, price, url }, i) => <li key={`${title}-${side}-${i}`}>
      <div>{url ? <a className="text-link" href={url} target="_blank" rel="noreferrer">{title}</a> : title}</div>
      <div className="observation-detail">
        {side && <Badge>{side}</Badge>}
        {count != null && <span>{count} tracked wallets</span>}
        {Number.isFinite(price) && <span>Quoted price {(price * 100).toFixed(0)}¢</span>}
      </div>
    </li>)}
  </ul>;
}

export function AlphaTab({ kellySignals, smartMoney, notes }) {
  return <div className="research-grid">
    <Panel title="PolyTraders wallet scan" sub="Markets flagged by the tracked-wallet methodology.">
      {notes.alpha}
      {kellySignals && <p className="empty-copy">{kellySignals.tradersChecked ?? 'Unknown'} wallets · {kellySignals.positionsScanned ?? 'unknown'} positions scanned</p>}
      <Observations rows={kellySignals?.opportunities.map(row => ({ title: row.title, side: row.outcome,
        count: row.nSmartTraders, price: row.curPrice, url: row.url }))} empty="The published scan flagged zero markets." />
    </Panel>
    <Panel title="HedgePoly wallet consensus" sub="Shared positions observed among tracked wallets.">
      {notes.smart}
      <Observations rows={smartMoney?.signals.map(row => ({ title: row.question, side: row.side,
        count: row.traderCount, url: row.url }))} empty="The published scan found zero consensus signals." />
    </Panel>
  </div>;
}
