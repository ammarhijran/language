"""Check an installed simulator iPhone or create a fresh iPad or watch for two launches."""
import argparse
import json
import os
import plistlib
import re
import stat
import subprocess
import time
import uuid
from dataclasses import dataclass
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


MAX_WELCOME_BYTES = 1024
WELCOME_STAGES = {
    "appeared", "window", "navigation", "loading", "evaluation", "hidden", "boot-error",
    "intro", "storage", "erase", "course", "render", "handoff",
    "route", "heading", "language", "continue", "blocked",
}
WEB_TIMINGS = {
    "load-request", "navigation-policy", "asset-route", "asset-request",
    "early-document", "document-start", "document-end", "load-finished",
}
HISTORY = WELCOME_STAGES | WEB_TIMINGS
AFTER_APPEARANCE = (WELCOME_STAGES - {"appeared"}) | {"load-finished"}
INVALID_REPORT = "Invalid Verbuzo Welcome report"


def valid_pid(pid):
    return (isinstance(pid, str) and re.fullmatch(r"[1-9][0-9]{0,9}", pid) is not None
            and int(pid) <= 2**31 - 1)


def observation(row):
    match = re.fullmatch(r"([a-z-]+) (0|[1-9][0-9]{0,13})", row)
    if not match:
        raise ValueError(INVALID_REPORT)
    return match[1], int(match[2])


def _poll_timings(rows, stage):
    """Optional controller observations, separate from WebKit's page clock."""
    if not rows or not rows[-1].startswith("poll-gap "):
        return None
    gap = re.fullmatch(r"poll-gap (0|[1-9][0-9]{0,4})", rows.pop())
    count = rows and re.fullmatch(r"poll-count (0|[1-9][0-9]{0,2})", rows.pop())
    if not gap or not count or stage != "ready":
        raise ValueError(INVALID_REPORT)
    return int(count[1]), int(gap[1])


def _check_poll_window(polls, first):
    if polls is None:
        return
    count, gap = polls
    # Timestamps can tie. The order in the history still has to match the callbacks.
    order = ("appeared", "asset-request", "early-document")
    if tuple(name for name in first if name in order) != order:
        raise ValueError(INVALID_REPORT)
    span = first["early-document"] - first["asset-request"]
    # N polls split the wait into N + 1 gaps, including both edges.
    if count > 300 or span > 60_000 or not gap <= span <= gap * (count + 1):
        raise ValueError(INVALID_REPORT)


def _page_timings(rows, stage):
    """Consume only the ordered, optional renderer footer. Its clock has a separate origin."""
    def take(name):
        if not rows or not rows[-1].startswith(name + " "):
            return None
        value = rows.pop()[len(name) + 1:]
        if not re.fullmatch(r"0|[1-9][0-9]{0,4}", value):
            raise ValueError(INVALID_REPORT)
        return int(value)

    clock = take("web-clock")
    response_clock = take("web-response-clock")
    end = take("web-response-end")
    start = take("web-response-start")
    if clock is not None and (stage != "ready" or clock > 60_000):
        raise ValueError(INVALID_REPORT)
    # The navigation entry may appear after the early document clock sample.
    # WebKit can omit either endpoint. Bound each by the later sample.
    if (response_clock is not None) != (start is not None or end is not None):
        raise ValueError(INVALID_REPORT)
    if response_clock is not None:
        if clock is None or not clock <= response_clock <= 60_000:
            raise ValueError(INVALID_REPORT)
        if any(ms is not None and not 1 <= ms <= response_clock for ms in (start, end)):
            raise ValueError(INVALID_REPORT)
        if start is not None and end is not None and start > end:
            raise ValueError(INVALID_REPORT)
    return clock, start, end, response_clock


