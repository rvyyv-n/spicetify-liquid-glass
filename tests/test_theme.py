"""Validation tests for standalone Liquid Glass theme, manifest, CSS, schemes, and installers."""

from __future__ import annotations

import configparser
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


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
        expected_base = {"Dark", "Light"}
        self.assertTrue(expected_base.issubset(sections), f"Missing Dark/Light in {sections}")
        self.assertEqual(len(sections), 16, f"Expected 16 schemes, found {len(sections)}: {sorted(sections)}")

    def test_user_css_has_balanced_braces_and_toast_fix(self) -> None:
        css = (REPO_ROOT / "themes" / "LiquidGlass" / "user.css").read_text(encoding="utf-8")
        self.assertEqual(css.count("{"), css.count("}"), "Unbalanced braces in user.css")
        self.assertIn(".notistack-Snackbar .notistack-MuiContent", css)
        self.assertIn('[role="alert"]:not(.notistack-MuiContent) > div', css)
        self.assertIn('[aria-label="SpotiVault"]', css)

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


if __name__ == "__main__":
    unittest.main(verbosity=2)
