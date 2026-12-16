// Test only. Drive the simulator poll one callback at a time, including a pause
// between evaluating the document and receiving its result.
import Foundation
import CoreFoundation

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

// Observe the same two WKWebView transitions as the native opening note.
// The page must not keep the subscriptions alive once they are cancelled.
private final class NSKeyValueObservation {
    let changed: (Page) -> Void
    init(_ changed: @escaping (Page) -> Void) { self.changed = changed }
}

private enum Option { case new }
private struct Change<Value> { let newValue: Value? }

private final class UILabel {
    var removed = false
    func removeFromSuperview() { removed = true }
}

private typealias WKWebView = Page
private typealias UIWindow = Window

class Page {
    var url = URL(string: "capacitor://localhost/#/welcome")
    var window: Window? = Window()
    private weak var titleChange: NSKeyValueObservation?
    private weak var loadingChange: NSKeyValueObservation?
    var title: String? { didSet { titleChange?.changed(self) } }
    var isLoading = false { didSet { loadingChange?.changed(self) } }

    fileprivate func observe<Value>(_ key: KeyPath<Page, Value>, options: [Option],
                                    changeHandler: @escaping (Page, Change<Value>) -> Void) -> NSKeyValueObservation {
        precondition(options == [.new])
        let token = NSKeyValueObservation { page in
            changeHandler(page, Change(newValue: page[keyPath: key]))
        }
        if key == \Page.title { titleChange = token }
        else if key == \Page.isLoading { loadingChange = token }
        else { preconditionFailure() }
        return token
    }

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

private struct WKScriptMessage {
    struct Request { var url: URL? }
    struct Frame {
        var webView: Page?
        var isMainFrame = true
        var request = Request(url: URL(string: "capacitor://localhost/"))
    }
    var webView: Page?
    var frameInfo: Frame
    var body: Any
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
    func async(execute: () -> Void) { execute() }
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
    fileprivate let opening = OpeningStatus()
    fileprivate var timeline = WelcomeTimeline()

    init() { view.window?.rootViewController = self }

    func start(_ marker: URL, remaining: Int = 250) {
        checkWelcome(marker, identity: "attempt 101", stage: "appeared", remaining: remaining)
    }
}
