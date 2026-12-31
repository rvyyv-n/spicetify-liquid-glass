<div align="center">

<img src="images/brand/logo.svg" alt="Liquid Glass logo" width="84" height="84">

# Liquid Glass

**Spotify, wrapped in Liquid Glass.**

A floating glass player, Dark & Light modes, album-art accents, and spring motion for desktop Spotify.

<p>
  <img src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-1C1C1E?style=flat-square" alt="Platform: Windows, macOS, Linux">
  <img src="https://img.shields.io/badge/Spicetify-2.46%2B-FA2D48?style=flat-square" alt="Spicetify 2.46+">
  <img src="https://img.shields.io/badge/schemes-16%20(Dark%20%26%20Light)%20%2B%20Auto-FA2D48?style=flat-square" alt="16 Color Schemes + Auto">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5E5CE6?style=flat-square" alt="MIT License"></a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> ·
  <a href="#gallery">Gallery</a> ·
  <a href="#features">Features</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

<br>

<img src="images/preview.png" alt="Liquid Glass split preview showing Dark Graphite and Light Frosted modes in Spotify" width="100%">
<br><sub>Dark Graphite &amp; Light Frosted · Floating glass player capsule · Live Control Center popover</sub>

</div>

## Why Liquid Glass

- **Restrained optical glass:** Translucent glass lives strictly on floating navigation and controls (the player capsule, topbar pills, popovers, menus, tooltips, and toasts), leaving track lists, sidebars, and album grids calm and borderless.
- **Live modes & adaptive color:** Switch Dark, Light, or System Auto on the fly, pick from 8 calibrated Apple accents or Dynamic Album-Art Accent (auto-clamped to 4.5:1 contrast), and dial clarity between Liquid, Frosted, and Clear.
- **Built for daily use:** GPU-only spring motion tuned for integrated graphics, self-healing Spotify selectors with a DevTools health check, root Encore token mapping, and Spicetify Marketplace restyling—with zero external dependencies.

## Quick Start

### Requirements

