import Foundation

// One live, explicit action per tap. No queued transfers or message history.
// Encode the integer canonically so booleans, fractions and numeric overflows fail closed.
struct WristAction {
    static let name = "practice"
    static let allowed = 0...0
    let id: UUID
    let value: Int
    let expires: Double

    static func message(value: Int, now: Double) -> [String: Any]? {
        guard allowed.contains(value), now.isFinite else { return nil }
        return ["id": UUID().uuidString, "action": name, "value": String(value), "sent": String(now)]
    }

    init?(_ fields: [String: Any], now: Double) {
        guard fields.count == 4, fields["action"] as? String == Self.name,
              let rawID = fields["id"] as? String, rawID.utf8.count == 36, let id = UUID(uuidString: rawID),
              let raw = fields["value"] as? String, raw.utf8.count <= 8,
              let value = Int(raw), raw == String(value), Self.allowed.contains(value),
              let stamp = fields["sent"] as? String, stamp.utf8.count <= 25,
              let sent = Double(stamp), now.isFinite, sent.isFinite,
              now >= sent - 2, now < sent + 10 else { return nil }
        self.id = id
        self.value = value
        self.expires = sent + 10
    }
}

// The foreground phone remembers only a bounded set of live identifiers.
// A declined request cannot run later when a screen becomes available.
final class WristInbox {
    // WatchConnectivity receives on a private queue. Record each valid tap
    // there, then recheck ordering on the UI queue before handing it off.
    private let lock = NSLock()
    private var declinedThrough = -Double.infinity
    private var received: [UUID: Double] = [:]

    func receive(_ fields: [String: Any], now: Double) -> WristAction? {
        guard let action = WristAction(fields, now: now) else { return nil }
        lock.lock()
        defer { lock.unlock() }
        received = received.filter { $0.value > now }
        guard received[action.id] == nil, action.expires > declinedThrough else { return nil }
        // A request refused at capacity can outlive the stored IDs. Keep one
        // cutoff so it cannot run when space opens, without evicting a live ID.
        guard received.count < 12 else {
            declinedThrough = action.expires
            return nil
        }
        // A delayed request must not displace a newer phone action.
        guard !received.values.contains(where: { $0 > action.expires }) else { return nil }
        received[action.id] = action.expires
        return action
    }

    func isCurrent(_ action: WristAction, now: Double) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return now.isFinite && now >= action.expires - 12 && now < action.expires &&
            received[action.id] == action.expires && action.expires >= declinedThrough &&
            !received.values.contains { $0 > action.expires }
    }
}

#if !os(watchOS)
// WatchConnectivity calls from a private queue. Bind delivery to the same
// uninterrupted foreground visit before dispatching to the UI thread.
final class WristVisit {
    private let lock = NSLock()
    private var active: UUID?

    func enter() {
        lock.lock()
        defer { lock.unlock() }
        active = UUID()
    }

    func leave() {
        lock.lock()
        defer { lock.unlock() }
        active = nil
    }

    // A watch switch invalidates pending callbacks without opening a closed scene.
    func interrupt() {
        lock.lock()
        defer { lock.unlock() }
        if active != nil { active = UUID() }
    }

    func capture() -> UUID? {
        lock.lock()
        defer { lock.unlock() }
        return active
    }

    func includes(_ ticket: UUID?) -> Bool {
        guard let ticket else { return false }
        return ticket == capture()
    }
}
#endif

#if !os(watchOS)
// Only the bundled entry document handles watch actions. App routes are
// fragments of this URL. Other local resources are not app entry points.
func isWatchPage(_ url: URL?) -> Bool {
    guard let url, let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
          parts.scheme == "capacitor", parts.host == "localhost",
          parts.user == nil, parts.password == nil, parts.port == nil, parts.query == nil
    else { return false }
    return ["", "/", "/index.html"].contains(parts.percentEncodedPath)
}
#endif

#if !os(iOS)
import CoreFoundation

// The main queue can be suspended. Never infer freshness from which callback
// runs first. Only a matching, live request can change the visible result.
struct WristDelivery {
    enum State { case idle, pending, accepted, unavailable, retry }
    static let timeout = 12
    private(set) var state = State.idle
    private var pending: (id: UUID, start: ContinuousClock.Instant)?

    mutating func begin(at instant: ContinuousClock.Instant = .now) -> UUID? {
        guard pending == nil else { return nil }
        let id = UUID()
        pending = (id, instant)
        state = .pending
        return id
    }

    // Only a failure before sendMessage guarantees that the phone did not act.
    mutating func notSent(_ id: UUID) {
        guard pending?.id == id else { return }
        pending = nil
        state = .unavailable
    }

    mutating func interrupt() {
        pending = nil
        // Inactive, background and disappearance can all fire for one interruption.
        // Retiring the callback cannot retract a request that reached the phone.
        switch state {
        case .pending, .retry: state = .retry
        case .accepted, .unavailable, .idle: state = .idle
        }
    }

    // WatchConnectivity bridges property-list booleans and integers to
    // NSNumber. A numeric 1 must not masquerade as a phone acknowledgement.
    static func accepted(_ response: [String: Any]) -> Bool {
        guard response.count == 1, let answer = response["accepted"] as? NSNumber,
              CFGetTypeID(answer) == CFBooleanGetTypeID() else { return false }
        return answer.boolValue
    }

    mutating func finish(_ id: UUID, accepted: Bool, at instant: ContinuousClock.Instant = .now) {
        guard let pending, pending.id == id else { return }
        self.pending = nil
        let elapsed = pending.start.duration(to: instant)
        state = accepted && elapsed >= .zero && elapsed < .seconds(Self.timeout) ? .accepted : .retry
    }
}
#endif

