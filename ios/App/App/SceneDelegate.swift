import UIKit
import Capacitor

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
        super.capacitorDidLoad()
        WristLink.prepare(webView)
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        UIDevice.current.userInterfaceIdiom == .pad ? .all : super.supportedInterfaceOrientations
    }

    // In a resizable iPad window the system's window controls (the three dots) sit
    // in the top-left corner without changing the safe area. Tell the page how far
    // they reach, so the header can keep its logo clear of them. Full screen, iPhone
    // and older systems report 0 and the page looks as before.
    private var windowControlsLeft: CGFloat = -1
    private var loading: NSKeyValueObservation?

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        updateWindowControls()
        if loading == nil, let webView {
            // A reload clears the page's style: send the value again once it has loaded.
            loading = webView.observe(\.isLoading, options: [.new]) { [weak self] view, _ in
                guard !view.isLoading else { return }
                DispatchQueue.main.async { self?.sendWindowControls() }
            }
        }
    }

    // Only an iPad window smaller than its screen has window controls. On iPhone and
    // in full screen the corner-adapted inset also counts the display's rounded
    // corners (about 16 pt), which must not move the header.
    private var inResizableWindow: Bool {
        guard UIDevice.current.userInterfaceIdiom == .pad,
              let window = view.window, let screen = window.windowScene?.screen else { return false }
        let w = window.bounds.size, s = screen.bounds.size
        let fills = (abs(w.width - s.width) < 1 && abs(w.height - s.height) < 1) ||
                    (abs(w.width - s.height) < 1 && abs(w.height - s.width) < 1)
        return !fills
    }

    private func updateWindowControls() {
        var left: CGFloat = 0
        if #available(iOS 26.0, *), inResizableWindow {
            let adapted = view.edgeInsets(for: .safeArea(cornerAdaptation: .horizontal))
            left = max(0, adapted.left - view.safeAreaInsets.left)
        }
        guard left != windowControlsLeft else { return }
        windowControlsLeft = left
        sendWindowControls()
    }

    private func sendWindowControls() {
        guard windowControlsLeft >= 0, let webView else { return }
        let px = Int(windowControlsLeft.rounded(.up))
        webView.evaluateJavaScript(
            "document.documentElement.style.setProperty('--window-controls-left', '\(px)px')",
            completionHandler: nil)
    }
}