def read_welcome(path, attempt, *, expected_pid=None, history=None, diagnostics=None):
    """Ignore missing or foreign receipts. Never retry a malformed matching snapshot."""
    if (not isinstance(attempt, str)
            or not re.fullmatch(r"[0-9A-Fa-f]{8}-(?:[0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}", attempt)):
        raise ValueError(INVALID_REPORT)
    # Read and bound the same file even if the app replaces the marker.
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_WELCOME_BYTES:
                raise ValueError(INVALID_REPORT)
            data = os.read(fd, MAX_WELCOME_BYTES + 1)
        finally:
            os.close(fd)
    except FileNotFoundError:
        return None
    except OSError:
        raise ValueError(INVALID_REPORT) from None
    if len(data) != info.st_size or not data.isascii():
        raise ValueError(INVALID_REPORT)
    # The simulator cache can survive relaunch. Only this attempt may pass.
    receipt, _, report = data.decode("ascii").partition(" ")
    if receipt != attempt:
        return None
    pid, _, report = report.partition(" ")
    if expected_pid is not None and pid != expected_pid:
        return None
    if not valid_pid(pid):
        raise ValueError(INVALID_REPORT)
    header, *rows = report.split("\n")
    stage, ms = observation(header)
    web_clock, response_start, response_end, response_clock = _page_timings(rows, stage)
    polls = _poll_timings(rows, stage)
    if (stage != "ready" and stage not in WELCOME_STAGES) or len(rows) > len(HISTORY):
        raise ValueError(INVALID_REPORT)
    first = {}
    prior = 0
    for row in rows:
        name, elapsed = observation(row)
        if name not in HISTORY or name in first or not prior <= elapsed <= ms:
            raise ValueError(INVALID_REPORT)
        # Policy, asset and document callbacks can follow the load request before
        # viewDidAppear. They are diagnostics and cannot signal readiness.
        if name == "load-request" and first:
            raise ValueError(INVALID_REPORT)
        if name in WEB_TIMINGS and name != "load-request" and "load-request" not in first:
            raise ValueError(INVALID_REPORT)
        if name in AFTER_APPEARANCE and "appeared" not in first:
            raise ValueError(INVALID_REPORT)
        first[name] = prior = elapsed
    # A lone ready line from a legacy build cannot prove this view appeared.
    if (stage == "appeared") == ("appeared" in first):
        raise ValueError(INVALID_REPORT)
    if web_clock is not None and "early-document" not in first:
        raise ValueError(INVALID_REPORT)
    _check_poll_window(polls, first)
    if diagnostics is not None:
        diagnostics["polls"] = polls
        diagnostics["web_clock"] = web_clock
        diagnostics["web_response_start"] = response_start
        diagnostics["web_response_end"] = response_end
        diagnostics["web_response_clock"] = response_clock
    if history is not None:
        history.update(first)
        history.setdefault(stage, ms)
    return pid, stage, ms


def process_command(pid):
    return subprocess.check_output(["/bin/ps", "-ww", "-p", pid, "-o", "comm="],
                                   text=True, timeout=10).strip()


def welcome_result(marker, attempt, pid, phase, *, expected_command=None):
    # The host can return from launch before UIKit creates a controller. Give the
    # simulator time to report, but enforce eight seconds on the app's own clock.
    if not valid_pid(pid):
        return f"{INVALID_REPORT} on {phase}"
    last = None
    previous = 0
    reported = {}
    for tick in range(46):
        if tick:
            time.sleep(1)
        observations = {}
        diagnostics = {}
        try:
            sample = read_welcome(marker, attempt, expected_pid=pid, history=observations, diagnostics=diagnostics)
        except ValueError:
            return f"{INVALID_REPORT} on {phase}"
        if not sample:
            continue
        _, stage, ms = sample
        # Within one launch, first observations may only be appended. Even a
        # repeated stage advances the earliest possible time for new entries.
        if (ms < previous
                or list(observations.items())[:len(reported)] != list(reported.items())
                or any(elapsed < previous for name, elapsed in observations.items() if name not in reported)):
            return f"{INVALID_REPORT} on {phase}"
        # A receipt can outlive its writer. Verify the PID and full command
        # before reporting anything from a final sample, even a late one.
        if stage == "ready" and expected_command is not None:
            try:
                same_process = process_command(pid) == expected_command
            except (OSError, subprocess.SubprocessError):
                same_process = False
            if not same_process:
                return f"Could not verify the same process at Welcome on {phase}"
        for name, elapsed in observations.items():
            if name != "ready" and name not in reported:
                print(f"Welcome waiting on {phase} at {name} ({elapsed} ms)", flush=True)
        if stage == "ready":
            if diagnostics.get("polls") is not None:
                count, gap = diagnostics["polls"]
                print(f"Welcome document wait on {phase} had {count} polls with maximum gap {gap} ms", flush=True)
            for event in ("start", "end", "clock"):
                value = diagnostics.get(f"web_response_{event}")
                if value is not None:
                    print(f"Welcome page response {event} {value} ms on {phase}", flush=True)
            clock = diagnostics.get("web_clock")
            if clock is not None:
                print(f"Welcome page clock {clock} ms at early-document on {phase}", flush=True)
            print(f"Welcome ready {ms} ms after controller creation on {phase}", flush=True)
            if ms > 8000:
                return f"Welcome exceeded eight seconds on {phase}"
            return None
        last, previous, reported = stage, ms, observations
    if last is None:
        return f"No matching simulator view appeared on {phase}"
    return f"Welcome controls did not become ready on {phase} (last stage {last})"


