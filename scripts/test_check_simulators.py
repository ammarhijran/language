"""Local inventory, process and cleanup tests. Never invoke Xcode."""
import json
import os
import plistlib
import shutil
import subprocess
import tempfile
import unittest
from itertools import product
from pathlib import Path
from unittest.mock import call, patch

import check_simulators as ci

DEVICE = "12345678-1234-1234-1234-123456789ABC"
ATTEMPT = "12345678-1234-4321-ABCD-ABCD12345678"
PREFIX = f"{ATTEMPT} 101 "
MINI = ci.TYPE + "iPad-mini-A17-Pro"
WATCH = ci.TYPE + "Apple-Watch-Series-9-41mm"
IOS = "com.apple.CoreSimulator.SimRuntime.iOS-26-5"
PHONE_ENV = dict(GITHUB_ACTIONS="true", GITHUB_RUN_ID="123", GITHUB_RUN_ATTEMPT="2", DEVICE=DEVICE, RUNTIME=IOS)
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
    @unittest.skipUnless(shutil.which("swiftc"), "Host Swift compiler unavailable")
    def test_native_interaction_and_asset_timing(self):
        subprocess.run(["sh", str(Path(__file__).with_name("test-welcome.sh"))], check=True, timeout=90)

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

    def run_mock(self, pids, command="/tmp/App.app/App", device=DEVICE, receipt="ready 750\nappeared 5",
                 watch=False, relaunch_receipt=None, inventory=None):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        marker = Path(directory.name) / "Library/Caches/verbuzo-welcome-check.txt"
        marker.parent.mkdir(parents=True)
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
            if action == "get_app_container":
                self.assertFalse(watch)
                return directory.name
            if action == "launch":
                pid = next(pids)
                attempt = kwargs["attempt"]
                report = receipt
                if relaunch_receipt is not None and "--terminate-running-process" in args:
                    report = relaunch_receipt
                if not watch and report:
                    marker.write_text(f"{attempt} {pid} {report}")
                if pid == "timeout":
                    raise subprocess.TimeoutExpired("launch", kwargs["timeout"])
                return bundle + ": " + pid
        with patch("builtins.print") as printer, patch.object(ci, "sim", side_effect=fake) as sim, patch.object(ci.time, "sleep") as wait, \
             patch.object(ci.subprocess, "check_output", return_value=command) as ps:
            self.sim, self.printer, self.ps = sim, printer, ps
            ci.exercise((WATCH if watch else MINI, "runtime"), Path("App.app"), bundle, exe)
            expected = ["101", "102"] if watch else ["101", "101", "102", "102"]
            self.assertEqual([call.args[0][3] for call in ps.call_args_list], expected)
            self.assertEqual([call.args for call in wait.call_args_list], [(8,), (8,)])

    def test_launch_twice_on_only_the_new_device(self):
        self.run_mock(iter(["101", "102"]))
        self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_one_inventory_timeout_after_boot_rechecks_before_install(self):
        for watch in (False, True):
            attempts = 0

            def delayed(devices, actions):
                nonlocal attempts
                if actions == ["create", "bootstatus"]:
                    attempts += 1
                    if attempts == 1:
                        raise subprocess.TimeoutExpired("list", 60)
                return devices

            with self.subTest(watch=watch):
                self.run_mock(iter(["101", "102"]), command="VerbuzoWatch" if watch else "App",
                              watch=watch, inventory=delayed)
                self.assertEqual(attempts, 2)
                commands = [c.args[0] for c in self.sim.call_args_list]
                self.assertEqual(commands[:7], ["list", "create", "list", "bootstatus", "list", "list", "install"])
                self.assertEqual(commands.count("install"), 1)
                self.assertEqual(commands.count("launch"), 2)

    def test_post_boot_retry_refuses_a_changed_device_or_repeated_timeout(self):
        for changed in (True, False):
            attempts = 0

            def unsafe(devices, actions):
                nonlocal attempts
                if actions == ["create", "bootstatus"]:
                    attempts += 1
                    if attempts == 1 or not changed:
                        raise subprocess.TimeoutExpired("list", 60)
                    return {"runtime": [dict(devices["runtime"][0], name="other")]}
                return devices

            with self.subTest(changed=changed):
                with self.assertRaises(ValueError if changed else subprocess.TimeoutExpired):
                    self.run_mock(iter(["101", "102"]), inventory=unsafe)
                # Two pre-install queries and one independent check before cleanup.
                self.assertEqual(attempts, 3)
                self.assertEqual([c.args[0] for c in self.sim.call_args_list if c.args[0] != "list"],
                                 ["create", "bootstatus"])

    def test_relaunch_rechecks_once_after_a_read_timeout_and_keeps_a_late_first_launch(self):
        attempts = 0

        def delayed(devices, actions):
            nonlocal attempts
            if actions[-1:] == ["launch"] and actions.count("launch") == 1:
                attempts += 1
                if attempts == 1:
                    raise subprocess.TimeoutExpired("list", 60)
            return devices

        with self.assertRaisesRegex(RuntimeError, "^1 of 2 Welcome checks failed$"):
            self.run_mock(iter(["101", "102"]), receipt="ready 16271\nappeared 1502",
                          relaunch_receipt="ready 3000\nappeared 700", inventory=delayed)
        self.assertEqual(attempts, 2)
        commands = [c.args[0] for c in self.sim.call_args_list]
        start = commands.index("launch")
        self.assertEqual(commands[start:start + 4], ["launch", "list", "list", "launch"])
        self.assertEqual(commands.count("launch"), 2)
        self.printer.assert_any_call("::error::Welcome exceeded eight seconds on launch", flush=True)
        self.printer.assert_any_call("Welcome ready 3000 ms after controller creation on relaunch", flush=True)

    def test_relaunch_requires_verified_identity_even_after_a_timeout(self):
        for changed in (False, True):
            attempts = 0

            def unsafe(devices, actions):
                nonlocal attempts
                if actions[-1:] == ["launch"]:
                    attempts += 1
                    if attempts == 1 or not changed:
                        raise subprocess.TimeoutExpired("list", 60)
                    return {"runtime": [dict(devices["runtime"][0], name="foreign")]}
                return devices

            with self.subTest(changed=changed):
                with self.assertRaises(ValueError if changed else subprocess.TimeoutExpired):
                    self.run_mock(iter(["101", "102"]), inventory=unsafe)
                # Two reads before relaunch and a separate ownership check for cleanup.
                self.assertEqual(attempts, 3)
                self.assertEqual([c.args[0] for c in self.sim.call_args_list if c.args[0] != "list"],
                                 ["create", "bootstatus", "install", "get_app_container", "launch"])

    def test_slow_launch_is_reported_separately_from_the_liveness_check(self):
        with patch.object(ci.time, "monotonic", side_effect=[0, 46, 60, 62]):
            self.run_mock(iter(["101", "102"]))
        self.assertEqual([call.kwargs["timeout"] for call in self.sim.call_args_list
                          if call.args[0] == "launch"], [240, 240])
        self.printer.assert_any_call("::warning::App launch command took 46.0s", flush=True)
        self.printer.assert_any_call("App relaunch command took 2.0s", flush=True)

    def test_delayed_ready_rechecks_the_same_process_before_reporting_any_timings(self):
        command = "/tmp/App.app/App"
        results = (command, "/other/App.app/App", "Other", "", OSError(), subprocess.CalledProcessError(1, "ps"),
                   subprocess.TimeoutExpired("ps", 10))
        for elapsed, after in product((8000, 8001), results):
            with self.subTest(elapsed=elapsed, after=after), tempfile.TemporaryDirectory() as tmp:
                marker = Path(tmp) / "Library/Caches/verbuzo-welcome-check.txt"
                marker.parent.mkdir(parents=True)
                attempts = []

                def simulate(action, *args, **kwargs):
                    if action == "get_app_container":
                        return tmp
                    self.assertEqual(action, "launch")
                    attempts.append(kwargs["attempt"])
                    if len(attempts) == 1:
                        return ci.BUNDLE + ": 101"
                    marker.write_text(f"{attempts[-1]} 102 ready 80\nappeared 1")
                    return ci.BUNDLE + ": 102"

                def wait(seconds):
                    if seconds == 1:
                        # The first app wrote its receipt after the eight-second
                        # survival check. It could already be gone at the next poll.
                        marker.write_text(f"{attempts[0]} 101 ready {elapsed}\nappeared 1\ncourse 250")

                def process(args, **kwargs):
                    if args[3] == "101" and marker.exists():
                        if isinstance(after, Exception):
                            raise after
                        return after
                    return command

                with patch.object(ci, "sim", side_effect=simulate), patch.object(ci.time, "sleep", side_effect=wait), \
                     patch.object(ci.subprocess, "check_output", side_effect=process) as ps, \
                     patch("builtins.print") as printer:
                    if after == command and elapsed == 8000:
                        ci.check_launches(DEVICE, ci.BUNDLE, "App")
                    else:
                        with self.assertRaisesRegex(RuntimeError, "^1 of 2 Welcome checks failed$"):
                            ci.check_launches(DEVICE, ci.BUNDLE, "App")
                    self.assertEqual([call.args[0][3] for call in ps.call_args_list], ["101", "101", "102", "102"])
                    messages = [call.args[0] for call in printer.call_args_list]
                    if after == command:
                        self.assertIn("Welcome waiting on launch at course (250 ms)", messages)
                        self.assertIn(f"Welcome ready {elapsed} ms after controller creation on launch", messages)
                        self.assertEqual("::error::Welcome exceeded eight seconds on launch" in messages,
                                         elapsed > 8000)
                    else:
                        self.assertEqual([msg for msg in messages if "Welcome" in msg and "on launch" in msg],
                                         ["::error::Could not verify the same process at Welcome on launch"])
                    self.assertIn("Welcome ready 80 ms after controller creation on relaunch", messages)

    def test_unexpected_process_or_pid_fails_and_cleans_up(self):
        for responses, command in [(["101"], "Other"), (["0"], "App"), (["101", "101"], "App")]:
            with self.assertRaises(RuntimeError):
                self.run_mock(iter(responses), command)
            self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_pid_must_fit_the_same_positive_signed_range_as_the_mac_kit(self):
        for bad in ("01", "-1", "2147483648", "10000000000"):
            with self.subTest(pid=bad):
                with self.assertRaisesRegex(RuntimeError, "Expected a fresh process"):
                    self.run_mock(iter([bad, "102"]))
                self.ps.assert_not_called()

    def test_invalid_first_receipt_cannot_be_rescued_by_a_successful_relaunch(self):
        with self.assertRaisesRegex(RuntimeError, "^1 of 2 Welcome checks failed$"):
            self.run_mock(iter(["101", "102"]), receipt="ready 1", relaunch_receipt="ready 15\nappeared 2")
        self.printer.assert_any_call("::error::Invalid Verbuzo Welcome report on launch", flush=True)
        self.printer.assert_any_call("Welcome ready 15 ms after controller creation on relaunch", flush=True)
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
        for marker in (None, "appeared 14", "ready 8001\nappeared 1", "ready -1\nappeared 1"):
            with self.subTest(marker=marker), self.assertRaises(RuntimeError):
                self.run_mock(iter(["101", "102"]), receipt=marker)
            self.assertEqual(sum(c.args[0] == "launch" for c in self.sim.call_args_list), 2)
            self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_host_delay_cannot_consume_or_extend_the_app_limit(self):
        for elapsed in (8000, 8001):
            with tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
                marker = Path(tmp) / "receipt"
                samples = iter([f"{ATTEMPT} 100 ready 1\nappeared 0", PREFIX + "loading 623\nappeared 1",
                                PREFIX + f"ready {elapsed}\nappeared 1\nloading 623"])
                with patch.object(ci.time, "sleep", side_effect=lambda _: marker.write_text(next(samples))) as wait:
                    failure = ci.welcome_result(marker, ATTEMPT, "101", "launch")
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
        with self.assertRaisesRegex(RuntimeError, "^2 of 2 Welcome checks failed$"):
            self.run_mock(iter(["101", "102"]), receipt=receipt.replace("8000", "8001"))
        self.assertEqual([c.args[0] for c in self.printer.call_args_list if c.args[0].startswith("::error::")],
                         [f"::error::Welcome exceeded eight seconds on {phase}" for phase in ("launch", "relaunch")])

    def test_late_launch_is_annotated_once_even_when_relaunch_passes(self):
        with self.assertRaisesRegex(RuntimeError, "^1 of 2 Welcome checks failed$"):
            self.run_mock(iter(["101", "102"]), receipt="ready 23908\nappeared 2065",
                          relaunch_receipt="ready 4864\nappeared 1379")
        messages = [c.args[0] for c in self.printer.call_args_list]
        self.assertEqual([msg for msg in messages if "exceeded" in msg],
                         ["::error::Welcome exceeded eight seconds on launch"])
        self.assertIn("Welcome ready 4864 ms after controller creation on relaunch", messages)

    def test_page_clock_is_optional_and_never_controls_readiness(self):
        history = "\nload-request 1\nappeared 10\nearly-document 75"
        with tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            for native, web in ((8000, 60000), (8001, 0), (13000, 5234), (7999, None)):
                with self.subTest(native=native, web=web):
                    printer.reset_mock()
                    suffix = "" if web is None else f"\nweb-clock {web}"
                    marker.write_text(PREFIX + f"ready {native}" + history + suffix)
                    result = ci.welcome_result(marker, ATTEMPT, "101", "launch")
                    self.assertEqual(result, None if native <= 8000 else "Welcome exceeded eight seconds on launch")
                    clocks = [c.args[0] for c in printer.call_args_list if "page clock" in c.args[0]]
                    self.assertEqual(clocks, [] if web is None else [f"Welcome page clock {web} ms at early-document on launch"])
                    self.assertFalse(any("web-clock" in c.args[0] for c in printer.call_args_list))
            printer.reset_mock()
            marker.write_text(PREFIX + "ready 100" + history + "\nweb-clock 47")
            with patch.object(ci, "process_command", return_value="other"):
                result = ci.welcome_result(marker, ATTEMPT, "101", "launch", expected_command="/App")
            self.assertIn("same process", result)
            printer.assert_not_called()

    def test_document_polling_preserves_the_original_deadline_and_process_check(self):
        history = "ready 8001\nload-request 1\nappeared 10\nasset-request 20\nearly-document 920"
        report = history + "\npoll-count 3\npoll-gap 400\nweb-clock 58"
        with tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            marker.write_text(PREFIX + report)
            with patch.object(ci, "process_command", return_value="other"):
                result = ci.welcome_result(marker, ATTEMPT, "101", "launch", expected_command="/App")
            self.assertIn("same process", result)
            printer.assert_not_called()
            with patch.object(ci, "process_command", return_value="/App"):
                result = ci.welcome_result(marker, ATTEMPT, "101", "launch", expected_command="/App")
            self.assertIn("eight seconds", result)
            printer.assert_any_call("Welcome document wait on launch had 3 polls with maximum gap 400 ms", flush=True)
            marker.write_text(PREFIX + history.replace("8001", "8000") + "\npoll-count 0\npoll-gap 900")
            self.assertIsNone(ci.welcome_result(marker, ATTEMPT, "101", "relaunch"))
            printer.assert_any_call("Welcome document wait on relaunch had 0 polls with maximum gap 900 ms", flush=True)

    def test_document_polling_requires_consistent_endpoints_and_a_bounded_pair(self):
        ready = "ready 999\nload-request 1\nappeared 10\nasset-request 20\nearly-document 920"
        count, gap = "\npoll-count 2", "\npoll-gap 300"
        both = count + gap
        invalid = [
            ready + count, ready + gap, ready + gap + count, ready + both + both,
            ready + "\nweb-clock 3" + both, ready + both + "\nintro 980",
            ready + count + "\npoll-gap 299", ready + count + "\npoll-gap 901",
            ready + "\npoll-count 0" + gap, ready + "\npoll-count 301" + gap,
            ready.replace("ready", "loading") + both,
            ready.replace("\nearly-document 920", "") + both,
            ready.replace("\nasset-request 20", "") + both,
            ready.replace("appeared 10\nasset-request 20", "asset-request 10\nappeared 20") + both,
            ready.replace("asset-request 20\nearly-document 920", "early-document 20\nasset-request 20")
            + "\npoll-count 0\npoll-gap 0",
            ready.replace("999", "70000").replace("920", "60021") + "\npoll-count 1\npoll-gap 40000",
        ]
        for value in ("-1", "00", "1 ", "+1", "123456", "detail"):
            invalid.append(ready + "\npoll-count " + value + gap)
            invalid.append(ready + count + "\npoll-gap " + value)
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            for sample in invalid:
                with self.subTest(sample=sample), self.assertRaisesRegex(ValueError, "Invalid Verbuzo"):
                    marker.write_text(PREFIX + sample)
                    ci.read_welcome(marker, ATTEMPT)

    def test_page_response_is_optional_and_printed_only_after_process_verification(self):
        history = "\nload-request 1\nappeared 10\nearly-document 75"
        with tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            for native, start, end, response, clock in [
                    (8000, 1, None, 1, 0), (8001, 11, 22, 33, 15),
                    (7999, None, 4, 8, 1), (7998, 60000, 60000, 60000, 60000)]:
                with self.subTest(native=native):
                    printer.reset_mock()
                    suffix = ""
                    expected = []
                    for event, value in (("start", start), ("end", end), ("clock", response)):
                        if value is not None:
                            suffix += f"\nweb-response-{event} {value}"
                            expected.append(f"Welcome page response {event} {value} ms on relaunch")
                    expected.append(f"Welcome page clock {clock} ms at early-document on relaunch")
                    marker.write_text(PREFIX + f"ready {native}" + history + suffix + f"\nweb-clock {clock}")
                    with patch.object(ci, "process_command", return_value="/App"):
                        result = ci.welcome_result(marker, ATTEMPT, "101", "relaunch", expected_command="/App")
                    self.assertEqual(result, None if native <= 8000 else "Welcome exceeded eight seconds on relaunch")
                    messages = [c.args[0] for c in printer.call_args_list]
                    self.assertEqual([msg for msg in messages if msg.startswith("Welcome page ")], expected)
                    self.assertFalse(any("web-response" in msg for msg in messages))
            printer.reset_mock()
            with patch.object(ci, "process_command", return_value="other"):
                result = ci.welcome_result(marker, ATTEMPT, "101", "launch", expected_command="/App")
            self.assertIn("same process", result)
            printer.assert_not_called()

    def test_page_response_rejects_invalid_or_misplaced_values_without_printing(self):
        ready = "ready 101\nload-request 1\nappeared 10\nearly-document 75"
        start, end = "\nweb-response-start 2", "\nweb-response-end 4"
        response, clock = "\nweb-response-clock 6", "\nweb-clock 5"
        suffix = response + clock
        invalid = [
            ready + start, ready + start + end, ready + start + response, ready + suffix,
            ready + end + clock, ready + start + clock, ready + start + end + clock,
            ready + end + start + suffix, ready + start + start + suffix,
            ready + start + end + end + suffix, ready + end + response + suffix,
            ready + response + end + clock, ready + start + clock + response,
            ready + start + "\nloading 80" + suffix, ready + start + response + "\nweb-clock 7",
            ready + start + "\nweb-response-end 1" + suffix,
            ready + "\nweb-response-start 7" + suffix, ready + "\nweb-response-end 7" + suffix,
            ready + start + end + response + "\nweb-clock 60001",
            ready.replace("ready", "loading") + start + end + suffix,
            ready.replace("early-document", "document-start") + start + end + suffix,
        ]
        for value in ("", "0", "02", " 2", "+2", "-1", "2 ", "2.0", "2e0", "60001", "٢", "2 private"):
            invalid.append(ready + "\nweb-response-start " + value + suffix)
            invalid.append(ready + "\nweb-response-end " + value + suffix)
            invalid.append(ready + start + "\nweb-response-clock " + value + "\nweb-clock 1")
        with tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            for report in invalid:
                with self.subTest(report=report):
                    marker.write_bytes((PREFIX + report).encode("utf-8"))
                    self.assertEqual(ci.welcome_result(marker, ATTEMPT, "101", "launch"),
                                     "Invalid Verbuzo Welcome report on launch")
            printer.assert_not_called()

    def test_page_clock_requires_a_final_local_measurement_and_strict_integer(self):
        history = "ready 101\nload-request 1\nappeared 10\nearly-document 75"
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            for sample in [
                    "ready 100\nappeared 40\nweb-clock 1", "web-clock 1\nappeared 0",
                    history.replace("ready", "loading") + "\nweb-clock 5",
                    history + "\nweb-clock 1\nweb-clock 1", history + "\nweb-clock 1\nloading 88",
                    *[history + "\nweb-clock " + v for v in
                      ("", "-1", " 1", "+2", "01", "60001", "1 ", "1\n", "2.5", "1e3", "URL")]]:
                with self.subTest(sample=sample):
                    marker.write_text(PREFIX + sample)
                    with self.assertRaisesRegex(ValueError, "^Invalid Verbuzo Welcome report$"):
                        ci.read_welcome(marker, ATTEMPT)

    def test_web_timings_can_precede_appearance_but_never_satisfy_welcome(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ci.time, "sleep"), patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            early = "\nload-request 5\nasset-request 12\ndocument-start 15"
            marker.write_text(PREFIX + "appeared 20" + early)
            self.assertEqual(ci.read_welcome(marker, ATTEMPT), ("101", "appeared", 20))
            history = early + "\nappeared 20\nloading 100\ndocument-end 1200\nload-finished 1900"
            marker.write_text(PREFIX + "loading 2000" + history)
            self.assertIn("last stage loading", ci.welcome_result(marker, ATTEMPT, "101", "launch"))
            for elapsed in (8000, 8001):
                printer.reset_mock()
                marker.write_text(PREFIX + f"ready {elapsed}" + history)
                result = ci.welcome_result(marker, ATTEMPT, "101", "launch")
                self.assertEqual(bool(result), elapsed > 8000)
                for row in history.strip().splitlines():
                    stage, ms = row.split()
                    printer.assert_any_call(f"Welcome waiting on launch at {stage} ({ms} ms)", flush=True)

    def test_optional_navigation_policy_cannot_supply_readiness_or_launch_identity(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ci.time, "sleep"), patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            early = "\nload-request 5\nnavigation-policy 8\nasset-request 12"
            marker.write_text(PREFIX + "appeared 20" + early)
            self.assertIn("last stage appeared", ci.welcome_result(marker, ATTEMPT, "101", "launch"))
            printer.assert_any_call("Welcome waiting on launch at navigation-policy (8 ms)", flush=True)
            ready = "ready 8000" + early + "\nappeared 20"
            marker.write_text(f"{ATTEMPT} 102 " + ready)
            self.assertIn("No matching", ci.welcome_result(marker, ATTEMPT, "101", "launch"))
            for report in (ready, "ready 8000\nload-request 5\nappeared 7\nnavigation-policy 8",
                           "ready 8000\nload-request 5\nasset-request 12\nappeared 20"):
                marker.write_text(PREFIX + report)
                self.assertIsNone(ci.welcome_result(marker, ATTEMPT, "101", "launch"))
            marker.write_text(PREFIX + ready.replace("8000", "8001"))
            self.assertIn("eight seconds", ci.welcome_result(marker, ATTEMPT, "101", "launch"))

    def test_router_entry_and_early_document_are_independent_observations(self):
        with tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            # Callback delivery can interleave with queued observations. Older
            # builds and interrupted launches may omit either or both additions.
            for history in ("asset-request 12\ndocument-start 15\nappeared 20",
                            "asset-route 8\nappeared 20", "early-document 10\nappeared 20",
                            "asset-route 8\nasset-request 12\nearly-document 14\ndocument-start 15\nappeared 20",
                            "appeared 6\nasset-route 8\nearly-document 9\nasset-request 10\ndocument-start 10"):
                with self.subTest(history=history):
                    printer.reset_mock()
                    marker.write_text(PREFIX + "ready 8000\nload-request 5\n" + history)
                    self.assertIsNone(ci.welcome_result(marker, ATTEMPT, "101", "launch"))
                    for row in history.splitlines():
                        stage, ms = row.split()
                        printer.assert_any_call(f"Welcome waiting on launch at {stage} ({ms} ms)", flush=True)

    def test_web_timings_are_bounded_history_only_and_cannot_replace_appearance(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            marker.write_text(PREFIX + "appeared 15\nload-request 5\nappeared 10")
            self.assertRaises(ValueError, ci.read_welcome, marker, ATTEMPT)
            for stage in ("load-request", "navigation-policy", "asset-route", "asset-request",
                          "early-document", "document-start", "document-end", "load-finished"):
                marker.write_text(PREFIX + f"{stage} 15\nappeared 10")
                self.assertRaises(ValueError, ci.read_welcome, marker, ATTEMPT)
            for stage in ("asset-route", "early-document"):
                for bad in (f"appeared 1\n{stage} 2", f"load-request 1\n{stage} 2",
                            f"load-request 1\n{stage} 2\nappeared 3\n{stage} 4"):
                    with self.subTest(invalid=bad):
                        marker.write_text(PREFIX + "ready 100\n" + bad)
                        self.assertRaises(ValueError, ci.read_welcome, marker, ATTEMPT)
            for invalid in ("load-request 1", "load-request 1\nloading 2\nappeared 3",
                            "appeared 1\nnavigation-policy 2", "load-request 1\nnavigation-policy 2",
                            "load-request 1\nnavigation-policy 2\nappeared 3\nnavigation-policy 4",
                            "load-request 1\nnavigation-policy 3\nappeared 2",
                            "appeared 1\nasset-request 2", "load-request 1\nblocked 2\nappeared 3",
                            "appeared 1\nload-request 2", "appeared 1\ndocument-start 2",
                            "load-request 1\nload-finished 2\nappeared 3",
                            "load-request 1\nappeared 2\ndocument-start 3\ndocument-start 4",
                            "load-request 1\nappeared 2\ndocument-content 3",
                            "load-request 1\ndocument-end 2\nappeared 1"):
                with self.subTest(invalid=invalid):
                    marker.write_text(PREFIX + "ready 100\n" + invalid)
                    self.assertRaises(ValueError, ci.read_welcome, marker, ATTEMPT)

    def test_only_first_observation_of_each_stage_is_reported_for_the_matching_process(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            history = "\nappeared 10\nloading 20\ncourse 30"
            marker.write_text(f"{ATTEMPT} 100 ready 12\nappeared 5\nwindow 8")
            samples = iter([PREFIX + "loading 20\nappeared 10",
                            PREFIX + "loading 40" + history,
                            PREFIX + "ready 50" + history])
            with patch.object(ci.time, "sleep", side_effect=lambda _: marker.write_text(next(samples))), \
                 patch("builtins.print") as printer:
                self.assertIsNone(ci.welcome_result(marker, ATTEMPT, "101", "launch"))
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
                    marker.write_bytes(PREFIX.encode() + b"ready 10" + suffix)
                    self.assertRaises(ValueError, ci.read_welcome, marker, ATTEMPT)
            marker.write_text("previous 101 ready 10\nappeared 1\nloading 7")
            self.assertIsNone(ci.read_welcome(marker, ATTEMPT))

    def test_unknown_or_missing_identity_cannot_match_a_receipt(self):
        for attempt, pid in (("attempt", "101"), (ATTEMPT, "2147483648"), (ATTEMPT, "01"), (ATTEMPT, None)):
            with self.subTest(attempt=attempt, pid=pid), tempfile.TemporaryDirectory() as tmp:
                marker = Path(tmp) / "receipt"
                marker.write_text(f"{attempt} {pid or '101'} ready 5\nappeared 0")
                with patch.object(ci.time, "sleep") as wait, patch("builtins.print") as printer:
                    self.assertIsNotNone(ci.welcome_result(marker, attempt, pid, "launch"))
                printer.assert_not_called()
                wait.assert_not_called()

    def test_reject_noncanonical_timestamps_and_legacy_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            for text in ("ready 8", "loading 5", "ready 008\nappeared 0", "ready 8\nappeared 00"):
                with self.subTest(text=text):
                    marker.write_text(PREFIX + text)
                    self.assertRaises(ValueError, ci.read_welcome, marker, ATTEMPT)

    def test_missing_reordered_or_backdated_observations_cannot_become_ready(self):
        first = "loading 50\nappeared 1\nloading 10\ncourse 10"
        for later in ("ready 49\nappeared 1\nloading 10\ncourse 10",
                      "ready 55\nappeared 1\nloading 10",
                      "ready 55\nappeared 1\ncourse 10\nloading 10",
                      "ready 55\nappeared 1\nloading 9\ncourse 10",
                      "ready 55\nappeared 1\nloading 10\ncourse 10\nhandoff 49",
                      "ready 55\nappeared 1\nloading 10\ncourse 10\nprivate 52"):
            with self.subTest(later=later), tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
                marker = Path(tmp) / "receipt"
                marker.write_text(PREFIX + first)
                samples = iter([later, "ready 55\nappeared 1\nloading 10\ncourse 10"])
                with patch.object(ci.time, "sleep", side_effect=lambda _: marker.write_text(PREFIX + next(samples))) as wait:
                    self.assertEqual(ci.welcome_result(marker, ATTEMPT, "101", "launch"),
                                     "Invalid Verbuzo Welcome report on launch")
                wait.assert_called_once_with(1)
                self.assertEqual([call.args[0] for call in printer.call_args_list], [
                    "Welcome waiting on launch at appeared (1 ms)",
                    "Welcome waiting on launch at loading (10 ms)",
                    "Welcome waiting on launch at course (10 ms)",
                ])

    def test_blocked_can_clear_but_cannot_satisfy_ready(self):
        with tempfile.TemporaryDirectory() as tmp, patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            marker.write_text(PREFIX + "blocked 622\nappeared 0")
            with patch.object(ci.time, "sleep") as wait:
                failure = ci.welcome_result(marker, ATTEMPT, "101", "launch")
                self.assertIn("last stage blocked", failure)
                self.assertEqual(wait.call_count, 45)
            ready = PREFIX + "ready 622\nappeared 0\nblocked 622"
            with patch.object(ci.time, "sleep", side_effect=lambda _: marker.write_text(ready)) as wait:
                self.assertIsNone(ci.welcome_result(marker, ATTEMPT, "101", "launch"))
                wait.assert_called_once_with(1)
            printer.assert_any_call("Welcome ready 622 ms after controller creation on launch", flush=True)

    def test_noninteractive_screen_reports_the_stage_and_stops_waiting(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "receipt"
            for stage in ("hidden", "intro", "continue", "boot-error", "heading", "language",
                          "storage", "erase", "course", "render", "handoff"):
                with self.subTest(stage=stage), patch.object(ci.time, "sleep") as wait, \
                     patch("builtins.print") as printer:
                    marker.write_text(PREFIX + f"{stage} 622\nappeared 1")
                    self.assertEqual(ci.read_welcome(marker, ATTEMPT), ("101", stage, 622))
                    failure = ci.welcome_result(marker, ATTEMPT, "101", "launch")
                    self.assertIn("last stage " + stage, failure)
                    printer.assert_any_call(f"Welcome waiting on launch at {stage} (622 ms)", flush=True)
                    self.assertEqual(wait.call_count, 45)

    def test_unknown_progress_cannot_reach_diagnostics(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ci.time, "sleep") as wait, patch("builtins.print") as printer:
            marker = Path(tmp) / "receipt"
            marker.write_text(PREFIX + "course/unknown 622")
            self.assertEqual(ci.welcome_result(marker, ATTEMPT, "101", "launch"),
                             "Invalid Verbuzo Welcome report on launch")
            printer.assert_not_called()
            wait.assert_not_called()

    def test_only_a_complete_regular_marker_can_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "receipt"
            self.assertRaises(ValueError, ci.read_welcome, Path(tmp), ATTEMPT)
            os.mkfifo(path)
            self.assertRaises(ValueError, ci.read_welcome, path, ATTEMPT)
            path.unlink()
            path.write_text(PREFIX + "ready 5\nappeared 3\nloading 4")
            with patch.object(ci.os, "read", return_value=PREFIX.encode() + b"ready 5\nappeared 3"):
                self.assertRaises(ValueError, ci.read_welcome, path, ATTEMPT)

    def test_prior_receipt_and_links_do_not_confirm_a_new_launch(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "receipt"
            path.write_text(PREFIX + "ready 42\nappeared 1")
            self.assertIsNone(ci.read_welcome(path, DEVICE))
            self.assertEqual(ci.read_welcome(path, ATTEMPT), ("101", "ready", 42))
            alias = Path(tmp) / "alias"
            alias.symlink_to(path)
            self.assertRaises(ValueError, ci.read_welcome, alias, ATTEMPT)
            path.write_text(PREFIX + "arbitrary 42")
            self.assertRaises(ValueError, ci.read_welcome, path, ATTEMPT)

    def test_timeout_cleans_up_and_does_not_attempt_a_relaunch(self):
        with self.assertRaises(subprocess.TimeoutExpired):
            self.run_mock(iter(["timeout"]))
        self.sim.assert_called_with("delete", DEVICE, timeout=45)

    def test_launch_timeout_cannot_attribute_a_ready_marker_without_a_confirmed_pid(self):
        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "Library/Caches/verbuzo-welcome-check.txt"
            marker.parent.mkdir(parents=True)

            def simulate(action, *args, **kwargs):
                if action == "get_app_container":
                    return tmp
                self.assertEqual(action, "launch")
                marker.write_text(f"{kwargs['attempt']} 101 ready 8001\nappeared 1")
                raise subprocess.TimeoutExpired("launch", kwargs["timeout"])

            with patch.object(ci, "sim", side_effect=simulate), patch("builtins.print") as printer, \
                 self.assertRaises(subprocess.TimeoutExpired):
                ci.check_launches(DEVICE, ci.BUNDLE, "App")
            printer.assert_called_once_with("launch command timed out with an unverified app marker", flush=True)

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

    def test_cleanup_failure_preserves_launch_diagnostic_and_leaves_unknown_device_untouched(self):
        for invalid in ({}, None, {"runtime": [{"udid": "booted"}]}):
            def changed(devices, actions):
                return invalid if actions.count("launch") == 2 else devices

            with self.subTest(invalid=invalid):
                with self.assertRaisesRegex(RuntimeError, "^1 of 2 Welcome checks failed$"):
                    self.run_mock(iter(["101", "102"]), receipt="ready 8001\nappeared 1",
                                  relaunch_receipt="ready 300\nappeared 1", inventory=changed)
                self.printer.assert_any_call("::error::Welcome exceeded eight seconds on launch", flush=True)
                self.printer.assert_any_call("::warning::Temporary simulator cleanup could not be confirmed", flush=True)
                self.assertFalse(any(c.args[0] in ("shutdown", "delete") for c in self.sim.call_args_list))

    def test_actions_iphone_launch_requires_the_same_identity_as_release(self):
        inventory = json.dumps({"devices": {IOS: [dict(PHONE, name="Verbuzo-CI-123-1")]}})
        with patch.dict(os.environ, PHONE_ENV, clear=True), patch("sys.argv",
                ["check_simulators.py", "iphone", "App.app"]), patch.object(ci, "product",
                return_value=(None, ci.BUNDLE, "App", None)), patch.object(ci, "sim", return_value=inventory) as sim:
            with self.assertRaises(ValueError):
                ci.main()
        sim.assert_called_once_with("list", "devices", "--json", timeout=60)

    def test_ci_release_requires_a_single_matching_iphone_from_this_attempt(self):
        for change in ({"DEVICE": "booted"}, {"DEVICE": "all"}, {"GITHUB_ACTIONS": "false"},
                       {"GITHUB_RUN_ID": ""}, {"GITHUB_RUN_ATTEMPT": ""}, {"RUNTIME": ""}):
            with self.subTest(change=change), patch.dict(os.environ, {**PHONE_ENV, **change}, clear=True), \
                    patch.object(ci, "sim") as sim, self.assertRaises(ValueError):
                ci.release_iphone()
            sim.assert_not_called()
        for inventory in ({IOS: []}, {"other": [PHONE]}, {IOS: [PHONE, PHONE]},
                          {IOS: [PHONE], "other": [dict(PHONE, udid=DEVICE.lower())]},
                          {IOS: [dict(PHONE, udid=ATTEMPT)]}, {IOS: [dict(PHONE, name="Verbuzo-CI-123-1")]},
                          {IOS: [dict(PHONE, deviceTypeIdentifier=MINI)]}):
            with self.subTest(inventory=inventory), patch.dict(os.environ, PHONE_ENV, clear=True), \
                    patch.object(ci, "sim", return_value=json.dumps({"devices": inventory})) as sim, self.assertRaises(ValueError):
                ci.release_iphone()
            sim.assert_called_once_with("list", "devices", "--json", timeout=60)

    def test_ci_release_deletes_the_created_iphone_even_when_shutdown_times_out(self):
        for state in ("Booted", "Booting", "Shutdown"):
            inventory = json.dumps({"devices": {IOS: [dict(PHONE, state=state), dict(PHONE, udid=ATTEMPT)]}})
            results = [inventory]
            if state != "Shutdown":
                results.extend([subprocess.TimeoutExpired("shutdown", 30) if state == "Booting" else "", inventory])
            results.append("")
            with self.subTest(state=state), patch.dict(os.environ, PHONE_ENV, clear=True), \
                    patch("sys.argv", ["check_simulators.py", "release-iphone"]), \
                    patch.object(ci, "sim", side_effect=results) as sim:
                if state == "Booting":
                    with self.assertRaises(subprocess.TimeoutExpired):
                        ci.main()
                else:
                    ci.main()
                expected = [call("list", "devices", "--json", timeout=60)]
                if state != "Shutdown":
                    expected.append(call("shutdown", DEVICE, timeout=30))
                    expected.append(call("list", "devices", "--json", timeout=30))
                self.assertEqual(sim.call_args_list, expected + [call("delete", DEVICE, timeout=45)])


if __name__ == "__main__":
    unittest.main()
