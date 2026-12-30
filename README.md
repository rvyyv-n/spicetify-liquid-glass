<div align="center">

<img src="images/preview.png" alt="Liquid Glass — Dark Graphite & Light Frosted Spicetify theme for Spotify" width="100%">

# Liquid Glass

**Minimal macOS Tahoe / Apple Music-inspired Liquid Glass theme for Spotify — Dark Graphite & Light Frosted.**

<p>
  <img src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-1C1C1E?style=flat-square" alt="Platform: Windows, macOS, Linux">
  <img src="https://img.shields.io/badge/Spicetify-2.46%2B-FA2D48?style=flat-square" alt="Spicetify 2.46+">
  <img src="https://img.shields.io/badge/schemes-16%20(Dark%20%26%20Light)-FA2D48?style=flat-square" alt="16 Color Schemes">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5E5CE6?style=flat-square" alt="MIT License"></a>
</p>

</div>

---

## Gallery

<table>
  <tr>
    <td width="50%" align="center">
      <img src="images/dark-artist.png" alt="Liquid Glass — Dark Graphite Artist Page with Immersive Hero Gradient" width="100%">
      <br><sub><b>Dark Graphite</b> — Immersive artist hero gradient &amp; floating glass player</sub>
    </td>
    <td width="50%" align="center">
      <img src="images/light-album.png" alt="Liquid Glass — Light Frosted Album Page" width="100%">
      <br><sub><b>Light Frosted</b> — Crisp frosted glass capsules &amp; airy light mode</sub>
    </td>
  </tr>
</table>

---

## Features

- **Restrained Optical Liquid Glass:** Glass lives strictly on the floating navigation and control layer (floating player capsule, topbar capsules, popovers, tooltips, toasts, and context menus) while content surfaces stay calm, airy, and borderless.
- **Dark Graphite, Light Frosted & System Auto:** Switch live anytime from the top-left sun/moon button, or pick `Auto` in Control Center to follow OS appearance live with zero idle CPU and zero startup flash (on Windows, Spotify's CEF host forces `prefers-color-scheme: dark`, so live Windows Auto requires the [SpotiVault](https://github.com/rvyyv-n/spotivault) companion; macOS/Linux follow system appearance standalone) — your accent preference is saved independently per mode.
- **Control Center Appearance Popover:** Click the colored glass dot in the top-right capsule to customize:
  - **Auto (Album Art) + 8 Apple Accents** across **16 schemes** (Dynamic cover-matched accent with 4.5:1 WCAG contrast clamping & smooth `@property` cross-fades, plus Red, Graphite *(replaces legacy Pink)*, Orange, Blue, Indigo, Purple, Teal, Green)
  - **Appearance** (`Dark`, `Light`, `Auto`) & **Glass Clarity** (`Liquid`, `Frosted`, `Clear`) sliding spring controls
  - **Artist Hero Gradient** toggle for immersive artist headers
  - **Compact Player** toggle (tight single-capsule pill that hugs your active controls cleanly)
  - **Hover Volume** spring-physics toggle (compact volume slider that reveals and swells smoothly on hover/drag using GPU-only motion)
  - **Player Buttons** toggles (Lyrics, Queue, Connect, Fullscreen, Miniplayer) with automatic capsule rebalancing
- **Floating Liquid Glass Player:** Concentric floating capsule with rounded artwork, spring-choreographed seek & volume sliders, tactile click compression, and pages scrolling cleanly underneath.
- **Update Resilience & Deep Integration:** Self-healing structural Spotify selectors with a `LiquidGlass.diagnose()` DevTools health check, root Spotify Encore design-token remapping, Spicetify Marketplace Liquid Glass restyling, Frosted-mode flat-control blur skipping, auto-hidden scrollbars, and Liquid Glass Notistack error toasts.
- **Pairs with [SpotiVault](https://github.com/rvyyv-n/spotivault):** Works standalone with zero external dependencies, and pairs seamlessly with our companion cross-platform local music manager.

---

## Install

### Option A — Spicetify Marketplace
1. Open **Marketplace** in Spotify → **Themes**.
2. Search for **Liquid Glass** and click **Install**.
3. Use the top-left sun/moon icon to switch Dark/Light and the top-right colored dot to customize accents and glass clarity.

### Option B — Windows (PowerShell)
Requires [Spicetify](https://spicetify.app). Leaves your existing custom apps and extensions untouched.

```powershell
git clone https://github.com/rvyyv-n/spicetify-liquid-glass.git
cd spicetify-liquid-glass
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

**Windows installer flags:**
- `.\install.ps1 -Scheme Light` (`--scheme Light`) — set the initial color scheme (default: `Dark`)
- `.\install.ps1 -Link` (`--link`) — create a directory junction instead of copying (no admin required)

### Option C — macOS & Linux
Requires [Spicetify](https://spicetify.app). Leaves your existing custom apps and extensions untouched.

```bash
git clone https://github.com/rvyyv-n/spicetify-liquid-glass.git
cd spicetify-liquid-glass
chmod +x install.sh
./install.sh
```

**macOS / Linux installer flags:**
- `./install.sh --scheme Light` — set the initial color scheme (default: `Dark`)
- `./install.sh --link` — symlink the theme folder instead of copying (ideal for live edits)

### Uninstall / Revert
**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File .\revert.ps1
```

**macOS / Linux:**
```bash
./revert.sh
```

---

## Credits
- Originally forked and split from [mujtaba-jpj/spicetify-local-vault-liquid-glass](https://github.com/mujtaba-jpj/spicetify-local-vault-liquid-glass) under the MIT License.
- Visual direction inspired by Apple Music & macOS Tahoe Liquid Glass, and [Raitofod/spicetify-apple-music-liquid-glass](https://github.com/Raitofod/spicetify-apple-music-liquid-glass).
- Built for [Spicetify](https://spicetify.app).
