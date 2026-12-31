#!/usr/bin/env python3
"""Read-only Spotify xpui selector canary for Liquid Glass.

Scans a locally installed Spotify ``xpui`` bundle (unpacked directory or
``xpui.spa`` archive) and verifies every key ``data-testid``, ARIA landmark,
Encore token, and structural/layout hook depended on by
``themes/LiquidGlass/theme.js`` and ``themes/LiquidGlass/user.css``.

Zero external dependencies (Python standard library only).
"""

from __future__ import annotations

import argparse
import configparser
import json
import os
import re
import sys
import time
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Iterator, Sequence

# Exclude non-Spotify / theme-injected assets so patched xpui directories never
# false-positive on Liquid Glass's own user.css / theme.js or localization blobs.
SKIP_DIR_NAMES = frozenset(
    {
        "animations",
        "custom-apps",
        "extensions",
        "fonts",
        "i18n",
        "images",
        "local-vault",
        "lyrics-plus",
        "marketplace",
        "sounds",
        "spotx-helper",
        "videos",
    }
)
SKIP_FILE_NAMES = frozenset(
    {
        "colors.css",
        "css-map.json",
        "spicetifywrapper.js",
        "theme.js",
        "user.css",
    }
)
SKIP_FILE_PREFIXES = ("spicetify-routes-",)
SCANNABLE_EXTENSIONS = frozenset({".js", ".css", ".html"})

# High-signal core bundles scanned first so most checks short-circuit quickly.
PRIORITY_FILE_NAMES = (
    "xpui.js",
    "xpui.css",
    "dwp-now-playing-bar.js",
    "dwp-now-playing-bar.css",
    "dwp-panel-section.js",
    "dwp-panel-section.css",
    "vendor~xpui.js",
    "vendor~xpui.css",
    "index.html",
)


@dataclass(frozen=True)
class SelectorCheck:
    id: str
    category: str  # "data-testid" | "aria" | "structural" | "encore" | "spicetify-class"
    selector: str
    needle: bytes
    pattern: re.Pattern[bytes]
    used_in: str
    severity: str = "required"  # "required" | "healed" | "optional"
    fallback: str = ""
    prefix_window: int = 2


def _testid(name: str, used_in: str, severity: str = "required", fallback: str = "") -> SelectorCheck:
    needle = name.encode("utf-8")
    pat = re.compile(rb'["\']' + re.escape(needle) + rb'["\']')
    return SelectorCheck(
        id=f"testid.{name}",
        category="data-testid",
        selector=f'[data-testid="{name}"]',
        needle=needle,
        pattern=pat,
        used_in=used_in,
        severity=severity,
        fallback=fallback,
    )


def _aria_role(role: str, used_in: str, severity: str = "required", fallback: str = "") -> SelectorCheck:
    needle = role.encode("utf-8")
    pat = re.compile(rb"\brole[\"']?\s*[:=]\s*[\"']" + re.escape(needle) + rb"[\"']")
    return SelectorCheck(
        id=f"aria.role-{role}",
        category="aria",
        selector=f'[role="{role}"]',
        needle=needle,
        pattern=pat,
        used_in=used_in,
        severity=severity,
        fallback=fallback,
        prefix_window=24,
    )


def _dom_id(dom_id: str, used_in: str, severity: str = "required", fallback: str = "") -> SelectorCheck:
    needle = dom_id.encode("utf-8")
    raw = re.escape(needle)
    pat = re.compile(rb'(?:["\']' + raw + rb'["\']|#' + raw + rb"(?![a-zA-Z0-9_-]))")
    return SelectorCheck(
        id=f"id.{dom_id}",
        category="structural",
        selector=f"#{dom_id}",
        needle=needle,
        pattern=pat,
        used_in=used_in,
        severity=severity,
        fallback=fallback,
    )


