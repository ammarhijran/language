"""Check two launches of Verbuzo on a fresh iPad or standalone watch simulator."""
import argparse
import json
import plistlib
import re
import subprocess
import time
import uuid
from dataclasses import dataclass
from pathlib import Path

BUNDLE = "com.ammarmahdi.lisan"
TYPE = "com.apple.CoreSimulator.SimDeviceType."


def version(text):
    if not re.fullmatch(r"\d+(?:\.\d+){0,2}", text):
        raise ValueError("Unexpected OS version")
    return tuple(map(int, text.split("."))) + (0,) * (2 - text.count("."))


def choose(runtimes, device_types, watch, minimum):
    """Use only compatible installed devices. Prefer mini or a small watch."""
    platform = "watchOS" if watch else "iOS"
    choices = []
    for runtime in runtimes:
        prefix = "com.apple.CoreSimulator.SimRuntime." + platform + "-"
        if not runtime.get("isAvailable") or not runtime["identifier"].startswith(prefix):
            continue
        os = version(runtime["version"])
        if os < minimum:
            continue
        for device in runtime.get("supportedDeviceTypes") or device_types:
            identifier = device["identifier"]
            if not identifier.startswith(TYPE):
                continue
            name = identifier[len(TYPE):]
            if watch:
                match = re.fullmatch(r"Apple-Watch-.*?([0-9]{2})mm(?:-.*)?", name)
                if not match:
                    continue
                priority = -int(match[1])
            else:
                if not re.fullmatch(r"iPad-(mini-.+|[0-9]+(?:st|nd|rd|th)-generation|A[0-9]+)", name):
                    continue
                priority = int(name.startswith("iPad-mini-"))
            if version(device.get("minRuntimeVersionString", "0")) <= os <= version(device.get("maxRuntimeVersionString", "99999")):
                choices.append((os, priority, identifier, runtime["identifier"]))
    return max(choices)[2:] if choices else None


def sim(*args, timeout=25):
    return subprocess.run(["xcrun", "simctl", *args], check=True, timeout=timeout,
                          stdout=subprocess.PIPE, text=True).stdout.strip()


def check_scene(path, info):
    # UIKit must not install a generic Capacitor controller before SceneDelegate
    # creates Verbuzo's window. The splash plugin still uses LaunchScreen.
    manifest = info.get("UIApplicationSceneManifest")
    expected = {
        "UIApplicationSupportsMultipleScenes": False,
        "UISceneConfigurations": {"UIWindowSceneSessionRoleApplication": [
            {"UISceneConfigurationName": "Default Configuration", "UISceneDelegateClassName": "App.SceneDelegate"}
        ]},
    }
    if manifest != expected or any(key.startswith(("UIMainStoryboardFile", "UIApplicationSceneManifest~",
                                                   "UIApplicationSceneManifest-")) for key in info):
        raise ValueError("Expected a single programmatic Verbuzo scene")
    if (info.get("UILaunchStoryboardName") != "LaunchScreen" or
            not (path / "Base.lproj/LaunchScreen.storyboardc").is_dir() or
            (path / "Main.storyboardc").exists() or any(path.glob("*.lproj/Main.storyboardc"))):
        raise ValueError("Expected the launch storyboard without a second application storyboard")


def product(app, watch):
    path = app / "Watch/VerbuzoWatch.app" if watch else app
    info = plistlib.loads((path / "Info.plist").read_bytes())
    bundle = BUNDLE + ".watchkitapp" if watch else BUNDLE
    exe = "VerbuzoWatch" if watch else "App"
    if info.get("CFBundleIdentifier") != bundle or info.get("CFBundleExecutable") != exe:
        raise ValueError("Unexpected simulator app identity")
    if sorted(info.get("UIDeviceFamily", [])) != ([4] if watch else [1, 2]):
        raise ValueError("Expected a universal iPhone and iPad app and watch family 4")
    if not watch:
        check_scene(path, info)
    if watch and (info.get("WKCompanionAppBundleIdentifier") != BUNDLE
                  or info.get("WKRunsIndependentlyOfCompanionApp") is not True):
        raise ValueError("Expected an independently runnable Verbuzo watch app")
    return path, bundle, exe, version(info["MinimumOSVersion"])


def valid_pid(pid):
    return (isinstance(pid, str) and re.fullmatch(r"[1-9][0-9]{0,9}", pid) is not None
            and int(pid) <= 2**31 - 1)


def process_command(pid):
    return subprocess.check_output(["/bin/ps", "-ww", "-p", pid, "-o", "comm="],
                                   text=True, timeout=10).strip()


