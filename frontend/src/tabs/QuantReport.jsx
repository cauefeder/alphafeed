import { useState } from "react";
import { T } from "../tokens.js";
import { Panel, Badge, Stat } from "../components/primitives.jsx";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ScatterChart, Scatter, Cell,
} from "recharts";

// ── Helpers ───────────────────────────────────────────────────────────────────

function tierColor(tier) {
  if (tier === "A") return T.green;
  if (tier === "B") return T.amber;
  return T.dim;
}

const CAT_EMOJIS = {
  macro: "📊", politics: "🏛️", geopolitics: "🌍", crypto: "🔷",
  stocks: "📈", ai_tech: "🤖", sports: "⚽", other: "◈",
};

function SummaryStrip({ report }) {
  const s = report.summary ?? {};
  const contrary = (report.opportunities ?? []).filter(o => o.contraryFlag).length;
  return (
    <div className="metric-grid">
      <Stat label="Week of"           value={report.weekOf ?? "—"}                />
      <Stat label="Markets scored"    value={s.totalScored ?? 0}                  />
      <Stat label="Tier A classifications"    value={s.tierA ?? 0}           accent        />
      <Stat label="Crowd disagreements"  value={contrary}                             />
      <Stat label="Archived test AUC"         value={report.modelAuc?.toFixed(3) ?? "—"}  />
    </div>
  );
}

function SignalScatter({ opportunities }) {
  if (!opportunities?.length) return null;
  const dots = opportunities.map(o => ({
    x: o.curPrice ?? 0,
    y: o.quantScore ?? 0,
    convergent: o.convergentScore ?? 0,
    contrary: o.contraryFlag ?? false,
    tier: o.signalTier,
    title: o.title,
  }));
  return (
    <Panel title="Model score vs quoted price"
           sub="Each marker is a scored market. Red marks a disagreement with tracked wallets."
           delay="d2">
      <ResponsiveContainer width="100%" height={260}>
        <ScatterChart margin={{ top: 8, right: 24, bottom: 20, left: 0 }}>
          <CartesianGrid stroke={T.ln} strokeDasharray="3 3" />
          <XAxis dataKey="x" type="number" domain={[0, 1]} tickCount={6}
                 tickFormatter={v => `${(v * 100).toFixed(0)}%`}
                 label={{ value: "Quoted price", position: "insideBottom", offset: -10, fontSize: 10, fill: T.dim }} />
          <YAxis dataKey="y" type="number" domain={[0, 1]} tickCount={6}
                 tickFormatter={v => v.toFixed(2)}
                 label={{ value: "Signal", angle: -90, position: "insideLeft", fontSize: 10, fill: T.dim }} />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0]?.payload;
              return (
                <div style={{ background: "#06060aF7", border: `1px solid ${T.ln}`, borderRadius: 10, padding: "8px 12px" }}>
                  <div style={{ fontSize: 10, color: T.sub, marginBottom: 4 }}>{d?.title?.slice(0, 55)}</div>
                  <div style={{ fontSize: 11, fontFamily: T.mono, color: tierColor(d?.tier) }}>
                    Tier {d?.tier} · signal {d?.y?.toFixed(3)} · crowd {(d?.x * 100)?.toFixed(0)}%
                  </div>
                  <div style={{ fontSize: 10, color: T.dim, marginTop: 3 }}>
                    convergent {d?.convergent?.toFixed(4)}
                    {d?.contrary && " · ⚡ contrarian"}
                  </div>
                </div>
              );
            }}
          />
          <Scatter data={dots} fill={T.amber}>
            {dots.map((d, i) => (
              <Cell key={i}
                fill={d.contrary ? (T.red ?? T.dim) : tierColor(d.tier)}
                fillOpacity={d.contrary ? 1.0 : 0.8}
              />
            ))}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </Panel>
  );
}

// ── Section 4: Category bar chart ─────────────────────────────────────────────

function CategoryComparison({ categoryReport }) {
  const cats = Object.entries(categoryReport ?? {});
  if (!cats.length) return null;
  const data = cats
    .sort((a, b) => b[1].avgQuantScore - a[1].avgQuantScore)
    .map(([cat, d]) => ({
      name: `${CAT_EMOJIS[cat] ?? "◈"} ${cat}`,
      "Model Signal": +d.avgQuantScore.toFixed(3),
      "Tier A": d.tierACount,
    }));
  return (
    <Panel title="Model score by category" sub="Average experimental model score across scored markets" delay="d3">
      <ResponsiveContainer width="100%" height={Math.max(160, data.length * 36)}>
        <BarChart data={data} layout="vertical" margin={{ left: 80, right: 16 }}>
          <CartesianGrid stroke={T.ln} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" domain={[0, 1]}
                 tick={{ fontSize: 10, fill: T.dim }} />
          <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: T.sub }} width={80} />
          <Tooltip formatter={(v, name) => [v, name]}
                   contentStyle={{ background: "#06060a", border: `1px solid ${T.ln}`, borderRadius: 10, fontSize: 10 }} />
          <Bar dataKey="Model Signal" fill={T.green} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </Panel>
  );
}