def _token(
    check_id: str,
    category: str,
    selector: str,
    token: str,
    used_in: str,
    severity: str = "required",
    fallback: str = "",
) -> SelectorCheck:
    needle = token.encode("utf-8")
    raw = re.escape(needle)
    pat = re.compile(rb"(?<![a-zA-Z0-9_-])" + raw + rb"(?![a-zA-Z0-9_-])")
    return SelectorCheck(
        id=check_id,
        category=category,
        selector=selector,
        needle=needle,
        pattern=pat,
        used_in=used_in,
        severity=severity,
        fallback=fallback,
    )


SELECTOR_CHECKS: tuple[SelectorCheck, ...] = (
    # --- data-testid hooks ---
    _testid("now-playing-bar", "theme.js, user.css"),
    _testid("player-controls", "theme.js"),
    _testid("now-playing-widget-v2", "theme.js, user.css"),
    _testid("volume-bar", "theme.js, user.css"),
    _testid("volume-bar-toggle-mute-button", "user.css"),
    _testid("progress-bar", "theme.js, user.css"),
    _testid("playback-progressbar", "user.css"),
    _testid("playback-position", "user.css"),
    _testid("playback-duration", "user.css"),
    _testid("control-button-playpause", "user.css"),
    _testid("control-button-shuffle", "user.css"),
    _testid("control-button-repeat", "user.css"),
    _testid("control-button-queue", "user.css"),
    _testid("lyrics-button", "user.css"),
    _testid("fullscreen-mode-button", "user.css"),
    _testid("pip-toggle-button", "user.css"),
    _testid("cover-art-container", "theme.js, user.css"),
    _testid("cover-art-button", "user.css"),
    _testid("cover-art-image", "user.css"),
    _testid("context-item-info-title", "user.css"),
    _testid("context-item-info-subtitles", "user.css"),
    _testid("user-widget-link", "theme.js"),
    _testid("play-button", "theme.js, user.css"),
    _testid("action-bar-row", "theme.js, user.css"),
    _testid("entity-header", "theme.js, user.css"),
    _testid("entityTitle", "user.css"),
    _testid("adaptiveEntityTitle", "user.css"),
    _testid("artist-page", "theme.js, user.css"),
    _testid("artist-pick-with-background-container", "user.css"),
    _testid("home-page", "user.css"),
    _testid("home-ads-container", "theme.js, user.css"),
    _testid("overscroll-background", "user.css"),
    _testid("lyrics-npv-section", "user.css"),
    # --- ARIA landmarks & roles ---
    _aria_role("dialog", "theme.js, user.css"),
    _aria_role("alert", "user.css"),
    _aria_role("menu", "user.css"),
    _aria_role("menuitem", "user.css"),
    _aria_role("tooltip", "theme.js, user.css"),
    _aria_role("search", "user.css"),
    _aria_role("grid", "user.css"),
    _aria_role("row", "user.css"),
    _aria_role("gridcell", "user.css"),
    # --- Structural IDs, scrollbars, modals, cinema & toast hooks ---
    _dom_id("global-nav-bar", "theme.js, user.css"),
    _dom_id("main-view", "theme.js, user.css"),
    _dom_id("Desktop_LeftSidebar_Id", "theme.js, user.css"),
    _dom_id("Desktop_PanelContainer_Id", "theme.js, user.css"),
    _dom_id("context-menu", "user.css"),
    _dom_id("hover-or-focus-tooltip", "user.css"),
    _dom_id("search-dropdown", "user.css"),
    _token("attr.data-overlayscrollbars", "structural", "[data-overlayscrollbars]", "data-overlayscrollbars", "theme.js, user.css"),
    _token(
        "attr.data-overlayscrollbars-viewport",
        "structural",
        "[data-overlayscrollbars-viewport]",
        "data-overlayscrollbars-viewport",
        "theme.js, user.css",
    ),
    _token("attr.data-tippy-root", "structural", "[data-tippy-root]", "data-tippy-root", "theme.js, user.css"),
    _token("attr.data-npv-root", "structural", "[data-npv-root]", "data-npv-root", "user.css"),
    _token("structural.before-scroll-node", "structural", ".before-scroll-node", "before-scroll-node", "theme.js, user.css"),
    _token(
        "structural.GenericModal",
        "structural",
        ".GenericModal",
        "GenericModal",
        "theme.js, user.css",
        severity="healed",
        fallback='[role="dialog"]',
    ),
    _token(
        "cssvar.cinema-mode-bg-color-from",
        "structural",
        "--cinema-mode-bg-color-from",
        "--cinema-mode-bg-color-from",
        "theme.js, user.css",
    ),
    _token("toast.notistack-MuiContent", "structural", ".notistack-MuiContent", "notistack-MuiContent", "user.css"),
    _token("toast.notistack-Snackbar", "structural", ".notistack-Snackbar", "notistack-Snackbar", "user.css"),
    # --- Encore design tokens ---
    _token("encore.data-encore-id", "encore", "[data-encore-id]", "data-encore-id", "theme.js, user.css"),
    _token("encore.dark-theme", "encore", ".encore-dark-theme", "encore-dark-theme", "user.css"),
    _token("encore.light-theme", "encore", ".encore-light-theme", "encore-light-theme", "user.css"),
    _token("encore.bright-accent-set", "encore", ".encore-bright-accent-set", "encore-bright-accent-set", "theme.js, user.css"),
    _token("encore.positive-set", "encore", ".encore-positive-set", "encore-positive-set", "user.css"),
    _token("encore.inverted-dark-set", "encore", ".encore-inverted-dark-set", "encore-inverted-dark-set", "user.css"),
    _token("encore.inverted-light-set", "encore", ".encore-inverted-light-set", "encore-inverted-light-set", "user.css"),
    # --- Spotify/Spicetify semantic classes (self-healed vs required) ---
    _token(
        "cls.main-nowPlayingBar-nowPlayingBar",
        "spicetify-class",
        ".main-nowPlayingBar-nowPlayingBar",
        "main-nowPlayingBar-nowPlayingBar",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-npb-grid via healStructuralLandmarks()",
    ),
    _token(
        "cls.main-nowPlayingBar-left",
        "spicetify-class",
        ".main-nowPlayingBar-left",
        "main-nowPlayingBar-left",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-npb-left via healStructuralLandmarks()",
    ),
    _token(
        "cls.main-nowPlayingBar-center",
        "spicetify-class",
        ".main-nowPlayingBar-center",
        "main-nowPlayingBar-center",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-npb-center via healStructuralLandmarks()",
    ),
    _token(
        "cls.main-nowPlayingBar-right",
        "spicetify-class",
        ".main-nowPlayingBar-right",
        "main-nowPlayingBar-right",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-npb-right via healStructuralLandmarks()",
    ),
    _token(
        "cls.main-nowPlayingBar-extraControls",
        "spicetify-class",
        ".main-nowPlayingBar-extraControls",
        "main-nowPlayingBar-extraControls",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-npb-extra via healStructuralLandmarks()",
    ),
    _token(
        "cls.volume-bar__slider-container",
        "spicetify-class",
        ".volume-bar__slider-container",
        "volume-bar__slider-container",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-vol-slider via [data-testid='volume-bar'] + [data-testid='progress-bar']",
    ),
    _token(
        "cls.main-topBar-container",
        "spicetify-class",
        ".main-topBar-container",
        "main-topBar-container",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-topbar via #main-view header",
    ),
    _token(
        "cls.main-topBar-background",
        "spicetify-class",
        ".main-topBar-background",
        "main-topBar-background",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-topbar-bg via #main-view header > div:first-child",
    ),
    _token(
        "cls.main-view-container__scroll-node",
        "spicetify-class",
        ".main-view-container__scroll-node",
        "main-view-container__scroll-node",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-main-scroller via #main-view [data-overlayscrollbars-viewport]",
    ),
    _token(
        "cls.main-yourLibraryX-header",
        "spicetify-class",
        ".main-yourLibraryX-header",
        "main-yourLibraryX-header",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-sidebar-header via #Desktop_LeftSidebar_Id header",
    ),
    _token(
        "cls.main-globalNav-historyButtons",
        "spicetify-class",
        ".main-globalNav-historyButtons",
        "main-globalNav-historyButtons",
        "theme.js, user.css",
        severity="healed",
        fallback=".am-history via tagHistory()",
    ),
    _token(
        "cls.Root__main-view",
        "spicetify-class",
        ".Root__main-view",
        "Root__main-view",
        "theme.js, user.css",
        severity="healed",
        fallback="#main-view / .am-landmark-main-view",
    ),
    _token(
        "cls.Root__nav-bar",
        "spicetify-class",
        ".Root__nav-bar",
        "Root__nav-bar",
        "theme.js, user.css",
        severity="healed",
        fallback="#Desktop_LeftSidebar_Id / .am-landmark-left-sidebar",
    ),
    _token("cls.Root__cinema-view", "spicetify-class", ".Root__cinema-view", "Root__cinema-view", "theme.js, user.css"),
    _token(
        "cls.Root__right-sidebar-collapsed",
        "spicetify-class",
        ".Root__right-sidebar-collapsed",
        "Root__right-sidebar-collapsed",
        "user.css",
    ),
    _token(
        "cls.Root__right-sidebar-peek",
        "spicetify-class",
        ".Root__right-sidebar-peek",
        "Root__right-sidebar-peek",
        "user.css",
    ),
    _token(
        "cls.main-nowPlayingWidget-trackInfo",
        "spicetify-class",
        ".main-nowPlayingWidget-trackInfo",
        "main-nowPlayingWidget-trackInfo",
        "user.css",
    ),
    _token("cls.playback-progressbar", "spicetify-class", ".playback-progressbar", "playback-progressbar", "user.css"),
    _token("cls.progress-bar__slider", "spicetify-class", ".progress-bar__slider", "progress-bar__slider", "user.css"),
)

