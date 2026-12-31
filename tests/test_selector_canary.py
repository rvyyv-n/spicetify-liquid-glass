"""Unit tests for scripts/check_spotify_selectors.py using mock xpui fixtures."""

from __future__ import annotations

import ast
import io
import json
import sys
import tempfile
import unittest
import zipfile
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import check_spotify_selectors as canary  # noqa: E402


def _build_full_mock_bundle_contents(omit_ids: set[str] | None = None) -> dict[str, str]:
    """Generate realistic minified JS/CSS mock files covering every SelectorCheck."""
    omit = omit_ids or set()
    js_tokens: list[str] = []
    css_tokens: list[str] = []

    for chk in canary.SELECTOR_CHECKS:
        if chk.id in omit:
            continue
        needle = chk.needle.decode("utf-8")
        if chk.category == "data-testid":
            js_tokens.append(f'jsx("div",{{"data-testid":"{needle}"}})')
        elif chk.category == "aria":
            js_tokens.append(f'jsx("div",{{role:"{needle}"}})')
        elif chk.id.startswith("id."):
            js_tokens.append(f'jsx("div",{{id:"{needle}"}})')
        elif chk.category in {"encore", "spicetify-class"}:
            css_tokens.append(f".{needle}{{display:flex;}}")
        else:
            js_tokens.append(f'/* {needle} */ var x="{needle}";')

    return {
        "xpui.js": ";\n".join(js_tokens) + "\n",
        "xpui.css": "\n".join(css_tokens) + "\n",
    }


def _write_mock_dir(base: Path, files: dict[str, str]) -> Path:
    for rel, content in files.items():
        target = base / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
    return base


