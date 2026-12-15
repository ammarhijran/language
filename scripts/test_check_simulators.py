"""Local inventory, process and cleanup tests. Never invoke Xcode."""
import os
import plistlib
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

    def test_device_families_and_watch_pairing(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            info = dict(CFBundleIdentifier=ci.BUNDLE, CFBundleExecutable="App",
                        UIDeviceFamily=[1], MinimumOSVersion="15.0")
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

    def run_mock(self, pids, command="/tmp/App.app/App", device=DEVICE):
        def fake(action, *args, **kwargs):
            if action == "create":
                return device
            self.assertIn(DEVICE, args)
            self.assertNotIn("booted", args)
            if action == "launch":
                return ci.BUNDLE + ": " + next(pids)
        with patch("builtins.print") as printer, patch.object(ci, "sim", side_effect=fake) as sim, patch.object(ci.time, "sleep") as wait, \
             patch.object(ci.subprocess, "check_output", return_value=command) as ps:
            self.sim, self.printer = sim, printer
            ci.exercise((MINI, "runtime"), Path("App.app"), ci.BUNDLE, "App")
            self.assertEqual([call.args[0][3] for call in ps.call_args_list], ["101", "102"])
            self.assertEqual([call.args for call in wait.call_args_list], [(8,), (8,)])

    def test_launch_twice_on_only_the_new_device(self):
        self.run_mock(iter(["101", "102"]))
        self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_slow_launch_is_reported_separately_from_the_liveness_check(self):
        with patch.object(ci.time, "monotonic", side_effect=[0, 46, 60, 62]):
            self.run_mock(iter(["101", "102"]))
        self.assertEqual([call.kwargs["timeout"] for call in self.sim.call_args_list
                          if call.args[0] == "launch"], [120, 120])
        self.printer.assert_any_call("::warning::App launch command took 46.0s", flush=True)
        self.printer.assert_any_call("App relaunch command took 2.0s", flush=True)

    def test_unexpected_process_or_pid_fails_and_cleans_up(self):
        for responses, command in [(["101"], "Other"), (["0"], "App"), (["101", "101"], "App")]:
            with self.assertRaises(RuntimeError):
                self.run_mock(iter(responses), command)
            self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_invalid_creation_cannot_target_an_existing_device(self):
        with self.assertRaises(ValueError):
            self.run_mock(iter([]), device="booted")
        self.assertEqual(self.sim.call_count, 1)


if __name__ == "__main__":
    unittest.main()