VALID_CATEGORIES = tuple(dict.fromkeys(c.category for c in SELECTOR_CHECKS))


def _read_spicetify_spotify_path(config_path: Path) -> Path | None:
    if not config_path.is_file():
        return None
    parser = configparser.ConfigParser(interpolation=None)
    try:
        parser.read(config_path, encoding="utf-8")
    except (OSError, configparser.Error):
        return None
    raw = parser.get("Setting", "spotify_path", fallback="").strip()
    if not raw:
        return None
    return Path(os.path.expandvars(os.path.expanduser(raw)))


def get_default_xpui_candidates(
    platform: str | None = None,
    env: dict[str, str] | None = None,
    home: Path | None = None,
) -> list[Path]:
    """Return ordered candidate paths for Spotify's xpui bundle on the target OS."""
    plat = (platform or sys.platform).lower()
    env_map = os.environ if env is None else env
    user_home = home or Path.home()
    candidates: list[Path] = []

    def add_apps_dir(apps_dir: Path) -> None:
        candidates.append(apps_dir / "xpui")
        candidates.append(apps_dir / "xpui.spa")

    if plat.startswith("win"):
        appdata = Path(env_map["APPDATA"]) if env_map.get("APPDATA") else user_home / "AppData" / "Roaming"
        localappdata = Path(env_map["LOCALAPPDATA"]) if env_map.get("LOCALAPPDATA") else user_home / "AppData" / "Local"

        spicetify_cfg = appdata / "spicetify" / "config-xpui.ini"
        cfg_spotify = _read_spicetify_spotify_path(spicetify_cfg)
        if cfg_spotify:
            add_apps_dir(cfg_spotify / "Apps")

        add_apps_dir(appdata / "Spotify" / "Apps")
        add_apps_dir(localappdata / "Spotify" / "Apps")

        packages_dir = localappdata / "Packages"
        if packages_dir.is_dir():
            for pkg in sorted(packages_dir.glob("SpotifyAB.SpotifyMusic_*")):
                add_apps_dir(pkg / "LocalState" / "Spotify" / "Apps")

        candidates.append(appdata / "spicetify" / "Extracted" / "Raw" / "xpui")
        candidates.append(appdata / "spicetify" / "Extracted" / "Themed" / "xpui")
    elif plat == "darwin":
        spicetify_cfg = user_home / ".config" / "spicetify" / "config-xpui.ini"
        cfg_spotify = _read_spicetify_spotify_path(spicetify_cfg)
        if cfg_spotify:
            add_apps_dir(cfg_spotify / "Apps")
            add_apps_dir(cfg_spotify / "Contents" / "Resources" / "Apps")

        add_apps_dir(Path("/Applications/Spotify.app/Contents/Resources/Apps"))
        add_apps_dir(user_home / "Applications/Spotify.app/Contents/Resources/Apps")
        candidates.append(user_home / ".config" / "spicetify" / "Extracted" / "Raw" / "xpui")
        candidates.append(user_home / ".config" / "spicetify" / "Extracted" / "Themed" / "xpui")
    else:
        xdg_config = Path(env_map["XDG_CONFIG_HOME"]) if env_map.get("XDG_CONFIG_HOME") else user_home / ".config"
        cfg_spotify = _read_spicetify_spotify_path(xdg_config / "spicetify" / "config-xpui.ini")
        if cfg_spotify:
            add_apps_dir(cfg_spotify / "Apps")

        for root in (
            Path("/usr/share/spotify/Apps"),
            Path("/opt/spotify/Apps"),
            Path("/var/lib/flatpak/app/com.spotify.Client/current/active/files/extra/share/spotify/Apps"),
            user_home / ".local/share/flatpak/app/com.spotify.Client/current/active/files/extra/share/spotify/Apps",
            Path("/snap/spotify/current/usr/share/spotify/Apps"),
        ):
            add_apps_dir(root)

        candidates.append(xdg_config / "spicetify" / "Extracted" / "Raw" / "xpui")
        candidates.append(xdg_config / "spicetify" / "Extracted" / "Themed" / "xpui")

    # Deduplicate while preserving priority order.
    deduped: list[Path] = []
    seen: set[str] = set()
    for cand in candidates:
        key = os.path.normcase(str(cand))
        if key not in seen:
            seen.add(key)
            deduped.append(cand)
    return deduped


