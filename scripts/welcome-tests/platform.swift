// Test only. Drive the simulator poll one callback at a time, including a pause
// between evaluating the document and receiving its result.
import Foundation

final class Page {
    var url = URL(string: "capacitor://localhost/#/welcome")
    var window: Int? = 1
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
    static let main = PollQueue()
    var scheduled: (() -> Void)?
    func asyncAfter(deadline: DispatchTime, execute: @escaping () -> Void) {
        precondition(scheduled == nil)
        scheduled = execute
    }
    func tick() {
        let fn = scheduled
        scheduled = nil
        fn!()
    }
}

private class Controller {
    let view = Page()
    var webView: Page? { view }
    var elapsedMS: UInt64 = 10
    var timeline = WelcomeTimeline()

    func start(_ marker: URL) {
        checkWelcome(marker, identity: "attempt 101", stage: "appeared", remaining: 20)
    }
}
