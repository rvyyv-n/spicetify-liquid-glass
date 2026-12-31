# Roadmap — Liquid Glass (Spicetify Theme)

Active backlog for standalone **Liquid Glass**.

## Completed & Verified

- **Core Liquid Glass Theme (Windows, macOS & Linux)**
  - Dark Graphite & Light Frosted modes across 16 schemes (8 Apple accents) with per-mode accent memory.
  - Control Center appearance popover (accents, Liquid / Frosted / Clear clarity presets, Artist Hero Gradient toggle, Hover Volume toggle, Player Buttons toggles).
  - Floating Liquid Glass player capsule with spring-physics Hover Volume (GPU `scaleY` swell + uniform reveal).
  - Spotify 1.3.14 selector fixes, Windows Light Mode & top-left menu pill polish, auto-hidden scrollbars across all panes, collapsed right-panel peek fix, and Liquid Glass Notistack error toast styling.
  - Light/Frosted artist & Cinema/Fullscreen fixes: Frosted Light artist-page player pill, Artist Pick `<section>` smoked-glass contrast fix, tightened adaptive artist title shadow, Cinema Mode `am-artist-immersive` + top-bar separation, Fullscreen top-bar z-index fix, and `/local-vault/lyrics` full-bleed lyrics integration.
  - Standalone cross-platform installers (`install.ps1`, `install.sh`, `revert.ps1`, `revert.sh`) that leave custom apps and extensions untouched.

---

## Completed Passes

### Pass 1 — Theme Polish & Control Center Upgrades
- [x] **System Auto Light/Dark toggle:** Follow Windows/macOS `prefers-color-scheme` live in Control Center (`Dark` / `Light` / `Auto` sliding segment, zero idle CPU, instant switching, synchronous pre-hydration with zero startup flash).
- [x] **Dynamic Album-Art Accent option:** Optional "Auto (Album Art)" swatch alongside the 8 curated Apple accents, with automatic 4.5:1 WCAG contrast clamping against both surface and button ink, monochrome Graphite tone fallback, and smooth `@property` color cross-fades between tracks.
- [x] **Spring motion polish:**
  - Matched the song seek bar to the volume bar (GPU `scaleY` swell on hover/drag, knob bloom from `0.55`, smooth accent transition, 6px end insets, scoped strictly to `[data-testid="now-playing-bar"]`).
  - Added tight tactile click compression (`0.92–0.95` scale) on floating player & nav controls.
  - Upgraded Control Center popover open/close, Appearance & Clarity segmented controls (GPU sliding glass pill), toggle switches, and context-menu entrance to snappy Apple spring curves (respecting `prefers-reduced-motion`).

### Pass 2 — Update Resilience & Performance
- [x] **Self-healing structural selectors + DevTools diagnostic check:** Detect missing Spicetify class-map hooks on startup, tag key landmarks via stable structural/ARIA/test-ID markers (`.am-npb-*`, `.am-vol-slider`, `.am-topbar`, `.am-main-scroller`, `.am-sidebar-header`) so the theme survives Spotify updates on day 1, and expose `window.LiquidGlass.diagnose()`.
- [x] **Performance & contrast cleanup:**
  - Skip heavy `backdrop-filter` on flat matte controls when Liquid Glass clarity is set to Frosted (keeping Liquid and Clear explicitly user-controlled even when Windows desktop transparency is disabled).
  - Cap all startup DOM retry loops in `theme.js` with `retryUntil()` (timer cancellation + mutation-driven late recovery, zero idle loops).
  - Aligned Dark-Orange (`on-accent = 111114`) and Light-Teal (`007A99` / `00627B` / `FFFFFF`, >= 4.5:1 WCAG AA contrast) between `color.ini` and `theme.js` with 100% automated parity checks across all 16 schemes.

### Pass 3 — Deep Integration
- [x] **Root Spotify Encore design-token remapping:** Mapped Spotify's internal Encore color sets (`.encore-dark-theme`, `.encore-light-theme`, `.encore-bright-accent-set`, `.encore-positive-set`, `.encore-inverted-*`) at root before specialized rules so newly introduced dialogs and surfaces inherit Liquid Glass automatically with zero Spotify green leaks.
- [x] **Spicetify Marketplace restyle:** Matched Marketplace tabs, search bar, sort/filter pills, cards, tags, install buttons, and settings/snippet modals to Liquid Glass capsules while keeping the card grid calm and borderless.

### v2 Pass 1 — CI & Spotify Selector Canary
- [x] **GitHub Actions CI (`.github/workflows/ci.yml`):** Run `node --check themes/LiquidGlass/theme.js`, `node tests/test_theme_perf.mjs`, and `python -m unittest discover -s tests` on a Windows, macOS, and Linux matrix for every push and PR.
- [x] **Spotify selector canary script (`scripts/check_spotify_selectors.py`):** Zero-dependency read-only Python script that scans the locally installed Spotify `xpui` bundle (auto-detecting Windows/macOS/Linux paths or accepting `--xpui-dir`, supporting unpacked directories and `.spa` archives) and reports pass/missing status for every key `data-testid`, ARIA landmark, Encore token, and structural hook used by `theme.js` and `user.css` (~0.3s against Spotify 1.3.14). Documented in `AGENTS.md` and covered by mock-bundle unit tests in `tests/test_selector_canary.py`.
- [x] **v1.0.0 release readiness:** Verified `manifest.json`, cross-platform installers (`install.{ps1,sh}`, `revert.{ps1,sh}` + LF/CRLF line endings), all 16 schemes (hex completeness & `theme.js` parity), assets, and test suites ahead of tagging `v1.0.0`.
