import { useState } from 'react';
import { Panel } from '../components/primitives.jsx';

const cents = value => Number.isFinite(value) ? `${Math.round(value * 100)}¢` : '—';
const dollar = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact' });
const dollars = value => Number.isFinite(value) ? dollar.format(value) : '—';

export function MacroReportTab({ macroReport }) {
  const categories = Object.entries(macroReport.categories);
  const [key, setKey] = useState('');
  const current = categories.find(([name]) => name === key) ?? categories[0];
  const markets = current?.[1].markets ?? [];
  return <Panel title="Markets by category"
    sub={macroReport.totalMarkets != null ? `${macroReport.totalMarkets} markets classified in the published snapshot.` : undefined}>
    {current && <div className="market-controls">
      <label>Category <select value={current[0]} onChange={event => setKey(event.target.value)}>
        {categories.map(([name, category]) => <option key={name} value={name}>{category.name || name}</option>)}
      </select></label>
    </div>}
    {markets.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Categorized market table">
      <table className="simple-table">
        <thead><tr>{['Market', 'First outcome', '24h volume', 'Liquidity', 'Days left'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{markets.map((market, i) => <tr key={market.slug || i}>
          <td>{market.slug ? <a className="text-link" href={`https://polymarket.com/market/${encodeURIComponent(market.slug)}`} target="_blank" rel="noreferrer">{market.question}</a> : market.question}</td>
          <td>{typeof market.firstOutcome === 'string' && <div>{market.firstOutcome}</div>}{cents(market.yes_price)}</td>
          <td>{dollars(market.volume_24h)}</td><td>{dollars(market.missingEnrichment?.includes('liquidity') ? null : market.liquidity)}</td>
          <td>{Number.isFinite(market.days_left) ? market.days_left.toFixed(1) : '—'}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="empty-copy">The published snapshot has no markets in this category.</p>}
  </Panel>;
}