def resolve_xpui_source(explicit_path: str | Path | None = None) -> tuple[Path, str]:
    """Resolve an xpui directory or ``.spa`` archive path.

    Returns ``(resolved_path, source_kind)`` where ``source_kind`` is
    ``"dir"`` or ``"spa"``. Raises ``FileNotFoundError`` if not found.
    """
    if explicit_path is not None:
        raw = Path(os.path.expandvars(os.path.expanduser(str(explicit_path)))).resolve()
        if raw.is_file() and raw.suffix.lower() in {".spa", ".zip"}:
            return raw, "spa"
        if raw.is_dir():
            # Allow passing Spotify's parent Apps/ folder as a convenience.
            if (raw / "xpui").is_dir() and not any(
                (raw / name).is_file() for name in ("xpui.js", "index.html")
            ):
                return raw / "xpui", "dir"
            if (raw / "xpui.spa").is_file() and not any(
                (raw / name).is_file() for name in ("xpui.js", "index.html")
            ):
                return raw / "xpui.spa", "spa"
            return raw, "dir"
        raise FileNotFoundError(f"Provided --xpui-dir path does not exist: {raw}")

    checked = get_default_xpui_candidates()
    for cand in checked:
        if cand.is_dir():
            return cand, "dir"
        if cand.is_file() and cand.suffix.lower() in {".spa", ".zip"}:
            return cand, "spa"
    checked_list = "\n  - ".join(str(p) for p in checked)
    raise FileNotFoundError(
        "Could not auto-detect a Spotify xpui bundle. Pass --xpui-dir <path>.\n"
        f"Checked:\n  - {checked_list}"
    )


