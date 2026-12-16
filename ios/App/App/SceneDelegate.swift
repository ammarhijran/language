import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? VerbuzoViewController)?.opening.resume()
        WristLink.shared.visit.enter()
        WristLink.shared.connect()
    }

    func sceneWillResignActive(_ scene: UIScene) {
        (window?.rootViewController as? VerbuzoViewController)?.opening.pause()
        WristLink.shared.visit.leave()
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        if let window {
            NotificationCenter.default.removeObserver(self, name: nil, object: window)
            (window.rootViewController as? VerbuzoViewController)?.opening.cancel()
        }
        WristLink.shared.visit.leave()
    }

    @objc private func openingWindowChanged(_ notification: Notification) {
        guard let changed = notification.object as? UIWindow, changed === window else { return }
        (changed.rootViewController as? VerbuzoViewController)?.opening.keyChanged(in: changed)
    }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        let window = UIWindow(windowScene: windowScene)
        self.window = window
        window.rootViewController = VerbuzoViewController()
        // A foreground window can lose and regain key status without a scene transition.
        for event in [UIWindow.didBecomeKeyNotification, UIWindow.didResignKeyNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(openingWindowChanged(_:)),
                                                   name: event, object: window)
        }
        window.makeKeyAndVisible()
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
    let opening = OpeningStatus()
    private let introDeadline = Int64(Date().timeIntervalSince1970 * 1000) + 3_000

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        #if DEBUG && targetEnvironment(simulator)
        // Register before Capacitor exports its document-start bridge scripts.
        // The handler itself is installed before navigation, in viewDidLoad.
        if welcomeAttempt != nil {
            WelcomeDocumentObserver.addProbe("early-document", at: .atDocumentStart,
                                             to: configuration.userContentController)
        }
        #endif
        return OpeningWebView(frame: frame, configuration: configuration)
    }

    override func capacitorDidLoad() {
        WristLink.prepare(webView)
        guard let page = webView as? OpeningWebView else { return }
        // WebKit's page clock can begin after the system splash has finished.
        // Send only a cosmetic hint to the local entry page. A clock change
        // can skip the animation but never decides readiness or storage access.
        let introHint = """
            if (location.protocol === 'capacitor:' && location.host === 'localhost' &&
                ['', '/', '/index.html'].includes(location.pathname)) {
                // A stylesheet or Preferences can delay the handoff after document start.
                // Recheck the same deadline at each entrance decision without a timer.
                const skipAt = performance.now() + Math.max(0, \(introDeadline) - Date.now());
                Object.defineProperty(window, '__verbuzoWaited', {
                    configurable: true,
                    get() { return performance.now() >= skipAt ? true : undefined; }
                });
            }
            """
        page.configuration.userContentController.addUserScript(WKUserScript(
            source: introHint, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        opening.start(on: page) { [weak page] in
            guard let page else { return nil }
            // Capacitor's launch background is violet. Keep the note out of
            // hit testing and inside the safe area as the window resizes.
            let label = UILabel()
            label.text = "Opening Verbuzo…"
            label.textColor = .white
            label.font = .preferredFont(forTextStyle: .headline)
            label.adjustsFontForContentSizeCategory = true
            label.numberOfLines = 0
            label.textAlignment = .center
            label.isUserInteractionEnabled = false
            label.translatesAutoresizingMaskIntoConstraints = false
            page.addSubview(label)
            let safe = page.safeAreaLayoutGuide
            NSLayoutConstraint.activate([
                label.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
                label.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
                label.widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -24)
            ])
            return label
        }
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        UIDevice.current.userInterfaceIdiom == .pad ? .all : super.supportedInterfaceOrientations
    }

    #if DEBUG && targetEnvironment(simulator)
    // Opt in only on a new simulator. Never send page content to the test host.
    private let created = DispatchTime.now()
    private let welcomeAttempt = ProcessInfo.processInfo.environment["VERBUZO_WELCOME_CHECK"]
        .flatMap { UUID(uuidString: $0) }
    private var checkingWelcome = false
    private var timeline = WelcomeTimeline()

    private var elapsedMS: UInt64 {
        (DispatchTime.now().uptimeNanoseconds - created.uptimeNanoseconds) / 1_000_000
    }

    override func router() -> Router {
        let original = super.router()
        guard welcomeAttempt != nil else { return original }
        return WelcomeAssetRouter(original) { [weak self] in
            // The current Capacitor handler serves the entry page synchronously.
            // On main, the next queued callback bounds that work from above.
            // Never backdate a measurement from a different queue.
            if Thread.isMainThread {
                MainActor.assumeIsolated {
                    guard let self else { return }
                    self.timeline.observe(stage: "asset-route", ms: self.elapsedMS)
                }
            }
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.timeline.observe(stage: "asset-request", ms: self.elapsedMS)
            }
        }
    }

    override func viewDidLoad() {
        // Capacitor creates the WebView in loadView and starts loading in
        // super.viewDidLoad(). Leave its navigation delegate in place.
        if welcomeAttempt != nil, let page = webView {
            let observer = WelcomeDocumentObserver { [weak self] stage, timing in
                guard let self else { return }
                self.timeline.observe(stage: stage, ms: self.elapsedMS, timing: timing)
            }
            observer.install(on: page)
            timeline.observe(stage: "load-request", ms: elapsedMS)
        }
        super.viewDidLoad()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !checkingWelcome, let attempt = welcomeAttempt,
              let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return }
        checkingWelcome = true
        let marker = cache.appendingPathComponent("verbuzo-welcome-check.txt")
        let identity = "\(attempt.uuidString) \(ProcessInfo.processInfo.processIdentifier)"
        checkWelcome(marker, identity: identity, stage: "appeared", remaining: 250)
    }

    private func checkWelcome(_ marker: URL, identity: String, stage: String, remaining: Int,
                              animationChecks: Int = 12) {
        // Include app time even if simctl returned before the controller was created.
        let ms = elapsedMS
        if let sample = timeline.record(identity: identity, stage: stage, ms: ms) {
            try? sample.write(to: marker, atomically: true, encoding: .utf8)
        }
        guard stage != "ready", remaining > 0, ms < 55_000 else {
            WelcomeDocumentObserver.remove(from: webView)
            return
        }
        let script = """
            (() => {
                if (document.hidden) return 'hidden';
                if (!document.hasFocus()) return 'blocked';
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
                // The standard simulator profiles have room for the full chooser.
                // A later row can be covered while the first still accepts a tap.
                const cards = Array.from(document.querySelectorAll('.welcome button.lang-card'));
                if (!['tr', 'uk', 'ja', 'ar'].every(code =>
                    cards.some(card => card.querySelector('[lang="' + code + '"]') && visible(card))
                )) return 'language';
                if (!visible(document.querySelector('.welcome-foot .step-next'))) return 'continue';
                return 'ready';
            })()
            """
        // A first document or splash can go straight to ready, without an
        // animation stage. In the final 400 ms, sample every 40 ms (at most
        // ten extra checks). Only the actual reply time can meet the limit.
        let nearDeadline = (7_600..<8_000).contains(ms)
        let animation = !nearDeadline && animationChecks > 0 &&
            ["handoff", "heading", "language", "continue"].contains(stage)
        let quick = nearDeadline || animation
        DispatchQueue.main.asyncAfter(deadline: .now() + (quick ? 0.04 : 0.2)) { [weak self] in
            guard let self else { return }
            let next: (String) -> Void = { [weak self] state in
                self?.checkWelcome(marker, identity: identity, stage: state,
                                   remaining: quick ? remaining : remaining - 1,
                                   animationChecks: animation ? animationChecks - 1 : animationChecks)
            }
            guard let page = self.webView, let window = page.window,
                  let scene = window.windowScene else { return next("window") }
            // Capacitor disables interaction on the web view during the native splash.
            // The DOM can already be visible and pass its own hit tests at this point.
            let unavailable: () -> String? = { [weak self, weak page, weak window, weak scene] in
                guard let self, let page, let window, let scene, page === self.webView,
                      page.window === window, window.windowScene === scene,
                      window.rootViewController === self, window.isKeyWindow,
                      scene.activationState == .foregroundActive else { return "window" }
                guard isWatchPage(page.url) else { return "navigation" }
                guard !page.isLoading else { return "loading" }
                guard !self.opening.isVisible, self.presentedViewController == nil,
                      window.isUserInteractionEnabled, !window.isHidden, window.alpha > 0.01,
                      page.isUserInteractionEnabled, !page.isHidden, page.alpha > 0.01 else { return "blocked" }
                return nil
            }
            let pending = unavailable()
            if pending == nil || pending == "blocked" {
                self.timeline.observe(stage: "load-finished", ms: self.elapsedMS)
            }
            if let pending { return next(pending) }
            guard let requestedURL = page.url else { return next("navigation") }
            page.evaluateJavaScript(script) { [weak page] result, _ in
                // Navigation or a native interruption can race the JavaScript reply.
                if let pending = unavailable() { return next(pending) }
                // Fixed codes only. Never persist an arbitrary JS value, URL or exception.
                let allowed = ["hidden", "blocked", "boot-error", "intro", "storage", "erase", "course",
                               "render", "handoff", "route", "heading", "language", "continue", "ready"]
                guard let state = result as? String, allowed.contains(state) else { return next("evaluation") }
                // The first poll may see the entry URL just before Welcome sets
                // its fragment. Every other route change needs a fresh sample.
                if page?.url != requestedURL {
                    guard state == "ready", requestedURL.fragment == nil,
                          page?.url?.absoluteString == requestedURL.absoluteString + "#/welcome"
                    else { return next("navigation") }
                }
                next(state)
            }
        }
    }
    #endif
}