#if os(iOS) || os(watchOS)
import WatchConnectivity
import Combine

#if os(iOS)
import UIKit
import Capacitor
import WebKit
#endif

final class WristLink: NSObject, WCSessionDelegate, ObservableObject {
    static let shared = WristLink()
    private override init() { super.init() }
    private var activating = false

    func connect() {
        #if os(iOS)
        guard !ProcessInfo.processInfo.isiOSAppOnMac, UIDevice.current.userInterfaceIdiom == .phone else { return }
        #endif
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.delegate == nil { session.delegate = self }
        // Failed activation leaves this delegate installed. An explicit retry
        // or foreground entry may activate again, never while already starting.
        guard session.delegate === self, !activating, session.activationState == .notActivated else { return }
        activating = true
        session.activate()
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async { [weak self] in self?.activating = false }
    }

    #if os(watchOS)
    @Published private var request = WristDelivery()
    var delivery: WristDelivery.State { request.state }

    func interrupt() { request.interrupt() }

    func send(_ value: Int) {
        guard let ticket = request.begin() else { return }
        connect()
        guard WCSession.isSupported(), WCSession.default.activationState == .activated,
              WCSession.default.isReachable,
              let message = WristAction.message(value: value, now: Date().timeIntervalSince1970) else {
            request.notSent(ticket)
            return
        }
        func finish(_ accepted: Bool) {
            DispatchQueue.main.async { [weak self] in
                self?.request.finish(ticket, accepted: accepted)
            }
        }
        WCSession.default.sendMessage(message, replyHandler: { response in
            finish(WristDelivery.accepted(response))
        }, errorHandler: { _ in finish(false) })
        DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(WristDelivery.timeout)) { finish(false) }
    }
    #else
    // A script submitted to WebKit can run after focus returns. A fresh
    // document or any interruption invalidates calls issued before it.
    static func prepare(_ page: WKWebView?) {
        let boundary = WKUserScript(source: """
            (() => {
                let changed = Date.now();
                const advance = () => { changed = Date.now(); };
                for (const event of ['pagehide', 'pageshow', 'blur', 'focus']) {
                    window.addEventListener(event, advance);
                }
                document.addEventListener('visibilitychange', advance);
                Object.defineProperty(window, '__wristCurrent', {
                    value: received => received > changed && received <= Date.now()
                });
            })();
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        page?.configuration.userContentController.addUserScript(boundary)
    }

    let visit = WristVisit()
    private let inbox = WristInbox()

    private static func paired(_ session: WCSession) -> Bool {
        session.activationState == .activated && session.isPaired && session.isWatchAppInstalled
    }

    func sessionWatchStateDidChange(_ session: WCSession) { visit.interrupt() }
    func sessionDidBecomeInactive(_ session: WCSession) { visit.interrupt() }
    func sessionDidDeactivate(_ session: WCSession) {
        visit.interrupt()
        DispatchQueue.main.async { [weak self] in self?.connect() }
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any],
                 replyHandler: @escaping ([String: Any]) -> Void) {
        let received = Date().timeIntervalSince1970
        let ticket = visit.capture()
        let pairedOnReceipt = Self.paired(session)
        // Even an unpaired or otherwise declined tap consumes its ID.
        let action = inbox.receive(message, now: received)
        DispatchQueue.main.async { [weak self] in
            let reply: (Bool) -> Void = { replyHandler(["accepted": $0]) }
            guard let self, let action,
                  pairedOnReceipt, Self.paired(session), self.visit.includes(ticket),
                  UIApplication.shared.applicationState == .active, UIApplication.shared.isProtectedDataAvailable
            else { return reply(false) }
            self.handle(action, visit: ticket, received: received, reply: reply)
        }
    }

    private func handle(_ action: WristAction, visit ticket: UUID?, received: Double,
                        reply: @escaping (Bool) -> Void) {
        // Capacitor can finish loading while its splash still blocks input.
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                  .first(where: { $0.activationState == .foregroundActive }),
              let window = scene.windows.first(where: { $0.isKeyWindow }),
              window.isUserInteractionEnabled, !window.isHidden, window.alpha > 0.01,
              let root = window.rootViewController as? CAPBridgeViewController,
              root.presentedViewController == nil, let page = root.webView,
              page.window === window, page.isUserInteractionEnabled, !page.isHidden, page.alpha > 0.01,
              !page.isLoading, isWatchPage(page.url),
              inbox.isCurrent(action, now: Date().timeIntervalSince1970) else {
            return reply(false)
        }
        // A fixed, local event with typed arguments. No watch-provided script, URL or HTML.
        // The UI must explicitly accept it in the current state. Never queue a future write.
        page.callAsyncJavaScript("""
            if (location.protocol !== 'capacitor:' || location.host !== 'localhost' ||
                location.username || location.password || location.search ||
                !['', '/', '/index.html'].includes(location.pathname) ||
                document.visibilityState !== 'visible' || !document.hasFocus() ||
                window.__wristCurrent?.(received) !== true || Date.now() < expiry - 12000 ||
                Date.now() >= expiry) return false;
            return !window.dispatchEvent(new CustomEvent('watch-quick-action', {
                cancelable: true, detail: { action: name, value: amount }
            }));
            """, arguments: ["name": WristAction.name, "amount": action.value,
                             "received": floor(received * 1000), "expiry": action.expires * 1000],
             in: nil, in: .page) { [weak self] result in
            guard self?.visit.includes(ticket) == true, Date().timeIntervalSince1970 < action.expires
            else { return reply(false) }
            switch result {
            case .success(let response): reply(response as? Bool == true)
            case .failure: reply(false)
            }
        }
    }
    #endif
}
#endif