const COLS = [
  { label: "Tier",       key: null },
  { label: "Market",     key: null },
  { label: "Signal",     key: "quantScore" },
  { label: "Convergent", key: "convergentScore" },
  { label: "Crowd",      key: "curPrice" },
  { label: "Resolves",   key: "days_left" },
  { label: "Info Ratio", key: "infoRatio" },
];

function OpportunitiesTable({ opportunities }) {
  const [sortKey, setSortKey] = useState("quantScore");
  const [sortAsc, setSortAsc] = useState(false);

  const sorted = [...(opportunities ?? [])].sort((a, b) => {
    const av = a[sortKey] ?? 0, bv = b[sortKey] ?? 0;
    return sortAsc ? av - bv : bv - av;
  });

  const handleHeaderClick = (key) => {
    if (!key) return;
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(false); }
  };

  return (
    <Panel title="Scored markets"
           sub={`${Math.min(sorted.length, 20)} shown · select a column to sort`}
           delay="d5">
      {sorted.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Scored markets table">
          <table style={{ width: "100%", fontSize: 11, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${T.ln}`, color: T.dim }}>
                {COLS.map((col, i) => (
                  <th key={col.label} scope="col"
                    style={{ padding: "8px 10px", textAlign: i <= 1 ? "left" : "right" }}
                    aria-sort={sortKey === col.key ? (sortAsc ? "ascending" : "descending") : undefined}>
                    {col.key ? <button className="sort-button" type="button" onClick={() => handleHeaderClick(col.key)}>
                      {col.label}{sortKey === col.key && (sortAsc ? " ▲" : " ▼")}
                    </button> : col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.slice(0, 20).map((opp, i) => (
                <tr key={i} style={{
                  borderBottom: `1px solid rgba(28,28,36,.5)`,
                  background: opp.contraryFlag ? `${(T.red ?? T.dim)}08` : "transparent",
                }}>
                  <td style={{ padding: "9px 10px" }}>
                    <Badge color={opp.signalTier === "A" ? "green" : opp.signalTier === "B" ? "amber" : "zinc"}>
                      {opp.signalTier}
                    </Badge>
                  </td>
                  <td style={{ padding: "9px 10px", maxWidth: 220, color: T.sub }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      {opp.contraryFlag && (
                        <span title="Contrarian play" style={{ fontSize: 10, color: T.red ?? T.dim, flexShrink: 0 }}>⚡</span>
                      )}
                      {opp.url
                        ? <a href={opp.url} target="_blank" rel="noreferrer"
                             style={{ color: "inherit", textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>
                            {opp.title?.slice(0, 48)}
                          </a>
                        : <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>{opp.title?.slice(0, 48)}</span>
                      }
                    </div>
                  </td>
                  <td style={{ padding: "9px 10px", textAlign: "right", fontFamily: T.mono, color: tierColor(opp.signalTier) }}>
                    {opp.quantScore?.toFixed(3) ?? "—"}
                  </td>
                  <td style={{ padding: "9px 10px", textAlign: "right", fontFamily: T.mono, color: T.green }}>
                    {opp.convergentScore != null ? opp.convergentScore.toFixed(4) : "—"}
                  </td>
                  <td style={{ padding: "9px 10px", textAlign: "right", fontFamily: T.mono, color: T.sub }}>
                    {opp.curPrice != null ? `${(opp.curPrice * 100).toFixed(0)}%` : "—"}
                  </td>
                  <td style={{ padding: "9px 10px", textAlign: "right", fontFamily: T.mono,
                    color: opp.days_left > 180 ? T.dim : opp.days_left > 30 ? T.sub : T.amber }}>
                    {opp.days_left != null ? `${Math.round(opp.days_left)}d` : "—"}
                  </td>
                  <td style={{ padding: "9px 10px", textAlign: "right", fontFamily: T.mono, color: T.dim }}>
                    {opp.infoRatio?.toFixed(3) ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ padding: "32px 0", textAlign: "center", fontSize: 11, color: T.dim }}>
          The published report scored zero markets.
        </div>
      )}
    </Panel>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

export function QuantReportTab({ quantReport }) {
  return (
    <div>
      <h2 className="section-title">Model experiment</h2>
      <p className="empty-copy">The classifier ranks markets for possible crowd mispricing. Archived test AUC measures how well it ranked resolved cases. The score has no validated win-probability or return interpretation here.
        {quantReport.modelVersion && ` Model trained ${quantReport.modelVersion}.`}</p>
      {quantReport.summary.skippedMissingEnrichment > 0 && <p className="empty-copy">
        {quantReport.summary.skippedMissingEnrichment} candidates excluded because market data was missing.
      </p>}
      <SummaryStrip report={quantReport} />
      <SignalScatter opportunities={quantReport?.opportunities} />
      <CategoryComparison categoryReport={quantReport?.categoryReport} />
      <OpportunitiesTable opportunities={quantReport?.opportunities} />

    </div>
  );
}
