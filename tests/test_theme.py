"""Validation tests for standalone Liquid Glass theme, manifest, CSS, schemes, and installers."""

from __future__ import annotations

import configparser
import json
import re
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def _relative_luminance(hex_color: str) -> float:
    h = hex_color.strip().lstrip("#")
    channels = []
    for i in (0, 2, 4):
        v = int(h[i : i + 2], 16) / 255.0
        channels.append(v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]


def _contrast_ratio(hex_a: str, hex_b: str) -> float:
    la = _relative_luminance(hex_a)
    lb = _relative_luminance(hex_b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


class TestLiquidGlassThemeRepo(unittest.TestCase):
    def test_manifest_json_valid_and_cross_platform(self) -> None:
        manifest_path = REPO_ROOT / "manifest.json"
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.assertIsInstance(data, list)
        self.assertEqual(len(data), 1)
        item = data[0]
        self.assertEqual(item["name"], "Liquid Glass")
        for key in ("preview", "readme", "usercss", "schemes"):
            self.assertTrue((REPO_ROOT / item[key]).is_file(), f"Missing {key}: {item[key]}")
        self.assertTrue((REPO_ROOT / "images" / "brand" / "logo.svg").is_file(), "Missing images/brand/logo.svg")
        self.assertTrue(
            any("rvyyv-n/spicetify-liquid-glass@main/themes/LiquidGlass/theme.js" in url for url in item.get("include", [])),
            "manifest.json include must point to rvyyv-n/spicetify-liquid-glass theme.js",
        )
        tags = set(item.get("tags") or [])
        for expected in ("liquid-glass", "macos", "windows", "linux"):
            self.assertIn(expected, tags, f"Missing tag {expected!r}")

    def test_color_ini_has_all_16_schemes(self) -> None:
        ini_path = REPO_ROOT / "themes" / "LiquidGlass" / "color.ini"
        parser = configparser.ConfigParser()
        parser.read(ini_path, encoding="utf-8")
        sections = set(parser.sections())
        expected_base = {"Dark", "Light", "Dark-Graphite", "Light-Graphite"}
        self.assertTrue(expected_base.issubset(sections), f"Missing core/graphite schemes in {sections}")
        self.assertNotIn("Dark-Pink", sections)
        self.assertNotIn("Light-Pink", sections)
        self.assertEqual(parser.get("Dark-Graphite", "button").upper(), "98989D")
        self.assertEqual(parser.get("Dark-Graphite", "on-accent").upper(), "111114")
        self.assertEqual(parser.get("Light-Graphite", "button").upper(), "6E6E73")
        self.assertEqual(parser.get("Light-Graphite", "on-accent").upper(), "FFFFFF")
        self.assertGreaterEqual(
            _contrast_ratio(parser.get("Dark-Graphite", "button"), parser.get("Dark-Graphite", "main-elevated")),
            4.5,
            "Dark-Graphite gray accent must achieve >= 4.5:1 WCAG AA contrast on Dark elevated surface",
        )
        self.assertGreaterEqual(
            _contrast_ratio(parser.get("Light-Graphite", "button"), parser.get("Light-Graphite", "main")),
            4.5,
            "Light-Graphite gray accent must achieve >= 4.5:1 WCAG AA contrast on Light main surface",
        )
        self.assertEqual(parser.get("Dark-Orange", "on-accent").upper(), "111114")
        self.assertEqual(parser.get("Light-Teal", "button").upper(), "007A99")
        self.assertEqual(parser.get("Light-Teal", "on-accent").upper(), "FFFFFF")
        self.assertGreaterEqual(
            _contrast_ratio(parser.get("Light-Teal", "button"), parser.get("Light-Teal", "main")),
            4.5,
            "Light-Teal button must achieve >= 4.5:1 WCAG AA contrast on Light main surface",
        )
        self.assertGreaterEqual(
            _contrast_ratio(parser.get("Light-Teal", "button"), parser.get("Light-Teal", "on-accent")),
            4.5,
            "Light-Teal button must achieve >= 4.5:1 WCAG AA contrast against its on-accent ink",
        )
        self.assertEqual(len(sections), 16, f"Expected 16 schemes, found {len(sections)}: {sorted(sections)}")

    def test_color_ini_matches_theme_js_accents_exactly(self) -> None:
        ini_path = REPO_ROOT / "themes" / "LiquidGlass" / "color.ini"
        js_text = (REPO_ROOT / "themes" / "LiquidGlass" / "theme.js").read_text(encoding="utf-8")
        parser = configparser.ConfigParser()
        parser.read(ini_path, encoding="utf-8")

        m = re.search(r"const ACCENTS = \{([\s\S]*?)\};", js_text)
        self.assertIsNotNone(m, "Could not locate ACCENTS table in theme.js")
        js_accents: dict[str, list[str]] = {}
        for line in m.group(1).splitlines():
            entry = re.match(r"\s*(\w+)\s*:\s*\[([^\]]+)\]", line)
            if entry:
                vals = [v.strip().strip('"').strip("'").upper() for v in entry.group(2).split(",")]
                js_accents[entry.group(1)] = vals

        self.assertEqual(len(js_accents), 8, f"Expected 8 accents in theme.js, found {sorted(js_accents)}")
        for section in parser.sections():
            is_dark = section.startswith("Dark")
            acc_name = section.split("-", 1)[1] if "-" in section else "Red"
            self.assertIn(acc_name, js_accents, f"Accent {acc_name!r} missing from theme.js")
            arr = js_accents[acc_name]
            idx = 0 if is_dark else 2
            js_btn = arr[idx]
            js_act = arr[idx + 1]
            js_on = (arr[4] if len(arr) > 4 else "FFFFFF") if is_dark else (arr[5] if len(arr) > 5 else (arr[4] if len(arr) > 4 else "FFFFFF"))
            ini_btn = parser.get(section, "button").upper()
            ini_act = parser.get(section, "button-active").upper()
            ini_on = parser.get(section, "on-accent", fallback="FFFFFF").upper()
            self.assertEqual(ini_btn, js_btn, f"{section} button mismatch: ini={ini_btn} js={js_btn}")
            self.assertEqual(ini_act, js_act, f"{section} button-active mismatch: ini={ini_act} js={js_act}")
            self.assertEqual(ini_on, js_on, f"{section} on-accent mismatch: ini={ini_on} js={js_on}")

    def test_user_css_has_balanced_braces_and_toast_fix(self) -> None:
        css = (REPO_ROOT / "themes" / "LiquidGlass" / "user.css").read_text(encoding="utf-8")
        self.assertEqual(css.count("{"), css.count("}"), "Unbalanced braces in user.css")
        self.assertIn(".notistack-Snackbar .notistack-MuiContent", css)
        self.assertIn('[role="alert"]:not(.notistack-MuiContent) > div', css)
        self.assertIn('[aria-label="SpotiVault"]', css)
        # Pass 1, 2, 3 CSS structural contracts
        self.assertIn("@property --am-accent", css)
        self.assertIn(".am-seg-pill", css)
        self.assertIn(".am-npb-grid", css)
        self.assertIn(".encore-dark-theme .encore-bright-accent-set", css)
        self.assertIn(".marketplace-tabBar-header", css)
        self.assertIn(".marketplace-card--installed", css)

    def test_gitattributes_enforces_shell_lf(self) -> None:
        ga = (REPO_ROOT / ".gitattributes").read_text(encoding="utf-8")
        self.assertIn("*.sh text eol=lf", ga)
        self.assertIn("*.ps1 text eol=crlf", ga)

    def test_unix_installers_structure_and_bash_syntax(self) -> None:
        install_sh = (REPO_ROOT / "install.sh").read_text(encoding="utf-8")
        revert_sh = (REPO_ROOT / "revert.sh").read_text(encoding="utf-8")

        self.assertIn('"$SPICETIFY_BIN" -c', install_sh)
        self.assertIn("themes/LiquidGlass", install_sh)
        self.assertIn("current_theme LiquidGlass", install_sh)
        self.assertNotIn("local-vault", install_sh)
        self.assertNotIn("AppleMusicLiquidGlassPro", install_sh)

        self.assertIn('"$SPICETIFY_BIN" -c', revert_sh)
        self.assertIn("Themes/LiquidGlass", revert_sh)
        self.assertIn('config current_theme ""', revert_sh)
        self.assertNotIn("local-vault", revert_sh)
        self.assertNotIn("AppleMusicLiquidGlassPro", revert_sh)

        bash_bin = shutil.which("bash")
        if not bash_bin and sys.platform == "win32":
            git_bin = shutil.which("git")
            if git_bin:
                git_root = Path(git_bin).resolve().parent.parent
                for rel_bash in ("bin/bash.exe", "usr/bin/bash.exe"):
                    cand = git_root / rel_bash
                    if cand.is_file():
                        bash_bin = str(cand)
                        break
        if bash_bin:
            for script in ("install.sh", "revert.sh"):
                proc = subprocess.run(
                    [bash_bin, "-n", str(REPO_ROOT / script)],
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                self.assertEqual(proc.returncode, 0, f"bash -n failed on {script}: {proc.stderr}")

    @unittest.skipUnless(sys.platform == "win32", "PowerShell 5.1 AST parser check runs on Windows")
    def test_powershell_installers_parse_cleanly(self) -> None:
        ps_bin = shutil.which("powershell") or shutil.which("powershell.exe")
        self.assertIsNotNone(ps_bin, "Windows PowerShell should be available on win32")
        for script_name in ("install.ps1", "revert.ps1"):
            script_path = REPO_ROOT / script_name
            self.assertTrue(script_path.is_file(), f"Missing {script_name}")
            ps_cmd = (
                "$errors = $null; $tokens = $null; "
                f"[void][System.Management.Automation.Language.Parser]::ParseFile('{script_path}', [ref]$tokens, [ref]$errors); "
                "if ($errors -and $errors.Count -gt 0) { "
                "$errors | ForEach-Object { [Console]::Error.WriteLine($_.ToString()) }; exit 1 }"
            )
            proc = subprocess.run(
                [ps_bin, "-NoProfile", "-Command", ps_cmd],
                capture_output=True,
                text=True,
                timeout=15,
            )
            self.assertEqual(proc.returncode, 0, f"PowerShell parse errors in {script_name}: {proc.stderr}")

        install_ps1 = (REPO_ROOT / "install.ps1").read_text(encoding="utf-8")
        revert_ps1 = (REPO_ROOT / "revert.ps1").read_text(encoding="utf-8")
        self.assertIn("New-Item -ItemType Junction", install_ps1)
        self.assertIn("current_theme LiquidGlass", install_ps1)
        self.assertIn("backup apply", install_ps1)
        self.assertNotIn("local-vault", install_ps1)
        self.assertNotIn("AppleMusicLiquidGlassPro", install_ps1)

        self.assertIn("Themes\\LiquidGlass", revert_ps1)
        self.assertIn("PSVersionTable.PSVersion", revert_ps1)
        self.assertIn("current_theme $emptyVal color_scheme $emptyVal", revert_ps1)
        self.assertNotIn("local-vault", revert_ps1)
        self.assertNotIn("AppleMusicLiquidGlassPro", revert_ps1)

    def test_all_16_schemes_have_complete_valid_hex_keys(self) -> None:
        ini_path = REPO_ROOT / "themes" / "LiquidGlass" / "color.ini"
        parser = configparser.ConfigParser()
        parser.read(ini_path, encoding="utf-8")
        required_keys = {
            "text",
            "subtext",
            "main",
            "main-elevated",
            "highlight",
            "highlight-elevated",
            "sidebar",
            "player",
            "card",
            "shadow",
            "selected-row",
            "button",
            "button-active",
            "button-disabled",
            "tab-active",
            "notification",
            "notification-error",
            "misc",
        }
        hex_re = re.compile(r"^[0-9A-Fa-f]{6}$")
        for section in parser.sections():
            keys = set(parser.options(section))
            missing = required_keys - keys
            self.assertEqual(missing, set(), f"Scheme {section} missing keys: {sorted(missing)}")
            for key in keys:
                val = parser.get(section, key)
                self.assertRegex(val, hex_re, f"Invalid hex color for {section}.{key}: {val!r}")

    def test_unix_installers_have_lf_line_endings(self) -> None:
        for script_name in ("install.sh", "revert.sh"):
            raw = (REPO_ROOT / script_name).read_bytes()
            self.assertNotIn(b"\r\n", raw, f"{script_name} must use LF line endings for macOS/Linux")

    def test_ci_workflow_covers_all_platforms_and_checks(self) -> None:
        ci_path = REPO_ROOT / ".github" / "workflows" / "ci.yml"
        self.assertTrue(ci_path.is_file(), "Missing .github/workflows/ci.yml")
        ci_text = ci_path.read_text(encoding="utf-8")
        for token in (
            "push:",
            "pull_request:",
            "ubuntu-latest",
            "macos-latest",
            "windows-latest",
            "node --check themes/LiquidGlass/theme.js",
            "node tests/test_theme_perf.mjs",
            "python -m unittest discover -s tests",
        ):
            self.assertIn(token, ci_text, f"ci.yml missing expected entry: {token}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
