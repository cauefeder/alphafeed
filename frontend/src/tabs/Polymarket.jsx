import { useState } from 'react';
import { Panel } from '../components/primitives.jsx';
import { PolyTable } from '../components/PolyTable.jsx';

const SORTS = { edgeScore: 'Market attention', volume24hr: '24h volume', liquidity: 'Liquidity' };

export function PolymarketTab({ polyAnalysis, note }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('edgeScore');
  const markets = (polyAnalysis ?? []).filter(row => row.question.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0));
  return <Panel title="Active prediction markets" sub="Market attention combines liquidity, volume and how close prices are to 50¢.">
    {note}
    {polyAnalysis && <>
      <div className="market-controls">
        <label>Find a market <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by title" /></label>
        <label>Sort by <select value={sort} onChange={event => setSort(event.target.value)}>
          {Object.entries(SORTS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
      </div>
      <p className="empty-copy" role="status">{markets.length ? `${markets.length} of ${polyAnalysis.length} markets` :
        polyAnalysis.length ? 'No markets match this search.' : 'The source returned zero markets.'}</p>
      {markets.length > 0 && <PolyTable markets={markets} limit={markets.length} />}
    </>}
  </Panel>;
}
