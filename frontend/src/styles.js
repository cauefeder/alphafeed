import { T } from "./tokens.js";

/**
 * Global CSS injected via <style> in App.jsx.
 * Class names used here are referenced directly in component inline styles
 * and className attributes — keep them in sync.
 */
export const globalCss = `
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; color-scheme: dark; background: ${T.bg}; }
  .app-shell { min-height: 100vh; color: ${T.text}; font-family: ${T.sans}; }
  .site-header { border-bottom: 1px solid ${T.ln}; background: ${T.s0}; }
  .header-inner, .primary-nav, .main-view { width: min(100%, 1140px); margin-inline: auto; padding-inline: clamp(12px, 3vw, 28px); }
  .header-inner, .header-actions, .brand { display: flex; align-items: center; gap: 10px; }
  .header-inner { justify-content: space-between; min-height: 64px; flex-wrap: wrap; padding-block: 8px; }
  .header-actions { flex-wrap: wrap; }
  .brand { text-decoration: none; color: ${T.text}; font-size: 18px; font-weight: 750; }
  .brand img { border-radius: 9px; }
  .brand span span { color: ${T.green}; }
  .primary-nav { display: flex; flex-wrap: wrap; gap: 3px 6px; }
  .nav-link { display: inline-flex; align-items: center; min-height: 38px; padding: 6px 10px; text-decoration: none; color: ${T.sub}; font-size: 13px; }
  .primary-nav .nav-link { border-bottom: 2px solid transparent; }
  .nav-link:hover, .nav-link.selected, .text-link { color: ${T.green}; }
  .primary-nav .nav-link.selected { border-bottom-color: ${T.green}; }
  .main-view { padding-block: 24px; min-width: 0; }
  .main-view h1 { margin: 0 0 16px; font-size: clamp(23px, 4vw, 31px); letter-spacing: -.035em; }
  .overview-grid, .research-grid, .status-grid, .metric-grid { display: grid; gap: 10px; margin-bottom: 12px; }
  .overview-grid, .research-grid, .status-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 275px), 1fr)); }
  .metric-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 132px), 1fr)); }
  .metric-card { border: 1px solid ${T.ln}; background: ${T.s1}; border-radius: 14px; padding: 16px; }
  .metric-card h2 { font-size: 15px; margin: 0; }
  .metric-card h2 span { color: ${T.sub}; font-size: 12px; margin-left: 4px; }
  .metric-card strong { display: block; color: ${T.green}; font: 650 clamp(22px, 4vw, 32px)/1.35 ${T.mono}; margin-block: 9px; }
  .briefing-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 12px; align-items: start; }
  .briefing-stats { display: flex; gap: 8px 18px; flex-wrap: wrap; margin: 8px 0; color: ${T.text}; font: 500 12px/1.5 ${T.mono}; }
  .briefing-list { list-style: none; margin: 0; padding: 0; }
  .briefing-list li { border-bottom: 1px solid ${T.ln}; padding: 10px 0; overflow-wrap: anywhere; }
  .briefing-list li:first-child { padding-top: 0; }
  .briefing-list li:last-child { border-bottom: 0; padding-bottom: 0; }
  .briefing-link { color: ${T.text}; font-size: 14px; font-weight: 650; line-height: 1.45; text-decoration: none; }
  .briefing-link:hover { color: ${T.green}; text-decoration: underline; }
  .briefing-meta { display: flex; gap: 3px 10px; flex-wrap: wrap; margin: 0 0 3px; color: ${T.sub}; font-size: 11px; line-height: 1.45; }
  .briefing-why { margin: 4px 0 0; color: ${T.sub}; font-size: 12px; line-height: 1.45; }
  .briefing-gain { color: ${T.green}; }
  .briefing-loss, .metric-card strong.briefing-loss { color: ${T.red}; }
  .metric-card strong.trend-flat { color: ${T.text}; }
  .briefing-subtitle { font-size: 13px; margin: 0 0 8px; }
  .briefing-section + .briefing-section { border-top: 1px solid ${T.ln2}; margin-top: 15px; padding-top: 12px; }
  @media (max-width: 740px) { .briefing-grid { grid-template-columns: minmax(0, 1fr); gap: 0; } }
  .feed-note { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 9px; min-width: 0; margin-block: 5px 10px; color: ${T.sub}; font-size: 12px; line-height: 1.55; }
  .feed-state { font-weight: 650; }
  .feed-state.current { color: ${T.green}; }
  .feed-state.stale, .feed-state.partial, .feed-state.unavailable { color: ${T.amber}; }
  .status-grid .feed-note { flex-direction: column; padding: 14px; margin: 0; background: ${T.s1}; border: 1px solid ${T.ln}; border-radius: 12px; }
  .status-grid .feed-note .sr-only { position: static; width: auto; height: auto; clip-path: none; font-weight: 700; color: ${T.text}; }
  .empty-copy { font-size: 13px; color: ${T.sub}; line-height: 1.55; }
  .text-link { text-underline-offset: 3px; }
  .card > .text-link { display: inline-block; margin-top: 10px; font-size: 13px; }
  .market-controls { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; }
  .market-controls label { display: grid; gap: 4px; font-size: 12px; color: ${T.sub}; }
  .market-controls input, .market-controls select { min-height: 38px; max-width: 100%; padding: 5px 8px; border: 1px solid ${T.ln2}; border-radius: 7px; color: ${T.text}; background: ${T.s2}; font: inherit; }
  .table-scroll { max-width: 100%; overflow-x: auto; }
  .simple-table { margin-top: 8px; width: 100%; min-width: 500px; font-size: 12px; }
  .simple-table th, .simple-table td { text-align: right; padding: 9px; border-bottom: 1px solid ${T.ln}; }
  .simple-table th:first-child, .simple-table td:first-child { text-align: left; }
  .section-title { font-size: 18px; }
  .sort-button { padding: 5px; color: inherit; border: 0; background: none; font: inherit; cursor: pointer; white-space: nowrap; }
  .observations { list-style: none; padding: 0; margin: 0; }
  .observations li { padding-block: 9px; border-top: 1px solid ${T.ln}; overflow-wrap: anywhere; font-size: 13px; }
  .observation-detail { display: flex; flex-wrap: wrap; gap: 9px; align-items: center; margin-top: 5px; color: ${T.sub}; font-size: 12px; }
  .sr-only, .skip-link:not(:focus) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .skip-link:focus { position: fixed; inset: 8px auto auto 8px; z-index: 3; background: ${T.s2}; color: ${T.text}; padding: 10px; }
  :focus-visible { outline: 2px solid ${T.green}; outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }

  @keyframes fadeUp  { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
  @keyframes glow    { 0%,100%{box-shadow:0 0 12px rgba(52,211,153,.22),0 0 32px rgba(52,211,153,.07)} 50%{box-shadow:0 0 22px rgba(52,211,153,.4),0 0 52px rgba(52,211,153,.13)} }
  @keyframes shimmer { from{background-position:-200% 0} to{background-position:200% 0} }
  @keyframes scan    { from{top:-2px} to{top:100%} }

  .fade-up { animation: fadeUp .38s cubic-bezier(.22,1,.36,1) both; }
  .d1{animation-delay:.04s}.d2{animation-delay:.08s}.d3{animation-delay:.12s}
  .d4{animation-delay:.16s}.d5{animation-delay:.20s}.d6{animation-delay:.24s}
  .glow-pulse { animation: glow 3.5s ease-in-out infinite; }

  /* ── Cards / Panels ── */
  .card {
    background: ${T.s1};
    border: 1px solid ${T.ln};
    border-radius: 18px;
    box-shadow: 0 2px 16px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.022);
    position: relative; overflow: hidden;
  }
  .card::before {
    content:''; position:absolute; left:0; width:100%; height:1px;
    background: linear-gradient(90deg,transparent 10%,rgba(52,211,153,.06) 50%,transparent 90%);
    animation: scan 14s linear infinite; z-index:1; pointer-events:none;
  }

  /* ── Metric / stat cards ── */
  .mcard {
    background: ${T.s2}; border: 1px solid ${T.ln};
    border-radius: 14px; padding: 16px 18px;
    flex: 1 1 130px; min-width: 120px;
    transition: border-color .18s, transform .18s;
  }
  .mcard:hover { border-color: rgba(52,211,153,.2); transform: translateY(-1px); }
  .mcard.warn  { border-color: rgba(241,113,113,.25); }
  .mcard.hero  {
    background: linear-gradient(140deg,rgba(52,211,153,.07),rgba(52,211,153,.02));
    border-color: rgba(52,211,153,.22);
    box-shadow: 0 0 40px rgba(52,211,153,.07);
    flex: 1 1 100%; min-width: unset; padding: 22px 24px; border-radius: 16px;
  }
  .shimmer-text {
    background: linear-gradient(90deg,${T.green} 0%,#86efac 45%,${T.green} 100%);
    background-size: 200% auto;
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    animation: shimmer 4s linear infinite;
  }

  /* ── Tab buttons ── */
  .tab-btn {
    padding: 9px 18px; border-radius: 10px; cursor: pointer;
    border: 1px solid transparent; background: transparent;
    color: ${T.sub}; font-size: 11px; font-weight: 700;
    font-family: ${T.sans}; letter-spacing: .04em;
    display: flex; align-items: center; gap: 6px;
    transition: all .15s; white-space: nowrap;
  }
  .tab-btn:hover { background: ${T.s2}; border-color: ${T.ln2}; color: ${T.text}; }
  .tab-btn.on {
    background: rgba(52,211,153,.07); border-color: rgba(52,211,153,.3);
    color: ${T.green}; box-shadow: 0 0 0 3px rgba(52,211,153,.06);
  }

  /* ── Inputs (bankroll tab) ── */
  input[type=number] {
    -webkit-appearance:none; -moz-appearance:textfield; appearance:textfield;
    background:transparent!important; border:none; outline:none;
    color:${T.text}; width:100%;
    font-family:${T.mono}; font-size:14px; font-weight:500; padding:10px 0;
  }
  input[type=number]::-webkit-inner-spin-button,
  input[type=number]::-webkit-outer-spin-button { -webkit-appearance:none; }
  .inp {
    display:flex; align-items:center; background:${T.s0};
    border:1px solid ${T.ln2}; border-radius:10px; padding:0 13px;
    transition: border-color .15s, box-shadow .15s;
  }
  .inp:focus-within { border-color:rgba(52,211,153,.35); box-shadow:0 0 0 3px rgba(52,211,153,.07); }

  /* ── Kelly fraction buttons ── */
  .kbtn {
    flex:1; padding:10px 6px; border-radius:10px;
    border:1px solid ${T.ln2}; background:${T.s2};
    color:${T.sub}; font-size:11px; font-weight:700;
    cursor:pointer; transition:all .15s; font-family:${T.sans}; line-height:1.25;
  }
  .kbtn:hover { border-color:rgba(52,211,153,.3); color:${T.green}; background:${T.s3}; }
  .kbtn.on {
    background:rgba(52,211,153,.08); border-color:rgba(52,211,153,.4);
    color:${T.green}; box-shadow:0 0 0 3px rgba(52,211,153,.06),inset 0 1px 0 rgba(52,211,153,.1);
  }

  /* ── Allocation bars ── */
  .bar-track { height:5px; background:${T.ln}; border-radius:3px; overflow:hidden; }
  .bar-fill   { height:5px; border-radius:3px; transition:width .45s cubic-bezier(.4,0,.2,1); }

  /* ── Live / Seed badges ── */
  .badge-live { background:rgba(52,211,153,.09); border:1px solid rgba(52,211,153,.22); color:#6ee7b7; }
  .badge-seed { background:rgba(30,30,38,.8);    border:1px solid rgba(42,42,52,.8);    color:${T.dim}; }

  /* ── Refresh button ── */
  .btn-refresh {
    background:${T.s2}; border:1px solid ${T.ln2}; color:${T.dim};
    border-radius:10px; padding:7px 18px; font-size:10px;
    font-family:${T.mono}; letter-spacing:.1em; text-transform:uppercase;
    cursor:pointer; transition:all .18s; box-shadow:0 1px 4px rgba(0,0,0,.4);
  }
  .btn-refresh:hover:not(:disabled) {
    border-color:rgba(52,211,153,.32); color:${T.green};
    box-shadow:0 0 0 3px rgba(52,211,153,.06),0 1px 4px rgba(0,0,0,.4);
  }
  .btn-refresh:disabled { opacity:.28; cursor:default; }

  /* ── Tables ── */
  table { border-collapse:collapse; }
  table thead tr  { background:rgba(255,255,255,.016); }
  table tbody tr  { transition:background .1s; }
  table tbody tr:hover { background:rgba(52,211,153,.028); }

  /* ── Section divider (bankroll) ── */
  .sdiv { display:flex; align-items:center; gap:12px; margin:20px 0 14px; }
  .sdiv-ln  { flex:1; height:1px; background:${T.ln}; }
  .sdiv-lbl { font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.1em; color:${T.dim}; white-space:nowrap; }

  /* ── Rule rows (bankroll) ── */
  .rule-row {
    display:flex; align-items:center; gap:14px; padding:11px 14px;
    border-radius:10px; background:rgba(255,255,255,.018); border:1px solid ${T.ln};
  }

  /* ── Day pills (bankroll) ── */
  .dpill { flex:1 1 62px; text-align:center; padding:12px 4px; border-radius:10px; border:1px solid ${T.ln}; background:transparent; }

  /* ── Scrollbar ── */
  ::-webkit-scrollbar       { width:3px; height:3px; }
  ::-webkit-scrollbar-track { background:transparent; }
  ::-webkit-scrollbar-thumb { background:rgba(50,50,60,.5); border-radius:99px; }
`;
