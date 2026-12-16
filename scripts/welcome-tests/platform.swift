// Test only. Drive the simulator poll one callback at a time, including a pause
// between evaluating the document and receiving its result.
import Foundation

final class Scene {
    enum State { case foregroundActive, foregroundInactive, background }
    var activationState = State.foregroundActive
}

final class Window {
    var windowScene: Scene? = Scene()
    var isKeyWindow = true
    var isHidden = false
    var alpha = 1.0
    var isUserInteractionEnabled = true
    weak var rootViewController: Controller?
}

final class Page {
    var url = URL(string: "capacitor://localhost/#/welcome")
    var window: Window? = Window()
    var isLoading = false
    var isUserInteractionEnabled = true
    var isHidden = false
    var alpha = 1.0
    var callback: ((Any?, Error?) -> Void)?

    func evaluateJavaScript(_ script: String, completionHandler: @escaping (Any?, Error?) -> Void) {
        precondition(callback == nil && script.contains("elementFromPoint"))
        callback = completionHandler
    }

    func reply(_ stage: String) {
        let send = callback
        callback = nil
        send!(stage, nil)
    }
}

private enum WelcomeDocumentObserver {
    static func remove(from page: Page?) {}
}

private class PollQueue {
    // Use virtual deadlines so the host test never sleeps or measures CPU load.
    struct Deadline {
        let delay: Double
        static func now() -> Deadline { Deadline(delay: 0) }
        static func + (lhs: Deadline, rhs: Double) -> Deadline { Deadline(delay: lhs.delay + rhs) }
    }

    static let main = PollQueue()
    var scheduled: (() -> Void)?
    var delay = 0.0
    func asyncAfter(deadline: Deadline, execute: @escaping () -> Void) {
        precondition(scheduled == nil)
        delay = deadline.delay
        scheduled = execute
    }
    func tick() {
        let fn = scheduled
        scheduled = nil
        fn!()
    }
}

final class Controller {
    let view = Page()
    var webView: Page? { view }
    var presentedViewController: Controller?
    var elapsedMS: UInt64 = 10
    fileprivate var timeline = WelcomeTimeline()

    init() { view.window?.rootViewController = self }

    func start(_ marker: URL, remaining: Int = 250) {
        checkWelcome(marker, identity: "attempt 101", stage: "appeared", remaining: remaining)
    }
}
