import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const js = fs.readFileSync(path.join(repoRoot, "themes/LiquidGlass/theme.js"), "utf8");
const css = fs.readFileSync(path.join(repoRoot, "themes/LiquidGlass/user.css"), "utf8");

function testThemeMutationPerfGuards() {
  assert.ok(js.includes('img.closest(".lv-root")'), "theme.js must skip forced getComputedStyle cover walks inside .lv-root");
  assert.ok(js.includes('classList.contains("am-local-vault")'), "theme.js clearHomeTintBars must short-circuit on SpotiVault / Local Vault");
  assert.ok(js.includes("isTransientUiNode"), "theme.js MutationObserver must filter transient UI mutations");
  assert.ok(js.includes('[data-testid="now-playing-bar"]'), "theme.js must ignore now-playing-bar playback/slider mutations");
  assert.ok(js.includes('document.getElementById("main-view")'), "theme.js topBarStyleObs must stay scoped to #main-view");
  assert.ok(js.includes("n.nodeType === 1"), "theme.js MutationObserver must ignore text-only childList mutations");
  assert.ok(css.includes("--am-spring-open"), "user.css must retain Apple spring motion tokens");
  assert.ok(css.includes("html.am-hover-volume"), "user.css must retain Hover Volume toggle rules");
  assert.ok(css.includes("html.am-compact-player"), "user.css must include Compact Player toggle rules");
  assert.ok(css.includes(") > :not([data-testid=\"volume-bar\"]),"), "Hover Volume open state must avoid nested :has(~) so injected lyrics buttons never overlap speaker");
  assert.ok(css.includes(".main-nowPlayingWidget-trackInfo"), "user.css must trim Spotify 1.3.14 trackInfo horizontal margins");
  assert.ok(css.includes("transform: scaleY(0.5833);"), "playback progress bar must use GPU-only scaleY hover swell");
  assert.ok(js.includes("Graphite:") && !js.includes("Pink:"), "theme.js must expose Graphite monochrome accent instead of duplicate Pink");
  assert.ok(js.includes("compactPlayer"), "theme.js must persist and toggle Compact Player preference");
  assert.ok(!css.includes("z-index: 8;"), "global-nav-bar must not exceed Spotify's fullscreen/cinema z-index scale");
  assert.ok(
    css.includes('html[data-am-mode="light"][data-am-clarity="frosted"].am-artist-immersive [data-testid="now-playing-bar"]'),
    "Frosted Light artist pages must keep a light floating player pill"
  );
  assert.ok(
    css.includes('[data-testid="artist-pick-with-background-container"] > div > section:first-child'),
    "Artist Pick <section> badge must be styled against white-on-white contrast loss"
  );
  assert.ok(js.includes('root.toggle("am-cinema", isCinemaOpen)'), "theme.js must track am-cinema to suppress artist immersive mode");

  // Pass 1 guards: System Auto, Dynamic Album-Art Accent, @property cross-fade, spring polish
  assert.ok(js.includes("prefers-color-scheme: light"), "theme.js must subscribe to prefers-color-scheme for System Auto Light/Dark");
  assert.ok(js.includes("prehydrateScheme"), "theme.js must pre-hydrate saved/system mode synchronously to prevent startup flash");
  assert.ok(js.includes("clampAccentForMode"), "theme.js must include WCAG 4.5:1 dynamic accent clamping");
  assert.ok(css.includes("@property --am-accent"), "user.css must register @property --am-accent for smooth color cross-fades");
  assert.ok(css.includes("left: 6px;\n  width: calc(100% - 12px);") || css.includes("left: 6px;\r\n  width: calc(100% - 12px);"), "seek bar must include 6px end insets");
  assert.ok(css.includes("scale(0.55)"), "seek bar & volume knobs must bloom from scale(0.55)");
  assert.ok(css.includes(".am-seg-pill"), "Control Center segmented controls must use GPU-only sliding glass pill");
  assert.ok(css.includes("@keyframes am-pop-in") && css.includes("@keyframes am-pop-out"), "Control Center must animate both open and close on spring curves");
  assert.ok(css.includes("@keyframes am-menu-in"), "Context menus must use spring entrance");
  assert.ok(css.includes("prefers-reduced-motion: reduce"), "user.css must respect prefers-reduced-motion");

  // Pass 2 guards: bounded startup retries, self-healing landmarks, frosted flat-control blur skip
  assert.ok(js.includes("function retryUntil("), "theme.js must cap startup DOM retry loops with retryUntil()");
  assert.ok(!/setTimeout\((bindTopBarStyleObs|bindPlayer|waitForHistory|initScheme|bindNavBarObs)\b/.test(js), "theme.js must not have unbounded startup retry loops");
  assert.ok(js.includes("healStructuralLandmarks"), "theme.js must include self-healing structural landmark tagging");
  assert.ok(js.includes("window.LiquidGlass ="), "theme.js must expose window.LiquidGlass diagnostic helper");
  assert.ok(css.includes('html[data-am-clarity="frosted"] [data-encore-id="chip"] > span'), "user.css must skip heavy backdrop-filter on flat controls in Frosted mode");
  assert.ok(css.includes("prefers-reduced-transparency: reduce"), "user.css must respect prefers-reduced-transparency");

  // Pass 3 guards: root Encore token remapping & Spicetify Marketplace restyle
  assert.ok(css.includes(".encore-dark-theme .encore-bright-accent-set"), "user.css must remap root Encore bright-accent tokens");
  assert.ok(css.includes(".marketplace-tabBar-header") && css.includes(".marketplace-installButton"), "user.css must restyle Spicetify Marketplace");
  assert.ok(js.includes('.toggle("am-marketplace", loc.pathname.startsWith("/marketplace"))'), "theme.js must flag /marketplace route");
  // Regression guards from independent review (M1, Low 2, Low 3, Low 4, Low 5)
  assert.ok(
    /html\[data-am-mode="light"\]\[data-am-clarity="frosted"\]\s*\{[\s\S]*?--am-rim:/.test(css),
    "Light Frosted block must redeclare its own light --am-rim so Dark Frosted rim never overrides it"
  );
  assert.ok(css.includes('[data-testid="now-playing-bar"] .playback-progressbar .progress-bar'), "6px seek bar override must stay scoped to now-playing-bar");
  assert.ok(css.includes("#marketplace-update:hover {\n  background-color: var(--am-accent-hover) !important;") || css.includes("#marketplace-update:hover {\r\n  background-color: var(--am-accent-hover) !important;"), "#marketplace-update hover must keep accent hover contrast");
  assert.ok(css.includes('html[data-am-mode="light"][data-am-clarity]'), "prefers-reduced-transparency must override frosted/clear specificity");
  assert.ok(
    css.indexOf("@media (prefers-reduced-transparency: reduce)") > css.indexOf('html[data-am-mode="light"][data-am-clarity="clear"]'),
    "prefers-reduced-transparency block must come AFTER Clear clarity presets so Clear is overridden too"
  );
  assert.ok(css.includes('[data-am-accent-tone="graphite"]'), "Auto monochrome fallback must trigger Graphite switch-thumb/artist-pill contrast rules");
}

function createFakeEl(tag, attrs = {}) {
  const classes = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
  const styleMap = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    nodeType: 1,
    id: attrs.id || "",
    dataset: {},
    attrs: { ...attrs },
    children: [],
    parentElement: null,
    classList: {
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c);
        else classes.delete(c);
        return Boolean(force);
      },
      contains: (c) => classes.has(c),
      get value() { return [...classes].join(" "); },
    },
    style: {
      setProperty: (k, v) => styleMap.set(k, String(v)),
      getPropertyValue: (k) => styleMap.get(k) || "",
      removeProperty: (k) => styleMap.delete(k),
    },
    getAttribute: (k) => el.attrs[k] ?? null,
    setAttribute: (k, v) => { el.attrs[k] = String(v); },
    append(...kids) {
      for (const k of kids) {
        if (!k) continue;
        k.parentElement = el;
        el.children.push(k);
      }
    },
    prepend(k) {
      if (!k) return;
      k.parentElement = el;
      el.children.unshift(k);
    },
    contains(target) {
      if (!target) return false;
      for (let cur = target; cur; cur = cur.parentElement) {
        if (cur === el) return true;
      }
      return false;
    },
    get isConnected() { return true; },
    get firstElementChild() { return el.children[0] || null; },
    get lastElementChild() { return el.children[el.children.length - 1] || null; },
    getBoundingClientRect: () => ({ width: 800, height: 60, top: 0, left: 0, bottom: 60, right: 800 }),
    addEventListener: () => {},
    remove: () => {},
    matches(sel) {
      return sel.split(",").some((part) => matchSimple(el, part.trim()));
    },
    closest(sel) {
      for (let cur = el; cur; cur = cur.parentElement) {
        if (cur.matches(sel)) return cur;
      }
      return null;
    },
    querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const visit = (node) => {
        for (const c of node.children) {
          if (c.matches(sel)) out.push(c);
          visit(c);
        }
      };
      visit(el);
      return out;
    },
  };
  return el;
}