def verify_after_transition(verify, phase):
    """Only the read-only simulator inventory can be retried, never an action."""
    try:
        verify()
    except subprocess.TimeoutExpired:
        print(f"::warning::{phase} inventory timed out. Checking simulator identity once more.", flush=True)
        verify()


def check_launches(device, bundle, exe, verify=None):
    if verify:
        verify()
    marker = None
    if bundle == BUNDLE:
        container = Path(sim("get_app_container", device, bundle, "data"))
        if not container.is_absolute() or container == Path("/"):
            raise ValueError("Expected a simulator data container")
        marker = container / "Library/Caches/verbuzo-welcome-check.txt"
    previous = None
    failures = 0
    for phase in ("launch", "relaunch"):
        # Reopening terminates the current app. Keep the ownership check
        # outside the timed launch command and the app's own Welcome clock.
        if previous and verify:
            verify_after_transition(verify, "Pre-relaunch")
        attempt = str(uuid.uuid4()).upper() if marker else None
        options = ["--terminate-running-process"] if previous else []
        started = time.monotonic()
        try:
            output = sim("launch", *options, device, bundle, timeout=240 if marker else 120, attempt=attempt)
        except subprocess.TimeoutExpired:
            if marker:
                try:
                    # simctl never confirmed a PID, so no timing can be attributed.
                    sample = read_welcome(marker, attempt)
                    state = "an unverified app marker" if sample else "no matching app marker"
                except ValueError:
                    state = "invalid app marker"
                print(f"{phase} command timed out with {state}", flush=True)
            raise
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
        if marker:
            failure = welcome_result(marker, attempt, previous, phase, expected_command=command)
            if failure:
                failures += 1
                print(f"::error::{failure}", flush=True)
    if failures:
        # The phase-specific annotations above are the sole failure records.
        raise RuntimeError(f"{failures} of 2 Welcome checks failed")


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


def actions_iphone():
    """Only use the iPhone created by this particular Actions attempt."""
    device = os.getenv("DEVICE", "")
    runtime = os.getenv("RUNTIME", "")
    owner = f"Verbuzo-CI-{os.getenv('GITHUB_RUN_ID')}-{os.getenv('GITHUB_RUN_ATTEMPT')}"
    if (os.getenv("GITHUB_ACTIONS") != "true"
            or not re.fullmatch(r"Verbuzo-CI-[0-9]+-[0-9]+", owner)
            or not re.fullmatch(r"com\.apple\.CoreSimulator\.SimRuntime\.iOS-[0-9]+(?:-[0-9]+)*", runtime)
            or not re.fullmatch(r"[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}", device)):
        raise ValueError("Expected a temporary Actions iPhone")
    return TemporarySimulator(device, owner, TYPE + "iPhone-14-Pro-Max", runtime)


def release_iphone():
    actions_iphone().release()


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
    parser.add_argument("check", choices=["iphone", "release-iphone", "ipad", "watch", "probe-watch"])
    parser.add_argument("app", type=Path, nargs="?",
                        help="Parent App.app from the simulator build (defaults to the local beta or Actions product)")
    args = parser.parse_args()
    if args.check == "release-iphone":
        release_iphone()
        return
    if args.check == "iphone":
        if not args.app or not os.getenv("DEVICE"):
            raise SystemExit("Expected the temporary iPhone UUID and the installed app path.")
        _, bundle, exe, _ = product(args.app, False)
        device = str(uuid.UUID(os.environ["DEVICE"])).upper()
        verify = actions_iphone().verify if os.getenv("GITHUB_ACTIONS") == "true" else None
        check_launches(device, bundle, exe, verify=verify)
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