def _should_skip_relative_path(rel_posix: str) -> bool:
    parts = [p for p in rel_posix.strip("/").split("/") if p]
    if not parts:
        return True
    if any(part.lower() in SKIP_DIR_NAMES for part in parts[:-1]):
        return True
    filename = parts[-1].lower()
    if filename in SKIP_FILE_NAMES or filename.startswith(SKIP_FILE_PREFIXES):
        return True
    ext = os.path.splitext(filename)[1]
    return ext not in SCANNABLE_EXTENSIONS


def _priority_key(rel_posix: str) -> tuple[int, str]:
    name = rel_posix.rsplit("/", 1)[-1].lower()
    try:
        idx = PRIORITY_FILE_NAMES.index(name)
    except ValueError:
        idx = len(PRIORITY_FILE_NAMES)
    return idx, rel_posix


def _iter_bundle_files(source: Path, source_kind: str) -> Iterator[tuple[str, bytes]]:
    if source_kind == "dir":
        rel_paths: list[tuple[str, Path]] = []
        for root, dirs, files in os.walk(source):
            dirs[:] = [d for d in dirs if d.lower() not in SKIP_DIR_NAMES]
            root_path = Path(root)
            for fname in files:
                fpath = root_path / fname
                rel = fpath.relative_to(source).as_posix()
                if not _should_skip_relative_path(rel):
                    rel_paths.append((rel, fpath))
        rel_paths.sort(key=lambda item: _priority_key(item[0]))
        for rel, fpath in rel_paths:
            try:
                yield rel, fpath.read_bytes()
            except OSError:
                continue
    elif source_kind == "spa":
        with zipfile.ZipFile(source, "r") as zf:
            names = [
                info.filename
                for info in zf.infolist()
                if not info.is_dir() and not _should_skip_relative_path(info.filename)
            ]
            names.sort(key=_priority_key)
            for name in names:
                try:
                    yield name, zf.read(name)
                except (OSError, KeyError, zipfile.BadZipFile):
                    continue
    else:
        raise ValueError(f"Unsupported source kind: {source_kind}")


