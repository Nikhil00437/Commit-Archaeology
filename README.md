# Git Topography

**Render your repository's commit history as a 3D geological landscape.**

Git Topography transforms git history into explorable terrain — every commit becomes a column whose height reflects lines changed and footprint reflects files touched. Switch to the Archaeology view to see commits plotted on a 2D timeline with author lanes, era bands, and real file diffs.

![screenshot](https://img.shields.io/badge/Stack-React%20%2F%20Three.js%20%2F%20R3F-5eead4?style=flat-square)
![screenshot](https://img.shields.io/badge/API-GitHub%20GraphQL%20v4-a78bfa?style=flat-square)
![screenshot](https://img.shields.io/badge/Build-Vite-34d399?style=flat-square)

---

## Views

| Mode | Description |
|------|-------------|
| **Topography** | 3D terrain rendered with React Three Fiber. 10k+ commits as a single instanced mesh. Drag to orbit, scroll to zoom. |
| **Archaeology** | 2D canvas timeline. Commit dots arranged by author lanes, era bands across the top, hover for details, click for specimen panel and file diffs. |

Toggle between views using the segmented control in the control deck.

---

## Features

### Data Sources
- **GitHub GraphQL v4** — fetch any public repository (paginated, 100/page). No OAuth scopes needed for public repos.
- **Synthetic demo** — procedural commit history with author distribution, churn spikes, and tag patterns. No network required.

### 3D Topography
- Commits as instanced columns — elevation = churn (log₁₀ lines changed), width = files touched
- Staggered spawn animation on data load
- **Four layout modes**: Bloom (spiral), Grid (strata), Ridge, and Author lanes
- **Four color fields**: Churn (viridis), Net (red→green), Era (magma), Author (HSL hash)
- Auto-orbit, manual orbit, reset camera
- Focus fly-to on peak or selected commit

### Archaeology 2D Timeline
- Author lanes with consistent hue assignments
- Era bands (strata 1–10) across the top
- Hover for tooltip, click to select and view specimen panel
- Search matches highlighted with teal glow
- Hidden authors faded to background

### Time Slider
- Drill through geological time — reveal commits incrementally from core to surface
- Play/pause animation button
- Strata visualization in the slider track
- Keyboard shortcut: **Space** to play/pause

### Author Filtering
- Toggle individual authors on/off in the control deck
- Filtered commits omitted from both 3D and 2D views
- Hidden authors appear faded in archaeology view

### Commit Search
- Filter by message, author name, or commit SHA
- Matching commits glow teal in the archaeology view
- Works with synthetic and live data

### Control Deck
- Repo owner/name input, token field, commit count selector
- Layout and color mode selectors
- Author toggle chips and search input
- Export screenshot, reset camera
- All inputs work in both views

### Real File Diffs
- Click a commit in archaeology view fetches files and patches from the GitHub REST API
- Cached per SHA to avoid redundant requests
- Files listed inline in the specimen panel with add/del counts

### Share URLs
- Query parameters (`owner`, `name`, `layout`, `color`, `view`, `max`) synced automatically
- Send a link to share your exact view state

### Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Space` | Play / pause time slider |
| `1` | Bloom layout |
| `2` | Grid (strata) layout |
| `3` | Ridge layout |
| `F` | Fly to tallest peak |
| `R` | Reset camera |
| `Esc` | Clear selection, stop play |

---

## Tech Stack

| Layer | Library |
|-------|---------|
| Rendering | React Three Fiber, Three.js, @react-three/drei |
| 2D Timeline | Canvas 2D API |
| Charts | Recharts (activity seismograph) |
| API | GitHub GraphQL v4 + REST v3 |
| Build | Vite 5, @vitejs/plugin-react |
| Fonts | Space Grotesk (headings), JetBrains Mono (UI) |

---

## Getting Started

```bash
# install
npm install

# run dev server
npm run dev

# build for production
npm run build

# preview production build
npm run preview
```

### Usage

1. **Open** `http://localhost:5173`
2. **Enter** a GitHub personal access token (Settings → Developer settings → Tokens — no scopes needed for public repos)
3. **Type** an owner and repo name (e.g. `vercel` / `next.js`)
4. **Click** "⛏ fetch repository"
5. **Switch** to Archaeology view to see the 2D timeline
6. **Click** a commit to inspect file diffs

Or just hit **⟳ demo** to generate synthetic data immediately.

---

## Architecture

```
App.jsx                 — Root component: control deck, state, data fetching
├── TopographyScene.jsx  — Lazy-loaded 3D scene (Canvas, Terrain, CameraRig)
│   ├── Terrain          — 10k+ instanced mesh with damped morph animation
│   ├── Ground           — Grid overlay
│   ├── CameraRig        — Camera animation, focus fly-to
│   └── FpsMeter         — Frame rate tracking
└── ArchaeologyView.jsx  — 2D canvas timeline with author lanes, search, file diffs
```

Data flows through a shared pipeline:
1. `fetchRepoCommits()` (GraphQL) or `generateDemo()` → `commits[]`
2. `analyzeCommits()` → `analysis` (heights, widths, strata, churn, author lanes)
3. `computeLayout()` → placement arrays (x, z by layout mode)
4. `computeColors()` → color buffers (by color mode)
5. Both views consume the same structured data.

---

## License

MIT
