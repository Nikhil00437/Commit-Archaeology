import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/* ---- colour / scale utilities ---- */
const PALETTE = ['#e2a552', '#63b3a4', '#d06a45', '#9cb86b', '#7fa3c9', '#bb8fb0', '#d9c08a', '#c98f6a'];
const MISC_C = '#8a7f6c';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

const fmtDate = (d) => new Date(d).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtShort = (d) => { const x = new Date(d); return x.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }); };

const AUTHOR_COLORS = {};
let colorIdx = 0;

function authorColor(name, topAuthors) {
  if (AUTHOR_COLORS[name]) return AUTHOR_COLORS[name];
  const idx = topAuthors.indexOf(name);
  const c = idx >= 0 ? PALETTE[idx % PALETTE.length] : MISC_C;
  AUTHOR_COLORS[name] = c;
  return c;
}

export default function ArchaeologyView({ commits, analysis, source, repoMeta, onSelect, hiddenAuthors, searchQuery, searchMatchSet, fetchCommitDetail, commitCache, token }) {
  const canvasRef = useRef(null);
  const [hovered, setHovered] = useState(null);
  const [selected, setSelected] = useState(null);
  const [selEra, setSelEra] = useState(0);
  const [dim, setDim] = useState({ w: 800, h: 400 });
  const resizeRef = useRef(null);
  const animRef = useRef(null);
  const hoverRef = useRef(null);

  const n = analysis.n;
  const dates = useMemo(() => commits.map((c) => new Date(c.date).getTime()), [commits]);
  const t0 = dates[0] || 0, t1 = dates[n - 1] || 1;
  const tSpan = Math.max(t1 - t0, 1);
  const toX = (i) => (i / Math.max(1, n - 1)) * (dim.w - 100) + 50;

  const topAuthors = analysis.topAuthors.slice(0, 8);
  const maxLane = Math.max(1, topAuthors.length + 1);
  const laneH = (dim.h - 100) / maxLane;
  const authorLane = useMemo(() => {
    const m = {};
    topAuthors.forEach((a, i) => { m[a] = i; });
    return commits.map((c) => (m[c.author] != null ? m[c.author] : topAuthors.length));
  }, [commits, topAuthors]);
  const toY = (lane) => 40 + lane * laneH + laneH / 2;

  const maxChurn = useMemo(() => Math.max(1, ...commits.map((c) => c.additions + c.deletions)), [commits]);
  const minR = 3, maxR = 18;
  const dotR = (ch) => minR + Math.sqrt(ch / maxChurn) * (maxR - minR);

  // draw
  const draw = useCallback(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    const W = dim.w, H = dim.h;
    ctx.clearRect(0, 0, W, H);

    // background
    ctx.fillStyle = '#070a12';
    ctx.fillRect(0, 0, W, H);

    // era bands
    const eraH = 18;
    analysis.eras.forEach((era, i) => {
      const x0 = toX(era.a), x1 = toX(era.b);
      const tint = `hsla(${i * 47}, 50%, ${60 - i * 3}%, ${i === selEra ? 0.18 : 0.07})`;
      ctx.fillStyle = tint;
      ctx.fillRect(x0, 22, x1 - x0, eraH);
      if (i === selEra) {
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x0, 22, x1 - x0, eraH);
      }
      // label
      ctx.fillStyle = i === selEra ? '#d9e4ee' : '#5a6a80';
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const lbl = era.arch;
      ctx.fillText(lbl, (x0 + x1) / 2, 36);
    });

    // grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let lane = 0; lane <= maxLane; lane++) {
      const y = 40 + lane * laneH;
      ctx.beginPath(); ctx.moveTo(50, y); ctx.lineTo(W - 50, y); ctx.stroke();
    }

    // lane labels
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    topAuthors.forEach((a, i) => {
      ctx.fillStyle = PALETTE[i % PALETTE.length];
      ctx.fillText(a, 44, toY(i) + 3);
    });
    if (analysis.authorCount > topAuthors.length) {
      ctx.fillStyle = MISC_C;
      ctx.fillText(`+${analysis.authorCount - topAuthors.length}`, 44, toY(topAuthors.length) + 3);
    }

    // dots
    for (let i = 0; i < n; i++) {
      const c = commits[i];
      const ch = c.additions + c.deletions;
      const x = toX(i);
      const y = toY(authorLane[i]);
      const r = dotR(ch);
      const col = authorColor(c.author, topAuthors);
      const hidden = hiddenAuthors && hiddenAuthors.has(c.author);
      const match = searchMatchSet && searchMatchSet.has(i);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = hidden ? '#1a2332' : col;
      ctx.globalAlpha = hidden ? 0.15 : clamp(0.35 + ch / maxChurn * 0.65, 0.35, 1);
      if (match) ctx.globalAlpha = 1;
      ctx.fill();
      ctx.globalAlpha = 1;
      // search match glow
      if (match) {
        ctx.shadowColor = '#5eead4';
        ctx.shadowBlur = 12;
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // selection / hover ring
      if (i === selected) {
        ctx.strokeStyle = '#a78bfa';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (i === hovered && !match) {
        ctx.strokeStyle = 'rgba(94,234,212,0.6)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // x-axis labels
    ctx.fillStyle = '#5a6a80';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const steps = Math.min(10, Math.floor(n / 5));
    for (let i = 0; i <= steps; i++) {
      const idx = Math.floor((i / steps) * (n - 1));
      ctx.fillText(fmtShort(commits[idx].date), toX(idx), H - 12);
    }

    // title
    ctx.fillStyle = '#3a4a60';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`· ${n.toLocaleString()} commits · ${analysis.authorCount} authors · ${analysis.eras.length} eras`, 54, 14);
  }, [dim, commits, analysis, topAuthors, n, maxLane, laneH, authorLane, maxChurn, selected, hovered, selEra, dates, t0, tSpan, hiddenAuthors, searchMatchSet]);

  // resize observer
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      const dpr = window.devicePixelRatio || 1;
      cvs.width = width * dpr; cvs.height = height * dpr;
      cvs.style.width = width + 'px'; cvs.style.height = height + 'px';
      setDim({ w: width, h: height });
    });
    ro.observe(cvs.parentElement);
    return () => ro.disconnect();
  }, []);

  // redraw on state change
  useEffect(() => { draw(); }, [draw]);

  // hit detection
  const findCommit = useCallback((mx, my) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const px = mx - rect.left, py = my - rect.top;
    let best = null, bestDist = 30;
    for (let i = 0; i < n; i++) {
      const dx = px - toX(i), dy = py - toY(authorLane[i]);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestDist && d < dotR(commits[i].additions + commits[i].deletions) + 6) {
        bestDist = d; best = i;
      }
    }
    return best;
  }, [n, authorLane, dim]);

  const handleMove = useCallback((e) => {
    const id = findCommit(e.clientX, e.clientY);
    setHovered(id);
    const tip = document.getElementById('arch-tip');
    if (tip && id != null) {
      const c = commits[id];
      const ch = c.additions + c.deletions;
      const chWord = ch > 500 ? 'massive' : ch > 100 ? 'large' : ch > 30 ? 'moderate' : 'small';
      const shaLink = repoMeta ? `<a href="https://github.com/${repoMeta.owner}/${repoMeta.name}/commit/${c.oid}" target="_blank" style="color:#a78bfa;text-decoration:underline">${c.oid.slice(0,7)}</a>` : c.oid.slice(0, 7);
      tip.innerHTML = `<b>${c.message}</b><span>${c.author} · ${fmtDate(c.date)}</span><span>+${c.additions.toLocaleString()} −${c.deletions.toLocaleString()} · ${c.files} files · ${chWord} diff · ${shaLink}</span>`;
      tip.style.display = 'block';
      const tx = Math.min(e.clientX + 14, window.innerWidth - 310);
      const ty = Math.min(e.clientY + 14, window.innerHeight - 120);
      tip.style.transform = `translate(${tx}px, ${ty}px)`;
    } else if (tip) { tip.style.display = 'none'; }
  }, [findCommit, commits, repoMeta]);

  const handleLeave = useCallback(() => { setHovered(null); const tip = document.getElementById('arch-tip'); if (tip) tip.style.display = 'none'; }, []);

  const handleClick = useCallback((e) => {
    const id = findCommit(e.clientX, e.clientY);
    if (id != null) {
      setSelected(id); onSelect && onSelect(id);
      if (repoMeta && commits[id]) fetchCommitDetail(commits[id].oid);
    } else { setSelected(null); }
  }, [findCommit, onSelect, repoMeta, commits, fetchCommitDetail]);

  const selEraData = analysis.eras[selEra];
  const selCommit = selected != null ? commits[selected] : null;

  const eraNarratives = [
    'Genesis — the foundational layer. Small team, high energy, the scaffold goes down.',
    'Feature wave — rapid deposition of new capabilities. The surface rises fast here.',
    'Steady state — maintenance and incremental improvement. Slow, consistent sedimentation.',
    'Dead zone — a quiet layer. Few commits, long gaps. The site was nearly abandoned.',
    'Great refactor — demolition and reconstruction. Coarse sediment, big diffs, high churn.',
    'Twilight — the final layer. Activity winds down before a gap or archival.',
  ];
  const eraStory = (era) => {
    const words = [];
    words.push(`${era.count.toLocaleString()} commits over ${era.weeks < 1 ? 'under a week' : era.weeks.toFixed(1) + ' weeks'} at ${era.cadence.toFixed(1)}/wk.`);
    words.push(`${era.topAuthor} made the most impact.`);
    if (era.medChurn > 100) words.push(`Coarse sediment — median churn ${era.medChurn} lines.`);
    else words.push(`Fine sediment — median churn ${era.medChurn} lines.`);
    return words.join(' ');
  };

  return (
    <div className="arch-root">
      <style>{`
        .arch-root { position: absolute; inset: 0; top: 72px; display: flex; background: #070a12; overflow: hidden; }
        .arch-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
        .arch-canvas-wrap { flex: 1; position: relative; margin: 4px 8px 0 8px; border-radius: 12px; overflow: hidden; border: 1px solid rgba(94,234,212,0.12); background: #070a12; }
        .arch-canvas-wrap canvas { display: block; width: 100%; height: 100%; cursor: crosshair; }
        .arch-side { width: 276px; flex: 0 0 auto; padding: 12px 12px 12px 0; overflow-y: auto; }
        .arch-panel { background: rgba(10,15,24,.84); border: 1px solid rgba(94,234,212,.16); border-radius: 14px; backdrop-filter: blur(16px); padding: 14px 16px; margin-bottom: 10px; }
        .arch-side .sec { font-size: 9px; letter-spacing: .22em; color: #7f8ea6; text-transform: uppercase; margin: 0 0 8px; display: flex; justify-content: space-between; }
        .arch-side .src { color: #a78bfa; letter-spacing: .08em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px; }
        .arch-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
        .arch-stat b { display: block; font: 700 14px 'Space Grotesk',sans-serif; color: #5eead4; }
        .arch-stat span { font-size: 8px; color: #7f8ea6; letter-spacing: .12em; text-transform: uppercase; }
        .arch-era-nav { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0 4px; }
        .arch-era-btn { font: 9px 'JetBrains Mono',monospace; padding: 4px 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,.1); background: transparent; color: #7f8ea6; cursor: pointer; transition: all .15s; }
        .arch-era-btn.on { border-color: #5eead4; color: #5eead4; background: rgba(94,234,212,.1); }
        .arch-era-btn:hover:not(.on) { color: #d9e4ee; }
        .arch-notes { font-size: 11px; color: #aab4c0; line-height: 1.6; margin-top: 6px; }
        .arch-notes strong { color: #d9e4ee; }
        .arch-commit { margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.06); }
        .arch-commit .msg { font-size: 12px; color: #d9e4ee; line-height: 1.4; }
        .arch-commit .meta { font-size: 9.5px; color: #7f8ea6; margin-top: 4px; display: flex; gap: 10px; flex-wrap: wrap; }
        .arch-commit .meta .add { color: #34d399; } .arch-commit .meta .del { color: #fb7185; }
        #arch-tip { position: fixed; left: 0; top: 0; z-index: 40; width: 280px; pointer-events: none; padding: 10px 12px; font-size: 10.5px; background: rgba(10,15,24,.92); border: 1px solid rgba(94,234,212,.16); border-radius: 14px; backdrop-filter: blur(16px); display: none; }
        #arch-tip b { display: block; color: #d9e4ee; line-height: 1.4; margin-bottom: 4px; }
        #arch-tip span { display: block; font-size: 9.5px; color: #7f8ea6; margin-top: 2px; }
      `}</style>

      <div className="arch-main">
        <div className="arch-canvas-wrap" onMouseMove={handleMove} onMouseLeave={handleLeave} onClick={handleClick}>
          <canvas ref={canvasRef} />
        </div>
      </div>

      <div className="arch-side">
        <div className="arch-panel">
          <div className="sec">
            <span>SURVEY</span>
            <span className="src">{source === 'github' && repoMeta ? `${repoMeta.owner}/${repoMeta.name}` : 'synthetic repo'}</span>
          </div>
          <div className="arch-stats">
            <div className="arch-stat"><b>{n.toLocaleString()}</b><span>commits</span></div>
            <div className="arch-stat"><b>{analysis.authorCount}</b><span>authors</span></div>
            <div className="arch-stat"><b>{(analysis.spanDays / 365).toFixed(1)}y</b><span>span</span></div>
            <div className="arch-stat"><b>{analysis.busFactor}</b><span>bus factor</span></div>
            <div className="arch-stat"><b>+{analysis.totalAdd >= 1e6 ? (analysis.totalAdd / 1e6).toFixed(1) + 'M' : analysis.totalAdd >= 1e3 ? (analysis.totalAdd / 1e3).toFixed(1) + 'k' : analysis.totalAdd}</b><span>additions</span></div>
            <div className="arch-stat"><b>−{analysis.totalDel >= 1e6 ? (analysis.totalDel / 1e6).toFixed(1) + 'M' : analysis.totalDel >= 1e3 ? (analysis.totalDel / 1e3).toFixed(1) + 'k' : analysis.totalDel}</b><span>deletions</span></div>
          </div>
        </div>

        <div className="arch-panel">
          <div className="sec"><span>STRATA · click an era</span></div>
          <div className="arch-era-nav">
            {analysis.eras.map((era, i) => (
              <button key={i} className={'arch-era-btn' + (i === selEra ? ' on' : '')} onClick={() => setSelEra(i)}>
                {era.arch}
              </button>
            ))}
          </div>
          {selEraData && (
            <div className="arch-notes">
              <strong>{selEraData.arch}</strong><br />
              <span style={{ fontSize: 9.5, color: '#5a6a80' }}>
                {fmtDate(selEraData.t0)} → {fmtDate(selEraData.t1)}
              </span>
              <p style={{ marginTop: 6 }}>{eraStory(selEraData)}</p>
              <p style={{ marginTop: 4, opacity: 0.8 }}>{(eraNarratives[selEraData.k] || eraNarratives[4])}</p>
            </div>
          )}
        </div>

        {selCommit && (
          <div className="arch-panel">
            <div className="sec"><span>SPECIMEN · #{String(selected).padStart(4, '0')}</span></div>
            <div className="arch-commit">
              <div className="msg">{selCommit.message}</div>
              <div className="meta">
                <span>{selCommit.author} · {fmtDate(selCommit.date)}</span>
                {repoMeta ? (
                  <a href={`https://github.com/${repoMeta.owner}/${repoMeta.name}/commit/${selCommit.oid}`} target="_blank" rel="noreferrer" style={{ color: '#a78bfa', textDecoration: 'underline', fontFamily: '"JetBrains Mono",monospace' }}>{selCommit.oid.slice(0, 7)}</a>
                ) : (
                  <span style={{ fontFamily: '"JetBrains Mono",monospace' }}>{selCommit.oid.slice(0, 7)}</span>
                )}
              </div>
              <div className="meta" style={{ marginTop: 2 }}>
                <span><span className="add">+{selCommit.additions.toLocaleString()}</span> <span className="del">−{selCommit.deletions.toLocaleString()}</span></span>
                <span>{selCommit.files} files</span>
              </div>
              {repoMeta ? (
                <a style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 10, fontSize: 10, color: '#a78bfa', textDecoration: 'none', border: '1px solid rgba(167,139,250,.35)', padding: '6px 10px', borderRadius: 7, letterSpacing: '.08em', transition: 'background .15s' }} href={`https://github.com/${repoMeta.owner}/${repoMeta.name}/commit/${selCommit.oid}`} target="_blank" rel="noreferrer" onMouseOver={e => e.currentTarget.style.background = 'rgba(167,139,250,.12)'} onMouseOut={e => e.currentTarget.style.background = 'transparent'}>view full commit on github ↗</a>
              ) : (
                <span style={{ display: 'block', marginTop: 10, fontSize: 9.5, color: '#5a6a80' }}>synthetic commit — fetch a real repo to enable GitHub links</span>
              )}
            </div>
            {/* fetched file diffs */}
            {commitCache && commitCache.current && commitCache.current.has(selCommit.oid) && (() => {
              const detail = commitCache.current.get(selCommit.oid);
              if (!detail || !detail.files) return null;
              return (
                <div style={{ marginTop: 8, borderTop: '1px solid rgba(255,255,255,.06)', paddingTop: 8, maxHeight: 160, overflowY: 'auto' }}>
                  {detail.files.slice(0, 15).map((f, fi) => (
                    <div key={fi} style={{ fontSize: 9.5, padding: '3px 0', borderBottom: '1px solid rgba(255,255,255,.03)', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ color: '#aab4c0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.path}</span>
                      <span style={{ flex: 'none', color: '#34d399' }}>+{f.add}</span>
                      <span style={{ flex: 'none', color: '#fb7185' }}>−{f.del}</span>
                    </div>
                  ))}
                  {detail.files.length > 15 && <div style={{ fontSize: 9, color: '#5a6a80', padding: '2px 0' }}>+{detail.files.length - 15} more files</div>}
                </div>
              );
            })()}
          </div>
        )}

        <div style={{ fontSize: 9, color: '#5a6a80', padding: '4px 8px', letterSpacing: '.08em' }}>
          HOVER commits · CLICK to inspect · strata detected by gap analysis
        </div>
      </div>

      <div id="arch-tip" />
    </div>
  );
}