// Capacitor starts its three-second timer after presenting the splash.
// Observe when it actually restores input, even if the main queue was busy.
private final class OpeningWebView: WKWebView {
    weak var opening: OpeningStatus?

    override var isUserInteractionEnabled: Bool {
        didSet {
            if oldValue != isUserInteractionEnabled { opening?.interactionChanged(on: self) }
        }
    }
}

// WebKit may still have no document to display the shared loading message.
// Observe only the initial load. Never reload, disable input or extend the splash.
@MainActor
private final class OpeningStatus {
    private var titleChange: NSKeyValueObservation?
    private var loadingChange: NSKeyValueObservation?
    private var note: UILabel?
    private weak var page: OpeningWebView?
    private var show: (() -> UILabel?)?
    private var waiting = true
    private var paused = false
    private var revealing = false
    var isVisible: Bool { note != nil }

    func start(on page: OpeningWebView, show: @escaping () -> UILabel?) {
        // The entry page declares its title in the head after applying the initial theme.
        titleChange = page.observe(\.title, options: [.new]) { [weak self] _, change in
            guard let title = change.newValue ?? nil, !title.isEmpty else { return }
            DispatchQueue.main.async { [weak self] in self?.cancel() }
        }
        loadingChange = page.observe(\.isLoading, options: [.new]) { [weak self] _, change in
            guard change.newValue == false else { return }
            DispatchQueue.main.async { [weak self] in self?.cancel() }
        }
        self.page = page
        self.show = show
        page.opening = self
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.5) { [weak self] in
            self?.waiting = false
            self?.revealIfNeeded()
        }
    }

    private func revealIfNeeded() {
        guard !waiting, !paused, !revealing, note == nil, let page, let show else { return }
        guard page.isLoading, page.title?.isEmpty != false else { return cancel() }
        guard page.isUserInteractionEnabled, let window = page.window, window.isKeyWindow,
              window.windowScene?.activationState == .foregroundActive else { return }
        // Attaching a view can trigger another input, window or scene callback.
        revealing = true
        defer { revealing = false }
        let label = show()
        guard !paused, self.page === page, page.isLoading, page.title?.isEmpty != false,
              page.isUserInteractionEnabled, page.window === window, window.isKeyWindow,
              window.windowScene?.activationState == .foregroundActive else {
            label?.removeFromSuperview()
            return
        }
        note = label
    }

    private func hide() {
        let label = note
        note = nil
        label?.removeFromSuperview()
    }

    func interactionChanged(on page: OpeningWebView) {
        guard self.page === page else { return }
        if page.isUserInteractionEnabled { revealIfNeeded() } else { hide() }
    }

    func keyChanged(in window: UIWindow) {
        guard page?.window === window else { return }
        if window.isKeyWindow { revealIfNeeded() } else { hide() }
    }

    // Keep observing this first load across an interruption. A title or load
    // completion while inactive permanently retires the note.
    func pause() {
        paused = true
        hide()
    }

    func resume() {
        paused = false
        revealIfNeeded()
    }

    func cancel() {
        titleChange = nil
        loadingChange = nil
        show = nil
        page?.opening = nil
        page = nil
        pause()
    }
}