class TestSpotifySelectorCanary(unittest.TestCase):
    def test_script_uses_stdlib_only(self) -> None:
        src = (SCRIPTS_DIR / "check_spotify_selectors.py").read_text(encoding="utf-8")
        tree = ast.parse(src)
        stdlib = set(sys.stdlib_module_names)
        imported: set[str] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    imported.add(alias.name.split(".")[0])
            elif isinstance(node, ast.ImportFrom) and node.module:
                imported.add(node.module.split(".")[0])
        third_party = sorted(imported - stdlib)
        self.assertEqual(third_party, [], f"Non-stdlib imports found: {third_party}")

    def test_all_checks_pass_against_mock_xpui_dir(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            xpui_dir = _write_mock_dir(Path(td) / "xpui", _build_full_mock_bundle_contents())
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                rc = canary.main(["--xpui-dir", str(xpui_dir), "--json"])
            self.assertEqual(rc, 0)
            report = json.loads(stdout.getvalue())
            self.assertTrue(report["ok"])
            self.assertTrue(report["strict_ok"])
            self.assertEqual(report["source_kind"], "dir")
            self.assertEqual(report["counts"]["pass"], len(canary.SELECTOR_CHECKS))
            self.assertEqual(report["counts"]["missing_required"], 0)
            self.assertEqual(report["counts"]["missing_healed"], 0)

    def test_all_checks_pass_against_mock_xpui_spa_and_parent_apps_dir(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            apps_dir = Path(td) / "Apps"
            apps_dir.mkdir()
            spa_path = apps_dir / "xpui.spa"
            with zipfile.ZipFile(spa_path, "w") as zf:
                for rel, content in _build_full_mock_bundle_contents().items():
                    zf.writestr(rel, content)

            # Direct path to xpui.spa
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                rc = canary.main(["--xpui-dir", str(spa_path), "--json"])
            self.assertEqual(rc, 0)
            report = json.loads(stdout.getvalue())
            self.assertEqual(report["source_kind"], "spa")
            self.assertTrue(report["strict_ok"])

            # Parent Apps/ directory auto-resolves xpui.spa
            resolved, kind = canary.resolve_xpui_source(apps_dir)
            self.assertEqual(resolved, spa_path.resolve())
            self.assertEqual(kind, "spa")

    def test_missing_required_selectors_fail_exit_code_1(self) -> None:
        omit = {"testid.now-playing-bar", "aria.role-dialog", "id.global-nav-bar"}
        with tempfile.TemporaryDirectory() as td:
            xpui_dir = _write_mock_dir(Path(td) / "xpui", _build_full_mock_bundle_contents(omit_ids=omit))
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                rc = canary.main(["--xpui-dir", str(xpui_dir), "--missing-only"])
            self.assertEqual(rc, 1)
            out = stdout.getvalue()
            self.assertIn('[data-testid="now-playing-bar"]', out)
            self.assertIn('[role="dialog"]', out)
            self.assertIn("#global-nav-bar", out)
            self.assertIn("3 missing (required)", out)

    def test_missing_self_healed_selectors_warn_unless_strict(self) -> None:
        omit = {"cls.volume-bar__slider-container", "structural.GenericModal"}
        with tempfile.TemporaryDirectory() as td:
            xpui_dir = _write_mock_dir(Path(td) / "xpui", _build_full_mock_bundle_contents(omit_ids=omit))
            stdout_default = io.StringIO()
            with redirect_stdout(stdout_default):
                rc_default = canary.main(["--xpui-dir", str(xpui_dir), "--missing-only"])
            self.assertEqual(rc_default, 0)
            out = stdout_default.getvalue()
            self.assertIn("WARN", out)
            self.assertIn(".volume-bar__slider-container", out)
            self.assertIn(".am-vol-slider", out)

            stdout_strict = io.StringIO()
            with redirect_stdout(stdout_strict):
                rc_strict = canary.main(["--xpui-dir", str(xpui_dir), "--strict"])
            self.assertEqual(rc_strict, 1)

    def test_excluded_theme_extension_and_custom_app_files_never_mask_misses(self) -> None:
        full = _build_full_mock_bundle_contents()
        blob = full["xpui.js"] + "\n" + full["xpui.css"]
        with tempfile.TemporaryDirectory() as td:
            xpui_dir = _write_mock_dir(
                Path(td) / "xpui",
                {
                    "xpui.js": "/* minimal empty spotify bundle */\n",
                    "user.css": blob,
                    "theme.js": blob,
                    "colors.css": blob,
                    "spicetifyWrapper.js": blob,
                    "spicetify-routes-local-vault.js": blob,
                    "extensions/local-vault-quickdrop.js": blob,
                    "i18n/en.json": blob,
                },
            )
            report = canary.scan_xpui_bundle(xpui_dir, "dir")
            self.assertEqual(report["files_scanned"], 1)
            self.assertFalse(report["ok"])
            self.assertEqual(report["counts"]["pass"], 0)

    def test_boundary_matching_rejects_substrings_and_finds_later_valid_hit(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            xpui_dir = _write_mock_dir(
                Path(td) / "xpui",
                {
                    "xpui.js": (
                        'const a = "my-now-playing-bar-extra";\n'
                        'const b = "dialogTitle";\n'
                        'const c = "encore-dark-theme-v2";\n'
                        'const d = { role: "dialog" };\n'
                        'const e = { "role": "alert" };\n'
                    ),
                },
            )
            checks = [
                chk
                for chk in canary.SELECTOR_CHECKS
                if chk.id in {"testid.now-playing-bar", "aria.role-dialog", "aria.role-alert", "encore.dark-theme"}
            ]
            report = canary.scan_xpui_bundle(xpui_dir, "dir", checks=checks)
            by_id = {row["id"]: row["status"] for row in report["results"]}
            self.assertEqual(by_id["testid.now-playing-bar"], "missing_required")
            self.assertEqual(by_id["encore.dark-theme"], "missing_required")
            # Must skip past "dialogTitle" and match both unquoted and quoted role keys
            self.assertEqual(by_id["aria.role-dialog"], "pass")
            self.assertEqual(by_id["aria.role-alert"], "pass")

    def test_category_filter_and_cli_error_codes(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            xpui_dir = _write_mock_dir(Path(td) / "xpui", _build_full_mock_bundle_contents())
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                rc = canary.main(["--xpui-dir", str(xpui_dir), "--category", "aria,encore", "--json"])
            self.assertEqual(rc, 0)
            report = json.loads(stdout.getvalue())
            cats = {row["category"] for row in report["results"]}
            self.assertEqual(cats, {"aria", "encore"})

            stderr = io.StringIO()
            with redirect_stderr(stderr):
                rc_bad_cat = canary.main(["--xpui-dir", str(xpui_dir), "--category", "nonexistent"])
            self.assertEqual(rc_bad_cat, 2)

            empty_dir = Path(td) / "empty"
            empty_dir.mkdir()
            stderr = io.StringIO()
            with redirect_stderr(stderr):
                rc_empty = canary.main(["--xpui-dir", str(empty_dir)])
            self.assertEqual(rc_empty, 2)

            stderr = io.StringIO()
            with redirect_stderr(stderr):
                rc_missing = canary.main(["--xpui-dir", str(Path(td) / "does-not-exist")])
            self.assertEqual(rc_missing, 2)

            corrupt_spa = Path(td) / "xpui.spa"
            corrupt_spa.write_bytes(b"not-a-valid-zip-archive")
            stderr = io.StringIO()
            with redirect_stderr(stderr):
                rc_corrupt = canary.main(["--xpui-dir", str(corrupt_spa)])
            self.assertEqual(rc_corrupt, 2)
            self.assertIn("Failed to read xpui bundle", stderr.getvalue())

    def test_cross_platform_candidate_discovery_and_spicetify_config(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            home = Path(td)
            appdata = home / "AppData" / "Roaming"
            spicetify_cfg = appdata / "spicetify" / "config-xpui.ini"
            spicetify_cfg.parent.mkdir(parents=True, exist_ok=True)
            custom_spotify = home / "CustomSpotify"
            spicetify_cfg.write_text(
                f"[Setting]\nspotify_path = {custom_spotify}\nextra = 100%valid\n",
                encoding="utf-8",
            )

            win_cands = canary.get_default_xpui_candidates(
                platform="win32",
                env={"APPDATA": str(appdata), "LOCALAPPDATA": str(home / "AppData" / "Local")},
                home=home,
            )
            self.assertEqual(win_cands[0], custom_spotify / "Apps" / "xpui")
            self.assertIn(appdata / "Spotify" / "Apps" / "xpui", win_cands)
            self.assertIn(appdata / "Spotify" / "Apps" / "xpui.spa", win_cands)

            mac_cands = canary.get_default_xpui_candidates(platform="darwin", env={}, home=home)
            self.assertIn(Path("/Applications/Spotify.app/Contents/Resources/Apps/xpui"), mac_cands)
            self.assertIn(Path("/Applications/Spotify.app/Contents/Resources/Apps/xpui.spa"), mac_cands)

            linux_cands = canary.get_default_xpui_candidates(platform="linux", env={}, home=home)
            self.assertIn(Path("/usr/share/spotify/Apps/xpui"), linux_cands)
            self.assertIn(Path("/snap/spotify/current/usr/share/spotify/Apps/xpui.spa"), linux_cands)


if __name__ == "__main__":
    unittest.main(verbosity=2)