| Dependency | Notes |
| --- | --- |
| Spotify Desktop + [Spicetify](https://spicetify.app) | Tested on Spotify 1.3.14+ and Spicetify 2.46+ |
| External packages | None—pure CSS, INI schemes, and vanilla JavaScript |

### Option A — Spicetify Marketplace

1. Open **Marketplace → Themes** inside Spotify.
2. Search for **Liquid Glass** and click **Install**.
3. Click the sun/moon button (top-left) to toggle Dark/Light or the colored glass orb (top-right) to open Control Center.

### Option B — Standalone Installers

**Windows (PowerShell):**
```powershell
git clone https://github.com/rvyyv-n/spicetify-liquid-glass.git
cd spicetify-liquid-glass
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

**macOS & Linux:**
```bash
git clone https://github.com/rvyyv-n/spicetify-liquid-glass.git
cd spicetify-liquid-glass
chmod +x install.sh
./install.sh
```

> [!NOTE]
> Installing Liquid Glass never modifies your existing Spicetify custom apps or extensions. After updating, hard-reload Spotify (`Ctrl+Shift+R` / `Cmd+Shift+R`) so cached stylesheets refresh cleanly.

<details>
<summary>Installer flags &amp; uninstall</summary>

**Windows (`install.ps1`)** — also accepts GNU-style `--scheme`, `--link`:
- `-Scheme <name>` — set the initial color scheme (default: `Dark`; e.g. `Light`, `Dark-Blue`, `Light-Graphite`)
- `-Link` — create a directory junction instead of copying (ideal for live edits; no admin required)

**macOS / Linux (`install.sh`):**
- `--scheme <name>` — set the initial color scheme (default: `Dark`; e.g. `Light`, `Dark-Blue`, `Light-Graphite`)
- `--link` — symlink the theme folder instead of copying

**Uninstall / Revert:**
```powershell
# Windows
powershell -ExecutionPolicy Bypass -File .\revert.ps1
```
```bash
# macOS & Linux
./revert.sh
```

</details>

## Gallery

<table>
  <tr>
    <td width="50%" align="center">
      <img src="images/dark-artist.png" alt="Liquid Glass Dark Graphite Artist Page with Immersive Hero Gradient" width="100%">
      <br><sub><b>Dark Graphite</b> — Immersive artist hero gradient &amp; floating glass player</sub>
    </td>
    <td width="50%" align="center">
      <img src="images/light-album.png" alt="Liquid Glass Light Frosted Album Page" width="100%">
      <br><sub><b>Light Frosted</b> — Crisp glass capsules &amp; calm borderless album view</sub>
    </td>
  </tr>
</table>

## Features

### Control Center & Customization
- **Dark, Light & System Auto:** Switch instantly from the top-left sun/moon button or pick **Auto** in Control Center with synchronous startup pre-hydration (zero startup flash, zero idle polling). Your accent choice is remembered independently per mode.
- **Auto (Album Art) + 8 Apple Accents:** Match your UI accent dynamically to the playing cover art (clamped to ≥ 4.5:1 WCAG AA contrast with smooth `@property` color cross-fades), or pick from Red, Graphite *(replaces legacy Pink)*, Orange, Blue, Indigo, Purple, Teal, and Green.
- **Clarity Presets:** Choose **Liquid** (luminous translucent glass), **Frosted** (calm matte satin—skips flat-control backdrop blur for peak battery and iGPU performance), or **Clear** (crystalline high-transparency glass).
- **Layout Toggles:** Toggle Artist Hero Gradient, Compact Player, Hover Volume, and individual right-side player buttons (Lyrics, Queue, Connect, Fullscreen, Miniplayer) with automatic capsule rebalancing.

### Floating Player & Spring Motion
- **Floating Liquid Glass Capsule:** Centered concentric player pill with rounded artwork and pages scrolling cleanly underneath.
- **Spring Seek & Hover Volume:** Both the seek bar and Hover Volume use GPU-only `scaleY` swell, knob bloom, and Apple spring curves (with 6px end insets so the knob never clips at 0% or 100%).
- **Tactile Controls:** Tight press compression on floating player and nav buttons, sliding spring pills in Control Center, and spring-animated popovers and context menus (honoring reduced-motion settings).

### Resilience & Deep Integration
- **Self-Healing Selectors & Diagnostics:** Monitors 15 Spotify landmarks and automatically applies structural fallbacks if a Spotify update breaks Spicetify class names. Run `LiquidGlass.diagnose()` in Spotify DevTools anytime to inspect hook health.
- **Root Encore Token Remapping:** Maps Spotify's internal Encore color sets at root so newly added dialogs and surfaces inherit Liquid Glass automatically with zero hardcoded Spotify green leaks.
- **Spicetify Marketplace & Companion Support:** Restyles Marketplace tabs, search, filter pills, cards, tags, and modals to Liquid Glass capsules, and pairs seamlessly with [SpotiVault](https://github.com/rvyyv-n/spotivault) (including full-bleed local lyrics and live Windows Auto Light/Dark detection).

## How It Works

Liquid Glass is a pure frontend Spicetify theme with zero background services and zero telemetry:

```text
color.ini (16 Schemes)  +  user.css (Optical Glass & Encore Tokens)  +  theme.js (Control Center, Auto Accent & Self-Healing Hooks)
```

- **Zero external dependencies:** No bundlers, no third-party libraries, and no network calls except loading album art already displayed by Spotify (and an optional local health check to `127.0.0.1:48721` on Windows only when SpotiVault is installed and Appearance is set to Auto).

## Reference & Help

<details>
<summary>Color schemes &amp; clarity presets</summary>

All 16 schemes in `themes/LiquidGlass/color.ini` stay synced 1:1 with the Control Center runtime:
- **Dark:** `Dark` (Red), `Dark-Graphite`, `Dark-Orange`, `Dark-Blue`, `Dark-Indigo`, `Dark-Purple`, `Dark-Teal`, `Dark-Green`
- **Light:** `Light` (Red), `Light-Graphite`, `Light-Orange`, `Light-Blue`, `Light-Indigo`, `Light-Purple`, `Light-Teal`, `Light-Green`

**Clarity presets:**
- **Clear** — high-transparency crystal glass (`12–14px` blur)
- **Liquid** — balanced luminous Apple Liquid Glass (`18–20px` blur)
- **Frosted** — matte low-GPU finish (skips backdrop blur on flat controls and sidebars)

</details>

<details id="troubleshooting">
<summary>Troubleshooting &amp; diagnostics</summary>

- **Check theme health after a Spotify update:** Open Spotify DevTools (`Ctrl+Shift+I` / `Cmd+Option+I`) and run `LiquidGlass.diagnose()` to see which semantic hooks matched cleanly and which fell back to structural tagging.
- **Auto mode stays Dark on Windows:** Spotify's Windows desktop shell locks standard browser `prefers-color-scheme` to dark. Installing [SpotiVault](https://github.com/rvyyv-n/spotivault) enables live Windows Registry theme detection on focus; macOS and Linux follow system appearance standalone.
- **Changes don't show up after updating:** Run `spicetify apply -n` and press `Ctrl+Shift+R` (`Cmd+Shift+R` on macOS) inside Spotify to clear cached theme assets.
- **Want maximum smoothness on integrated graphics or battery:** Switch Clarity to **Frosted** in Control Center to skip backdrop blur on flat controls and sidebars.

</details>

<details>
<summary>Development &amp; architecture</summary>

```text
spicetify-liquid-glass/
├── themes/LiquidGlass/
│   ├── user.css           # Optical tokens, Encore remap, floating capsule, spring motion & Marketplace styles
│   ├── color.ini          # 16 calibrated Dark & Light schemes
│   └── theme.js           # Control Center popover, Auto theme, WCAG 4.5:1 cover accent & landmark self-healing
├── images/
│   ├── brand/logo.svg     # Liquid Glass vector mark
│   ├── preview.png        # Split Dark/Light hero preview
│   └── dark-artist.png / light-album.png
├── docs/roadmap.md        # Completed passes & history
├── tests/                 # Python manifest/INI/installer tests + Node perf & DOM sandbox suite
├── manifest.json          # Spicetify Marketplace metadata
└── install.{ps1,sh} / revert.{ps1,sh}
```

Run the test suites:
```bash
node --check themes/LiquidGlass/theme.js
node tests/test_theme_perf.mjs
python -m unittest discover -s tests
```

</details>

## Credits

Originally forked and split from [mujtaba-jpj/spicetify-local-vault-liquid-glass](https://github.com/mujtaba-jpj/spicetify-local-vault-liquid-glass) under the [MIT License](LICENSE). Visual direction inspired by Apple Music, macOS Tahoe Liquid Glass, and [Raitofod/spicetify-apple-music-liquid-glass](https://github.com/Raitofod/spicetify-apple-music-liquid-glass). Built for [Spicetify](https://spicetify.app), and designed to pair with [SpotiVault](https://github.com/rvyyv-n/spotivault).
