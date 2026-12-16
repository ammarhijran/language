"""Local inventory, process and cleanup tests. Never invoke Xcode."""
import os
import plistlib
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import check_simulators as ci

DEVICE = "12345678-1234-1234-1234-123456789ABC"
MINI = ci.TYPE + "iPad-mini-A17-Pro"
WATCH = ci.TYPE + "Apple-Watch-Series-9-41mm"


def runtime(platform, version, *models):
    return dict(identifier="com.apple.CoreSimulator.SimRuntime." + platform + "-" + version.replace(".", "-"),
                isAvailable=True, version=version, supportedDeviceTypes=[dict(identifier=m) for m in models])


def phone_info():
    return dict(CFBundleIdentifier=ci.BUNDLE, CFBundleExecutable="App", UIDeviceFamily=[1, 2],
                MinimumOSVersion="15.0", UILaunchStoryboardName="LaunchScreen",
                UIApplicationSceneManifest={
                    "UIApplicationSupportsMultipleScenes": False,
                    "UISceneConfigurations": {"UIWindowSceneSessionRoleApplication": [
                        {"UISceneConfigurationName": "Default Configuration",
                         "UISceneDelegateClassName": "App.SceneDelegate"}
                    ]},
                })


class SimulatorTests(unittest.TestCase):
    def check_product_path(self, expected, *args):
        # Stop at product inspection, before querying the local Xcode installation.
        with patch("sys.argv", ["check_simulators.py", "watch", *args]), \
             patch.object(ci, "product", side_effect=FileNotFoundError) as inspect:
            with self.assertRaises(FileNotFoundError):
                ci.main()
            inspect.assert_called_once_with(expected, True)

    def test_beta_build_and_actions_use_different_derived_data(self):
        suffix = Path("Build/Products/Debug-iphonesimulator/App.app")
        with patch.dict(os.environ, {"HOME": "/tmp/Tester Home"}, clear=True):
            expected = Path("/tmp/Tester Home/Library/Developer/iOSBetas/com.ammarmahdi.lisan/Simulator")
            self.check_product_path(expected / suffix)
            os.environ["PHONE_SIMULATOR_DERIVED_DATA"] = ""
            self.check_product_path(expected / suffix)
            os.environ["GITHUB_ACTIONS"] = "true"
            self.check_product_path(Path("build") / suffix)

    def test_custom_derived_data_matches_beta_script_validation(self):
        with patch.dict(os.environ, {"PHONE_SIMULATOR_DERIVED_DATA": "/tmp/My builds"}, clear=True):
            self.check_product_path(Path("/tmp/My builds/Build/Products/Debug-iphonesimulator/App.app"))
            for invalid in ["relative", "/", "/.."]:
                os.environ["PHONE_SIMULATOR_DERIVED_DATA"] = invalid
                with self.assertRaises(SystemExit):
                    ci.default_app()

    def test_derived_directory_resolves_links_before_checking_root(self):
        # On macOS /tmp is a link to /private/tmp. Do not assume its parent is /.
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {}, clear=True):
            base = Path(temp)
            target = base / "private/tmp"
            target.mkdir(parents=True)
            alias = base / "tmp"
            alias.symlink_to(target, target_is_directory=True)
            os.environ["PHONE_SIMULATOR_DERIVED_DATA"] = str(alias / "..")
            result = ci.default_app()
            self.assertEqual(result.resolve(), (target.parent / "Build/Products/Debug-iphonesimulator/App.app").resolve())

            root = base / "root"
            root.symlink_to("/", target_is_directory=True)
            os.environ["PHONE_SIMULATOR_DERIVED_DATA"] = str(root)
            with self.assertRaises(SystemExit):
                ci.default_app()

    def test_explicit_product_wins_even_with_invalid_default(self):
        with patch.dict(os.environ, {"PHONE_SIMULATOR_DERIVED_DATA": "relative"}):
            self.check_product_path(Path("custom/App.app"), "custom/App.app")

    def test_prefer_mini_at_latest_compatible_ios_version(self):
        ios = runtime("iOS", "18.10", ci.TYPE + "iPad-10th-generation", MINI)
        unavailable = dict(runtime("iOS", "26", MINI), isAvailable=False)
        inventory = [unavailable, ios, runtime("iOS", "18.9", MINI), runtime("watchOS", "26", WATCH)]
        self.assertEqual(ci.choose(inventory, [], False, (15,)), (MINI, ios["identifier"]))

    def test_old_runtime_and_incompatible_models_are_excluded(self):
        models = [dict(identifier=MINI, minRuntimeVersionString="26.0"),
                  dict(identifier=ci.TYPE + "iPad-8th-generation", maxRuntimeVersionString="17.5")]
        ios = [runtime("iOS", "18")]
        self.assertIsNone(ci.choose(ios, models, False, (15,)))
        models.append(dict(identifier=ci.TYPE + "iPad-A16"))
        self.assertEqual(ci.choose(ios, models, False, (15,))[0], models[-1]["identifier"])
        self.assertIsNone(ci.choose([runtime("watchOS", "9", WATCH)], [], True, (10,)))
        self.assertIsNone(ci.choose(ios, models, True, (10,)))

    def test_small_watch(self):
        watch = runtime("watchOS", "11", ci.TYPE + "Apple-Watch-Ultra-49mm", WATCH)
        self.assertEqual(ci.choose([watch], [], True, (10,))[0], WATCH)

    def test_phone_rejects_another_storyboard_or_missing_scene_delegate(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            base = path / "Base.lproj"
            (base / "LaunchScreen.storyboardc").mkdir(parents=True)
            for key in ("UIMainStoryboardFile", "UIMainStoryboardFile~ipad",
                        "UISceneStoryboardFile", "UISceneDelegateClassName", "UISceneConfigurationName"):
                info = phone_info()
                scene = info["UIApplicationSceneManifest"]["UISceneConfigurations"]["UIWindowSceneSessionRoleApplication"][0]
                target = info if key.startswith("UIMain") else scene
                target[key] = "Main"
                (path / "Info.plist").write_bytes(plistlib.dumps(info))
                with self.subTest(key=key), self.assertRaisesRegex(ValueError, "scene"):
                    ci.product(path, False)
            (path / "Info.plist").write_bytes(plistlib.dumps(phone_info()))
            (base / "Main.storyboardc").mkdir()
            with self.assertRaisesRegex(ValueError, "storyboard"):
                ci.product(path, False)
            (base / "Main.storyboardc").rmdir()
            (base / "LaunchScreen.storyboardc").rmdir()
            with self.assertRaisesRegex(ValueError, "storyboard"):
                ci.product(path, False)

    def test_device_families_and_watch_pairing(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            info = phone_info()
            info["UIDeviceFamily"] = [1]
            (path / "Base.lproj/LaunchScreen.storyboardc").mkdir(parents=True)
            (path / "Info.plist").write_bytes(plistlib.dumps(info))
            with self.assertRaises(ValueError):
                ci.product(path, False)
            info.update(UIDeviceFamily=[1, 2])
            (path / "Info.plist").write_bytes(plistlib.dumps(info))
            self.assertEqual(ci.product(path, False)[3], (15, 0, 0))
            watch = path / "Watch/VerbuzoWatch.app"
            watch.mkdir(parents=True)
            info.update(CFBundleIdentifier=ci.BUNDLE + ".watchkitapp", CFBundleExecutable="VerbuzoWatch",
                        UIDeviceFamily=[4], WKRunsIndependentlyOfCompanionApp=True)
            (watch / "Info.plist").write_bytes(plistlib.dumps(info))
            with self.assertRaises(ValueError):
                ci.product(path, True)
            info.update(WKCompanionAppBundleIdentifier=ci.BUNDLE)
            (watch / "Info.plist").write_bytes(plistlib.dumps(info))
            self.assertEqual(ci.product(path, True)[0], watch)

    def run_mock(self, pids, command="/tmp/App.app/App", device=DEVICE, receipt="ready 750", watch=False):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        marker = Path(directory.name) / "Library/Caches/verbuzo-welcome-check.txt"
        marker.parent.mkdir(parents=True)
        bundle = ci.BUNDLE + ".watchkitapp" if watch else ci.BUNDLE
        exe = "VerbuzoWatch" if watch else "App"
        def fake(action, *args, **kwargs):
            if action == "create":
                return device
            self.assertIn(DEVICE, args)
            self.assertNotIn("booted", args)
            if action == "get_app_container":
                self.assertFalse(watch)
                return directory.name
            if action == "launch":
                pid = next(pids)
                attempt = kwargs["attempt"]
                if not watch and receipt:
                    marker.write_text(f"{attempt} {pid} {receipt}")
                if pid == "timeout":
                    raise subprocess.TimeoutExpired("launch", kwargs["timeout"])
                return bundle + ": " + pid
        with patch("builtins.print") as printer, patch.object(ci, "sim", side_effect=fake) as sim, patch.object(ci.time, "sleep") as wait, \
             patch.object(ci.subprocess, "check_output", return_value=command) as ps:
            self.sim, self.printer = sim, printer
            ci.exercise((WATCH if watch else MINI, "runtime"), Path("App.app"), bundle, exe)
            self.assertEqual([call.args[0][3] for call in ps.call_args_list], ["101", "102"])
            self.assertEqual([call.args for call in wait.call_args_list], [(8,), (8,)])

    def test_launch_twice_on_only_the_new_device(self):
        self.run_mock(iter(["101", "102"]))
        self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_slow_launch_is_reported_separately_from_the_liveness_check(self):
        with patch.object(ci.time, "monotonic", side_effect=[0, 46, 60, 62]):
            self.run_mock(iter(["101", "102"]))
        self.assertEqual([call.kwargs["timeout"] for call in self.sim.call_args_list
                          if call.args[0] == "launch"], [240, 240])
        self.printer.assert_any_call("::warning::App launch command took 46.0s", flush=True)
        self.printer.assert_any_call("App relaunch command took 2.0s", flush=True)

    def test_unexpected_process_or_pid_fails_and_cleans_up(self):
        for responses, command in [(["101"], "Other"), (["0"], "App"), (["101", "101"], "App")]:
            with self.assertRaises(RuntimeError):
                self.run_mock(iter(responses), command)
            self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_only_relaunch_terminates_and_each_attempt_has_its_own_receipt(self):
        self.run_mock(iter(["101", "102"]))
        first, second = [call for call in self.sim.call_args_list if call.args[0] == "launch"]
        self.assertNotIn("--terminate-running-process", first.args)
        self.assertIn("--terminate-running-process", second.args)
        self.assertTrue(first.kwargs["attempt"])
        self.assertNotEqual(first.kwargs["attempt"], second.kwargs["attempt"])
        self.printer.assert_any_call("Welcome ready 750 ms after controller creation on relaunch", flush=True)

    def test_a_running_process_alone_or_late_welcome_cannot_pass(self):
        for marker in (None, "appeared 14", "ready 8001", "ready -1"):
            with self.subTest(marker=marker), self.assertRaises(RuntimeError):
                self.run_mock(iter(["101", "102"]), receipt=marker)
            self.assertEqual(sum(c.args[0] == "launch" for c in self.sim.call_args_list), 2)
            self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_host_delay_cannot_consume_or_extend_the_app_limit(self):
        for elapsed in (8000, 8001):
            samples = [None, ("100", "ready", 1), ("101", "loading", 623), ("101", "ready", elapsed)]
            with patch.object(ci, "read_welcome", side_effect=samples), patch.object(ci.time, "sleep") as wait, \
                 patch("builtins.print") as printer:
                failure = ci.welcome_result(None, "attempt", "101", "launch")
                self.assertEqual(bool(failure), elapsed > 8000)
                self.assertEqual(wait.call_count, 3)
                printer.assert_any_call("Welcome waiting on launch at loading (623 ms)", flush=True)

    def test_first_poll_can_recover_prior_samples_after_ready(self):
        receipt = "ready 8000\nappeared 30\nloading 550\nstorage 715\ncourse 715\nhandoff 7800"
        with patch.object(ci.time, "monotonic", side_effect=[0, 98, 99, 110]):
            self.run_mock(iter(["101", "102"]), receipt=receipt)
        messages = [call.args[0] for call in self.printer.call_args_list if call.args[0].startswith("Welcome")]
        expected = []
        for phase in ("launch", "relaunch"):
            for name, ms in [("appeared", 30), ("loading", 550), ("storage", 715), ("course", 715), ("handoff", 7800)]:
                expected.append(f"Welcome waiting on {phase} at {name} ({ms} ms)")
            expected.append(f"Welcome ready 8000 ms after controller creation on {phase}")
        self.assertEqual(messages, expected)
        with self.assertRaisesRegex(RuntimeError, "Welcome exceeded eight seconds"):
            self.run_mock(iter(["101", "102"]), receipt=receipt.replace("8000", "8001"))

    def test_web_timings_can_precede_appearance_but_never_satisfy_welcome(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ci.time, "sleep"), patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            early = "\nload-request 5\ndocument-start 15"
            marker.write_text("attempt 101 appeared 20" + early)
            self.assertEqual(ci.read_welcome(marker, "attempt"), ("101", "appeared", 20))
            history = early + "\nappeared 20\nloading 100\ndocument-end 1200\nload-finished 1900"
            marker.write_text("attempt 101 loading 2000" + history)
            self.assertIn("last stage loading", ci.welcome_result(marker, "attempt", "101", "launch"))
            for elapsed in (8000, 8001):
                printer.reset_mock()
                marker.write_text(f"attempt 101 ready {elapsed}" + history)
                result = ci.welcome_result(marker, "attempt", "101", "launch")
                self.assertEqual(bool(result), elapsed > 8000)
                for row in history.strip().splitlines():
                    stage, ms = row.split()
                    printer.assert_any_call(f"Welcome waiting on launch at {stage} ({ms} ms)", flush=True)

    def test_web_timings_are_bounded_history_only_and_cannot_replace_appearance(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            marker.write_text("attempt 101 appeared 15\nload-request 5\nappeared 10")
            self.assertIsNone(ci.read_welcome(marker, "attempt"))
            for stage in ("load-request", "document-start", "document-end", "load-finished"):
                marker.write_text(f"attempt 101 {stage} 15\nappeared 10")
                self.assertIsNone(ci.read_welcome(marker, "attempt"))
            for invalid in ("load-request 1", "load-request 1\nloading 2\nappeared 3",
                            "appeared 1\nload-request 2", "appeared 1\ndocument-start 2",
                            "load-request 1\nload-finished 2\nappeared 3",
                            "load-request 1\nappeared 2\ndocument-start 3\ndocument-start 4",
                            "load-request 1\nappeared 2\ndocument-content 3",
                            "load-request 1\ndocument-end 2\nappeared 1"):
                with self.subTest(invalid=invalid):
                    marker.write_text("attempt 101 ready 100\n" + invalid)
                    self.assertIsNone(ci.read_welcome(marker, "attempt"))

    def test_only_first_observation_of_each_stage_is_reported_for_the_matching_process(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            history = "\nappeared 10\nloading 20\ncourse 30"
            marker.write_text("attempt 100 ready 12\nappeared 5\nwindow 8")
            samples = iter(["attempt 101 loading 20\nappeared 10",
                            "attempt 101 loading 40" + history,
                            "attempt 101 ready 50" + history])
            with patch.object(ci.time, "sleep", side_effect=lambda _: marker.write_text(next(samples))), \
                 patch("builtins.print") as printer:
                self.assertIsNone(ci.welcome_result(marker, "attempt", "101", "launch"))
            self.assertEqual([call.args[0] for call in printer.call_args_list], [
                "Welcome waiting on launch at appeared (10 ms)",
                "Welcome waiting on launch at loading (20 ms)",
                "Welcome waiting on launch at course (30 ms)",
                "Welcome ready 50 ms after controller creation on launch",
            ])

    def test_reject_invalid_history_even_when_the_header_says_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            for suffix in (b"\n", b"\nloading 6", b"\nappeared 5\n", b"\nappeared 5\nready 7",
                           b"\nappeared 5\ncourse 6\ncourse 8", b"\nappeared 5\nloading 4",
                           b"\nappeared 5\nrender 11", b"\nappeared -5", b"\nappeared 5\nunknown 7",
                           b"\nappeared 5\nloading 8 note", b"\nappeared 5\nloading \xff",
                           b"\nappeared 5\nloading \xd9\xa7", b"\nappeared 1\r\nloading 7",
                           b"\nappeared 1\nstorage " + b"0" * 1024):
                with self.subTest(suffix=suffix):
                    marker.write_bytes(b"attempt 101 ready 10" + suffix)
                    self.assertIsNone(ci.read_welcome(marker, "attempt"))
            marker.write_text("previous 101 ready 10\nappeared 1\nloading 7")
            self.assertIsNone(ci.read_welcome(marker, "current"))

    def test_noninteractive_screen_reports_the_stage_and_stops_waiting(self):
        for stage in ["hidden", "intro", "continue", "boot-error", "heading", "language"]:
            with patch.object(ci, "read_welcome", return_value=("101", stage, 800)), \
                 patch.object(ci.time, "sleep") as wait, patch("builtins.print"):
                self.assertIn("last stage " + stage, ci.welcome_result(None, "attempt", "101", "launch"))
                self.assertEqual(wait.call_count, 45)

    def test_startup_phases_report_progress_without_satisfying_welcome(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            for stage in ("storage", "erase", "course", "render", "handoff"):
                with self.subTest(stage=stage), patch.object(ci.time, "sleep") as wait, \
                     patch("builtins.print") as printer:
                    marker.write_text(f"attempt 101 {stage} 622")
                    self.assertEqual(ci.read_welcome(marker, "attempt"), ("101", stage, 622))
                    failure = ci.welcome_result(marker, "attempt", "101", "launch")
                    self.assertIn("last stage " + stage, failure)
                    printer.assert_called_once_with(f"Welcome waiting on launch at {stage} (622 ms)", flush=True)
                    self.assertEqual(wait.call_count, 45)

    def test_unknown_progress_cannot_reach_diagnostics(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ci.time, "sleep"), patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            marker.write_text("attempt 101 course/unknown 622")
            self.assertEqual(ci.welcome_result(marker, "attempt", "101", "launch"),
                             "No matching simulator view appeared on launch")
            printer.assert_not_called()

    def test_only_a_complete_regular_marker_can_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "receipt"
            self.assertIsNone(ci.read_welcome(Path(tmp), "current"))
            os.mkfifo(path)
            self.assertIsNone(ci.read_welcome(path, "current"))
            path.unlink()
            path.write_text("current 101 ready 5\nappeared 3")
            with patch.object(ci.os, "read", return_value=b"current 101 ready 5"):
                self.assertIsNone(ci.read_welcome(path, "current"))

    def test_prior_receipt_and_links_do_not_confirm_a_new_launch(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "receipt"
            path.write_text("previous 101 ready 42")
            self.assertIsNone(ci.read_welcome(path, "current"))
            self.assertEqual(ci.read_welcome(path, "previous"), ("101", "ready", 42))
            alias = Path(tmp) / "alias"
            alias.symlink_to(path)
            self.assertIsNone(ci.read_welcome(alias, "previous"))
            path.write_text("previous 101 arbitrary 42")
            self.assertIsNone(ci.read_welcome(path, "previous"))

    def test_timeout_cleans_up_and_does_not_attempt_a_relaunch(self):
        with self.assertRaises(subprocess.TimeoutExpired):
            self.run_mock(iter(["timeout"]))
        self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_watch_still_uses_process_checks_without_web_content(self):
        self.run_mock(iter(["101", "102"]), command="/tmp/VerbuzoWatch.app/VerbuzoWatch", watch=True)
        launches = [call for call in self.sim.call_args_list if call.args[0] == "launch"]
        self.assertEqual([call.kwargs["timeout"] for call in launches], [120, 120])
        self.assertTrue(all(call.kwargs["attempt"] is None for call in launches))

    def test_phone_is_scoped_to_a_specific_installed_device(self):
        with patch.dict(os.environ, {"DEVICE": "booted"}), patch("sys.argv",
             ["check_simulators.py", "iphone", "App.app"]), patch.object(ci, "product",
             return_value=(None, ci.BUNDLE, "App", None)), patch.object(ci, "sim") as sim:
            with self.assertRaises(ValueError):
                ci.main()
            sim.assert_not_called()

    def test_invalid_creation_cannot_target_an_existing_device(self):
        with self.assertRaises(ValueError):
            self.run_mock(iter([]), device="booted")
        self.assertEqual(self.sim.call_count, 1)


if __name__ == "__main__":
    unittest.main()
