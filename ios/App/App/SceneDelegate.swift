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
    private let created = Date()
    private var checkingWelcome = false

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !checkingWelcome,
              let raw = ProcessInfo.processInfo.environment["VERBUZO_WELCOME_CHECK"],
              let attempt = UUID(uuidString: raw),
              let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return }
        checkingWelcome = true
        let marker = cache.appendingPathComponent("verbuzo-welcome-check.txt")
        let identity = "\(attempt.uuidString) \(ProcessInfo.processInfo.processIdentifier)"
        try? "\(identity) appeared".write(to: marker, atomically: true, encoding: .utf8)
        checkWelcome(marker, identity: identity, remaining: 40)
    }

    private func checkWelcome(_ marker: URL, identity: String, remaining: Int) {
        guard remaining > 0 else { return }
        let script = """
            (() => {
                if (location.hash !== '#/welcome' || document.hidden || document.querySelector('#boot')) return false;
                const visible = el => {
                    if (!el || el.disabled) return false;
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && r.height > 0 &&
                        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
                };
                const title = document.querySelector('.welcome-hero h1');
                return title?.textContent === 'Welcome to Verbuzo' && visible(title) &&
                    visible(document.querySelector('.welcome .lang-card')) &&
                    visible(document.querySelector('.welcome-foot .step-next'));
            })()
            """
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
            guard let self, let page = self.webView else { return }
            guard self.view.window != nil, isWatchPage(page.url), !page.isLoading else {
                return self.checkWelcome(marker, identity: identity, remaining: remaining - 1)
            }
            page.evaluateJavaScript(script) { [weak self] result, _ in
                guard let self else { return }
                guard result as? Bool == true else {
                    return self.checkWelcome(marker, identity: identity, remaining: remaining - 1)
                }
                let ms = Int(Date().timeIntervalSince(self.created) * 1000)
                try? "\(identity) ready \(ms)".write(to: marker, atomically: true, encoding: .utf8)
            }
        }
    }
    #endif
}
