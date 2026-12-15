"""Check an installed simulator iPhone or create a fresh iPad or watch for two launches."""
import argparse
import json
import os
import plistlib
import re
import subprocess
import time
import uuid
from pathlib import Path

BUNDLE = "com.ammarmahdi.lisan"
TYPE = "com.apple.CoreSimulator.SimDeviceType."


def default_app():
    """Follow ios-beta.sh locally and the iOS workflow on GitHub Actions."""
    override = os.getenv("PHONE_SIMULATOR_DERIVED_DATA")
    if override:
        derived = Path(override)
        if not derived.is_absolute() or derived.resolve() == Path("/"):
            raise SystemExit("Use an absolute non-root directory for simulator DerivedData.")
    elif os.getenv("GITHUB_ACTIONS") == "true":
        derived = Path("build")
    else:
        derived = Path.home() / "Library/Developer/iOSBetas" / BUNDLE / "Simulator"
    return derived / "Build/Products/Debug-iphonesimulator/App.app"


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


def sim(*args, timeout=25, attempt=None):
    env = None if attempt is None else {**os.environ, "SIMCTL_CHILD_VERBUZO_WELCOME_CHECK": attempt}
    return subprocess.run(["xcrun", "simctl", *args], check=True, timeout=timeout,
                          stdout=subprocess.PIPE, text=True, env=env).stdout.strip()


def product(app, watch):
    path = app / "Watch/VerbuzoWatch.app" if watch else app
    info = plistlib.loads((path / "Info.plist").read_bytes())
    bundle = BUNDLE + ".watchkitapp" if watch else BUNDLE
    exe = "VerbuzoWatch" if watch else "App"
    if info.get("CFBundleIdentifier") != bundle or info.get("CFBundleExecutable") != exe:
        raise ValueError("Unexpected simulator app identity")
    if sorted(info.get("UIDeviceFamily", [])) != ([4] if watch else [1, 2]):
        raise ValueError("Expected a universal iPhone and iPad app and watch family 4")
    if watch and (info.get("WKCompanionAppBundleIdentifier") != BUNDLE
                  or info.get("WKRunsIndependentlyOfCompanionApp") is not True):
        raise ValueError("Expected an independently runnable Verbuzo watch app")
    return path, bundle, exe, version(info["MinimumOSVersion"])


def read_welcome(path, attempt):
    # The simulator cache can survive relaunch. Only this attempt may pass.
    if not path.is_file() or path.is_symlink() or path.stat().st_size > 128:
        return None
    match = re.fullmatch(re.escape(attempt) + r" ([1-9][0-9]*) "
                         r"(appeared|window|navigation|loading|evaluation|hidden|boot-error|"
                         r"intro|storage|erase|course|render|handoff|"
                         r"route|heading|language|continue|ready) ([0-9]+)",
                         path.read_text(encoding="utf-8"))
    return (match[1], match[2], int(match[3])) if match else None


def welcome_result(marker, attempt, pid, phase):
    # The host can return from launch before UIKit creates a controller. Give the
    # simulator time to report, but enforce eight seconds on the app's own clock.
    last = None
    for tick in range(46):
        if tick:
            time.sleep(1)
        sample = read_welcome(marker, attempt)
        if not sample or sample[0] != pid:
            continue
        _, stage, ms = sample
        if stage == "ready":
            print(f"Welcome ready {ms} ms after controller creation on {phase}", flush=True)
            if ms > 8000:
                return f"Welcome exceeded eight seconds on {phase}"
            return None
        if last != stage:
            print(f"Welcome waiting on {phase} at {stage} ({ms} ms)", flush=True)
            last = stage
    if last is None:
        return f"No matching simulator view appeared on {phase}"
    return f"Welcome controls did not become ready on {phase} (last stage {last})"


def check_launches(device, bundle, exe):
    marker = None
    if bundle == BUNDLE:
        container = Path(sim("get_app_container", device, bundle, "data"))
        if not container.is_absolute() or container == Path("/"):
            raise ValueError("Expected a simulator data container")
        marker = container / "Library/Caches/verbuzo-welcome-check.txt"
    previous = None
    failures = []
    for phase in ("launch", "relaunch"):
        attempt = str(uuid.uuid4()).upper() if marker else None
        options = ["--terminate-running-process"] if previous else []
        started = time.monotonic()
        try:
            output = sim("launch", *options, device, bundle, timeout=240 if marker else 120, attempt=attempt)
        except subprocess.TimeoutExpired:
            if marker:
                sample = read_welcome(marker, attempt)
                state = "no matching app marker"
                if sample:
                    state = f"Welcome stage {sample[1]} at {sample[2]} ms"
                print(f"{phase} command timed out with {state}", flush=True)
            raise
        elapsed = time.monotonic() - started
        warning = "::warning::" if elapsed > 8 else ""
        print(f"{warning}{exe} {phase} command took {elapsed:.1f}s", flush=True)
        match = re.fullmatch(re.escape(bundle) + r": ([1-9][0-9]*)", output)
        if not match or match[1] == previous:
            raise RuntimeError(f"Expected a fresh process for {phase}")
        previous = match[1]
        time.sleep(8)
        command = subprocess.check_output(["/bin/ps", "-ww", "-p", previous, "-o", "comm="],
                                          text=True, timeout=10)
        if Path(command.strip()).name != exe:
            raise RuntimeError(f"Wrong executable after {phase}")
        print(f"{exe} still running eight seconds after {phase}", flush=True)
        if marker:
            failure = welcome_result(marker, attempt, previous, phase)
            if failure:
                failures.append(failure)
                print(f"::error::{failure}", flush=True)
    if failures:
        raise RuntimeError(" / ".join(failures))


def exercise(target, path, bundle, exe):
    kind, runtime = target
    print(f"Testing {kind} on {runtime}", flush=True)
    device = str(uuid.UUID(sim("create", "Verbuzo-" + str(uuid.uuid4()), kind, runtime))).upper()
    booted = False
    try:
        sim("bootstatus", device, "-b", timeout=600)
        booted = True
        print("Simulator ready for install", flush=True)
        sim("install", device, str(path), timeout=120)
        print("Installed simulator product", flush=True)
        check_launches(device, bundle, exe)
    finally:
        try:
            if booted:
                sim("shutdown", device, timeout=30)
        finally:
            sim("delete", device, timeout=45)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("check", choices=["iphone", "ipad", "watch", "probe-watch"])
    parser.add_argument("app", type=Path, nargs="?",
                        help="Parent App.app from the simulator build (defaults to the local beta or Actions product)")
    args = parser.parse_args()
    if args.check == "iphone":
        if not args.app or not os.getenv("DEVICE"):
            raise SystemExit("Expected the temporary iPhone UUID and the installed app path.")
        _, bundle, exe, _ = product(args.app, False)
        check_launches(str(uuid.UUID(os.environ["DEVICE"])).upper(), bundle, exe)
        return
    watch = args.check != "ipad"
    path, bundle, exe, minimum = product(args.app or default_app(), watch)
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