function matchSimple(el, sel) {
  if (!sel) return false;
  if (sel.startsWith(":scope > ")) {
    sel = sel.slice(":scope > ".length);
  }
  const parts = sel.split(/\s+/).filter((p) => p !== ">");
  const leaf = parts[parts.length - 1];
  if (!matchAtom(el, leaf)) return false;
  let cur = el.parentElement;
  for (let i = parts.length - 2; i >= 0; i--) {
    let found = false;
    while (cur) {
      if (matchAtom(cur, parts[i])) {
        found = true;
        cur = cur.parentElement;
        break;
      }
      cur = cur.parentElement;
    }
    if (!found) return false;
  }
  return true;
}

function matchAtom(el, atom) {
  let rest = atom;
  const tagMatch = rest.match(/^[a-zA-Z0-9_-]+/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[0].toUpperCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  const idMatches = [...rest.matchAll(/#([a-zA-Z0-9_-]+)/g)];
  for (const m of idMatches) {
    if (el.id !== m[1]) return false;
  }
  const clsMatches = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
  for (const m of clsMatches) {
    if (!el.classList.contains(m[1])) return false;
  }
  const attrMatches = [...rest.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
  for (const m of attrMatches) {
    const val = el.getAttribute(m[1]);
    if (m[2] === undefined) {
      if (val === null) return false;
    } else if (val !== m[2]) {
      return false;
    }
  }
  return true;
}

async function testRuntimeBehaviorsInSandbox() {
  const storage = new Map();
  let systemIsLight = false;
  const mqlListeners = [];

  // Build a realistic Spotify DOM with Spicetify semantic classes deliberately stripped
  // to verify Pass 2 self-healing structural landmark tagging!
  const htmlEl = createFakeEl("html");
  const bodyEl = createFakeEl("body");
  const globalNav = createFakeEl("div", { id: "global-nav-bar" });
  const leftSidebar = createFakeEl("div", { id: "Desktop_LeftSidebar_Id" });
  leftSidebar.append(createFakeEl("header"));
  const mainView = createFakeEl("div", { id: "main-view" });
  const topHeader = createFakeEl("header");
  topHeader.append(createFakeEl("div"));
  const scroller = createFakeEl("div", { "data-overlayscrollbars-viewport": "" });
  mainView.append(topHeader, scroller);

  const npb = createFakeEl("footer", { "data-testid": "now-playing-bar" });
  const npbGrid = createFakeEl("div"); // semantic .main-nowPlayingBar-nowPlayingBar stripped!
  const npbLeft = createFakeEl("div");
  npbLeft.append(createFakeEl("div", { "data-testid": "now-playing-widget-v2" }));
  const npbCenter = createFakeEl("div");
  npbCenter.append(createFakeEl("div", { "data-testid": "player-controls" }));
  const npbRight = createFakeEl("div");
  const npbExtra = createFakeEl("div");
  const volBar = createFakeEl("div", { "data-testid": "volume-bar" });
  const volSliderWrap = createFakeEl("div");
  volSliderWrap.append(createFakeEl("div", { "data-testid": "progress-bar" }));
  volBar.append(volSliderWrap);
  npbExtra.append(volBar);
  npbRight.append(npbExtra);
  npbGrid.append(npbLeft, npbCenter, npbRight);
  npb.append(npbGrid);

  bodyEl.append(globalNav, leftSidebar, mainView, npb);
  htmlEl.append(bodyEl);

  const timers = [];
  const winListeners = {};
  let songChangeHandler = null;
  let companionSystemTheme = "dark";
  const playerData = {
    item: {
      metadata: {
        image_xlarge_url: "spotify:image:ab67616d0000b273000000000000000000000001",
      },
    },
  };
  const sandbox = {
    console: { info: () => {}, table: () => {}, warn: () => {}, error: () => {} },
    navigator: { platform: "Win32", userAgent: "Windows" },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    matchMedia: (q) => ({
      media: q,
      get matches() { return q.includes("light") ? systemIsLight : !systemIsLight; },
      addEventListener: (_ev, fn) => mqlListeners.push(fn),
    }),
    fetch: async () => ({
      ok: true,
      json: async () => ({ ok: true, system_theme: companionSystemTheme }),
    }),
    Spicetify: {
      Config: { custom_apps: ["local-vault"], extensions: ["local-vault-quickdrop.js"] },
      Player: {
        data: playerData,
        addEventListener: (ev, fn) => {
          if (ev === "songchange") songChangeHandler = fn;
        },
      },
    },
    MutationObserver: class { observe() {} disconnect() {} },
    NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    addEventListener: (ev, fn) => { (winListeners[ev] ||= []).push(fn); },
    innerWidth: 1440,
    getComputedStyle: (el) => ({
      getPropertyValue: (k) => {
        const inline = el.style.getPropertyValue(k);
        if (inline) return inline;
        if (k === "--spice-main") return "#1f2022";
        if (k === "--spice-button") return "#fa2d48";
        return "";
      },
      borderRadius: "0px",
      position: "static",
      backgroundColor: "rgba(0, 0, 0, 0)",
      backgroundImage: "none",
    }),
    document: {
      documentElement: htmlEl,
      body: bodyEl,
      createElement: (tag) => createFakeEl(tag),
      getElementById: (id) => htmlEl.querySelector("#" + id),
      querySelector: (sel) => htmlEl.querySelector(sel),
      querySelectorAll: (sel) => htmlEl.querySelectorAll(sel),
      addEventListener: () => {},
    },
  };
  sandbox.window = sandbox;

  // Booting with Spicetify.Player.data.item ALREADY populated must NEVER throw TDZ ReferenceError (H1 regression)
  vm.runInNewContext(js, sandbox, { filename: "theme.js" });

  assert.ok(sandbox.window.LiquidGlass, "window.LiquidGlass API must be exposed even when Player is loaded at boot");
  assert.equal(typeof songChangeHandler, "function", "songchange listener must bind synchronously when Player is ready");

  // Verify local-track -> streaming-track return updates cover cleanly & clears stale streaming cover (M3 regression)
  const streamUriA = playerData.item.metadata.image_xlarge_url;
  assert.ok(htmlEl.style.getPropertyValue("--am-cover").includes("ab67616d0000b273000000000000000000000001"));
  playerData.item.metadata.image_xlarge_url = "spotify:localfileimage:deadbeef";
  songChangeHandler();
  assert.equal(
    htmlEl.style.getPropertyValue("--am-cover"),
    "",
    "Switching to a local track without local art must clear stale streaming --am-cover"
  );
  assert.equal(htmlEl.classList.contains("am-has-cover"), false, "Stale am-has-cover must clear on local track without art");
  htmlEl.style.setProperty("--am-cover", 'url("http://127.0.0.1:48721/api/art/local")');
  htmlEl.classList.add("am-has-cover");
  songChangeHandler();
  assert.ok(
    htmlEl.style.getPropertyValue("--am-cover").includes("127.0.0.1:48721/api/art/local"),
    "SpotiVault local art URL must be preserved when playing local track"
  );
  playerData.item.metadata.image_xlarge_url = streamUriA;
  songChangeHandler();
  assert.ok(
    htmlEl.style.getPropertyValue("--am-cover").includes("ab67616d0000b273000000000000000000000001"),
    "Returning from local track to streaming track A must restore track A cover"
  );

  // 1. Verify self-healing structural landmark tagging when Spotify drops semantic classes
  const diag = sandbox.window.LiquidGlass.diagnose({ log: false });
  assert.equal(diag.healthy, true, `Expected healthy diagnostics after healing, got broken=${diag.brokenHooks}`);
  for (const hookId of ["nowPlayingGrid", "nowPlayingLeft", "nowPlayingCenter", "nowPlayingRight", "nowPlayingExtra", "volumeSlider", "topBar"]) {
    assert.ok(diag.healedHooks.includes(hookId), `Expected ${hookId} to be structurally healed`);
  }
  assert.ok(npbGrid.classList.contains("am-npb-grid"), "npbGrid must receive .am-npb-grid");
  assert.ok(npbLeft.classList.contains("am-npb-left"), "npbLeft must receive .am-npb-left");
  assert.ok(npbCenter.classList.contains("am-npb-center"), "npbCenter must receive .am-npb-center");
  assert.ok(npbRight.classList.contains("am-npb-right"), "npbRight must receive .am-npb-right");
  assert.ok(npbExtra.classList.contains("am-npb-extra"), "npbExtra must receive .am-npb-extra");
  assert.ok(volSliderWrap.classList.contains("am-vol-slider"), "volSliderWrap must receive .am-vol-slider");
  assert.ok(topHeader.classList.contains("am-topbar"), "topHeader must receive .am-topbar");

  // 2. Verify System Auto Light/Dark live response with zero polling
  sandbox.window.LiquidGlass.setMode("auto");
  assert.equal(htmlEl.dataset.amMode, "dark", "System Auto should start Dark when OS prefers dark");
  assert.equal(htmlEl.dataset.amModeSource, "system", "System Auto should mark data-am-mode-source=system");

  systemIsLight = true;
  mqlListeners.forEach((fn) => fn({ matches: true }));
  assert.equal(htmlEl.dataset.amMode, "light", "System Auto must flip immediately to light on OS theme change");

  systemIsLight = false;
  mqlListeners.forEach((fn) => fn({ matches: false }));
  assert.equal(htmlEl.dataset.amMode, "dark", "System Auto must flip back to dark on OS theme change");

  // 2b. Verify Windows CEF fallback (prefers-color-scheme stuck dark while Windows is Light) via SpotiVault companion
  companionSystemTheme = "light";
  sandbox.window.LiquidGlass.setMode("auto");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(
    htmlEl.dataset.amMode,
    "light",
    "Windows System Auto must resolve Light via SpotiVault companion even when CEF forces prefers-color-scheme: dark"
  );

  // 3. Verify WCAG 4.5:1 dynamic album-art accent clamping across extreme colors in both modes
  const { clampAccentForMode, contrastRatio, hexToRgb, extractDominantRgbFromPixels } = sandbox.window.LiquidGlass._color;
  const darkSurface = hexToRgb("28292D");
  const lightSurface = hexToRgb("F7F7FA");
  const stressColors = [
    [12, 18, 42],     // near-black navy
    [90, 0, 10],      // deep crimson
    [255, 255, 0],    // bright neon yellow
    [255, 220, 230],  // pale pastel pink
    [0, 240, 255],    // electric cyan
    [20, 110, 45],    // dark forest green
    [180, 90, 20],    // warm orange-brown
    [100, 60, 220],   // royal indigo
  ];
  for (const rgb of stressColors) {
    for (const targetMode of ["Dark", "Light"]) {
      const res = clampAccentForMode(rgb, targetMode);
      const surface = targetMode === "Dark" ? darkSurface : lightSurface;
      const btnRgb = hexToRgb(res.button);
      const onRgb = hexToRgb(res["on-accent"]);
      const crSurface = contrastRatio(btnRgb, surface);
      const crOnAccent = contrastRatio(btnRgb, onRgb);
      assert.ok(crSurface >= 4.5, `${targetMode} surface contrast ${crSurface.toFixed(2)} < 4.5 for rgb(${rgb}) -> #${res.button}`);
      assert.ok(crOnAccent >= 4.5, `${targetMode} on-accent contrast ${crOnAccent.toFixed(2)} < 4.5 for rgb(${rgb}) -> #${res.button} / #${res["on-accent"]}`);
    }
  }

  // Monochrome cover art must fall back to Graphite gray cleanly
  assert.equal(clampAccentForMode([128, 128, 128], "Dark").button, "98989D");
  assert.equal(clampAccentForMode([128, 128, 128], "Light").button, "6E6E73");

  // Dominant pixel extractor must prefer vibrant accent over black/white background pixels
  const pixels = new Uint8ClampedArray([
    10, 10, 10, 255,
    12, 12, 12, 255,
    250, 250, 250, 255,
    240, 60, 90, 255,
    235, 50, 85, 255,
  ]);
  const dom = extractDominantRgbFromPixels(pixels);
  assert.ok(dom[0] > 200 && dom[1] < 90, `Expected vibrant crimson dominant pixel, got rgb(${dom.map(Math.round)})`);
}

testThemeMutationPerfGuards();
await testRuntimeBehaviorsInSandbox();
console.log("PASS: Liquid Glass static perf guards + Pass 1-3 runtime sandbox tests verified");
