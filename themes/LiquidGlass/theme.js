/*
 * Liquid Glass — Theme Runtime (v2.4)
 *  - True Dark & Light Liquid Glass mode detection (data-am-mode) + System Auto Light/Dark
 *  - Dynamic Album-Art Accent with WCAG 4.5:1 contrast clamping & smooth @property cross-fades
 *  - Ambient album-art glass aura & smooth cover sync (full fallback chain)
 *  - Control-Center Liquid Glass Popover (Auto + 8 Apple accents, Appearance, Clarity, Player layout)
 *  - Self-healing Spotify structural landmarks + DevTools diagnostic helper (window.LiquidGlass.diagnose)
 *  - Resilient macOS / Windows / Linux / Spotify 1.3.x DOM tagging:
 *      * Strips Home page dynamic olive/brown wash behind filter chips (.am-clear-bg)
 *      * Detects expanded Cover Art lightbox modals (.am-image-modal) so they float cleanly
 *      * Rounds square covers cleanly (.am-r12) without touching circular artist images
 */

(function liquidGlass() {
  const AM_OS = (() => {
    const plat = String(
      (typeof navigator !== "undefined" &&
        (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent)) ||
        ""
    ).toLowerCase();
    if (plat.includes("win")) return "windows";
    if (plat.includes("mac")) return "macos";
    return "linux";
  })();
  document.documentElement.dataset.amOs = AM_OS;

  const COVER_SELECTOR = "#main-view img, #Desktop_LeftSidebar_Id img, #Desktop_PanelContainer_Id img";
  const COVER_RADII = new Set(["4px", "6px", "8px"]);
  const PREFS_KEY = "am-pro-glass-prefs";
  const PLAYER_BUTTON_ITEMS = [
    { key: "lyrics", label: "Lyrics", defaultOn: true },
    { key: "queue", label: "Queue", defaultOn: true },
    { key: "connect", label: "Connect to a device", defaultOn: true },
    { key: "fullscreen", label: "Fullscreen", defaultOn: true },
    { key: "miniplayer", label: "Miniplayer", defaultOn: false },
  ];

  function normalizePlayerButtons(raw) {
    const out = {};
    for (const item of PLAYER_BUTTON_ITEMS) {
      out[item.key] = raw && typeof raw[item.key] === "boolean" ? raw[item.key] : item.defaultOn;
    }
    return out;
  }

  // Load glass preferences before flagViews()/waitForHistory() can run synchronously
  function loadGlassPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      return {
        clarity: ["liquid", "frosted", "clear"].includes(saved.clarity) ? saved.clarity : "liquid",
        aura: saved.aura !== false,
        hoverVolume: saved.hoverVolume === true,
        compactPlayer: saved.compactPlayer === true,
        playerButtons: normalizePlayerButtons(saved.playerButtons),
      };
    } catch {
      return {
        clarity: "liquid",
        aura: true,
        hoverVolume: false,
        compactPlayer: false,
        playerButtons: normalizePlayerButtons(null),
      };
    }
  }

  // [maxWidth, centerWidth, volumeWidth, rightGap] indexed by visible extra button count (0..5).
  // Keeps the 3-column grid (1fr | center | 1fr) strictly centered while tightening the capsule
  // proportionally when buttons are hidden without over-stretching the volume slider.
  const PLAYER_LAYOUTS = [
    [624, 260, 96, 0],
    [660, 264, 92, 2],
    [698, 268, 86, 2],
    [738, 272, 82, 2],
    [784, 276, 74, 0],
    [818, 276, 66, 0],
  ];

  // Compact Hug capsule layouts (toggled via "Compact Player"): hugs visible controls tightly
  // with zero dead horizontal void while keeping Play/Pause centered, artist names unclipped,
  // and Hover Volume unclipped.
  const COMPACT_PLAYER_LAYOUTS = [
    [568, 212, 62, 0],
    [586, 216, 62, 0],
    [608, 220, 62, 0],
    [644, 226, 60, 0],
    [692, 232, 56, 0],
    [740, 236, 54, 0],
  ];

  let glassPrefs = loadGlassPrefs();
  function applyGlassPrefs(next) {
    const mergedButtons = next.playerButtons
      ? normalizePlayerButtons({ ...glassPrefs.playerButtons, ...next.playerButtons })
      : glassPrefs.playerButtons;
    glassPrefs = { ...glassPrefs, ...next, playerButtons: mergedButtons };
    const html = document.documentElement;
    html.dataset.amClarity = glassPrefs.clarity;
    html.dataset.amAura = glassPrefs.aura ? "on" : "off";
    html.classList.toggle("am-hover-volume", Boolean(glassPrefs.hoverVolume));
    html.classList.toggle("am-compact-player", Boolean(glassPrefs.compactPlayer));
    let visibleExtra = 0;
    for (const item of PLAYER_BUTTON_ITEMS) {
      const enabled = Boolean(glassPrefs.playerButtons[item.key]);
      html.classList.toggle("am-hide-btn-" + item.key, !enabled);
      if (enabled) visibleExtra++;
    }
    const table = glassPrefs.compactPlayer ? COMPACT_PLAYER_LAYOUTS : PLAYER_LAYOUTS;
    const [maxW, centerW, volW, rGap] = table[Math.min(table.length - 1, visibleExtra)];
    html.style.setProperty("--am-npb-max", maxW + "px");
    html.style.setProperty("--am-npb-center", centerW + "px");
    html.style.setProperty("--am-vol-w", volW + "px");
    html.style.setProperty("--am-npb-rgap", rGap + "px");
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(glassPrefs));
    } catch {}
  }
  applyGlassPrefs(glassPrefs);

  // Shared scheme & dynamic-accent state declared early so startup hooks never hit TDZ
  const root = document.documentElement;
  const MAX_COVER_COLOR_CACHE = 64;
  const coverColorCache = new Map();
  let dynamicAccentRgb = null;
  let dynamicAccentReqId = 0;
  let dynamicAccentCanvas = null;
  let base = null;
  let baseAccent = "Red";
  let mode = "Dark";
  let modeSource = "manual"; // "manual" | "system"
  let accent = "Red";
  let sig = "";
  let accentsByMode = {};

  // Bounded startup retry registry so missing DOM hooks never spin forever.
  // Re-invoking with the same name cancels any prior timer, and timed_out hooks
  // self-recover cleanly on real DOM mutations via retryTimedOutHooks() (zero idle polling).
  const startupState = {};
  const retryTimers = {};
  const retryCallbacks = {};
  function retryUntil(name, fn, { intervalMs = 300, maxAttempts = 40 } = {}) {
    if (retryTimers[name]) {
      clearTimeout(retryTimers[name]);
      delete retryTimers[name];
    }
    retryCallbacks[name] = fn;
    let attempts = 0;
    startupState[name] = { status: "pending", attempts: 0, maxAttempts };
    const tick = () => {
      delete retryTimers[name];
      attempts += 1;
      startupState[name].attempts = attempts;
      if (fn()) {
        startupState[name].status = "ok";
        delete retryCallbacks[name];
        return;
      }
      if (attempts >= maxAttempts) {
        startupState[name].status = "timed_out";
        return;
      }
      retryTimers[name] = setTimeout(tick, intervalMs);
    };
    tick();
  }

  function retryTimedOutHooks() {
    for (const [name, state] of Object.entries(startupState)) {
      if (state.status !== "timed_out") continue;
      const fn = retryCallbacks[name];
      if (!fn) continue;
      state.attempts += 1;
      if (fn()) {
        state.status = "ok";
        delete retryCallbacks[name];
      }
    }
  }

  // Self-healing structural landmark hooks (survive Spotify class-map drops on day 1)
  function findNowPlayingSlots() {
    const bar = document.querySelector('[data-testid="now-playing-bar"]');
    if (!bar) return null;
    const ctrl = bar.querySelector('[data-testid="player-controls"]');
    const widget = bar.querySelector('[data-testid="now-playing-widget-v2"], [data-testid="cover-art-container"]');
    const vol = bar.querySelector('[data-testid="volume-bar"]');
    let grid = bar.querySelector(".main-nowPlayingBar-nowPlayingBar");
    if (!grid && ctrl) {
      for (let el = ctrl.parentElement; el && el !== bar; el = el.parentElement) {
        const kids = [...el.children];
        if (kids.length >= 3 && ((widget && el.contains(widget)) || (vol && el.contains(vol)))) {
          grid = el;
          break;
        }
      }
    }
    if (!grid) return null;
    const kids = [...grid.children];
    const left =
      grid.querySelector(":scope > .main-nowPlayingBar-left") ||
      (widget ? kids.find((c) => c.contains(widget)) : kids[0]) ||
      null;
    const center =
      grid.querySelector(":scope > .main-nowPlayingBar-center") ||
      (ctrl ? kids.find((c) => c.contains(ctrl)) : kids[1]) ||
      null;
    const right =
      grid.querySelector(":scope > .main-nowPlayingBar-right") ||
      (vol ? kids.find((c) => c.contains(vol)) : kids[2]) ||
      null;
    let extra = right?.querySelector(".main-nowPlayingBar-extraControls") || null;
    if (!extra && right && vol) {
      extra = vol.parentElement && right.contains(vol.parentElement) ? vol.parentElement : right;
    }
    let volSlider = vol?.querySelector(".volume-bar__slider-container") || null;
    if (!volSlider && vol) {
      volSlider = [...vol.children].find((c) => c.querySelector('.progress-bar, [data-testid="progress-bar"]')) || null;
    }
    return { bar, grid, left, center, right, extra, vol, volSlider };
  }

  const HOOK_SPECS = [
    {
      id: "globalNav",
      required: true,
      semantic: "#global-nav-bar",
      fallback: () => document.querySelector('header[role="banner"], #global-nav-bar'),
      tag: "am-landmark-nav",
    },
    {
      id: "leftSidebar",
      required: true,
      semantic: "#Desktop_LeftSidebar_Id",
      fallback: () => document.querySelector('#Desktop_LeftSidebar_Id, .Root__nav-bar, nav[aria-label="Main"]'),
      tag: "am-landmark-left-sidebar",
    },
    {
      id: "mainView",
      required: true,
      semantic: "#main-view",
      fallback: () => document.querySelector("#main-view, .Root__main-view"),
      tag: "am-landmark-main-view",
    },
    {
      id: "nowPlayingBar",
      required: true,
      semantic: '[data-testid="now-playing-bar"]',
      fallback: () => document.querySelector('footer[data-testid="now-playing-bar"], [data-testid="now-playing-bar"]'),
      tag: "am-landmark-player",
    },
    {
      id: "nowPlayingGrid",
      required: true,
      semantic: '[data-testid="now-playing-bar"] .main-nowPlayingBar-nowPlayingBar',
      fallback: (getSlots) => getSlots()?.grid || null,
      tag: "am-npb-grid",
    },
    {
      id: "nowPlayingLeft",
      required: true,
      semantic: '[data-testid="now-playing-bar"] .main-nowPlayingBar-left',
      fallback: (getSlots) => getSlots()?.left || null,
      tag: "am-npb-left",
    },
    {
      id: "nowPlayingCenter",
      required: true,
      semantic: '[data-testid="now-playing-bar"] .main-nowPlayingBar-center',
      fallback: (getSlots) => getSlots()?.center || null,
      tag: "am-npb-center",
    },
    {
      id: "nowPlayingRight",
      required: true,
      semantic: '[data-testid="now-playing-bar"] .main-nowPlayingBar-right',
      fallback: (getSlots) => getSlots()?.right || null,
      tag: "am-npb-right",
    },
    {
      id: "nowPlayingExtra",
      required: true,
      semantic: '[data-testid="now-playing-bar"] .main-nowPlayingBar-extraControls',
      fallback: (getSlots) => getSlots()?.extra || null,
      tag: "am-npb-extra",
    },
    {
      id: "volumeSlider",
      required: false,
      semantic: '[data-testid="now-playing-bar"] .volume-bar__slider-container',
      fallback: (getSlots) => getSlots()?.volSlider || null,
      tag: "am-vol-slider",
    },
    {
      id: "topBar",
      required: false,
      semantic: "#main-view .main-topBar-container",
      fallback: () => document.querySelector("#main-view header"),
      tag: "am-topbar",
    },
    {
      id: "topBarBg",
      required: false,
      semantic: "#main-view .main-topBar-background",
      fallback: () => document.querySelector("#main-view header > div:first-child"),
      tag: "am-topbar-bg",
    },
    {
      id: "mainScroller",
      required: true,
      semantic: ".main-view-container__scroll-node > [data-overlayscrollbars-viewport]",
      fallback: () => document.querySelector("#main-view [data-overlayscrollbars-viewport]"),
      tag: "am-main-scroller",
    },
    {
      id: "leftSidebarHeader",
      required: false,
      semantic: "#Desktop_LeftSidebar_Id .main-yourLibraryX-header",
      fallback: () => document.querySelector("#Desktop_LeftSidebar_Id header"),
      tag: "am-sidebar-header",
    },
    {
      id: "historyButtons",
      required: false,
      semantic: "#global-nav-bar .main-globalNav-historyButtons",
      fallback: () => document.querySelector("#global-nav-bar .am-history"),
      tag: null,
    },
  ];

  function healStructuralLandmarks() {
    let cachedSlots = undefined;
    const getSlots = () => {
      if (cachedSlots === undefined) cachedSlots = findNowPlayingSlots();
      return cachedSlots;
    };
    const results = [];
    for (const spec of HOOK_SPECS) {
      const semanticEl = document.querySelector(spec.semantic);
      const fallbackEl = semanticEl || spec.fallback(getSlots);
      if (fallbackEl && spec.tag && !fallbackEl.classList.contains(spec.tag)) {
        fallbackEl.classList.add(spec.tag);
      }
      const status = semanticEl ? "ok" : fallbackEl ? "healed" : "missing";
      results.push({
        id: spec.id,
        required: spec.required,
        status,
        semantic: spec.semantic,
        tag: spec.tag || "",
      });
    }
    return results;
  }

  // ---------------------------------------------------------------------------
  // 1. Cover Rounding + View Flagging + Home Wash & Image Modal Tagging
  // ---------------------------------------------------------------------------
  let tagQueued = false;
  function tagCovers() {
    tagQueued = false;
    document.querySelectorAll(COVER_SELECTOR + ":not([data-am])").forEach((img) => {
      img.dataset.am = "1";
      // Local Vault styles its own covers cleanly; skip forced getComputedStyle walks inside it
      if (img.classList.contains("lv-cover-img") || img.closest(".lv-root")) return;
      for (let el = img, i = 0; el && i < 3; el = el.parentElement, i++) {
        const rad = getComputedStyle(el).borderRadius;
        if (COVER_RADII.has(rad)) el.classList.add("am-r12");
      }
    });
  }

  // Cleanly style Home's sticky filter-chips bar (All / Music / Audiobooks) and kill Spotify's dynamic green/olive wash
  function clearHomeTintBars() {
    if (document.documentElement.classList.contains("am-local-vault")) return;
    const mainView = document.getElementById("main-view");
    const main = mainView?.querySelector("main");
    if (!mainView || !main) return;

    const firstChip = main.querySelector('[data-encore-id="chip"]');
    const isHome = document.documentElement.classList.contains("am-home") || Boolean(main.querySelector('[data-testid="home-ads-container"]'));

    if (firstChip) {
      const chipVisible = firstChip.getBoundingClientRect().height > 12;
      let el = firstChip.parentElement;
      for (let depth = 0; el && el !== mainView && depth < 9; depth++, el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (cs.position === "sticky") {
          const hasVisibleBar = chipVisible && el.getBoundingClientRect().height >= 28;
          el.classList.toggle("am-chips-sticky", hasVisibleBar);
          for (const child of el.children) {
            if (child.tagName === "DIV" && !child.contains(firstChip) && !child.classList.contains("am-clear-bg")) {
              child.classList.add("am-clear-bg");
            }
          }
        }
      }
    }

    // Geometric sweep on Home: catches ANY full-width dynamic colored/olive wash banner in the top 160px
    // of #main-view regardless of obfuscated class names, inline rgb(), or CSS variables!
    if (isHome) {
      const mvRect = mainView.getBoundingClientRect();
      mainView.querySelectorAll("div").forEach((d) => {
        if (
          d.classList.contains("am-clear-bg") ||
          d.classList.contains("am-chips-sticky") ||
          d.classList.contains("main-view-container") ||
          d.closest('[data-encore-id="chip"]') ||
          d.closest('[data-encore-id="card"]') ||
          d.querySelector("a, h1, h2, h3, img")
        ) {
          return;
        }
        const r = d.getBoundingClientRect();
        if (r.width < mvRect.width * 0.55 || r.height < 16 || r.height > 440) return;
        if (r.top > mvRect.top + 180) return;

        const cs = getComputedStyle(d);
        const hasBg = cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
        const hasGrad = cs.backgroundImage && cs.backgroundImage !== "none";
        const beforeCs = getComputedStyle(d, "::before");
        const afterCs = getComputedStyle(d, "::after");
        const hasPseudoBg =
          (beforeCs.backgroundColor && beforeCs.backgroundColor !== "rgba(0, 0, 0, 0)") ||
          (beforeCs.backgroundImage && beforeCs.backgroundImage !== "none") ||
          (afterCs.backgroundColor && afterCs.backgroundColor !== "rgba(0, 0, 0, 0)") ||
          (afterCs.backgroundImage && afterCs.backgroundImage !== "none");

        if (hasBg || hasGrad || hasPseudoBg) {
          d.classList.add("am-clear-bg");
        }
      });
    }
  }

  // Detect expanded Cover Art lightbox dialogs (like clicking an album cover) so we don't box them in a glass sheet
  function tagImageModals() {
    const dialogs = document.querySelectorAll('[role="dialog"], .GenericModal');
    if (!dialogs.length) return;
    dialogs.forEach((dlg) => {
      if (dlg.classList.contains("lv-modal") || dlg.closest(".lv-portal")) return;
      const shouldTag =
        !dlg.querySelector("input, textarea, select, form") &&
        (() => {
          const imgs = [...dlg.querySelectorAll("img")];
          if (!imgs.length) return false;
          const buttons = dlg.querySelectorAll("button");
          const textLen = (dlg.textContent || "").trim().length;
          const hasLargeCover = imgs.some((img) => {
            const r = img.getBoundingClientRect();
            const attrW = parseInt(img.getAttribute("width") || "0", 10);
            return r.width >= 240 || img.naturalWidth >= 240 || attrW >= 240;
          });
          return hasLargeCover || (buttons.length <= 2 && textLen < 80);
        })();

      if (dlg.classList.contains("am-image-modal") !== shouldTag) {
        dlg.classList.toggle("am-image-modal", shouldTag);
      }
    });
  }

  let currentCoverUri = "";
  let currentCoverHttpUrl = "";
  function extractCssCoverUrl() {
    const raw = document.documentElement.style.getPropertyValue("--am-cover") || "";
    const m = raw.match(/url\(\s*["']?((?:https?:\/\/|data:image\/)[^"')]+)["']?\s*\)/i);
    return m ? m[1] : "";
  }

  function syncCover() {
    const item =
      window.Spicetify?.Player?.data?.item ||
      window.Spicetify?.Platform?.PlayerAPI?.getState?.()?.item;
    const meta = item?.metadata || {};
    const uri =
      meta.image_xlarge_url ||
      meta.image_large_url ||
      meta.image_url ||
      meta.image_small_url ||
      "";
    if (!uri) return;
    if (uri.startsWith("spotify:localfileimage:")) {
      currentCoverUri = uri;
      const cssUrl = extractCssCoverUrl();
      const isLocalArtUrl = Boolean(cssUrl && !/^https?:\/\/i\.scdn\.co\//i.test(cssUrl));
      if (isLocalArtUrl) {
        if (cssUrl !== currentCoverHttpUrl) {
          currentCoverHttpUrl = cssUrl;
          if (accent === "Auto") updateDynamicAccent(cssUrl);
        }
      } else {
        if (cssUrl) {
          root.style.removeProperty("--am-cover");
          root.classList.remove("am-has-cover");
        }
        if (currentCoverHttpUrl || dynamicAccentRgb) {
          currentCoverHttpUrl = "";
          dynamicAccentRgb = null;
          if (accent === "Auto") applyPaletteVars(buildPalette(mode, "Auto"), "Auto");
        }
      }
      return;
    }
    if (uri === currentCoverUri) return;
    currentCoverUri = uri;
    const url = uri.startsWith("spotify:image:")
      ? "https://i.scdn.co/image/" + uri.split(":").pop()
      : uri;
    currentCoverHttpUrl = url;
    document.documentElement.style.setProperty("--am-cover", `url("${url}")`);
    document.documentElement.classList.add("am-has-cover");
    if (accent === "Auto") updateDynamicAccent(url);
  }

  function flagViews() {
    const root = document.documentElement.classList;
    const cinema = document.querySelector('[style*="--cinema-mode-bg-color-from"]');
    const isCinemaOpen = Boolean(cinema || document.querySelector(".Root__cinema-view"));
    const pathname = window.Spicetify?.Platform?.History?.location?.pathname || "";
    root.toggle("am-cinema", isCinemaOpen);
    root.toggle(
      "am-lyrics",
      pathname === "/lyrics" ||
        pathname === "/local-vault/lyrics" ||
        (Boolean(cinema) && !cinema.style.getPropertyValue("--cinema-mode-bg-image"))
    );
    if (cinema) queueViews();

    const hasCanvas = [
      ...document.querySelectorAll('#Desktop_PanelContainer_Id video, #Desktop_PanelContainer_Id img[alt=""]'),
    ].some((el) => {
      const box = el.getBoundingClientRect();
      return box.width > 200 && (el.tagName === "VIDEO" || box.height > box.width);
    });
    root.toggle("am-canvas", hasCanvas);

    // Detect Artist page & extract the ARTIST's own hero banner photo (or artist avatar for
    // bannerless artists like Kanye West). Never check beforeNode.height since Spotify makes
    // .before-scroll-node height: 0 with an absolutely-positioned child!
    const mainView = document.getElementById("main-view");
    const artistMain = mainView?.querySelector("main") || null;
    const isArtistRoute = pathname.startsWith("/artist/") || Boolean(document.querySelector('[data-testid="artist-page"]'));
    let heroUrl = "";
    let hasBeforeBanner = false;
    if (isArtistRoute) {
      const beforeNode = document.querySelector(".before-scroll-node");
      if (beforeNode) {
        for (const el of beforeNode.querySelectorAll("*")) {
          const inlineBg = el.style?.backgroundImage || "";
          const compBg = getComputedStyle(el).backgroundImage || "";
          const match = (inlineBg + " " + compBg).match(
            /url\(\s*(?:"((?:https?:\/\/|data:image\/)[^"]+)"|'((?:https?:\/\/|data:image\/)[^']+)'|((?:https?:\/\/|data:image\/)[^)\s]+))\s*\)/i
          );
          const extracted = match && (match[1] || match[2] || match[3]);
          if (extracted) {
            heroUrl = extracted;
            hasBeforeBanner = true;
            break;
          }
          if (el.tagName === "IMG" && el.src && !el.src.includes("equaliser")) {
            heroUrl = el.src;
            hasBeforeBanner = true;
            break;
          }
        }
      }
      if (!heroUrl && artistMain) {
        const headerImg = artistMain.querySelector('[data-testid="entity-header"] img, img');
        if (headerImg?.src && !headerImg.src.includes("equaliser")) heroUrl = headerImg.src;
      }
    }
    const hasHeroBanner = Boolean(isArtistRoute && !isCinemaOpen && heroUrl && glassPrefs.aura);
    root.toggle("am-artist-has-banner", Boolean(isArtistRoute && !isCinemaOpen && hasBeforeBanner));
    root.toggle("am-hero-banner", hasHeroBanner);
    root.toggle("am-artist-immersive", hasHeroBanner);
    if (hasHeroBanner) {
      const cssVal = `url("${heroUrl.replace(/"/g, '\\"')}")`;
      if (document.documentElement.style.getPropertyValue("--am-artist-hero") !== cssVal) {
        document.documentElement.style.setProperty("--am-artist-hero", cssVal);
      }

      // Use #main-view main directly (Spotify 1.3.13 doesn't always use section[data-testid="artist-page"]!)
      if (artistMain && mainView) {
        const mvW = mainView.getBoundingClientRect().width || 800;
        artistMain.querySelectorAll("div:not(.am-clear-bg), span:not(.am-glass-pill), section:not(.am-glass-pill)").forEach((d) => {
          const bg = getComputedStyle(d).backgroundColor || "";
          // Catch small solid-white pills (like Artist Pick "Posted By ...") so they don't go white-on-white
          const r = d.getBoundingClientRect();
          if (bg === "rgb(255, 255, 255)" && r.height > 14 && r.height <= 46 && r.width > 40 && r.width < 340 && !d.closest("button[data-testid='play-button']")) {
            d.classList.add("am-glass-pill");
            return;
          }
          if (
            d.tagName !== "DIV" ||
            d.classList.contains("am-clear-bg") ||
            d.closest("button") ||
            d.closest('[data-encore-id="card"]') ||
            d.closest('[data-encore-id="chip"]') ||
            d.closest('[data-testid="artist-about-card"]')
          ) {
            return;
          }
          if (r.width < mvW * 0.5 || r.height < 80) return;
          if (bg.startsWith("rgb(") || (bg.startsWith("rgba(") && parseFloat(bg.split(",")[3]) > 0.8)) {
            d.classList.add("am-clear-bg");
          }
        });

        // Measure the REAL gap between the artist header text (monthly listeners / h1)
        // and the Play/Pause + Following action row, and pull the content block up to a clean 24px gap!
        const h1 = artistMain.querySelector("h1");
        if (h1) {
          const h1Rect = h1.getBoundingClientRect();
          // Find action bar via testid OR by locating the big Play/Pause button below h1
          const actionAnchor =
            artistMain.querySelector('[data-testid="action-bar-row"] [data-testid="play-button"]') ||
            artistMain.querySelector('[data-testid="action-bar-row"]') ||
            [...artistMain.querySelectorAll("button")].find((b) => {
              const r = b.getBoundingClientRect();
              return r.top > h1Rect.bottom + 10 && r.width >= 44 && r.height >= 44;
            });

          if (actionAnchor && h1Rect.height > 10) {
            const actionTop = actionAnchor.getBoundingClientRect().top;

            // Find the lowest text line belonging to the header (e.g. "3.1M monthly listeners")
            let headerBlock = h1.parentElement;
            while (headerBlock && headerBlock.parentElement && headerBlock.parentElement !== artistMain && !headerBlock.parentElement.contains(actionAnchor)) {
              headerBlock = headerBlock.parentElement;
            }
            let textBottom = h1Rect.bottom;
            if (headerBlock) {
              headerBlock.querySelectorAll("h1, span, p, div").forEach((el) => {
                if (el.children.length === 0 && el.textContent?.trim()) {
                  const r = el.getBoundingClientRect();
                  if (r.height > 0 && r.bottom > textBottom && r.bottom < actionTop + 260) {
                    textBottom = r.bottom;
                  }
                }
              });
            }

            // Find the highest container holding actionAnchor (and Popular, Discography, etc.) without containing h1
            let contentBlock = actionAnchor.parentElement;
            while (contentBlock && contentBlock.parentElement && contentBlock.parentElement !== artistMain && !contentBlock.parentElement.contains(h1)) {
              contentBlock = contentBlock.parentElement;
            }

            if (contentBlock && !contentBlock.contains(h1)) {
              const prevLift = parseFloat(contentBlock.dataset.amLift || "0") || 0;
              const naturalGap = actionTop + prevLift - textBottom;
              const desiredGap = 24;
              const nextLift = naturalGap > desiredGap + 6 ? Math.min(260, Math.round(naturalGap - desiredGap)) : 0;
              if (Math.abs(nextLift - prevLift) > 3) {
                contentBlock.dataset.amLift = String(nextLift);
                if (nextLift > 0) {
                  contentBlock.style.setProperty("margin-top", `-${nextLift}px`, "important");
                } else {
                  contentBlock.style.removeProperty("margin-top");
                }
              }
            }
          }
        }
      }
    }

    clearHomeTintBars();
    tagImageModals();
  }

  function syncTopBar(bg) {
    const parent = bg.parentElement;
    if (!parent) return;
    const nextVal = document.documentElement.classList.contains("am-main-scrolled")
      ? "1"
      : (() => {
          const op = parseFloat(bg.style.opacity);
          return Number.isNaN(op) ? "0" : String(Math.min(1, op * 2.6));
        })();
    if (parent.style.getPropertyValue("--am-tb") !== nextVal) {
      parent.style.setProperty("--am-tb", nextVal);
    }
  }

  // Tail spacer calculation so every scroll column ends cleanly above the floating capsule
  const GAP = 26;
  const SCROLLERS =
    ".main-view-container__scroll-node > [data-overlayscrollbars-viewport], " +
    "#Desktop_LeftSidebar_Id [data-overlayscrollbars-viewport], " +
    "#Desktop_PanelContainer_Id [data-overlayscrollbars-viewport]";

  function alignEnd(scroller, retry) {
    if (
      scroller.clientHeight < 200 ||
      scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - scroller.clientHeight
    ) {
      return;
    }
    let box = scroller.firstElementChild;
    if (box?.classList.contains("main-view-container__scroll-node-child")) {
      box = box.lastElementChild;
      if (document.documentElement.classList.contains("am-lyrics")) {
        box = box?.lastElementChild?.children[1] || box;
      }
    }
    const last = box?.lastElementChild;
    if (!last) return;

    const contentEnd = last.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(last).marginBottom) || 0);
    const view = scroller.getBoundingClientRect();
    let end = 0;
    let faded = false;

    const walk = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 3) return n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        const r = n.getBoundingClientRect();
        if (!r.width && !r.height) return NodeFilter.FILTER_SKIP;
        return r.bottom < contentEnd - 400 && n.scrollHeight <= n.clientHeight + 1
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    });

    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.nodeType === 3 ? n.parentElement : n;
      if (n.nodeType === 1 && !/^(IMG|svg|VIDEO)$/.test(n.tagName)) continue;
      let bottom = 0;
      if (n.nodeType === 3) {
        const range = document.createRange();
        range.selectNodeContents(n);
        bottom = range.getBoundingClientRect().bottom;
      } else if (n.getBoundingClientRect().height > 4) {
        bottom = n.getBoundingClientRect().bottom;
      }
      if (bottom <= end) continue;
      if (el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false) {
        faded = true;
        continue;
      }
      end = bottom;
    }

    if (faded && !retry) setTimeout(() => alignEnd(scroller, true), 450);
    if (!end || Math.abs(contentEnd - end) > 320) return;

    const capsule = document.querySelector('[data-testid="now-playing-bar"] > div:not(.encore-bright-accent-set):not(div + div)');
    const covered = capsule ? Math.max(0, view.bottom - capsule.getBoundingClientRect().top) : 96;
    const style = getComputedStyle(box);
    const after =
      box.scrollHeight > box.clientHeight + 1
        ? 0
        : (parseFloat(style.paddingBottom) || 0) +
          (/flex|grid/.test(style.display) ? parseFloat(style.rowGap) || 0 : 0);
    const height = Math.round(Math.min(300, Math.max(0, GAP + covered - (contentEnd - end) - after))) + "px";
    if (scroller.style.getPropertyValue("--am-tail") !== height) {
      scroller.style.setProperty("--am-tail", height);
    }
  }

  let viewsQueued = 0;
  function queueViews() {
    if (!viewsQueued) {
      viewsQueued = setTimeout(() => {
        viewsQueued = 0;
        retryTimedOutHooks();
        healStructuralLandmarks();
        syncCover();
        flagViews();
        document.querySelectorAll(".main-topBar-background, .am-topbar-bg").forEach(syncTopBar);
        document.querySelectorAll(SCROLLERS + ", .am-main-scroller").forEach((s) => alignEnd(s, false));
      }, 220);
    }
  }

  function isTransientUiNode(node) {
    if (!node || node.nodeType !== 1) return false;
    const id = node.id || "";
    if (id === "lv-nav-tooltip" || id === "am-accent-picker" || id.startsWith("tippy-")) return true;
    if (
      node.matches?.(
        '[role="tooltip"], [data-tippy-root], .tippy-box, [data-floating-ui-portal], [data-encore-id="tooltip"], [data-testid="now-playing-bar"]'
      )
    ) {
      return true;
    }
    return Boolean(
      node.closest?.(
        '[data-testid="now-playing-bar"], [role="tooltip"], [data-tippy-root], .tippy-box, [data-floating-ui-portal], [data-encore-id="tooltip"], #am-accent-picker, .lv-eq'
      )
    );
  }

  new MutationObserver((mutations) => {
    let needsCoverTag = false;
    let needsViewSync = false;
    for (const m of mutations) {
      const t = m.target;
      if (isTransientUiNode(t)) continue;
      for (const n of m.addedNodes) {
        if (n.nodeType === 1 && !isTransientUiNode(n)) {
          needsViewSync = true;
          if (n.tagName === "IMG" || n.querySelector?.("img")) needsCoverTag = true;
          break;
        }
      }
      if (!needsViewSync) {
        for (const n of m.removedNodes) {
          if (n.nodeType === 1 && !isTransientUiNode(n)) {
            needsViewSync = true;
            break;
          }
        }
      }
      if (needsCoverTag && needsViewSync) break;
    }
    if (needsCoverTag && !tagQueued) {
      tagQueued = true;
      requestAnimationFrame(tagCovers);
    }
    if (needsViewSync) queueViews();
  }).observe(document.body, { childList: true, subtree: true });

  // Scope topBar style observation to #main-view so slider pointermove / playback ticks never wake it
  const topBarStyleObs = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target.classList?.contains("main-topBar-background") || m.target.classList?.contains("am-topbar-bg")) {
        syncTopBar(m.target);
      }
    }
  });

  document.addEventListener("load", (e) => {
    if (e.target?.tagName === "IMG" && e.target.closest?.('[role="dialog"], .GenericModal')) {
      queueViews();
    }
  }, true);

  let alignSet = new Set();
  const scrollHideTimers = new WeakMap();
  document.addEventListener(
    "scroll",
    (event) => {
      const target = event.target;
      const host = target?.closest?.("[data-overlayscrollbars]");
      if (host) {
        if (!host.classList.contains("am-scrolling")) host.classList.add("am-scrolling");
        const prev = scrollHideTimers.get(host);
        if (prev) clearTimeout(prev);
        scrollHideTimers.set(
          host,
          setTimeout(() => {
            host.classList.remove("am-scrolling");
            scrollHideTimers.delete(host);
          }, 900)
        );
      }
      if (target?.matches?.(SCROLLERS)) {
        if (!alignSet.size) {
          requestAnimationFrame(() => {
            alignSet.forEach((s) => alignEnd(s, false));
            alignSet = new Set();
          });
        }
        alignSet.add(target);
      }
      if (target?.matches?.(".main-view-container__scroll-node > [data-overlayscrollbars-viewport], .am-main-scroller")) {
        const st = target.scrollTop;
        const scrolled = st > 160;
        document.documentElement.classList.toggle("am-main-scrolled", scrolled);
        const topBar = document.querySelector("#main-view .main-topBar-container, #main-view .am-topbar");
        if (topBar) {
          topBar.style.setProperty("--am-tb", scrolled ? "1" : String(Math.max(0, Math.min(1, (st - 100) / 80))));
        }
      }
      if (target?.matches?.("#Desktop_PanelContainer_Id [data-overlayscrollbars-viewport]")) {
        document.documentElement.classList.toggle("am-panel-scrolled", target.scrollTop > 0);
      }
    },
    { capture: true, passive: true }
  );

  // Startup listeners (topBarStyleObs, playerListener, historyListener, navBarObs) are bound
  // in the bottom bootstrap block once all scheme & color constants are initialized.

  // Specular sheen is kept static in CSS: mutating --am-mx/--am-my on pointermove forced
  // full-capsule style recalc and backdrop-filter repaints on every mouse move.

  // Glass preferences are initialized near the top of the file before flagViews() runs.

  // ---------------------------------------------------------------------------
  // 4. Scheme, Accent & Liquid Glass Control Center Popover
  // ---------------------------------------------------------------------------
  const DARK = {
    text: "FFFFFF",
    subtext: "A6A6AC",
    main: "1F2022",
    "main-elevated": "28292D",
    highlight: "323338",
    "highlight-elevated": "3E3F46",
    sidebar: "252629",
    player: "28292D",
    card: "26272B",
    shadow: "000000",
    "selected-row": "FFFFFF",
    "button-disabled": "54545A",
    "tab-active": "323338",
    notification: "323338",
    "notification-error": "FF453A",
    misc: "54545A",
  };

  const LIGHT = {
    text: "111114",
    subtext: "636369",
    main: "F7F7FA",
    "main-elevated": "FFFFFF",
    highlight: "E6E6EC",
    "highlight-elevated": "D8D8E0",
    sidebar: "F2F2F7",
    player: "FFFFFF",
    card: "FFFFFF",
    shadow: "8E8E93",
    "selected-row": "111114",
    "button-disabled": "C7C7CC",
    "tab-active": "E5E5EA",
    notification: "E5E5EA",
    "notification-error": "FF3B30",
    misc: "C7C7CC",
  };

  const ACCENTS = {
    Red: ["FA2D48", "FF4F68", "FA2D48", "E0203E"],
    Graphite: ["98989D", "AEAEB2", "6E6E73", "545458", "111114", "FFFFFF"],
    Orange: ["FF9F0A", "FFB340", "FF9500", "E08600", "111114"],
    Blue: ["0A84FF", "409CFF", "007AFF", "0062CC"],
    Indigo: ["5E5CE6", "7D7AFF", "5856D6", "4240B8"],
    Purple: ["BF5AF2", "DA8FFF", "AF52DE", "9640C4"],
    Teal: ["40C8E0", "64D2FF", "007A99", "00627B", "111114", "FFFFFF"],
    Green: ["30D158", "5DE07F", "34C759", "28A745", "111114"],
  };

  const SCHEME_KEY = "am-pro-scheme";
  const VERSION = "2.4.0";
  const SUN =
    '<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><circle cx="8" cy="8" r="3"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.1 3.1l1.4 1.4M11.5 11.5l1.4 1.4M3.1 12.9l1.4-1.4M11.5 4.5l1.4-1.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none"/></svg>';
  const MOON =
    '<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><path d="M6.2 1.5A6.5 6.5 0 1 0 14.5 9.8 5.2 5.2 0 0 1 6.2 1.5z"/></svg>';
  const DOT =
    '<svg role="img" height="16" width="16" viewBox="0 0 16 16"><defs><radialGradient id="am-drop-light" cx="32%" cy="26%" r="64%"><stop offset="0" stop-color="#fff" stop-opacity=".72"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="8" cy="8" r="7" style="fill:var(--am-accent,var(--spice-button))"/><circle cx="8" cy="8" r="7" fill="url(#am-drop-light)"/><circle cx="8" cy="8" r="6.6" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width=".75"/></svg>';

  const readHex = (k) => getComputedStyle(root).getPropertyValue("--spice-" + k).trim().replace("#", "").toUpperCase();

  function isHexLight(hex) {
    if (!hex || hex.length !== 6) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 140;
  }

  // ---------------------------------------------------------------------------
  // 4a. WCAG 2.1 Contrast & Dynamic Album-Art Accent Engine
  // ---------------------------------------------------------------------------
  function hexToRgb(hex) {
    const h = String(hex || "").replace("#", "").trim();
    if (h.length !== 6) return [250, 45, 72];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function rgbToHex(r, g, b) {
    return [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return [h / 6, s, l];
  }

  function hslToRgb(h, s, l) {
    const hn = ((h % 1) + 1) % 1;
    if (s <= 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(hn + 1 / 3) * 255),
      Math.round(hue2rgb(hn) * 255),
      Math.round(hue2rgb(hn - 1 / 3) * 255),
    ];
  }

  function relativeLuminance(rgb) {
    const lin = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  }

  function contrastRatio(rgbA, rgbB) {
    const la = relativeLuminance(rgbA);
    const lb = relativeLuminance(rgbB);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  const SURFACE_DARK_ELEVATED = hexToRgb("28292D");
  const SURFACE_LIGHT_MAIN = hexToRgb("F7F7FA");
  const INK_DARK = hexToRgb("111114");
  const INK_LIGHT = hexToRgb("FFFFFF");

  function clampAccentForMode(rgb, targetMode) {
    const isDark = targetMode === "Dark";
    const [h, rawS, rawL] = rgbToHsl(rgb[0], rgb[1], rgb[2]);

    // Monochrome artwork gracefully resolves to Graphite
    if (rawS < 0.09) {
      const g = ACCENTS.Graphite;
      const idx = isDark ? 0 : 2;
      return {
        button: g[idx],
        "button-active": g[idx + 1],
        "on-accent": isDark ? g[4] : g[5],
      };
    }

    const s = Math.max(0.42, Math.min(0.86, rawS));
    const surface = isDark ? SURFACE_DARK_ELEVATED : SURFACE_LIGHT_MAIN;
    const minContrast = 4.55;
    let l = rawL;

    if (isDark) {
      let lo = Math.max(0.32, l);
      let hi = 0.88;
      if (contrastRatio(hslToRgb(h, s, lo), surface) < minContrast) {
        for (let i = 0; i < 18; i++) {
          const mid = (lo + hi) / 2;
          if (contrastRatio(hslToRgb(h, s, mid), surface) >= minContrast) hi = mid;
          else lo = mid;
        }
        l = hi;
      } else {
        l = Math.min(0.76, lo);
      }
    } else {
      let lo = 0.14;
      let hi = Math.min(0.62, l);
      if (contrastRatio(hslToRgb(h, s, hi), surface) < minContrast) {
        for (let i = 0; i < 18; i++) {
          const mid = (lo + hi) / 2;
          if (contrastRatio(hslToRgb(h, s, mid), surface) >= minContrast) lo = mid;
          else hi = mid;
        }
        l = lo;
      } else {
        l = Math.max(0.24, hi);
      }
    }

    const clampedRgb = hslToRgb(h, s, l);
    const hoverRgb = hslToRgb(h, Math.min(0.92, s + 0.04), isDark ? Math.min(0.92, l + 0.07) : Math.max(0.12, l - 0.07));
    const crDarkInk = contrastRatio(clampedRgb, INK_DARK);
    const crLightInk = contrastRatio(clampedRgb, INK_LIGHT);
    const onAccent = crDarkInk >= crLightInk ? "111114" : "FFFFFF";

    return {
      button: rgbToHex(clampedRgb[0], clampedRgb[1], clampedRgb[2]),
      "button-active": rgbToHex(hoverRgb[0], hoverRgb[1], hoverRgb[2]),
      "on-accent": onAccent,
    };
  }

  function extractDominantRgbFromPixels(data) {
    const bins = Array.from({ length: 18 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
    let totalW = 0;
    let avgR = 0;
    let avgG = 0;
    let avgB = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const [h, s, l] = rgbToHsl(r, g, b);
      avgR += r;
      avgG += g;
      avgB += b;
      totalW += 1;
      if (l < 0.09 || l > 0.92 || s < 0.14) continue;
      const midL = 1 - Math.abs(2 * l - 1);
      const w = s * s * (0.35 + 0.65 * midL);
      const idx = Math.min(17, Math.floor(h * 18));
      bins[idx].weight += w;
      bins[idx].r += r * w;
      bins[idx].g += g * w;
      bins[idx].b += b * w;
    }
    let best = null;
    for (const bin of bins) {
      if (!best || bin.weight > best.weight) best = bin;
    }
    if (best && best.weight > 0.01) {
      return [best.r / best.weight, best.g / best.weight, best.b / best.weight];
    }
    if (totalW > 0) return [avgR / totalW, avgG / totalW, avgB / totalW];
    return hexToRgb(ACCENTS.Red[0]);
  }

  function applyPaletteVars(p, accName = accent) {
    for (const k of Object.keys(p)) {
      root.style.setProperty("--spice-" + k, "#" + p[k].toLowerCase());
      root.style.setProperty(
        "--spice-rgb-" + k,
        [0, 2, 4].map((n) => parseInt(p[k].slice(n, n + 2), 16)).join(",")
      );
    }
    const isGraphiteTone =
      accName === "Graphite" ||
      (accName === "Auto" && (p.button === ACCENTS.Graphite[0] || p.button === ACCENTS.Graphite[2]));
    if (isGraphiteTone) root.dataset.amAccentTone = "graphite";
    else delete root.dataset.amAccentTone;
  }

  function updateDynamicAccent(url) {
    const targetUrl = url || currentCoverHttpUrl || extractCssCoverUrl();
    if (!targetUrl) return;
    const cached = coverColorCache.get(targetUrl);
    if (cached) {
      ++dynamicAccentReqId;
      dynamicAccentRgb = cached;
      if (accent === "Auto") applyPaletteVars(buildPalette(mode, "Auto"), "Auto");
      return;
    }
    const reqId = ++dynamicAccentReqId;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      if (reqId !== dynamicAccentReqId) return;
      try {
        if (!dynamicAccentCanvas) {
          dynamicAccentCanvas = document.createElement("canvas");
          dynamicAccentCanvas.width = 24;
          dynamicAccentCanvas.height = 24;
        }
        const ctx = dynamicAccentCanvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.clearRect(0, 0, 24, 24);
        ctx.drawImage(img, 0, 0, 24, 24);
        const rgb = extractDominantRgbFromPixels(ctx.getImageData(0, 0, 24, 24).data);
        if (coverColorCache.size >= MAX_COVER_COLOR_CACHE) {
          const oldest = coverColorCache.keys().next().value;
          coverColorCache.delete(oldest);
        }
        coverColorCache.set(targetUrl, rgb);
        dynamicAccentRgb = rgb;
        if (accent === "Auto") applyPaletteVars(buildPalette(mode, "Auto"), "Auto");
      } catch {
        // Opaque/tainted image: retain current fallback accent cleanly
      }
    };
    img.src = targetUrl;
  }

  // ---------------------------------------------------------------------------
  // 4b. System Auto Light/Dark (zero idle CPU, zero startup flash)
  //     Spotify's Windows CEF host forces prefers-color-scheme: dark regardless
  //     of Windows' AppsUseLightTheme setting. When SpotiVault's local companion
  //     is installed, Auto reads the live Windows theme from /api/health on
  //     startup, Auto toggle, and window focus (zero idle polling; standalone
  //     installs never touch localhost and fall back cleanly to matchMedia).
  // ---------------------------------------------------------------------------
  const SYSTEM_MQL =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: light)")
      : null;
  let cachedCompanionMode = null; // "Light" | "Dark" | null
  let companionThemeInFlight = false;
  let lastCompanionThemeCheck = 0;

  function hasLocalVaultCompanion() {
    const cfg = window.Spicetify?.Config;
    if (Array.isArray(cfg?.custom_apps) && cfg.custom_apps.includes("local-vault")) return true;
    if (Array.isArray(cfg?.extensions) && cfg.extensions.some((e) => String(e).includes("local-vault"))) return true;
    return Boolean(document.getElementById("lv-search-browse-btn"));
  }

  function getSystemMode() {
    if (SYSTEM_MQL?.matches) return "Light";
    if (
      AM_OS === "windows" &&
      hasLocalVaultCompanion() &&
      (cachedCompanionMode === "Light" || cachedCompanionMode === "Dark")
    ) {
      return cachedCompanionMode;
    }
    return "Dark";
  }

  function syncSystemThemeFromCompanion({ force = false } = {}) {
    if (modeSource !== "system" || AM_OS !== "windows") return;
    if (typeof fetch !== "function" || !hasLocalVaultCompanion()) return;
    const now = Date.now();
    if (companionThemeInFlight || (!force && now - lastCompanionThemeCheck < 1500)) return;
    companionThemeInFlight = true;
    lastCompanionThemeCheck = now;
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 1200) : 0;
    Promise.resolve()
      .then(() =>
        fetch("http://127.0.0.1:48721/api/health", {
          cache: "no-store",
          signal: ctrl?.signal,
        })
      )
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => {
        const raw = typeof data?.system_theme === "string" ? data.system_theme.toLowerCase() : "";
        if (raw !== "light" && raw !== "dark") return;
        const resolved = raw === "light" ? "Light" : "Dark";
        const changed = cachedCompanionMode !== resolved;
        cachedCompanionMode = resolved;
        if (modeSource === "system" && (resolved !== mode || changed)) {
          applyScheme(resolved, accentsByMode[resolved] || accent, "system", { skipCompanionProbe: true });
          placeButtons();
          syncPickerControls();
        }
      })
      .catch(() => {})
      .finally(() => {
        if (timer) clearTimeout(timer);
        companionThemeInFlight = false;
      });
  }

  function isValidAccent(name) {
    return name === "Auto" || Boolean(ACCENTS[name]);
  }

  function buildPalette(target, accName) {
    const isDark = target === "Dark";
    if (accName === "Auto") {
      const clamped = dynamicAccentRgb
        ? clampAccentForMode(dynamicAccentRgb, target)
        : (() => {
            const fb = ACCENTS[baseAccent] || ACCENTS.Red;
            const idx = isDark ? 0 : 2;
            return {
              button: fb[idx],
              "button-active": fb[idx + 1],
              "on-accent": isDark ? fb[4] || "FFFFFF" : fb[5] || fb[4] || "FFFFFF",
            };
          })();
      return {
        ...(isDark ? DARK : LIGHT),
        ...clamped,
      };
    }
    const a = ACCENTS[accName] || ACCENTS.Red;
    const idx = isDark ? 0 : 2;
    const onAccent = isDark ? (a[4] || "FFFFFF") : (a[5] || a[4] || "FFFFFF");
    return {
      ...(isDark ? DARK : LIGHT),
      button: a[idx],
      "button-active": a[idx + 1],
      "on-accent": onAccent,
    };
  }

  function persistScheme() {
    try {
      localStorage.setItem(
        SCHEME_KEY,
        JSON.stringify({
          sig,
          mode,
          modeSource,
          accent,
          accents: accentsByMode,
          ...(cachedCompanionMode ? { lastSystemMode: cachedCompanionMode } : {}),
        })
      );
    } catch {}
  }

  function applyScheme(target, accName, nextModeSource = modeSource, { skipCompanionProbe = false } = {}) {
    modeSource = nextModeSource === "system" ? "system" : "manual";
    mode = modeSource === "system" ? getSystemMode() : target === "Light" ? "Light" : "Dark";
    accent = isValidAccent(accName) ? accName : "Red";
    accentsByMode[mode] = accent;
    root.dataset.amMode = mode === "Light" ? "light" : "dark";
    root.dataset.amModeSource = modeSource;
    root.dataset.amAccent = accent.toLowerCase();

    applyPaletteVars(buildPalette(mode, accent));
    if (accent === "Auto") updateDynamicAccent();
    persistScheme();
    if (modeSource === "system" && !skipCompanionProbe) {
      syncSystemThemeFromCompanion({ force: true });
    }
  }

  // Synchronous pre-hydration before first paint so System Auto / saved Light/Dark never flashes
  (function prehydrateScheme() {
    try {
      const saved = JSON.parse(localStorage.getItem(SCHEME_KEY) || "null");
      if (!saved) return;
      if (saved.lastSystemMode === "Light" || saved.lastSystemMode === "Dark") {
        cachedCompanionMode = saved.lastSystemMode;
      }
      const preSource = saved.modeSource === "system" ? "system" : "manual";
      const preMode = preSource === "system" ? getSystemMode() : saved.mode === "Light" ? "Light" : saved.mode === "Dark" ? "Dark" : null;
      if (!preMode) return;
      const preAcc = isValidAccent(saved.accent) ? saved.accent : "Red";
      modeSource = preSource;
      mode = preMode;
      accent = preAcc;
      root.dataset.amMode = preMode === "Light" ? "light" : "dark";
      root.dataset.amModeSource = preSource;
      root.dataset.amAccent = preAcc.toLowerCase();
      applyPaletteVars(buildPalette(preMode, preAcc));
    } catch {}
  })();

  if (SYSTEM_MQL) {
    const onSystemThemeChange = () => {
      if (modeSource !== "system") return;
      const sysMode = getSystemMode();
      applyScheme(sysMode, accentsByMode[sysMode] || accent, "system", { skipCompanionProbe: true });
      placeButtons();
      syncPickerControls();
    };
    if (typeof SYSTEM_MQL.addEventListener === "function") {
      SYSTEM_MQL.addEventListener("change", onSystemThemeChange);
    } else if (typeof SYSTEM_MQL.addListener === "function") {
      SYSTEM_MQL.addListener(onSystemThemeChange);
    }
  }

  // Zero-polling Windows OS theme sync: re-check companion only when returning focus to Spotify
  addEventListener("focus", () => {
    if (modeSource === "system") syncSystemThemeFromCompanion();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && modeSource === "system") syncSystemThemeFromCompanion();
  });

  function tryInitSchemeOnce() {
    const saved = (() => {
      try {
        return JSON.parse(localStorage.getItem(SCHEME_KEY) || "null");
      } catch {
        return null;
      }
    })();

    // Temporarily sample the underlying colors.css base scheme without triggering flash if already hydrated
    const prevInline = {};
    for (const k of Object.keys(buildPalette("Dark", "Red"))) {
      prevInline["--spice-" + k] = root.style.getPropertyValue("--spice-" + k);
      prevInline["--spice-rgb-" + k] = root.style.getPropertyValue("--spice-rgb-" + k);
      root.style.removeProperty("--spice-" + k);
      root.style.removeProperty("--spice-rgb-" + k);
    }
    const main = readHex("main");
    const btn = readHex("button");
    if (!main || !btn) {
      for (const [k, v] of Object.entries(prevInline)) {
        if (v) root.style.setProperty(k, v);
      }
      return false;
    }

    base = isHexLight(main) ? "Light" : "Dark";
    root.dataset.amMode = base === "Light" ? "light" : "dark";
    root.dataset.amModeSource = "manual";
    baseAccent = Object.keys(ACCENTS).find((n) => ACCENTS[n][base === "Dark" ? 0 : 2] === btn) || "Red";
    root.dataset.amAccent = baseAccent.toLowerCase();
    if (baseAccent === "Graphite") root.dataset.amAccentTone = "graphite";
    else delete root.dataset.amAccentTone;
    sig = main + btn;
    mode = base;
    modeSource = "manual";
    accent = baseAccent;
    accentsByMode = { [base]: baseAccent };

    if (saved && saved.sig === sig) {
      accentsByMode = {};
      for (const m of ["Dark", "Light"]) {
        if (isValidAccent(saved.accents?.[m])) accentsByMode[m] = saved.accents[m];
      }
      const nextSource = saved.modeSource === "system" ? "system" : "manual";
      const nextMode = nextSource === "system" ? getSystemMode() : saved.mode === "Light" ? "Light" : "Dark";
      const nextAcc = isValidAccent(saved.accent) ? saved.accent : accentsByMode[nextMode] || baseAccent;
      applyScheme(nextMode, nextAcc, nextSource);
    } else if (saved) {
      persistScheme();
    }

    closePicker(true);
    placeButtons();
    return true;
  }

  function initScheme() {
    retryUntil("schemeInit", tryInitSchemeOnce, { intervalMs: 250, maxAttempts: 45 });
  }

  new MutationObserver((mutations) => {
    if (mutations.some((m) => [...m.addedNodes].some((n) => n.matches?.("style.marketplaceScheme")))) {
      initScheme();
    }
  }).observe(document.body, { childList: true });

  const LEFT_SEL = "#global-nav-bar > div:first-of-type > div > div:not(:empty):not(.custom-navlinks-scrollable_container)";
  const RIGHT_SEL = "#global-nav-bar > div:last-of-type > div:first-child > div:first-child";

  function tagOnly(cls, box) {
    document.querySelectorAll("#global-nav-bar ." + cls).forEach((b) => {
      if (b !== box) b.classList.remove(cls);
    });
    box?.classList.add(cls);
  }

  function isWindowsMenuButton(btn) {
    if (!btn) return false;
    const label = (btn.getAttribute("aria-label") || btn.title || "").trim().toLowerCase();
    const tid = (btn.getAttribute("data-testid") || "").toLowerCase();
    return (
      tid.includes("menu") ||
      btn.getAttribute("aria-haspopup") === "menu" ||
      label === "menu" ||
      label === "more" ||
      label === "main menu"
    );
  }

  function tagHistory() {
    const box =
      document.querySelector("#global-nav-bar .main-globalNav-historyButtons") ||
      [...document.querySelectorAll(LEFT_SEL)].find((el) => {
        if (el.querySelector('form, input, [data-testid="user-widget-link"]')) return false;
        const directBtns = [...el.querySelectorAll(":scope > button")].filter(
          (b) => b.id !== "am-scheme-switch" && !isWindowsMenuButton(b)
        );
        if (directBtns.length < 2) return false;
        const hasNavBtn = directBtns.some((b) => {
          const lbl = (b.getAttribute("aria-label") || "").toLowerCase();
          const tid = (b.getAttribute("data-testid") || "").toLowerCase();
          return tid.includes("back") || tid.includes("forward") || lbl.includes("back") || lbl.includes("forward");
        });
        return hasNavBtn || directBtns.length === 2;
      });
    tagOnly("am-history", box);
    return box;
  }

  function findActions() {
    const avatar = document.querySelector('#global-nav-bar [data-testid="user-widget-link"]');
    for (let el = avatar; el && el.id !== "global-nav-bar"; el = el.parentElement) {
      for (let s = el.previousElementSibling; s; s = s.previousElementSibling) {
        if (s.tagName === "DIV" && s.querySelector(":scope > button")) return s;
      }
    }
    return avatar ? null : document.querySelector(RIGHT_SEL);
  }

  function tagActions() {
    const box = findActions();
    tagOnly("am-actions", box);
    const holders = [];
    const avatar = document.querySelector('#global-nav-bar [data-testid="user-widget-link"]');
    for (let el = avatar?.parentElement; box && el && el.id !== "global-nav-bar"; el = el.parentElement) {
      if (el.contains(box)) holders.push(el);
    }
    document.querySelectorAll("#global-nav-bar .am-avatar-box").forEach((b) => {
      if (!holders.includes(b)) b.classList.remove("am-avatar-box");
    });
    holders.forEach((el) => el.classList.add("am-avatar-box"));
    return box;
  }

  let switcher, switchTip, dot, dotTip;
  function makeButton(id, onclick) {
    const b = document.createElement("button");
    b.id = id;
    b.style.setProperty("-webkit-app-region", "no-drag");
    b.onclick = onclick;
    return [b, window.Spicetify?.Tippy?.(b, { content: "", ...Spicetify.TippyProps })];
  }

  function dress(b, tip, like, label, icon, tipText = label) {
    b.className = like.className;
    b.setAttribute("aria-label", label);
    if (tip) tip.setContent(tipText);
    else b.title = tipText;
    const wrap = like.firstElementChild?.tagName === "SPAN" ? like.firstElementChild.className : "";
    b.innerHTML = wrap ? `<span aria-hidden="true" class="${wrap}">${icon}</span>` : icon;
  }

  function placeButtons() {
    const right = tagActions();
    const left = tagHistory();
    const arrow = left?.querySelector(":scope > button");
    if (arrow) {
      if (!switcher) {
        [switcher, switchTip] = makeButton("am-scheme-switch", () => {
          const to = mode === "Dark" ? "Light" : "Dark";
          applyScheme(to, accentsByMode[to] || accent, "manual");
          placeButtons();
          syncPickerControls();
        });
      }
      dress(switcher, switchTip, arrow, mode === "Dark" ? "Switch to Light Glass" : "Switch to Dark Glass", mode === "Dark" ? SUN : MOON);
      if (switcher.parentElement !== left) left.append(switcher);
    }

    const bell = right?.querySelector(":scope > button:not(#am-accent-switch)");
    if (bell) {
      if (!dot) {
        [dot, dotTip] = makeButton("am-accent-switch", (e) => {
          e.stopPropagation();
          picker ? closePicker() : openPicker();
        });
      }
      dress(dot, dotTip, bell, "Liquid Glass Appearance", DOT, "Liquid Glass · v" + VERSION);
      dot.setAttribute("aria-haspopup", "true");
      dot.setAttribute("aria-expanded", picker ? "true" : "false");
      if (dot.parentElement !== right || right.firstElementChild !== dot) right.prepend(dot);
    }
  }

  let picker = null;
  let closingPicker = null;
  let pickerCloseTimer = 0;
  let tips = [];

  function syncPickerControls() {
    if (!picker) return;
    const modeIdx = modeSource === "system" ? 2 : mode === "Light" ? 1 : 0;
    const modeSeg = picker.querySelector('[data-am-seg="mode"]');
    if (modeSeg) {
      modeSeg.style.setProperty("--am-seg-idx", String(modeIdx));
      modeSeg.querySelectorAll(".am-seg-btn").forEach((btn, i) => {
        btn.classList.toggle("active", i === modeIdx);
      });
    }
    const clarityOpts = ["liquid", "frosted", "clear"];
    const clarityIdx = Math.max(0, clarityOpts.indexOf(glassPrefs.clarity));
    const claritySeg = picker.querySelector('[data-am-seg="clarity"]');
    if (claritySeg) {
      claritySeg.style.setProperty("--am-seg-idx", String(clarityIdx));
      claritySeg.querySelectorAll(".am-seg-btn").forEach((btn, i) => {
        btn.classList.toggle("active", i === clarityIdx);
      });
    }
    picker.querySelectorAll(".am-swatch-btn").forEach((btn) => {
      const name = btn.dataset.amSwatch || "";
      btn.setAttribute("aria-checked", String(name === accent));
      if (name !== "Auto" && ACCENTS[name]) {
        btn.style.setProperty("--am-swatch", "#" + ACCENTS[name][mode === "Dark" ? 0 : 2]);
        if (name === "Graphite" && mode === "Dark") {
          btn.style.setProperty("--am-swatch-dot", "#18181b");
        } else {
          btn.style.removeProperty("--am-swatch-dot");
        }
      }
    });
  }

  function makeSegment(segName, options, activeIndex, onSelect) {
    const row = document.createElement("div");
    row.className = "am-picker-segment";
    row.dataset.amSeg = segName;
    row.style.setProperty("--am-seg-idx", String(Math.max(0, activeIndex)));
    const pill = document.createElement("span");
    pill.className = "am-seg-pill";
    pill.setAttribute("aria-hidden", "true");
    row.append(pill);

    options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "am-seg-btn" + (idx === activeIndex ? " active" : "");
      btn.textContent = opt.label;
      btn.onclick = (e) => {
        e.stopPropagation();
        row.style.setProperty("--am-seg-idx", String(idx));
        row.querySelectorAll(".am-seg-btn").forEach((x, i) => x.classList.toggle("active", i === idx));
        onSelect(opt.id);
      };
      row.append(btn);
    });
    return row;
  }

  function openPicker() {
    closePicker(true);
    dotTip?.hide?.();
    picker = document.createElement("div");
    picker.id = "am-accent-picker";
    picker.style.setProperty("-webkit-app-region", "no-drag");

    const header = document.createElement("div");
    header.className = "am-picker-header";
    header.innerHTML = `<span>Liquid Glass</span><span class="am-picker-ver">v${VERSION}</span>`;
    picker.append(header);

    const swatchRow = document.createElement("div");
    swatchRow.className = "am-swatch-row";
    swatchRow.setAttribute("role", "radiogroup");
    swatchRow.setAttribute("aria-label", "Accent colour");

    const swatchNames = ["Auto", ...Object.keys(ACCENTS)];
    for (const name of swatchNames) {
      const b = document.createElement("button");
      b.className = "am-swatch-btn" + (name === "Auto" ? " am-swatch-auto" : "");
      b.dataset.amSwatch = name;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(name === accent));
      const label = name === "Auto" ? "Auto (Album Art)" : name;
      b.setAttribute("aria-label", label);
      const tip = window.Spicetify?.Tippy?.(b, { content: label, ...Spicetify.TippyProps, placement: "bottom", trigger: "mouseenter" });
      if (tip) tips.push(tip);
      else b.title = label;
      if (name !== "Auto") {
        b.style.setProperty("--am-swatch", "#" + ACCENTS[name][mode === "Dark" ? 0 : 2]);
        if (name === "Graphite" && mode === "Dark") {
          b.style.setProperty("--am-swatch-dot", "#18181b");
        }
      }
      b.onclick = (e) => {
        e.stopPropagation();
        applyScheme(mode, name, modeSource);
        placeButtons();
        syncPickerControls();
      };
      swatchRow.append(b);
    }
    picker.append(swatchRow);

    const modeIdx = modeSource === "system" ? 2 : mode === "Light" ? 1 : 0;
    const modeRow = makeSegment(
      "mode",
      [
        { id: "Dark", label: "Dark" },
        { id: "Light", label: "Light" },
        { id: "System", label: "Auto" },
      ],
      modeIdx,
      (id) => {
        if (id === "System") {
          const sysMode = getSystemMode();
          applyScheme(sysMode, accentsByMode[sysMode] || accent, "system");
        } else {
          applyScheme(id, accentsByMode[id] || accent, "manual");
        }
        placeButtons();
        syncPickerControls();
      }
    );
    picker.append(modeRow);

    const clarityOpts = [
      { id: "liquid", label: "Liquid" },
      { id: "frosted", label: "Frosted" },
      { id: "clear", label: "Clear" },
    ];
    const clarityRow = makeSegment(
      "clarity",
      clarityOpts,
      Math.max(0, clarityOpts.findIndex((o) => o.id === glassPrefs.clarity)),
      (id) => {
        applyGlassPrefs({ clarity: id });
      }
    );
    picker.append(clarityRow);

    const auraBtn = document.createElement("button");
    auraBtn.type = "button";
    auraBtn.className = "am-picker-toggle" + (glassPrefs.aura ? " active" : "");
    auraBtn.setAttribute("role", "switch");
    auraBtn.setAttribute("aria-checked", String(glassPrefs.aura));
    auraBtn.innerHTML = `<span>Artist Hero Gradient</span><span class="am-switch-pill"><span></span></span>`;
    auraBtn.onclick = (e) => {
      e.stopPropagation();
      const nextAura = !glassPrefs.aura;
      applyGlassPrefs({ aura: nextAura });
      auraBtn.classList.toggle("active", nextAura);
      auraBtn.setAttribute("aria-checked", String(nextAura));
      flagViews();
    };
    picker.append(auraBtn);

    const btnSectionLabel = document.createElement("div");
    btnSectionLabel.className = "am-picker-section-label";
    btnSectionLabel.textContent = "Player Buttons";
    picker.append(btnSectionLabel);

    const btnGroup = document.createElement("div");
    btnGroup.className = "am-picker-group";
    for (const item of PLAYER_BUTTON_ITEMS) {
      const enabled = Boolean(glassPrefs.playerButtons[item.key]);
      const row = document.createElement("button");
      row.type = "button";
      row.className = "am-picker-toggle" + (enabled ? " active" : "");
      row.setAttribute("role", "switch");
      row.setAttribute("aria-checked", String(enabled));
      row.dataset.amPlayerBtn = item.key;
      row.innerHTML = `<span>${item.label}</span><span class="am-switch-pill"><span></span></span>`;
      row.onclick = (e) => {
        e.stopPropagation();
        const nextVal = !glassPrefs.playerButtons[item.key];
        applyGlassPrefs({ playerButtons: { [item.key]: nextVal } });
        row.classList.toggle("active", nextVal);
        row.setAttribute("aria-checked", String(nextVal));
      };
      btnGroup.append(row);
    }

    const compactRow = document.createElement("button");
    compactRow.type = "button";
    compactRow.className = "am-picker-toggle" + (glassPrefs.compactPlayer ? " active" : "");
    compactRow.setAttribute("role", "switch");
    compactRow.setAttribute("aria-checked", String(glassPrefs.compactPlayer));
    compactRow.innerHTML = `<span>Compact Player</span><span class="am-switch-pill"><span></span></span>`;
    compactRow.onclick = (e) => {
      e.stopPropagation();
      const nextVal = !glassPrefs.compactPlayer;
      applyGlassPrefs({ compactPlayer: nextVal });
      compactRow.classList.toggle("active", nextVal);
      compactRow.setAttribute("aria-checked", String(nextVal));
    };
    btnGroup.append(compactRow);

    const hoverVolRow = document.createElement("button");
    hoverVolRow.type = "button";
    hoverVolRow.className = "am-picker-toggle" + (glassPrefs.hoverVolume ? " active" : "");
    hoverVolRow.setAttribute("role", "switch");
    hoverVolRow.setAttribute("aria-checked", String(glassPrefs.hoverVolume));
    hoverVolRow.innerHTML = `<span>Hover Volume</span><span class="am-switch-pill"><span></span></span>`;
    hoverVolRow.onclick = (e) => {
      e.stopPropagation();
      const nextVal = !glassPrefs.hoverVolume;
      applyGlassPrefs({ hoverVolume: nextVal });
      hoverVolRow.classList.toggle("active", nextVal);
      hoverVolRow.setAttribute("aria-checked", String(nextVal));
    };
    btnGroup.append(hoverVolRow);

    picker.append(btnGroup);

    document.body.append(picker);
    const r = dot.getBoundingClientRect();
    const w = picker.offsetWidth;
    picker.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + "px";
    picker.style.top = r.bottom + 12 + "px";
    dot.setAttribute("aria-expanded", "true");
  }

  function closePicker(immediate = false) {
    if (pickerCloseTimer) {
      clearTimeout(pickerCloseTimer);
      pickerCloseTimer = 0;
    }
    if (closingPicker) {
      closingPicker.remove();
      closingPicker = null;
    }
    if (!picker) return;
    for (const t of tips) t.destroy?.();
    tips = [];
    const el = picker;
    picker = null;
    dot?.setAttribute("aria-expanded", "false");
    if (immediate === true) {
      el.remove();
      return;
    }
    closingPicker = el;
    el.classList.add("am-closing");
    const onAnimEnd = (e) => {
      if (e.target !== el) return;
      finish();
    };
    const finish = () => {
      el.removeEventListener("animationend", onAnimEnd);
      if (pickerCloseTimer) {
        clearTimeout(pickerCloseTimer);
        pickerCloseTimer = 0;
      }
      if (closingPicker === el) closingPicker = null;
      el.remove();
    };
    el.addEventListener("animationend", onAnimEnd);
    pickerCloseTimer = setTimeout(finish, 220);
  }

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (picker && !picker.contains(e.target) && !dot?.contains(e.target)) closePicker();
    },
    true
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (picker && e.key === "Escape") {
        closePicker();
        dot?.focus();
      }
    },
    true
  );
  addEventListener("resize", () => closePicker(true));
  addEventListener("blur", () => closePicker(true));

  let placing = false;
  const navBarObs = new MutationObserver(() => {
    const lost = !switcher?.isConnected || !dot?.isConnected;
    const untagged = !document.querySelector("#global-nav-bar .am-actions") || !document.querySelector("#global-nav-bar .am-history");
    if ((lost || untagged) && !placing) {
      placing = true;
      setTimeout(() => {
        placing = false;
        placeButtons();
      }, 60);
    }
  });
  retryUntil(
    "navBarObs",
    () => {
      const nav = document.getElementById("global-nav-bar");
      if (!nav) return false;
      navBarObs.observe(nav, { childList: true, subtree: true });
      placeButtons();
      return true;
    },
    { intervalMs: 350, maxAttempts: 40 }
  );

  // DevTools diagnostic & runtime control helper: window.LiquidGlass.diagnose()
  function diagnose({ log = true } = {}) {
    const hooks = healStructuralLandmarks();
    const healedHooks = hooks.filter((h) => h.status === "healed").map((h) => h.id);
    const brokenHooks = hooks.filter((h) => h.required && h.status === "missing").map((h) => h.id);
    const missingOptional = hooks.filter((h) => !h.required && h.status === "missing").map((h) => h.id);
    const report = {
      version: VERSION,
      os: AM_OS,
      mode,
      modeSource,
      accent,
      clarity: glassPrefs.clarity,
      healthy: brokenHooks.length === 0,
      healedHooks,
      brokenHooks,
      missingOptional,
      startup: { ...startupState },
      hooks,
    };
    if (log && typeof console !== "undefined") {
      const badge = report.healthy
        ? healedHooks.length
          ? `HEALED (${healedHooks.length} structural fallbacks active)`
          : "HEALTHY"
        : `DEGRADED (${brokenHooks.length} missing required hooks)`;
      console.info(`[Liquid Glass v${VERSION}] ${badge} · mode=${mode} (${modeSource}) · accent=${accent} · clarity=${glassPrefs.clarity}`);
      if (typeof console.table === "function") {
        console.table(hooks.map(({ id, required, status, tag }) => ({ id, required, status, tag })));
      }
    }
    return report;
  }

  window.LiquidGlass = {
    version: VERSION,
    diagnose,
    getPrefs: () => ({
      mode,
      modeSource,
      accent,
      ...glassPrefs,
      playerButtons: { ...glassPrefs.playerButtons },
    }),
    setMode: (nextMode) => {
      if (String(nextMode).toLowerCase() === "auto" || String(nextMode).toLowerCase() === "system") {
        const sys = getSystemMode();
        applyScheme(sys, accentsByMode[sys] || accent, "system");
      } else {
        const resolved = String(nextMode).toLowerCase() === "light" ? "Light" : "Dark";
        applyScheme(resolved, accentsByMode[resolved] || accent, "manual");
      }
      placeButtons();
      syncPickerControls();
    },
    setAccent: (name) => {
      if (!isValidAccent(name)) return false;
      applyScheme(mode, name, modeSource);
      placeButtons();
      syncPickerControls();
      return true;
    },
    setClarity: (clarity) => {
      if (!["liquid", "frosted", "clear"].includes(clarity)) return false;
      applyGlassPrefs({ clarity });
      syncPickerControls();
      return true;
    },
    refreshDynamicAccent: () => {
      if (accent === "Auto") updateDynamicAccent();
    },
    _color: {
      hexToRgb,
      rgbToHex,
      rgbToHsl,
      hslToRgb,
      relativeLuminance,
      contrastRatio,
      clampAccentForMode,
      extractDominantRgbFromPixels,
    },
  };

  // Single post-mount self-check: silent when healthy (optional hooks never spam boot logs)
  setTimeout(() => {
    const rep = diagnose({ log: false });
    const requiredHealed = rep.hooks.filter((h) => h.required && h.status === "healed").map((h) => h.id);
    if (requiredHealed.length || rep.brokenHooks.length) {
      console.info(
        `[Liquid Glass v${VERSION}] Structural fallback active (healed: ${requiredHealed.join(", ") || "none"}; missing: ${rep.brokenHooks.join(", ") || "none"}). Run LiquidGlass.diagnose() for details.`
      );
    }
  }, 2500);

  // Bind all bounded startup observers/listeners after every constant & helper is initialized
  retryUntil(
    "topBarStyleObs",
    () => {
      const mv = document.getElementById("main-view");
      if (!mv) return false;
      topBarStyleObs.observe(mv, { attributes: true, attributeFilter: ["style"], subtree: true });
      return true;
    },
    { intervalMs: 350, maxAttempts: 40 }
  );

  retryUntil(
    "playerListener",
    () => {
      if (!window.Spicetify?.Player?.addEventListener) return false;
      Spicetify.Player.addEventListener("songchange", syncCover);
      syncCover();
      return true;
    },
    { intervalMs: 350, maxAttempts: 45 }
  );

  retryUntil(
    "historyListener",
    () => {
      const history = window.Spicetify?.Platform?.History;
      if (!history) return false;
      const onRoute = (loc) => {
        const cls = document.documentElement.classList;
        cls.toggle("am-home", loc.pathname === "/");
        cls.toggle("am-search", loc.pathname.startsWith("/search"));
        cls.toggle("am-feed", loc.pathname === "/content-feed");
        cls.toggle("am-local-vault", loc.pathname.startsWith("/local-vault"));
        cls.toggle("am-marketplace", loc.pathname.startsWith("/marketplace"));
        flagViews();
      };
      history.listen((loc) => {
        document.documentElement.classList.remove("am-main-scrolled");
        document.querySelector("#main-view .main-topBar-container, #main-view .am-topbar")?.style.setProperty("--am-tb", "0");
        onRoute(loc);
        document
          .querySelector(".main-view-container__scroll-node > [data-overlayscrollbars-viewport], .am-main-scroller")
          ?.style.removeProperty("--am-tail");
        queueViews();
      });
      onRoute(history.location);
      return true;
    },
    { intervalMs: 300, maxAttempts: 45 }
  );

  healStructuralLandmarks();
  tagCovers();
  queueViews();
  initScheme();
})();
