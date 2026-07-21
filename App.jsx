import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AreaChart, Area, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import ArchaeologyView from './ArchaeologyView.jsx';

const TopographyScene = React.lazy(() => import('./TopographyScene.jsx'));

/* ============================================================================
   GIT TOPOGRAPHY — repository history rendered as geological 3D terrain
   - GitHub GraphQL v4 (paginated, 100/page) or synthetic demo strata
   - elevation = log10(lines changed), footprint = files touched
   - 10k commits = 10k instances in ONE InstancedMesh (dynamic draw usage)
   - d3-style scales/ramps inlined to keep the file single-source
   ========================================================================== */

/* ---------------- d3-style utilities (inlined) ---------------- */
const hex2rgb = (h) => { const x = parseInt(h.slice(1), 16); return [(x >> 16 & 255) / 255, (x >> 8 & 255) / 255, (x & 255) / 255]; };
const ramp = (stops) => {
  const rgb = stops.map(hex2rgb);
  return (t) => {
    t = Math.max(0, Math.min(1, t));
    const x = t * (rgb.length - 1);
    const i = Math.min(rgb.length - 2, Math.floor(x));
    const f = x - i;
    const a = rgb[i], b = rgb[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };
};
const VIRIDIS = ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'];
const NET_STOPS = ['#ef4444', '#fca5a5', '#94a3b8', '#86efac', '#22c55e'];
const MAGMA = ['#000004', '#180f3d', '#440f76', '#721f81', '#9e2f7f', '#cd4071', '#f1605d', '#fd9668', '#feca8d', '#fcffa4'];
const viridisRamp = ramp(VIRIDIS);
const magmaRamp = ramp(MAGMA);
const netRamp = ramp(NET_STOPS);
function hslToRgb(h, s, l) {
  const f = (n) => { const k = (n + h * 12) % 12; const a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
const rgbCss = (c) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
const authorCss = (i) => rgbCss(hslToRgb(((i * 47) % 360) / 360, 0.65, 0.6));
const hash01 = (i) => {
  let x = (i + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fmtDate = (d) => new Date(d).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
const compact = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : '' + v);

/* ---------------- synthetic demo repo (fallback / showcase) ---------------- */
function generateDemo(count, seed) {
  const rnd = mulberry32(seed);
  const TAGS = ['feat', 'fix', 'chore', 'perf', 'refactor', 'docs', 'test', 'ci', 'style', 'build'];
  const VERBS = ['add', 'fix', 'refactor', 'optimize', 'document', 'test', 'migrate', 'revert', 'polish', 'simplify', 'instrument', 'debounce', 'cache', 'validate', 'sanitize'];
  const MODS = ['auth module', 'render pipeline', 'cache layer', 'router', 'state store', 'api client', 'build script', 'db schema', 'ui kit', 'logger', 'ci workflow', 'search index', 'websocket bridge', 'config parser', 'rate limiter', 'i18n loader', 'image pipeline', 'feature flags', 'telemetry sdk', 'payment flow'];
  const AUTHORS = ['ada', 'linus', 'grace', 'margaret', 'dennis', 'barbara', 'donald', 'edsger', 'radia', 'vint', 'tim', 'katherine'];
  const weights = AUTHORS.map((_, i) => 1 / (1 + i * 0.55));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const pickAuthor = () => { let r = rnd() * wsum; for (let i = 0; i < AUTHORS.length; i++) { r -= weights[i]; if (r <= 0) return AUTHORS[i]; } return AUTHORS[0]; };
  // refactor events = gaussian churn spikes → mountain ranges
  const events = Array.from({ length: 16 }, () => ({ c: 0.04 + rnd() * 0.92, w: 0.008 + rnd() * 0.05, a: 2.5 + rnd() * 11 }));
  const start = Date.now() - 86400000 * 1150;
  const span = 86400000 * 1040;
  const gaps = []; let gsum = 0;
  for (let i = 0; i < count; i++) { const g = 0.25 + Math.pow(rnd(), 2.1) * 3.6; gaps.push(g); gsum += g; }
  const commits = []; let acc = 0;
  for (let i = 0; i < count; i++) {
    acc += gaps[i];
    const tt = acc / gsum;
    let mult = 1;
    for (const e of events) { const d = (tt - e.c) / e.w; mult += e.a * Math.exp(-d * d); }
    const total = Math.max(1, Math.round(Math.exp(rnd() * 2.4) * mult * (0.55 + rnd() * 0.9)));
    const heavy = mult > 3.2; // refactors delete more than they add
    const addRatio = heavy ? 0.15 + rnd() * 0.38 : 0.3 + rnd() * 0.58;
    const additions = Math.round(total * addRatio);
    const deletions = total - additions;
    const files = Math.max(1, Math.min(68, Math.round((1 + rnd() * 5.5) * (1 + (mult - 1) * 0.5))));
    const tag = TAGS[(rnd() * TAGS.length) | 0];
    const verb = VERBS[(rnd() * VERBS.length) | 0];
    const mod = MODS[(rnd() * MODS.length) | 0];
    let message = rnd() < 0.72 ? `${tag}: ${verb} ${mod}` : `${verb[0].toUpperCase()}${verb.slice(1)} ${mod}`;
    if (rnd() < 0.3) message += ` (#${100 + ((rnd() * 4800) | 0)})`;
    let oid = '';
    for (let k = 0; k < 40; k++) oid += '0123456789abcdef'[(rnd() * 16) | 0];
    commits.push({ oid, message, date: new Date(start + tt * span).toISOString(), additions, deletions, files, author: pickAuthor() });
  }
  return commits;
}

/* ---------------- GitHub GraphQL fetch (paginated) ---------------- */
const GQL = `query($owner:String!,$name:String!,$cursor:String){repository(owner:$owner,name:$name){defaultBranchRef{target{... on Commit{history(first:100,after:$cursor){pageInfo{hasNextPage endCursor}nodes{oid messageHeadline committedDate additions deletions changedFilesIfAvailable author{name}}}}}}}}`;

async function fetchRepoCommits({ owner, name, token, max, signal, onProgress }) {
  const out = [];
  let cursor = null;
  const maxPage = Math.ceil(max / 100);
  for (let page = 1; page <= maxPage; page++) {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST', signal,
      headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: GQL, variables: { owner, name, cursor } }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} — check token & rate limit`);
    const json = await res.json();
    if (json.errors && json.errors.length) throw new Error(json.errors[0].message);
    const history = json.data && json.data.repository && json.data.repository.defaultBranchRef && json.data.repository.defaultBranchRef.target.history;
    if (!history) throw new Error('No commit history found (private repo or empty default branch?)');
    for (const nd of history.nodes) {
      out.push({
        oid: nd.oid,
        message: nd.messageHeadline,
        date: nd.committedDate,
        additions: nd.additions || 0,
        deletions: nd.deletions || 0,
        files: nd.changedFilesIfAvailable || 1,
        author: nd.author && nd.author.name ? nd.author.name : 'unknown',
      });
      if (out.length >= max) break;
    }
    onProgress({ page, maxPage, commits: out.length });
    if (!history.pageInfo.hasNextPage || out.length >= max) break;
    cursor = history.pageInfo.endCursor;
  }
  out.sort((a, b) => new Date(a.date) - new Date(b.date)); // chronological
  return out;
}

/* ---------------- analysis: churn → elevation, strata, lanes ---------------- */
function analyzeCommits(commits) {
  const n = commits.length;
  const logC = new Float32Array(n);
  const net = new Float32Array(n);
  let maxLog = 0, maxAbsNet = 1, totalAdd = 0, totalDel = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const c = commits[i];
    const ch = c.additions + c.deletions;
    const l = Math.log10(1 + ch);
    logC[i] = l; if (l > maxLog) maxLog = l;
    const nt = c.additions - c.deletions;
    net[i] = nt;
    const a = Math.abs(nt); if (a > maxAbsNet) maxAbsNet = a;
    totalAdd += c.additions; totalDel += c.deletions;
    if (ch > (commits[peak].additions + commits[peak].deletions)) peak = i;
  }
  const heights = new Float32Array(n), widths = new Float32Array(n);
  const logNorm = new Float32Array(n), netNorm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    logNorm[i] = maxLog ? logC[i] / maxLog : 0;
    heights[i] = 0.35 + Math.pow(logNorm[i], 1.35) * 26;           // more lines → higher peak
    widths[i] = 0.72 + Math.min(1.3, Math.log2(1 + (commits[i].files || 1)) * 0.2); // more files → wider base
    netNorm[i] = (net[i] / maxAbsNet + 1) / 2;
  }
  const S = 10;
  const strata = [];
  for (let s = 0; s < S; s++) {
    const a = Math.floor((s * n) / S), b = Math.min(n - 1, Math.floor(((s + 1) * n) / S) - 1);
    strata.push({ idx: s, start: commits[a].date, end: commits[b].date, count: b - a + 1 });
  }
  const stratumOf = new Uint8Array(n);
  for (let i = 0; i < n; i++) stratumOf[i] = Math.min(S - 1, Math.floor(i / (n / S)));
  const counts = new Map();
  for (const c of commits) counts.set(c.author, (counts.get(c.author) || 0) + 1);
  const topAuthors = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map((e) => e[0]);
  const laneOf = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const l = topAuthors.indexOf(commits[i].author); laneOf[i] = l < 0 ? 12 : l; }
  const laneCount = 13;
  const B = 120;
  const buckets = Array.from({ length: B }, (_, b) => ({ b, churn: 0 }));
  for (let i = 0; i < n; i++) buckets[Math.min(B - 1, Math.floor(i / (n / B)))].churn += commits[i].additions + commits[i].deletions;
  const spanDays = n > 1 ? (new Date(commits[n - 1].date) - new Date(commits[0].date)) / 86400000 : 0;

  // gap-based era detection (archaeology view)
  const dates = commits.map((c) => new Date(c.date).getTime());
  const gaps = []; for (let i = 1; i < n; i++) gaps.push(dates[i] - dates[i - 1]);
  const sorted = [...gaps].sort((a, b) => a - b);
  const medianGap = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 86400000;
  const gapThresh = Math.max(medianGap * 4, 10 * 86400000);
  const bounds = [0]; gaps.forEach((g, i) => { if (g > gapThresh) bounds.push(i + 1); }); bounds.push(n);
  const rawEras = []; for (let i = 0; i < bounds.length - 1; i++) if (bounds[i + 1] - bounds[i] > 0) rawEras.push([bounds[i], bounds[i + 1] - 1]);
  const mergedEras = []; rawEras.forEach((seg) => {
    if (mergedEras.length && (seg[1] - seg[0] + 1) < 3) { mergedEras[mergedEras.length - 1][1] = seg[1]; return; }
    mergedEras.push(seg);
  });
  const eras = mergedEras.map((seg, k) => {
    const a = seg[0], b = seg[1], cnt = b - a + 1;
    const t0 = dates[a], t1 = dates[b];
    const weekSpan = Math.max(0.35, (t1 - t0) / (7 * 86400000));
    const cad = weekSpan ? cnt / weekSpan : 0;
    const authorSet = new Set(); for (let i = a; i <= b; i++) authorSet.add(commits[i].author);
    const ch = []; for (let i = a; i <= b; i++) ch.push(commits[i].additions + commits[i].deletions);
    const medCh = ch.length ? [...ch].sort((x, y) => x - y)[Math.floor(ch.length / 2)] : 0;
    const topA = topAuthors.find((t) => { for (let i = a; i <= b; i++) if (commits[i].author === t) return true; return false; }) || '?';
    let arch = k === 0 ? 'Genesis' : k === mergedEras.length - 1 && cad < 0.6 ? 'Twilight' : cad > 2 && medCh > 120 ? 'Great refactor' : cad > 1.8 ? 'Feature wave' : weekSpan > 4 && cad < 0.5 ? 'Dead zone' : 'Steady state';
    return { k, a, b, t0, t1, count: cnt, weeks: weekSpan, cadence: cad, authors: authorSet.size, medChurn: medCh, arch, topAuthor: topA };
  });

  // bus factor
  const sortedAuthors = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const half = n / 2; let cum = 0, bus = 0; for (const [, c] of sortedAuthors) { cum += c; bus++; if (cum >= half) break; }

  return { n, heights, widths, logNorm, netNorm, stratumOf, strata, laneOf, laneCount, topAuthors, authorCount: counts.size, totalAdd, totalDel, peak, buckets, spanDays, eras, busFactor: bus, dates, gapThresh };
}

/* ---------------- layouts: chronological index → (x, z) ---------------- */
function computeLayout(n, mode, laneOf, laneCount) {
  const px = new Float32Array(n), pz = new Float32Array(n);
  let extX = 10, extZ = 10;
  if (mode === 'bloom') {
    // phyllotaxis core: oldest at center, history spirals outward like tree rings
    const GA = Math.PI * (3 - Math.sqrt(5)), sp = 1.6;
    for (let i = 0; i < n; i++) {
      const r = sp * Math.sqrt(i + 0.5), th = i * GA;
      px[i] = Math.cos(th) * r; pz[i] = Math.sin(th) * r;
    }
    const R = sp * Math.sqrt(n + 0.5) + 2;
    extX = R; extZ = R;
  } else if (mode === 'strata') {
    // serpentine grid: time snakes across the plain
    const cols = Math.max(1, Math.round(Math.sqrt(n * 1.7))), sp = 1.6;
    const rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols);
      const ci = row % 2 ? cols - 1 - (i % cols) : i % cols;
      px[i] = (ci - (cols - 1) / 2) * sp;
      pz[i] = (row - (rows - 1) / 2) * sp;
    }
    extX = (cols * sp) / 2 + 2; extZ = (rows * sp) / 2 + 2;
  } else {
    // author ridge: x = time, z = author lane (top 12 + other)
    const W = Math.max(70, n * 0.016);
    const laneSp = 2.1;
    extX = W / 2 + 2; extZ = (laneCount * laneSp) / 2 + 2;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0.5;
      px[i] = (t - 0.5) * W + (hash01(i * 3 + 7) - 0.5) * 0.7;
      pz[i] = (laneOf[i] - (laneCount - 1) / 2) * laneSp + (hash01(i * 5 + 13) - 0.5) * 1.5;
    }
  }
  return { px, pz, extX, extZ };
}

function computeColors(analysis, mode) {
  const n = analysis.n;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let rgb;
    if (mode === 'churn') rgb = viridisRamp(analysis.logNorm[i]);
    else if (mode === 'net') rgb = netRamp(analysis.netNorm[i]);
    else if (mode === 'era') rgb = magmaRamp((analysis.stratumOf[i] + 0.5) / 10);
    else rgb = hslToRgb(((analysis.laneOf[i] * 47) % 360) / 360, 0.65, 0.6);
    arr[i * 3] = rgb[0]; arr[i * 3 + 1] = rgb[1]; arr[i * 3 + 2] = rgb[2];
  }
  return arr;
}

/* 3D scene components are in TopographyScene.jsx — lazy loaded */

/* ---------------- App ---------------- */
export default function App() {
  // init from URL params
  const initUrl = useMemo(() => {
    const p = new URLSearchParams(window.location.search);
    return {
      owner: p.get('owner') || 'vercel',
      name: p.get('name') || 'next.js',
      layoutMode: p.get('layout') || 'bloom',
      colorMode: p.get('color') || 'churn',
      view: p.get('view') || 'topography',
      maxCommits: +p.get('max') || 7000,
    };
  }, []);

  const [maxCommits, setMaxCommits] = useState(initUrl.maxCommits);
  const [commits, setCommits] = useState(() => generateDemo(initUrl.maxCommits, 20260721));
  const [source, setSource] = useState('demo');
  const [repoMeta, setRepoMeta] = useState(null);
  const [epoch, setEpoch] = useState(0);
  const seedRef = useRef(20260721);

  const [owner, setOwner] = useState(initUrl.owner);
  const [name, setName] = useState(initUrl.name);
  const [token, setToken] = useState('');

  const [view, setView] = useState(initUrl.view);
  const [layoutMode, setLayoutMode] = useState(initUrl.layoutMode);
  const [colorMode, setColorMode] = useState(initUrl.colorMode);
  const [autoRotate, setAutoRotate] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [reveal, setReveal] = useState(7000);
  const [playing, setPlaying] = useState(false);
  const [hiddenAuthors, setHiddenAuthors] = useState(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const commitCache = useRef(new Map()); // sha → {files, patch} fetched from REST API
  const [hoveredId, setHoveredId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [focusReq, setFocusReq] = useState(null);
  const [fps, setFps] = useState(60);
  const [resetN, setResetN] = useState(0);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const tipRef = useRef(null);

  const analysis = useMemo(() => analyzeCommits(commits), [commits]);
  const layout = useMemo(() => computeLayout(analysis.n, layoutMode, analysis.laneOf, analysis.laneCount), [analysis, layoutMode]);
  const colors = useMemo(() => computeColors(analysis, colorMode), [analysis, colorMode]);
  const stratumCss = useMemo(() => analysis.strata.map((_, i) => rgbCss(magmaRamp((i + 0.5) / 10))), [analysis]);
  const chartData = useMemo(() => analysis.buckets.map((b) => ({ b: b.b, churn: b.churn })), [analysis]);

  const n = analysis.n;
  const revealI = Math.max(0, Math.min(n, Math.floor(reveal)));
  const pct = n ? (reveal / n) * 100 : 0;
  const frontier = commits[Math.max(0, revealI - 1)];
  const bucketAt = Math.min(119, Math.floor((revealI / Math.max(1, n)) * 120));
  const fitKey = `${layoutMode}|${epoch}|${resetN}`;

  useEffect(() => {
    setReveal(commits.length);
    setPlaying(false);
    setSelectedId(null);
    setHoveredId(null);
  }, [commits]);

  useEffect(() => {
    if (!playing) return;
    let raf, last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setReveal((r) => {
        const nr = r + (commits.length / 14) * dt;
        if (nr >= commits.length) { setPlaying(false); return commits.length; }
        return nr;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, commits.length]);

  const onHover = useCallback((id) => setHoveredId(id), []);
  const onPointerMissed = useCallback(() => setSelectedId(null), []);

  const selectCommit = useCallback((id) => {
    if (id == null) { setSelectedId(null); return; }
    setSelectedId(id);
    setReveal((r) => Math.max(r, id + 1));
    const off = Math.max(10, Math.hypot(layout.extX, layout.extZ) * 0.14);
    const x = layout.px[id], z = layout.pz[id], h = analysis.heights[id];
    setFocusReq({ nonce: Date.now(), target: [x, h * 0.4, z], cam: [x + off * 0.7, h + off * 0.75, z + off] });
  }, [layout, analysis]);

  // keyboard shortcuts
  useEffect(() => {
    const LAYOUTS = ['bloom', 'strata', 'ridge'];
    const handler = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          if (!playing && revealI >= n) setReveal(0);
          setPlaying((p) => !p);
          break;
        case '1': setLayoutMode('bloom'); break;
        case '2': setLayoutMode('strata'); break;
        case '3': setLayoutMode('ridge'); break;
        case 'f': case 'F':
          if (analysis.peak != null) selectCommit(analysis.peak);
          break;
        case 'r': case 'R':
          setResetN((r) => r + 1);
          break;
        case 'Escape':
          setSelectedId(null);
          setPlaying(false);
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [playing, revealI, analysis.peak, selectCommit, setPlaying, setSelectedId, setLayoutMode, setResetN, setPlaying]);

  // sync state → URL for shareability
  useEffect(() => {
    const p = new URLSearchParams();
    if (owner && name) { p.set('owner', owner); p.set('name', name); }
    if (layoutMode !== 'bloom') p.set('layout', layoutMode);
    if (colorMode !== 'churn') p.set('color', colorMode);
    if (view !== 'topography') p.set('view', view);
    if (maxCommits !== 7000) p.set('max', String(maxCommits));
    const qs = p.toString();
    const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', url);
  }, [owner, name, layoutMode, colorMode, view, maxCommits]);

  // fetch full commit detail (files + patches) from GitHub REST API on demand
  const fetchCommitDetail = useCallback(async (sha) => {
    if (!repoMeta || commitCache.current.has(sha)) return;
    try {
      const h = { Accept: 'application/vnd.github+json' };
      if (token) h.Authorization = 'Bearer ' + token;
      const res = await fetch(`https://api.github.com/repos/${repoMeta.owner}/${repoMeta.name}/commits/${sha}`, { headers: h });
      if (!res.ok) return;
      const d = await res.json();
      commitCache.current.set(sha, {
        files: (d.files || []).map((f) => ({ path: f.filename, add: f.additions || 0, del: f.deletions || 0, patch: f.patch || null })),
        message: d.commit && d.commit.message,
      });
    } catch (_) { /* ignore fetch errors */ }
  }, [repoMeta, token]);

  // filtered commits + search match set
  const filteredIndices = useMemo(() => {
    return commits.reduce((acc, c, i) => {
      if (hiddenAuthors.has(c.author)) return acc;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!c.message.toLowerCase().includes(q) && !c.author.toLowerCase().includes(q) && !c.oid.includes(q)) return acc;
      }
      acc.push(i);
      return acc;
    }, []);
  }, [commits, hiddenAuthors, searchQuery]);
  const searchMatchSet = useMemo(() => {
    if (!searchQuery) return null;
    const q = searchQuery.toLowerCase();
    return new Set(commits.filter((c) => c.message.toLowerCase().includes(q) || c.author.toLowerCase().includes(q) || c.oid.includes(q)).map((c) => commits.indexOf(c)));
  }, [commits, searchQuery]);

  const toggleAuthor = useCallback((author) => {
    setHiddenAuthors((prev) => {
      const next = new Set(prev);
      if (next.has(author)) next.delete(author); else next.add(author);
      return next;
    });
  }, []);

  const handleDemo = () => {
    abortRef.current?.abort();
    seedRef.current = (Math.random() * 1e9) | 0;
    setCommits(generateDemo(maxCommits, seedRef.current));
    setSource('demo'); setRepoMeta(null); setError(''); setLoading(false);
    setEpoch((e) => e + 1);
  };

  const handleFetch = async () => {
    if (!owner.trim() || !name.trim() || !token.trim()) { setError('Owner, repo and token are required.'); return; }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true); setError('');
    setProgress({ page: 0, maxPage: Math.ceil(maxCommits / 100), commits: 0 });
    try {
      const list = await fetchRepoCommits({ owner: owner.trim(), name: name.trim(), token: token.trim(), max: maxCommits, signal: ac.signal, onProgress: setProgress });
      if (list.length < 2) throw new Error('Repository has no commit history.');
      setCommits(list);
      setSource('github');
      setRepoMeta({ owner: owner.trim(), name: name.trim() });
      setEpoch((e) => e + 1);
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'Fetch failed.');
    } finally {
      setLoading(false); setProgress(null);
    }
  };

  const handlePointerMove = (e) => {
    const t = tipRef.current;
    if (t) {
      const x = Math.min(e.clientX + 16, window.innerWidth - 300);
      const y = Math.min(e.clientY + 16, window.innerHeight - 140);
      t.style.transform = `translate(${x}px, ${y}px)`;
    }
  };

  const fpsColor = fps >= 55 ? 'var(--grn)' : fps >= 30 ? 'var(--amber)' : 'var(--red)';
  const sel = selectedId != null ? commits[selectedId] : null;
  const hov = hoveredId != null ? commits[hoveredId] : null;
  const peakC = commits[analysis.peak];

  const legend = colorMode === 'churn' ? (
    <>
      <div className="leg-bar" style={{ background: `linear-gradient(90deg, ${VIRIDIS.join(',')})` }} />
      <div className="leg-lab"><span>stable valley</span><span>refactor peak</span></div>
    </>
  ) : colorMode === 'net' ? (
    <>
      <div className="leg-bar" style={{ background: `linear-gradient(90deg, ${NET_STOPS.join(',')})` }} />
      <div className="leg-lab"><span>− deletions</span><span>+ additions</span></div>
    </>
  ) : colorMode === 'era' ? (
    <div className="chips">
      {analysis.strata.map((s, i) => (
        <span key={i} className="chip" title={`${fmtDate(s.start)} → ${fmtDate(s.end)} · ${s.count} commits`}
          onClick={() => { setReveal(Math.floor(((i + 1) * n) / 10)); setPlaying(false); }}>
          <i style={{ background: stratumCss[i] }} />S{i + 1}
        </span>
      ))}
    </div>
  ) : (
    <div className="chips">
      {analysis.topAuthors.slice(0, 8).map((a, i) => (
        <span key={a} className="chip" onClick={() => setColorMode('author')}>
          <i style={{ background: authorCss(i) }} />{a}
        </span>
      ))}
      {analysis.authorCount > 8 && <span className="chip">+{analysis.authorCount - 8}</span>}
    </div>
  );

  return (
    <div className="gt-root" onPointerMove={handlePointerMove}>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        :root { --bg:#05070c; --panel:rgba(10,15,24,.84); --line:rgba(94,234,212,.16); --txt:#d9e4ee; --dim:#7f8ea6; --acc:#5eead4; --acc2:#a78bfa; --amber:#fbbf24; --red:#fb7185; --grn:#34d399; }
        html, body, #root { height: 100%; }
        body { background: var(--bg); }
        .gt-root { position: fixed; inset: 0; overflow: hidden; font-family: 'JetBrains Mono', ui-monospace, monospace; color: var(--txt); background: var(--bg); }
        .gt-canvas { position: absolute; inset: 0; }
        .loading-scene { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--dim); font: 11px 'JetBrains Mono',monospace; letter-spacing: .12em; background: var(--bg); }
        .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); box-shadow: 0 14px 44px rgba(0,0,0,.5); }
        .gt-header { position: absolute; top: 16px; left: 16px; display: flex; gap: 12px; align-items: center; z-index: 20; pointer-events: none; }
        .gt-logo { width: 40px; height: 40px; }
        .gt-title { font-family: 'Space Grotesk', sans-serif; font-size: 20px; font-weight: 700; letter-spacing: .14em; }
        .gt-title span { background: linear-gradient(90deg, var(--acc), var(--acc2)); -webkit-background-clip: text; background-clip: text; color: transparent; }
        .gt-sub { font-size: 10px; color: var(--dim); letter-spacing: .08em; margin-top: 2px; }
        .gt-badges { position: absolute; top: 16px; right: 16px; display: flex; gap: 8px; z-index: 20; }
        .badge { font-size: 10px; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); backdrop-filter: blur(12px); letter-spacing: .06em; }
        .badge b { color: var(--acc); font-weight: 600; }
        .gt-left { position: absolute; top: 78px; left: 16px; width: 276px; z-index: 20; max-height: calc(100% - 205px); display: flex; flex-direction: column; overflow: hidden; }
        .p-head { padding: 10px 14px; font-size: 9px; letter-spacing: .24em; color: var(--dim); display: flex; justify-content: space-between; cursor: pointer; border-bottom: 1px solid rgba(255,255,255,.06); user-select: none; flex: none; }
        .gt-left .body { padding: 14px; overflow-y: auto; }
        .gt-left .body::-webkit-scrollbar, .gt-right::-webkit-scrollbar { width: 6px; }
        .gt-left .body::-webkit-scrollbar-thumb, .gt-right::-webkit-scrollbar-thumb { background: rgba(94,234,212,.2); border-radius: 3px; }
        .sec { font-size: 9px; letter-spacing: .22em; color: var(--dim); text-transform: uppercase; margin: 14px 0 8px; display: flex; justify-content: space-between; gap: 8px; }
        .src { color: var(--acc2); letter-spacing: .08em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px; }
        .src.g { color: var(--acc); }
        .inp { width: 100%; background: rgba(255,255,255,.045); border: 1px solid rgba(255,255,255,.1); color: var(--txt); border-radius: 8px; padding: 7px 10px; font: 11px 'JetBrains Mono', monospace; outline: none; transition: border-color .15s; }
        .inp:focus { border-color: var(--acc); }
        select.inp option { background: #0a0f19; }
        .row2 { display: grid; grid-template-columns: 1fr 1.4fr; gap: 6px; }
        .btn { cursor: pointer; border-radius: 8px; padding: 8px 10px; font: 600 10px 'JetBrains Mono', monospace; letter-spacing: .1em; text-transform: uppercase; border: 1px solid transparent; transition: all .15s; }
        .btn-p { background: linear-gradient(135deg, rgba(94,234,212,.9), rgba(52,211,153,.9)); color: #04231d; }
        .btn-p:hover { filter: brightness(1.12); }
        .btn-p:disabled { opacity: .45; cursor: not-allowed; }
        .btn-g { background: rgba(255,255,255,.05); color: var(--txt); border-color: rgba(255,255,255,.12); }
        .btn-g:hover { border-color: var(--acc); color: var(--acc); }
        .btn-g:disabled { opacity: .45; cursor: not-allowed; }
        .prog { height: 4px; border-radius: 2px; background: rgba(255,255,255,.08); overflow: hidden; margin-top: 8px; }
        .prog > div { height: 100%; background: linear-gradient(90deg, var(--acc), var(--acc2)); transition: width .2s; }
        .err { margin-top: 8px; font-size: 10px; color: var(--red); line-height: 1.5; }
        .hint { font-size: 9.5px; color: var(--dim); line-height: 1.55; margin-top: 8px; }
        .hint a { color: var(--acc2); text-decoration: none; }
        .linkbtn { background: none; border: none; color: var(--acc2); cursor: pointer; font: inherit; text-decoration: underline; padding: 0; }
        .seg { display: flex; gap: 3px; background: rgba(255,255,255,.04); padding: 3px; border-radius: 9px; user-select: none; }
        .seg button { flex: 1; cursor: pointer; border: none; background: transparent; color: var(--dim); font: 600 9px 'JetBrains Mono', monospace; letter-spacing: .08em; text-transform: uppercase; padding: 6px 4px; border-radius: 6px; transition: all .15s; }
        .seg button.on { background: linear-gradient(135deg, rgba(94,234,212,.16), rgba(167,139,250,.16)); color: var(--acc); box-shadow: inset 0 0 0 1px rgba(94,234,212,.35); }
        .seg button:hover:not(.on) { color: var(--txt); }
        .chk { display: flex; gap: 8px; align-items: center; font-size: 10px; color: var(--dim); cursor: pointer; margin-top: 10px; user-select: none; }
        .chk input { accent-color: var(--acc); }
        .gt-right { position: absolute; top: 78px; right: 16px; width: 252px; z-index: 20; max-height: calc(100% - 215px); overflow-y: auto; padding: 14px; }
        .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .stat { background: rgba(255,255,255,.035); border: 1px solid rgba(255,255,255,.07); border-radius: 9px; padding: 8px 10px; }
        .stat b { display: block; font: 700 15px 'Space Grotesk', sans-serif; color: var(--acc); }
        .stat.g b { color: var(--grn); } .stat.r b { color: var(--red); } .stat.v b { color: var(--acc2); }
        .stat span { font-size: 8.5px; color: var(--dim); letter-spacing: .12em; text-transform: uppercase; }
        .peak { margin-top: 10px; background: linear-gradient(135deg, rgba(251,191,36,.08), rgba(251,113,133,.06)); border: 1px solid rgba(251,191,36,.25); border-radius: 10px; padding: 10px; cursor: pointer; transition: all .15s; }
        .peak:hover { border-color: var(--amber); transform: translateY(-1px); }
        .peak .t { font-size: 9px; letter-spacing: .18em; color: var(--amber); text-transform: uppercase; }
        .peak .m { font-size: 10.5px; margin-top: 5px; line-height: 1.45; color: var(--txt); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        .peak .d { font-size: 9.5px; color: var(--dim); margin-top: 5px; }
        .leg-bar { height: 10px; border-radius: 5px; margin: 6px 0 4px; }
        .leg-lab { display: flex; justify-content: space-between; font-size: 8.5px; color: var(--dim); letter-spacing: .08em; }
        .chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
        .chip { display: inline-flex; align-items: center; gap: 5px; font-size: 9px; color: var(--dim); background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.08); padding: 3px 7px; border-radius: 999px; cursor: pointer; transition: all .15s; }
        .chip i { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }
        .chip:hover { color: var(--txt); border-color: var(--line); }
        .chip.off { opacity: .35; text-decoration: line-through; }
        .gt-bottom { position: absolute; left: 50%; transform: translateX(-50%); bottom: 16px; width: min(780px, calc(100vw - 32px)); z-index: 20; padding: 12px 16px 10px; }
        .tb-row { display: flex; align-items: center; gap: 12px; }
        .play { width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(94,234,212,.4); background: rgba(94,234,212,.08); color: var(--acc); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all .15s; flex: none; }
        .play:hover { background: rgba(94,234,212,.2); box-shadow: 0 0 16px rgba(94,234,212,.35); }
        .tb-date { font: 600 11px 'Space Grotesk', sans-serif; color: var(--acc); letter-spacing: .06em; width: 112px; flex: none; }
        .tb-count { font-size: 9.5px; color: var(--dim); width: 104px; text-align: right; flex: none; }
        .tb-slider { flex: 1; min-width: 120px; }
        input[type=range].tl { -webkit-appearance: none; appearance: none; width: 100%; height: 22px; background: transparent; cursor: pointer; }
        .tl::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--acc) var(--p, 100%), rgba(255,255,255,.09) var(--p, 100%)); }
        .tl::-webkit-slider-thumb { -webkit-appearance: none; width: 15px; height: 15px; border-radius: 50%; margin-top: -4.5px; background: #0b1220; border: 2px solid var(--acc); box-shadow: 0 0 12px rgba(94,234,212,.8); }
        .tl::-moz-range-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--acc) var(--p, 100%), rgba(255,255,255,.09) var(--p, 100%)); }
        .tl::-moz-range-thumb { width: 13px; height: 13px; border-radius: 50%; background: #0b1220; border: 2px solid var(--acc); box-shadow: 0 0 12px rgba(94,234,212,.8); }
        .strata { display: flex; height: 9px; border-radius: 5px; overflow: hidden; margin-top: 5px; gap: 1px; user-select: none; }
        .strata div { cursor: pointer; transition: filter .15s; }
        .strata div:hover { filter: brightness(1.4); }
        .tb-labels { display: flex; justify-content: space-between; font-size: 8.5px; color: var(--dim); margin-top: 4px; letter-spacing: .08em; }
        .tip { position: fixed; left: 0; top: 0; z-index: 40; width: 272px; pointer-events: none; padding: 10px 12px; font-size: 10.5px; }
        .tip .m { color: var(--txt); line-height: 1.45; margin-bottom: 6px; }
        .tip .r { display: flex; justify-content: space-between; gap: 8px; color: var(--dim); font-size: 9.5px; }
        .add { color: var(--grn); } .del { color: var(--red); }
        .details { position: absolute; left: 50%; transform: translateX(-50%); bottom: 132px; width: min(470px, calc(100vw - 32px)); z-index: 25; padding: 14px 16px; animation: rise .25s ease; }
        @keyframes rise { from { opacity: 0; transform: translateX(-50%) translateY(10px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }
        .details .x { position: absolute; top: 8px; right: 10px; background: none; border: none; color: var(--dim); cursor: pointer; font-size: 14px; }
        .details .x:hover { color: var(--txt); }
        .d-msg { font-size: 12px; line-height: 1.5; padding-right: 20px; }
        .d-meta { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 9px; font-size: 9.5px; color: var(--dim); }
        .d-meta b { color: var(--txt); font-weight: 500; }
        .d-link { display: inline-block; margin-top: 10px; font-size: 9.5px; color: var(--acc2); text-decoration: none; border: 1px solid rgba(167,139,250,.35); padding: 5px 10px; border-radius: 7px; letter-spacing: .08em; }
        .d-link:hover { background: rgba(167,139,250,.12); }
        .gt-hintbar { position: absolute; left: 16px; bottom: 16px; z-index: 15; font-size: 9px; color: var(--dim); letter-spacing: .1em; opacity: .8; }
        @media (max-width: 1100px) { .gt-right { display: none; } }
        @media (max-width: 820px) { .gt-left, .gt-hintbar { display: none; } .tb-date { width: auto; } .tb-count { display: none; } }
      `}</style>

      {/* control deck (shared across both views) */}
      <div className="panel gt-left">
        <div className="p-head" onClick={() => setPanelOpen((o) => !o)}>
          <span>CONTROL DECK</span><span>{panelOpen ? '▾' : '▸'}</span>
        </div>
        {panelOpen && (
          <div className="body">
            <div className="sec" style={{ marginTop: 0 }}>
              <span>DATA SOURCE</span>
              <span className={source === 'github' ? 'src g' : 'src'}>{source === 'github' ? 'GITHUB LIVE' : 'SYNTHETIC'}</span>
            </div>
            <div className="row2">
              <input className="inp" placeholder="owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
              <input className="inp" placeholder="repo" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <input className="inp" style={{ marginTop: 6 }} type="password" placeholder="github token (ghp_…)" value={token} onChange={(e) => setToken(e.target.value)} />
            <div className="row2" style={{ marginTop: 6 }}>
              <select className="inp" value={maxCommits} onChange={(e) => setMaxCommits(+e.target.value)}>
                {[1000, 2000, 4000, 6000, 8000, 10000].map((v) => <option key={v} value={v}>{v.toLocaleString()} commits</option>)}
              </select>
              <button className="btn btn-g" onClick={handleDemo} disabled={loading}>⟳ demo</button>
            </div>
            <button className="btn btn-p" style={{ marginTop: 8, width: '100%' }} onClick={handleFetch} disabled={loading}>
              {loading ? 'fetching strata…' : '⛏ fetch repository'}
            </button>
            {loading && progress && (
              <>
                <div className="prog"><div style={{ width: `${Math.min(100, (progress.commits / maxCommits) * 100)}%` }} /></div>
                <div className="hint">
                  page {progress.page}/{progress.maxPage} · {progress.commits.toLocaleString()} commits ·{' '}
                  <button className="linkbtn" onClick={() => abortRef.current?.abort()}>cancel</button>
                </div>
              </>
            )}
            {error && <div className="err">⚠ {error}</div>}
            <div className="hint">
              GraphQL v4 · paginated 100/page · no scopes needed for public repos · token stays in memory.{' '}
              <a href="https://github.com/settings/tokens/new" target="_blank" rel="noreferrer">create token →</a>
            </div>

            <div className="sec" style={{ marginTop: 4 }}><span>SEARCH</span></div>
            <input className="inp" type="search" placeholder="filter by message, author, or sha…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
            {analysis.topAuthors.length > 0 && (
              <>
                <div className="sec" style={{ marginTop: 8 }}><span>AUTHORS · {analysis.authorCount} total</span></div>
                <div className="chips" style={{ marginTop: 0 }}>
                  {analysis.topAuthors.slice(0, 10).map((a) => (
                    <span key={a} className={'chip' + (hiddenAuthors.has(a) ? ' off' : '')} onClick={() => toggleAuthor(a)}>
                      {a}<span>{hiddenAuthors.has(a) ? '⊘' : '✓'}</span>
                    </span>
                  ))}
                </div>
              </>
            )}

            <div className="sec"><span>TOPOGRAPHY</span></div>
            <div className="seg">
              {[['bloom', 'bloom'], ['strata', 'grid'], ['ridge', 'ridge']].map(([v, l]) => (
                <button key={v} className={layoutMode === v ? 'on' : ''} onClick={() => setLayoutMode(v)}>{l}</button>
              ))}
            </div>
            <div className="sec" style={{ marginTop: 12 }}><span>COLOR FIELD</span></div>
            <div className="seg">
              {[['churn', 'churn'], ['net', 'net'], ['era', 'era'], ['author', 'author']].map(([v, l]) => (
                <button key={v} className={colorMode === v ? 'on' : ''} onClick={() => setColorMode(v)}>{l}</button>
              ))}
            </div>
            <label className="chk">
              <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} /> auto-orbit
            </label>
            <button className="btn btn-g" style={{ marginTop: 10, width: '100%' }} onClick={() => setResetN((r) => r + 1)}>⌖ reset camera</button>
            <button className="btn btn-g" style={{ marginTop: 6, width: '100%' }} onClick={() => {
              // capture whatever canvas is visible (R3F or archaeology 2D)
              const cvs = document.querySelector(view === 'archaeology' ? '.arch-canvas-wrap canvas' : 'canvas');
              if (!cvs) return;
              const link = document.createElement('a');
              link.download = `git-topography-${source}-${Date.now()}.png`;
              // Use the canvas directly for 2D, or look for WebGL canvas
              let dataUrl;
              if (view === 'archaeology') {
                dataUrl = cvs.toDataURL('image/png');
              } else {
                // R3F uses WebGL — grab from the WebGL context's canvas
                const gl = cvs.getContext('webgl2') || cvs.getContext('webgl');
                if (gl) dataUrl = gl.canvas.toDataURL('image/png');
              }
              if (dataUrl) { link.href = dataUrl; link.click(); }
            }}>📷 export PNG</button>
          </div>
        )}
      </div>

      {/* topography mode */}
      {view === 'topography' && (
        <>
      <Suspense fallback={<div className="loading-scene">loading 3D terrain…</div>}>
        <TopographyScene
          count={n}
          px={layout.px}
          pz={layout.pz}
          widths={analysis.widths}
          heights={analysis.heights}
          colors={colors}
          reveal={revealI}
          dataKey={commits}
          hoveredId={hoveredId}
          selectedId={selectedId}
          onHover={onHover}
          onSelect={selectCommit}
          extX={layout.extX}
          extZ={layout.extZ}
          fitKey={fitKey}
          focusReq={focusReq}
          onFps={setFps}
          autoRotate={autoRotate}
          onPointerMissed={onPointerMissed}
        />
      </Suspense>

      <div className="gt-badges">
        <div className="badge">fps <b style={{ color: fpsColor }}>{fps}</b></div>
        <div className="badge"><b>{n.toLocaleString()}</b> instanced nodes</div>
        <div className="badge">r3f · graphql · d3 scales</div>
      </div>

      {/* survey panel */}
      <div className="panel gt-right">
        <div className="sec" style={{ marginTop: 0 }}>
          <span>SURVEY</span>
          <span className="src">{source === 'github' && repoMeta ? `${repoMeta.owner}/${repoMeta.name}` : 'synthetic repo'}</span>
        </div>
        <div className="stats">
          <div className="stat"><b>{n.toLocaleString()}</b><span>commits</span></div>
          <div className="stat v"><b>{revealI.toLocaleString()}</b><span>revealed</span></div>
          <div className="stat"><b>{analysis.authorCount}</b><span>authors</span></div>
          <div className="stat v"><b>{(analysis.spanDays / 365).toFixed(1)}y</b><span>span</span></div>
          <div className="stat g"><b>+{compact(analysis.totalAdd)}</b><span>additions</span></div>
          <div className="stat r"><b>−{compact(analysis.totalDel)}</b><span>deletions</span></div>
        </div>
        <div className="sec"><span>ACTIVITY SEISMOGRAPH</span></div>
        <div style={{ height: 62 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="gchurn" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#5eead4" stopOpacity={0.55} />
                  <stop offset="100%" stopColor="#5eead4" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <XAxis dataKey="b" type="number" domain={[0, 119]} hide />
              <YAxis hide />
              <Area type="monotone" dataKey="churn" stroke="#5eead4" strokeWidth={1.4} fill="url(#gchurn)" isAnimationActive={false} />
              <ReferenceLine x={bucketAt} stroke="#a78bfa" strokeWidth={1.2} strokeDasharray="3 3" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="sec"><span>LEGEND · {colorMode.toUpperCase()}</span></div>
        {legend}
        <div className="peak" onClick={() => selectCommit(analysis.peak)}>
          <div className="t">▲ tallest peak</div>
          <div className="m">{peakC.message}</div>
          <div className="d">+{peakC.additions.toLocaleString()} −{peakC.deletions.toLocaleString()} · {fmtDate(peakC.date)} · click to fly</div>
        </div>
      </div>

      {/* geological time slider */}
      <div className="panel gt-bottom">
        <div className="tb-row">
          <button
            className="play"
            title={playing ? 'pause' : 'drill through time'}
            onClick={() => { if (!playing && revealI >= n) setReveal(0); setPlaying((p) => !p); }}
          >
            {playing ? (
              <svg width="11" height="12" viewBox="0 0 11 12"><rect width="3.4" height="12" rx="1" fill="currentColor" /><rect x="7.6" width="3.4" height="12" rx="1" fill="currentColor" /></svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 12 12"><path d="M1.5 1l9.5 5-9.5 5z" fill="currentColor" /></svg>
            )}
          </button>
          <div className="tb-date">{frontier ? fmtDate(frontier.date) : '—'}</div>
          <div className="tb-slider">
            <input
              type="range" className="tl" min={0} max={n}
              step={Math.max(1, Math.floor(n / 500))}
              value={revealI}
              style={{ '--p': `${pct}%` }}
              onChange={(e) => { setReveal(+e.target.value); setPlaying(false); }}
            />
            <div className="strata">
              {analysis.strata.map((s, i) => {
                const startI = Math.floor((i * n) / 10);
                const cov = Math.max(0, Math.min(1, (revealI - startI) / s.count));
                return (
                  <div
                    key={i}
                    title={`${fmtDate(s.start)} → ${fmtDate(s.end)} · ${s.count.toLocaleString()} commits`}
                    style={{ width: `${(s.count / n) * 100}%`, background: `linear-gradient(90deg, ${stratumCss[i]} ${cov * 100}%, rgba(255,255,255,.07) ${cov * 100}%)` }}
                    onClick={() => { setReveal(Math.floor(((i + 1) * n) / 10)); setPlaying(false); }}
                  />
                );
              })}
            </div>
            <div className="tb-labels">
              <span>core · {fmtDate(commits[0].date)}</span>
              <span>GEOLOGICAL TIME →</span>
              <span>surface · {fmtDate(commits[n - 1].date)}</span>
            </div>
          </div>
          <div className="tb-count">{revealI.toLocaleString()} / {n.toLocaleString()}</div>
        </div>
      </div>

      {/* hover tooltip */}
      {hov && (
        <div className="panel tip" ref={tipRef}>
          <div className="m">{hov.message}</div>
          <div className="r"><span>{hov.author} · {fmtDate(hov.date)}</span></div>
          <div className="r" style={{ marginTop: 3 }}>
            <span><span className="add">+{hov.additions.toLocaleString()}</span> <span className="del">−{hov.deletions.toLocaleString()}</span> · {hov.files} files</span>
            <span>stratum {analysis.stratumOf[hoveredId] + 1}</span>
          </div>
        </div>
      )}

      {/* core sample details */}
      {sel && (
        <div className="panel details">
          <button className="x" onClick={() => setSelectedId(null)}>✕</button>
          <div className="sec" style={{ marginTop: 0 }}>
            <span>COMMIT CORE SAMPLE</span>
            <span className="src">#{String(selectedId).padStart(5, '0')}</span>
          </div>
          <div className="d-msg">{sel.message}</div>
          <div className="d-meta">
            <span>oid <b>{sel.oid.slice(0, 7)}</b></span>
            <span>author <b>{sel.author}</b></span>
            <span>date <b>{fmtDate(sel.date)}</b></span>
            <span>diff <b className="add">+{sel.additions.toLocaleString()}</b> <b className="del">−{sel.deletions.toLocaleString()}</b></span>
            <span>files <b>{sel.files}</b></span>
            <span>stratum <b>{analysis.stratumOf[selectedId] + 1}/10</b></span>
          </div>
          {repoMeta ? (
            <a className="d-link" href={`https://github.com/${repoMeta.owner}/${repoMeta.name}/commit/${sel.oid}`} target="_blank" rel="noreferrer">view on github ↗</a>
          ) : (
            <span className="hint" style={{ marginTop: 10, display: 'block' }}>synthetic commit — fetch a real repo to enable links</span>
          )}
        </div>
      )}

      <div className="gt-hintbar">DRAG orbit · SCROLL zoom · CLICK a peak to drill a core sample</div>
        </>
      )}

      {/* archaeology mode */}
      {view === 'archaeology' && (
        <ArchaeologyView
          commits={commits}
          analysis={analysis}
          source={source}
          repoMeta={repoMeta}
          onSelect={selectCommit}
          hiddenAuthors={hiddenAuthors}
          searchQuery={searchQuery}
          searchMatchSet={searchMatchSet}
          fetchCommitDetail={fetchCommitDetail}
          commitCache={commitCache}
          token={token}
        />
      )}
    </div>
  );
}