#if DEBUG && targetEnvironment(simulator)
import CoreFoundation

// Observe only the local entry request in opted-in simulator tests. Preserve
// Capacitor's router, including its base path updates, for every resource.
private struct WelcomeAssetRouter: Router {
    private var original: Router
    private let requested: () -> Void

    init(_ original: Router, requested: @escaping () -> Void) {
        self.original = original
        self.requested = requested
    }

    var basePath: String {
        get { original.basePath }
        set { original.basePath = newValue }
    }

    func route(for path: String) -> String {
        if path.isEmpty || path == "/" || path == "/index.html" { requested() }
        return original.route(for: path)
    }
}

// Keep the renderer's time origin separate from controller uptime. Missing or
// unsupported navigation timing must never invalidate the first document sample.
private struct WelcomePageTiming {
    let clock: Int
    let responseStart: Int?
    let responseEnd: Int?
    let responseClock: Int?

    init?(_ values: [Any]) {
        func milliseconds(_ value: Any) -> Int? {
            guard let number = value as? NSNumber, CFGetTypeID(number) == CFNumberGetTypeID(),
                  let ms = Int(exactly: number), (0...60_000).contains(ms) else { return nil }
            return ms
        }
        guard values.count == 2 || values.count == 5, let clock = milliseconds(values[1]) else { return nil }
        self.clock = clock
        if values.count == 5 {
            guard let start = milliseconds(values[2]), let end = milliseconds(values[3]),
                  let sampled = milliseconds(values[4]), clock <= sampled,
                  start > 0 || end > 0, start <= sampled, end <= sampled,
                  end == 0 || start <= end else { return nil }
            responseStart = start == 0 ? nil : start
            responseEnd = end == 0 ? nil : end
            responseClock = sampled
        } else {
            responseStart = nil
            responseEnd = nil
            responseClock = nil
        }
    }
}

