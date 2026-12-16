import { T } from "../tokens.js";
import { Badge } from "./primitives.jsx";
import { formatResolvesIn, resolvesColor } from "../math.js";

// ── Signal-strength dots (Unc. column) ───────────────────────────────────────

function SignalDots({ value }) {
  const filled = Math.round((value ?? 0) * 5);
  const col = value > 0.65 ? T.green : value > 0.38 ? T.amber : T.red;
  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: 3, justifyContent: "flex-end" }}
      title={`Uncertainty: ${Math.round((value ?? 0) * 100)}%`}
    >
      {[1, 2, 3, 4, 5].map(i => (
        <span key={i} style={{
          display: "inline-block", width: 5, height: 5, borderRadius: "50%",
          background: i <= filled ? col : "rgba(35,35,42,.7)",
          boxShadow: i <= filled ? `0 0 4px ${col}80` : "none",
          transition: "background .2s",
        }} />
      ))}
    </div>
  );
}

// ── Table cell helpers ────────────────────────────────────────────────────────

function TH({ children, right = false, title }) {
  return (
    <th scope="col" title={title} style={{
      padding: "10px 12px", fontSize: 9, fontWeight: 700,
      textTransform: "uppercase", letterSpacing: ".08em",
      color: T.dim, textAlign: right ? "right" : "left",
    }}>{children}</th>
  );
}

function TD({ children, right = false, mono = false, color, truncate = false }) {
  return (
    <td style={{
      padding: "10px 12px", textAlign: right ? "right" : "left",
      fontFamily: mono ? T.mono : undefined, color: color ?? T.sub,
    }}>
      {truncate
        ? <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{children}</span>
        : children}
    </td>
  );
}

// ── Main table ────────────────────────────────────────────────────────────────

export function PolyTable({ markets, limit = 8, compact = false }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Polymarket market table">
      <table style={{ width: "100%", minWidth: compact ? 505 : 780, fontSize: 12, tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: compact ? "34%" : "28%" }} />
          <col style={{ width: compact ? "17%" : "12%" }} />
          {!compact && <col style={{ width: "12%" }} />}
          {!compact && <col style={{ width: "7%" }} />}
          {!compact && <col style={{ width: "9%" }} />}
          <col style={{ width: "10%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: compact ? "14%" : "10%" }} />
        </colgroup>
        <thead>
          <tr style={{ borderBottom: `1px solid ${T.ln}` }}>
            <TH>Market</TH>
            <TH right>First outcome</TH>
            {!compact && <TH right>Second outcome</TH>}
            {!compact && <TH right>Spread</TH>}
            {!compact && <TH right title="Five dots represent a quoted price near 50¢">Uncertainty</TH>}
            <TH right>24h Vol</TH>
            <TH right>Liq.</TH>
            <TH right>Resolves</TH>
            <TH right>Attention</TH>
          </tr>
        </thead>
        <tbody>
          {markets.slice(0, limit).map((m, i) => (
            <tr key={m.slug || i} style={{ borderBottom: `1px solid rgba(28,28,36,.5)` }}>
              <TD color={T.sub}>{m.slug ? <a className="text-link" href={`https://polymarket.com/market/${encodeURIComponent(m.slug)}`} target="_blank" rel="noreferrer">{m.question}</a> : m.question}</TD>
              <TD right mono color={T.green}>
                <div>{typeof m.outcomes?.[0] === 'string' && m.outcomes[0]}</div>{Number.isFinite(m.yesPrice) ? `${(m.yesPrice * 100).toFixed(0)}¢` : '—'}
              </TD>
              {!compact && <TD right mono color={T.sub}>
                <div>{typeof m.outcomes?.[1] === 'string' && m.outcomes[1]}</div>{Number.isFinite(m.noPrice) ? `${(m.noPrice * 100).toFixed(0)}¢` : '—'}
              </TD>}
              {!compact && <TD right mono color={T.dim}>{Number.isFinite(m.spread) ? `${(m.spread * 100).toFixed(1)}¢` : '—'}</TD>}
              {!compact && (
                <td style={{ padding: "10px 12px", textAlign: "right" }}>
                  <SignalDots value={m.uncertainty} />
                </td>
              )}
              <TD right mono color={T.dim}>
                ${m.volume24hr >= 1e3 ? `${(m.volume24hr / 1e3).toFixed(0)}k` : m.volume24hr}
              </TD>
              <TD right mono color={T.dim}>
                ${m.liquidity >= 1e3 ? `${(m.liquidity / 1e3).toFixed(0)}k` : m.liquidity}
              </TD>
              <TD right mono color={resolvesColor(m.resolvesIn, T)}>
                {formatResolvesIn(m.resolvesIn)}
              </TD>
              <td style={{ padding: "10px 12px", textAlign: "right" }}>
                <Badge color={m.edgeScore > .5 ? "green" : m.edgeScore > .2 ? "amber" : "zinc"}>
                  {m.edgeScore.toFixed(compact ? 2 : 3)}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
