"""Local inventory, process and cleanup tests. Never invoke Xcode."""
import json
import plistlib
import tempfile
import unittest
from itertools import product
from pathlib import Path
from unittest.mock import patch

import check_simulators as ci

DEVICE = "12345678-1234-1234-1234-123456789ABC"
ATTEMPT = "12345678-1234-4321-ABCD-ABCD12345678"
MINI = ci.TYPE + "iPad-mini-A17-Pro"
WATCH = ci.TYPE + "Apple-Watch-Series-9-41mm"
PHONE = dict(udid=DEVICE, name="Verbuzo-CI-123-2", deviceTypeIdentifier=ci.TYPE + "iPhone-14-Pro-Max")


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

    def run_mock(self, pids, command="/tmp/App.app/App", device=DEVICE, watch=False, inventory=None):
        bundle = ci.BUNDLE + ".watchkitapp" if watch else ci.BUNDLE
        exe = "VerbuzoWatch" if watch else "App"
        created = {}
        actions = []

        def fake(action, *args, **kwargs):
            if action == "list":
                self.assertEqual(args, ("devices", "--json"))
                devices = {"runtime": [created]} if created else {}
                if inventory:
                    devices = inventory(devices, actions)
                return json.dumps({"devices": devices})
            actions.append(action)
            if action == "create":
                created.update(udid=device.lower(), name=args[0], deviceTypeIdentifier=args[1], state="Shutdown")
                return device
            self.assertIn(DEVICE, args)
            self.assertNotIn("booted", args)
            if action == "bootstatus":
                created["state"] = "Booted"
            if action == "shutdown":
                created["state"] = "Shutdown"
            if action == "launch":
                pid = next(pids)
                return f"{bundle}: {pid}"
            return ""

        with patch.object(ci, "sim", side_effect=fake) as self.sim, patch.object(ci.time, "sleep"), \
                patch.object(ci, "process_command", return_value=command):
            ci.exercise((WATCH if watch else MINI, "runtime"), Path("/tmp/App.app"), bundle, exe)
        return actions

    def test_launch_and_relaunch_require_two_distinct_processes(self):
        expected = ["create", "bootstatus", "install", "launch", "launch", "shutdown", "delete"]
        self.assertEqual(self.run_mock(iter(["101", "102"])), expected)
        self.assertEqual(self.run_mock(iter(["101", "102"]), watch=True, command="VerbuzoWatch"), expected)
        for pids in (["101", "101"], ["0"], ["2147483648"], ["invalid"]):
            with self.subTest(pids=pids), self.assertRaises(RuntimeError):
                self.run_mock(iter(pids))
        with self.assertRaises(RuntimeError):
            self.run_mock(iter(["101"]), command="Other")

    def test_invalid_creation_cannot_target_an_existing_device(self):
        with self.assertRaises(ValueError):
            self.run_mock(iter([]), device="booted")
        self.assertEqual([c.args[0] for c in self.sim.call_args_list], ["list", "create"])

    def test_creation_cannot_reuse_a_preexisting_id_even_if_the_name_matches_later(self):
        def reused(devices, actions):
            return devices if actions else {"elsewhere": [dict(PHONE, udid=DEVICE.lower())]}

        with self.assertRaises(ValueError):
            self.run_mock(iter(["101", "102"]), inventory=reused)
        self.assertEqual([c.args[0] for c in self.sim.call_args_list], ["list", "create"])

    def test_created_simulator_must_have_one_matching_identity_before_any_use(self):
        for watch, change in product((False, True), ("missing", "runtime", "duplicate", "type", "name", "uuid")):
            def changed(devices, actions):
                if not actions:
                    return devices
                device, = devices["runtime"]
                return {
                    "missing": {},
                    "runtime": {"elsewhere": [device]},
                    "duplicate": {**devices, "elsewhere": [dict(device, udid=DEVICE)]},
                    "type": {"runtime": [dict(device, deviceTypeIdentifier=PHONE["deviceTypeIdentifier"])]},
                    "name": {"runtime": [dict(device, name="Other")]},
                    "uuid": {"runtime": [dict(device, udid=ATTEMPT)]},
                }[change]

            with self.subTest(watch=watch, change=change):
                with self.assertRaises(ValueError):
                    self.run_mock(iter(["101", "102"]), watch=watch, inventory=changed,
                                  command="VerbuzoWatch" if watch else "App")
                self.assertEqual([c.args[0] for c in self.sim.call_args_list if c.args[0] != "list"], ["create"])

    def test_lost_identity_stops_install_launch_relaunch_shutdown_and_delete(self):
        expected = ["create", "bootstatus", "install", "launch", "launch", "shutdown"]
        for limit in range(2, len(expected) + 1):
            def changed(devices, actions):
                return {} if len(actions) >= limit else devices

            with self.subTest(after=expected[:limit]):
                with self.assertRaises(ValueError):
                    self.run_mock(iter(["101", "102"]), command="VerbuzoWatch", watch=True, inventory=changed)
                self.assertEqual([c.args[0] for c in self.sim.call_args_list if c.args[0] != "list"], expected[:limit])


if __name__ == "__main__":
    unittest.main()