// The observer lives in a WebKit content world isolated from page scripts.
// Timestamp receipt on the main actor, using the controller's monotonic clock.
@MainActor
private final class WelcomeDocumentObserver: NSObject, WKScriptMessageHandler {
    private static let channel = "verbuzoWelcome"
    private let observe: (String, WelcomePageTiming?) -> Void
    private weak var page: WKWebView?

    init(observe: @escaping (String, WelcomePageTiming?) -> Void) {
        self.observe = observe
    }

    func install(on page: WKWebView) {
        self.page = page
        // Capacitor posts this on the main thread before routing navigation.
        // Observe the decision without replacing its delegate or changing policy.
        NotificationCenter.default.addObserver(self, selector: #selector(navigationPolicy(_:)),
            name: .capacitorDecidePolicyForNavigationAction, object: nil)
        let content = page.configuration.userContentController
        content.add(self, contentWorld: .defaultClient, name: Self.channel)
        Self.addProbe("document-start", at: .atDocumentStart, to: content)
        Self.addProbe("document-end", at: .atDocumentEnd, to: content)
    }

    // This interval uses the renderer's own clock. The native receipt time
    // still includes dispatch to the main actor and governs readiness.
    private static let earlyDocumentScript = """
        (() => {
            const send = value => window.webkit?.messageHandlers?.verbuzoWelcome?.postMessage(value);
            let early;
            try {
                const raw = performance.now();
                if (Number.isFinite(raw) && raw >= 0 && raw <= 60000) early = Math.floor(raw);
            } catch {}
            if (early === undefined) return send('early-document');
            send(['early-document', early]);
            // WebKit may publish no navigation entry until after the first script.
            // Keep this callback on the same document, outside the page world.
            document.addEventListener('DOMContentLoaded', () => {
                try {
                    const entry = performance.getEntriesByType?.('navigation')?.[0];
                    if (!entry) return;
                    const start = entry.responseStart;
                    const end = entry.responseEnd;
                    const now = performance.now();
                    if (!Number.isFinite(now) || now < early || now > 60000) return;
                    const valid = t => t === undefined || (Number.isFinite(t) && t >= 0 && t <= now);
                    if (!valid(start) || !valid(end) || (end > 0 && start > end)) return;
                    // A zero tick means unavailable. Never send URLs or resource metadata.
                    const first = Math.floor(start || 0), last = Math.floor(end || 0);
                    if (first || last) send(['web-response', early, first, last, Math.floor(now)]);
                } catch {}
            }, { once: true });
        })()
        """

    static func addProbe(_ stage: String, at time: WKUserScriptInjectionTime, to content: WKUserContentController) {
        // On later navigations the handler may already have been removed.
        let source = stage == "early-document" ? earlyDocumentScript :
            "window.webkit?.messageHandlers?.\(channel)?.postMessage('\(stage)')"
        content.addUserScript(WKUserScript(source: source, injectionTime: time,
                                           forMainFrameOnly: true, in: .defaultClient))
    }

    @objc private func navigationPolicy(_ notification: Notification) {
        guard let page, let action = notification.object as? WKNavigationAction,
              let frame = action.targetFrame, frame.isMainFrame, frame.webView === page,
              isWatchPage(action.request.url) else { return }
        NotificationCenter.default.removeObserver(self, name: .capacitorDecidePolicyForNavigationAction, object: nil)
        observe("navigation-policy", nil)
    }

