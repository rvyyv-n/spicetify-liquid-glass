import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function testThemeMutationPerfGuards() {
  const js = fs.readFileSync(path.join(repoRoot, "themes/LiquidGlass/theme.js"), "utf8");
  const css = fs.readFileSync(path.join(repoRoot, "themes/LiquidGlass/user.css"), "utf8");

  assert.ok(js.includes('img.closest(".lv-root")'), "theme.js must skip forced getComputedStyle cover walks inside .lv-root");
  assert.ok(js.includes('classList.contains("am-local-vault")'), "theme.js clearHomeTintBars must short-circuit on SpotiVault / Local Vault");
  assert.ok(js.includes("isTransientUiNode"), "theme.js MutationObserver must filter transient UI mutations");
  assert.ok(js.includes('[data-testid="now-playing-bar"]'), "theme.js must ignore now-playing-bar playback/slider mutations");
  assert.ok(js.includes('document.getElementById("main-view")'), "theme.js topBarStyleObs must stay scoped to #main-view");
  assert.ok(js.includes("n.nodeType === 1"), "theme.js MutationObserver must ignore text-only childList mutations");
  assert.ok(css.includes("--am-spring-open"), "user.css must retain Apple spring motion tokens");
  assert.ok(css.includes("html.am-hover-volume"), "user.css must retain Hover Volume toggle rules");

  console.log("PASS: Liquid Glass theme.js & user.css performance and motion guards verified");
}

testThemeMutationPerfGuards();