def _match_check(chk: SelectorCheck, data: bytes) -> bool:
    """Fast C-level substring prefilter followed by bounded regex validation."""
    needle = chk.needle
    pat = chk.pattern
    nlen = len(needle)
    dlen = len(data)
    win = chk.prefix_window
    start = 0
    while True:
        idx = data.find(needle, start)
        if idx == -1:
            return False
        lo = idx - win if idx > win else 0
        hi = idx + nlen + 4
        if hi > dlen:
            hi = dlen
        if pat.search(data, lo, hi):
            return True
        start = idx + 1


def scan_xpui_bundle(
    source: Path,
    source_kind: str,
    checks: Sequence[SelectorCheck] = SELECTOR_CHECKS,
) -> dict[str, object]:
    """Scan ``source`` for all configured selector checks and return a structured report."""
    t0 = time.perf_counter()
    remaining: dict[str, SelectorCheck] = {chk.id: chk for chk in checks}
    matched_file: dict[str, str] = {}
    files_scanned = 0
    bytes_scanned = 0

    for rel_name, data in _iter_bundle_files(source, source_kind):
        files_scanned += 1
        bytes_scanned += len(data)
        if not remaining:
            continue
        for chk_id in list(remaining.keys()):
            if _match_check(remaining[chk_id], data):
                matched_file[chk_id] = rel_name
                del remaining[chk_id]

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)

    results = []
    counts = {
        "total": len(checks),
        "pass": 0,
        "missing_required": 0,
        "missing_healed": 0,
        "missing_optional": 0,
    }
    for chk in checks:
        hit = matched_file.get(chk.id)
        if hit is not None:
            status = "pass"
            counts["pass"] += 1
        elif chk.severity == "healed":
            status = "missing_healed"
            counts["missing_healed"] += 1
        elif chk.severity == "optional":
            status = "missing_optional"
            counts["missing_optional"] += 1
        else:
            status = "missing_required"
            counts["missing_required"] += 1

        results.append(
            {
                "id": chk.id,
                "category": chk.category,
                "selector": chk.selector,
                "used_in": chk.used_in,
                "severity": chk.severity,
                "status": status,
                "matched_file": hit,
                "fallback": chk.fallback,
            }
        )

    return {
        "source": str(source),
        "source_kind": source_kind,
        "files_scanned": files_scanned,
        "bytes_scanned": bytes_scanned,
        "elapsed_ms": elapsed_ms,
        "ok": files_scanned > 0 and counts["missing_required"] == 0,
        "strict_ok": (
            files_scanned > 0
            and counts["missing_required"] == 0
            and counts["missing_healed"] == 0
            and counts["missing_optional"] == 0
        ),
        "counts": counts,
        "results": results,
    }