    static func remove(from page: WKWebView?) {
        page?.configuration.userContentController.removeScriptMessageHandler(
            forName: channel, contentWorld: .defaultClient)
    }

    static func sample(_ message: WKScriptMessage, from page: WKWebView?) -> (String, WelcomePageTiming?)? {
        guard let page, message.webView === page, message.frameInfo.webView === page,
              message.frameInfo.isMainFrame, isWatchPage(message.frameInfo.request.url) else { return nil }
        if let stage = message.body as? String, ["early-document", "document-start", "document-end"].contains(stage) {
            return (stage, nil)
        }
        guard let values = message.body as? [Any], let stage = values.first as? String else { return nil }
        if stage == "early-document", values.count == 2 { return (stage, WelcomePageTiming(values)) }
        guard stage == "web-response", values.count == 5, let timing = WelcomePageTiming(values) else { return nil }
        return (stage, timing)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let (stage, timing) = Self.sample(message, from: page) else { return }
        observe(stage, timing)
    }
}

// The launch command can outlast the entire startup. Keep each fixed stage's first
// observation in the same atomic snapshot as the current state. A stage can repeat
// but the history is bounded by the native and JavaScript allow-lists above.
private struct WelcomeTimeline {
    private var lastStage = ""
    private var first: [(stage: String, ms: UInt64)] = []
    private var changed = false
    private var pageTiming: WelcomePageTiming?
    private var awaitingResponse = false
    private var polls: (start: UInt64, last: UInt64, count: UInt64, gap: UInt64)?
    private var pollSummary: (end: UInt64, count: UInt64, gap: UInt64)?

    // Measure gaps in the existing checks, including the partial intervals at
    // both ends. The callback that closes the window is not itself a poll.
    private mutating func advancePolls(to ms: UInt64, closing: Bool) {
        guard let prior = polls else { return }
        polls = nil
        guard ms >= prior.last, ms - prior.start <= 60_000 else { return }
        let gap = max(prior.gap, ms - prior.last)
        if closing {
            let duration = ms - prior.start
            guard gap <= duration, duration <= gap * (prior.count + 1) else { return }
            pollSummary = (ms, prior.count, gap)
        } else if prior.count < 300 {
            polls = (prior.start, ms, prior.count + 1, gap)
        }
    }

    mutating func observe(stage: String, ms: UInt64, timing: WelcomePageTiming? = nil) {
        // A second navigation must not complete the first document's sample,
        // even if both page clocks rounded to the same millisecond.
        if stage == "web-response" {
            if awaitingResponse, let timing, timing.responseClock != nil, timing.clock == pageTiming?.clock {
                pageTiming = timing
                awaitingResponse = false
            }
            return
        }
        if first.contains(where: { $0.stage == stage }) {
            if stage == "early-document" { awaitingResponse = false }
            return
        }
        // Use callback order even when timestamps round to the same millisecond.
        // If polling started late we cannot measure the entire interval.
        if stage == "asset-request", let appeared = first.first(where: { $0.stage == "appeared" }),
           appeared.ms <= ms, !first.contains(where: { $0.stage == "early-document" }) {
            polls = (ms, ms, 0, 0)
        }
        first.append((stage, ms))
        if stage == "early-document" {
            advancePolls(to: ms, closing: true)
            pageTiming = timing
            awaitingResponse = timing != nil
        }
        changed = true
    }

    mutating func record(identity: String, stage: String, ms: UInt64) -> String? {
        // Count repeated checks without forcing another marker write.
        advancePolls(to: ms, closing: false)
        guard changed || stage != lastStage else { return nil }
        lastStage = stage
        var sample = "\(identity) \(stage) \(ms)"
        for item in first {
            sample += "\n\(item.stage) \(item.ms)"
        }
        if stage == "ready", let summary = pollSummary, summary.end <= ms {
            sample += "\npoll-count \(summary.count)\npoll-gap \(summary.gap)"
        }
        if stage == "ready", let timing = pageTiming {
            if let start = timing.responseStart { sample += "\nweb-response-start \(start)" }
            if let end = timing.responseEnd { sample += "\nweb-response-end \(end)" }
            if let collected = timing.responseClock { sample += "\nweb-response-clock \(collected)" }
            sample += "\nweb-clock \(timing.clock)"
        }
        if stage != "ready" { observe(stage: stage, ms: ms) }
        changed = false
        return sample
    }
}
#endif
