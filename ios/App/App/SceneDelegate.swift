import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func sceneDidBecomeActive(_ scene: UIScene) {
        WristLink.shared.visit.enter()
        WristLink.shared.connect()
    }

    func sceneWillResignActive(_ scene: UIScene) {
        WristLink.shared.visit.leave()
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        WristLink.shared.visit.leave()
    }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = VerbuzoViewController()
        window?.makeKeyAndVisible()
        WristLink.shared.connect()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

// Capacitor 8 reads the phone orientation list from the base plist key.
// Honour the full iPad list, including upside-down, in resizable windows.
private final class VerbuzoViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        WristLink.prepare(webView)
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        UIDevice.current.userInterfaceIdiom == .pad ? .all : super.supportedInterfaceOrientations
    }

    #if DEBUG && targetEnvironment(simulator)
    // Opt in only on a new simulator. Never send page content to the test host.
    private let created = DispatchTime.now()
    private var checkingWelcome = false
    private var timeline = WelcomeTimeline()

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !checkingWelcome,
              let raw = ProcessInfo.processInfo.environment["VERBUZO_WELCOME_CHECK"],
              let attempt = UUID(uuidString: raw),
              let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return }
        checkingWelcome = true
        let marker = cache.appendingPathComponent("verbuzo-welcome-check.txt")
        let identity = "\(attempt.uuidString) \(ProcessInfo.processInfo.processIdentifier)"
        checkWelcome(marker, identity: identity, stage: "appeared", remaining: 250)
    }

    private func checkWelcome(_ marker: URL, identity: String, stage: String, remaining: Int) {
        // Include app time even if simctl returned before the controller was created.
        let ms = (DispatchTime.now().uptimeNanoseconds - created.uptimeNanoseconds) / 1_000_000
        if let sample = timeline.record(identity: identity, stage: stage, ms: ms) {
            try? sample.write(to: marker, atomically: true, encoding: .utf8)
        }
        guard stage != "ready", remaining > 0, ms < 55_000 else { return }
        let script = """
            (() => {
                if (document.hidden) return 'hidden';
                if (document.querySelector('#boot.failed')) return 'boot-error';
                const boot = document.querySelector('#boot');
                if (boot) {
                    const phase = boot.dataset.phase;
                    const phases = ['storage', 'erase', 'course', 'render', 'handoff'];
                    return phases.includes(phase) ? phase : 'intro';
                }
                if (location.hash !== '#/welcome') return 'route';
                const visible = el => {
                    if (!el || el.disabled) return false;
                    // A transparent entrance frame can still receive a tap.
                    for (let node = el; node; node = node.parentElement) {
                        if (Number(getComputedStyle(node).opacity) === 0) return false;
                    }
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && r.height > 0 &&
                        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
                };
                const title = document.querySelector('.welcome-hero h1');
                if (title?.textContent !== 'Welcome to Verbuzo' || !visible(title)) return 'heading';
                if (!visible(document.querySelector('.welcome .lang-card'))) return 'language';
                if (!visible(document.querySelector('.welcome-foot .step-next'))) return 'continue';
                return 'ready';
            })()
            """
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
            guard let self else { return }
            let next: (String) -> Void = { [weak self] state in
                self?.checkWelcome(marker, identity: identity, stage: state, remaining: remaining - 1)
            }
            guard let page = self.webView, self.view.window != nil else { return next("window") }
            guard isWatchPage(page.url) else { return next("navigation") }
            guard !page.isLoading else { return next("loading") }
            page.evaluateJavaScript(script) { result, _ in
                // Fixed codes only. Never persist an arbitrary JS value, URL or exception.
                let allowed = ["hidden", "boot-error", "intro", "storage", "erase", "course",
                               "render", "handoff", "route", "heading", "language", "continue", "ready"]
                guard let state = result as? String, allowed.contains(state) else { return next("evaluation") }
                next(state)
            }
        }
    }
    #endif
}

#if DEBUG && targetEnvironment(simulator)
// The launch command can outlast the entire startup. Keep each fixed stage's first
// observation in the same atomic snapshot as the current state. A stage can repeat
// but the history is bounded by the native and JavaScript allow-lists above.
private struct WelcomeTimeline {
    private var lastStage = ""
    private var first: [(stage: String, ms: UInt64)] = []

    mutating func record(identity: String, stage: String, ms: UInt64) -> String? {
        guard stage != lastStage else { return nil }
        lastStage = stage
        var sample = "\(identity) \(stage) \(ms)"
        for item in first {
            sample += "\n\(item.stage) \(item.ms)"
        }
        if stage != "ready", !first.contains(where: { $0.stage == stage }) {
            first.append((stage, ms))
        }
        return sample
    }
}
#endif