def format_report_text(report: dict[str, object], *, missing_only: bool = False) -> str:
    counts = report["counts"]
    assert isinstance(counts, dict)
    results = report["results"]
    assert isinstance(results, list)

    lines = [
        "Liquid Glass Spotify Selector Canary",
        f"Source : {report['source']} ({report['source_kind']})",
        f"Scanned: {report['files_scanned']} files ({report['bytes_scanned'] / (1024 * 1024):.1f} MB) in {report['elapsed_ms']:.1f} ms",
        f"Summary: {counts['pass']}/{counts['total']} passed | "
        f"{counts['missing_required']} missing (required) | "
        f"{counts['missing_healed']} missing (self-healed) | "
        f"{counts['missing_optional']} missing (optional)",
        "",
    ]

    status_labels = {
        "pass": "PASS",
        "missing_required": "MISS",
        "missing_healed": "WARN",
        "missing_optional": "INFO",
    }

    by_category: dict[str, list[dict[str, object]]] = {}
    for row in results:
        if missing_only and row["status"] == "pass":
            continue
        by_category.setdefault(str(row["category"]), []).append(row)

    if not by_category and missing_only:
        lines.append("All checked selectors were found in the bundle.")
        return "\n".join(lines)

    for cat, rows in by_category.items():
        lines.append(f"[{cat}]")
        for row in rows:
            tag = status_labels[str(row["status"])]
            sel = str(row["selector"])
            if row["status"] == "pass":
                detail = f"in {row['matched_file']}"
            elif row["fallback"]:
                detail = f"missing (fallback: {row['fallback']})"
            else:
                detail = f"MISSING (used by {row['used_in']})"
            lines.append(f"  {tag:4s}  {sel:<44s}  {detail}")
        lines.append("")

    return "\n".join(lines).rstrip()


def _parse_categories(values: Iterable[str] | None) -> set[str] | None:
    if not values:
        return None
    chosen: set[str] = set()
    for val in values:
        for item in val.split(","):
            name = item.strip()
            if name:
                chosen.add(name)
    invalid = sorted(chosen - set(VALID_CATEGORIES))
    if invalid:
        raise ValueError(f"Unknown category: {', '.join(invalid)}. Valid: {', '.join(VALID_CATEGORIES)}")
    return chosen


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read-only Spotify xpui selector canary for Liquid Glass.",
    )
    parser.add_argument(
        "--xpui-dir",
        default=None,
        help="Path to an unpacked xpui directory, Spotify Apps directory, or xpui.spa archive. Auto-detected if omitted.",
    )
    parser.add_argument(
        "--category",
        action="append",
        default=None,
        help=f"Limit checks to one or more categories ({', '.join(VALID_CATEGORIES)}).",
    )
    parser.add_argument(
        "--missing-only",
        action="store_true",
        help="Only print missing / warned selectors in text output.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero if any self-healed or optional selector is also missing.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Output machine-readable JSON report.",
    )
    args = parser.parse_args(argv)

    try:
        selected_categories = _parse_categories(args.category)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    checks = tuple(
        chk for chk in SELECTOR_CHECKS if selected_categories is None or chk.category in selected_categories
    )

    try:
        source, source_kind = resolve_xpui_source(args.xpui_dir)
    except FileNotFoundError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    try:
        report = scan_xpui_bundle(source, source_kind, checks=checks)
    except (zipfile.BadZipFile, OSError) as exc:
        print(f"Error: Failed to read xpui bundle {source}: {exc}", file=sys.stderr)
        return 2
    if report["files_scanned"] == 0:
        print(f"Error: No scannable .js/.css/.html bundle files found in {source}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(format_report_text(report, missing_only=args.missing_only))

    if args.strict:
        return 0 if report["strict_ok"] else 1
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
