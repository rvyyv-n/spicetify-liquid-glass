# AGENTS.md — Liquid Glass (Spicetify Theme)

## Workspace & Live Runtime

**Liquid Glass** is a standalone Spicetify theme (`themes/LiquidGlass/user.css`, `themes/LiquidGlass/color.ini`, `themes/LiquidGlass/theme.js`) inspired by macOS Tahoe and Apple Music, supporting Dark Graphite & Light Frosted modes across 16 schemes on Windows, macOS, and Linux.

Live environment facts:
- **Zero external dependencies:** Pure CSS (`user.css`), INI schemes (`color.ini`), and vanilla JS (`theme.js`).
- **Marketplace paths:** Root `manifest.json` references `themes/LiquidGlass/{user.css,color.ini,theme.js}` and `images/preview.png`. Keep those paths intact.
- **Windows live runtime:** Installed to `%APPDATA%\spicetify\Themes\LiquidGlass` (via copy or directory junction from `install.ps1 -Link`).
- **macOS / Linux live runtime:** Installed to `~/.config/spicetify/Themes/LiquidGlass` (via copy or symlink from `install.sh --link`).
- **Guardrails:** Leave live Spotify playback untouched when testing. Commit/push only when asked.

## Verification Loop

Run after every edit to verify before replying:
1. `node --check themes/LiquidGlass/theme.js`
2. `node tests/test_theme_perf.mjs`
3. `python -m unittest discover -s tests`
4. `python scripts/check_spotify_selectors.py --missing-only` (after Spotify updates or selector changes; auto-detects Windows/macOS/Linux `xpui` or accepts `--xpui-dir <path>`, supports `--strict` and `--json`)
5. Apply via `spicetify apply` (or `spicetify apply -n` to avoid interrupting live playback, followed by a hard reload `Ctrl+Shift+R` / `Cmd+Shift+R` in Spotify).

## Design Bar & Architecture Gotchas

- **Golden Rule (Minimal Optical Liquid Glass):** Liquid Glass belongs strictly on the floating navigation and control layer (floating player capsule, topbar capsules, popovers, context menus, tooltips, toasts). Keep high-frequency content layers (track lists, sidebars, album grids) calm, airy, and borderless.
- **GPU-only motion:** Never animate `backdrop-filter`, `width`, or `height` on interactive controls (especially Hover Volume and sliders). Use `transform` (`scaleY`, `scale`, `translateX`) and `opacity` with `--am-spring-open` / `--am-spring-close` so integrated GPUs stay locked at 60fps.
- **Inspect live Spotify 1.3.14+ bundles before writing selectors:** Run `python scripts/check_spotify_selectors.py` to audit every key `data-testid`, ARIA landmark, Encore token, and structural hook against the installed `xpui` bundle (auto-detected or via `--xpui-dir`, excluding `user.css`, `theme.js`, and `spicetify-routes-*` so custom assets never mask regressions), and inspect `xpui` (`xpui.js`, `dwp-now-playing-bar.js`, `dwp-panel-section.js`) rather than guessing class names.
- **Notistack error toasts (`user.css`):** `Spicetify.showNotification(msg, true)` uses Notistack's `MaterialDesignContent`, applying solid red styling directly to `.notistack-MuiContent` (`[role="alert"]`). Style `.notistack-MuiContent` directly as Liquid Glass and strip `.notistack-MuiContent > div` (scoping the inner-div rule to `[role="alert"]:not(.notistack-MuiContent) > div`).
- **Auto-hidden scrollbars & Windows chrome:** Keep scrollbars auto-hidden across panes until actively scrolled or grabbed; keep the Windows top-left menu glass pill scoped cleanly to Dark Mode; keep right-panel peek bleed and Home double hairline fixes intact.
- **Performance guards (`theme.js`):** Keep MutationObserver filtering transient UI nodes via `isTransientUiNode` (ignoring `[data-testid="now-playing-bar"]` playback/slider updates and non-element nodes), keep `topBarStyleObs` scoped to `#main-view`, and short-circuit cover walks inside `.lv-root` / `.am-local-vault` so companion apps like SpotiVault stay snappy.

## Roadmap

Track queued theme improvements in `docs/roadmap.md`.
