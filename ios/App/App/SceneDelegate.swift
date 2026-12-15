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
}
