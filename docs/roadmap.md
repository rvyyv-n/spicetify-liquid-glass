# Roadmap — Liquid Glass (Spicetify Theme)

Active backlog for standalone **Liquid Glass**.

## Completed & Verified

- **Core Liquid Glass Theme (Windows, macOS & Linux)**
  - Dark Graphite & Light Frosted modes across 16 schemes (8 Apple accents) with per-mode accent memory.
  - Control Center appearance popover (accents, Liquid / Frosted / Clear clarity presets, Artist Hero Gradient toggle, Hover Volume toggle, Player Buttons toggles).
  - Floating Liquid Glass player capsule with spring-physics Hover Volume (GPU `scaleY` swell + uniform reveal).
  - Spotify 1.3.14 selector fixes, Windows Light Mode & top-left menu pill polish, auto-hidden scrollbars across all panes, collapsed right-panel peek fix, and Liquid Glass Notistack error toast styling.
  - Standalone cross-platform installers (`install.ps1`, `install.sh`, `revert.ps1`, `revert.sh`) that leave custom apps and extensions untouched.

---

## Queued Passes

### Pass 1 — Theme Polish & Control Center Upgrades
- [ ] **System Auto Light/Dark toggle:** Follow Windows/macOS `prefers-color-scheme` live in Control Center (zero idle CPU, instant switching, no startup flash).
- [ ] **Dynamic Album-Art Accent option:** Optional "Auto (Album Art)" accent swatch alongside the 8 curated Apple accents, with automatic 4.5:1 WCAG contrast clamping and smooth `@property` color cross-fades between tracks.
- [ ] **Spring motion polish:**
  - Match the song seek bar to the volume bar (GPU `scaleY` swell on hover/drag, knob bloom from `0.55`, smooth accent transition, 6px end insets).
  - Add tight tactile click compression (`0.92–0.96` scale) on floating player & nav controls.
  - Upgrade Control Center popover open/close, clarity segmented control (sliding glass pill), toggle switches, and context-menu entrance to snappy Apple spring curves (keeping content lists calm and instant).

### Pass 2 — Update Resilience & Performance
- [ ] **Self-healing structural selectors + DevTools diagnostic check:** Detect missing Spicetify class-map hooks on startup, tag key landmarks via stable structural/ARIA/test-ID markers so the theme survives Spotify updates on day 1, and expose a console helper reporting hook status.
- [ ] **Performance & contrast cleanup:**
  - Skip heavy `backdrop-filter` on flat controls when Liquid Glass clarity is off.
  - Cap unbounded startup DOM retry loops in `theme.js`.
  - Align remaining Dark-Orange and Light-Teal accent contrast values between `color.ini` and `theme.js`.

### Pass 3 — Deep Integration *(Lower Priority)*
- [ ] **Root Spotify Encore design-token remapping:** Map Spotify's internal Encore color variables at root so newly introduced dialogs and surfaces inherit the palette automatically.
- [ ] **Spicetify Marketplace restyle:** Match Marketplace cards, tabs, and filter pills to Liquid Glass capsules.