def verify_after_transition(verify, phase):
    """Only the read-only simulator inventory can be retried, never an action."""
    try:
        verify()
    except subprocess.TimeoutExpired:
        print(f"::warning::{phase} inventory timed out. Checking simulator identity once more.", flush=True)
        verify()


def check_launches(device, bundle, exe, verify):
    verify()
    previous = None
    for phase in ("launch", "relaunch"):
        if previous:
            verify_after_transition(verify, "Pre-relaunch")
        options = ["--terminate-running-process"] if previous else []
        started = time.monotonic()
        output = sim("launch", *options, device, bundle, timeout=180)
        elapsed = time.monotonic() - started
        warning = "::warning::" if elapsed > 8 else ""
        print(f"{warning}{exe} {phase} command took {elapsed:.1f}s", flush=True)
        match = re.fullmatch(re.escape(bundle) + r": ([0-9]{1,10})", output)
        if not match or not valid_pid(match[1]) or match[1] == previous:
            raise RuntimeError(f"Expected a fresh process for {phase}")
        previous = match[1]
        time.sleep(8)
        command = process_command(previous)
        if Path(command).name != exe:
            raise RuntimeError(f"Wrong executable after {phase}")
        print(f"{exe} still running eight seconds after {phase}", flush=True)


def simulator_devices(timeout=60):
    output = sim("list", "devices", "--json", timeout=timeout)
    try:
        inventory = json.loads(output)["devices"]
        return [(runtime, item, str(uuid.UUID(item["udid"])).upper())
                for runtime, group in inventory.items() for item in group]
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise ValueError("Invalid simulator inventory") from error


@dataclass(frozen=True)
class TemporarySimulator:
    device: str
    name: str
    kind: str
    runtime: str

    def verify(self, timeout=60):
        # simctl addresses a UUID without a runtime qualifier. Even a second
        # match on an unrelated runtime makes that target ambiguous.
        matches = [(runtime, item) for runtime, item, udid in simulator_devices(timeout)
                   if udid == self.device.upper()]
        if len(matches) != 1 or matches[0][0] != self.runtime:
            raise ValueError("Expected a unique temporary simulator on the selected runtime")
        item = matches[0][1]
        if item.get("name") != self.name or item.get("deviceTypeIdentifier") != self.kind:
            raise ValueError("Could not verify ownership of the temporary simulator")
        return item

    def release(self):
        if self.verify().get("state") == "Shutdown":
            sim("delete", self.device, timeout=45)
            return
        try:
            sim("shutdown", self.device, timeout=30)
        finally:
            # Shutdown can time out. Recheck before removal even on failure.
            self.verify(timeout=30)
            sim("delete", self.device, timeout=45)


def exercise(target, path, bundle, exe):
    kind, runtime = target
    print(f"Testing {kind} on {runtime}", flush=True)
    existing = {udid for _, _, udid in simulator_devices()}
    name = "Verbuzo-" + str(uuid.uuid4())
    device = str(uuid.UUID(sim("create", name, kind, runtime))).upper()
    if device in existing:
        raise ValueError("Refusing to use a pre-existing simulator")
    temporary = TemporarySimulator(device, name, kind, runtime)
    temporary.verify()
    completed = False
    try:
        sim("bootstatus", device, "-b", timeout=600)
        verify_after_transition(temporary.verify, "Post-boot")
        print("Simulator ready for install", flush=True)
        sim("install", device, str(path), timeout=120)
        print("Installed simulator product", flush=True)
        check_launches(device, bundle, exe, verify=temporary.verify)
        completed = True
    finally:
        try:
            temporary.release()
        except (OSError, subprocess.SubprocessError, ValueError):
            if completed:
                raise
            # Keep the original boot, install or launch diagnostic visible.
            print("::warning::Temporary simulator cleanup could not be confirmed", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("check", choices=["ipad", "watch", "probe-watch"])
    parser.add_argument("app", type=Path, help="Parent App.app from the unsigned simulator build")
    args = parser.parse_args()
    watch = args.check != "ipad"
    path, bundle, exe, minimum = product(args.app, watch)
    target = choose(json.loads(sim("list", "runtimes", "--json"))["runtimes"],
                    json.loads(sim("list", "devicetypes", "--json"))["devicetypes"], watch, minimum)
    if args.check == "probe-watch":
        print("available" if target else "unavailable")
        return
    if not target:
        raise SystemExit(f"No compatible {args.check} simulator installed. Launch unverified.")
    exercise(target, path, bundle, exe)


if __name__ == "__main__":
    main()
