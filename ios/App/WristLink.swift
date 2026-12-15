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
struct WristInbox {
    private var received: [UUID: Double] = [:]

    mutating func receive(_ fields: [String: Any], now: Double) -> WristAction? {
        guard let action = WristAction(fields, now: now) else { return nil }
        received = received.filter { $0.value > now }
        guard received[action.id] == nil, received.count < 12 else { return nil }
        received[action.id] = action.expires
        return action
    }
}

#if !os(iOS)
import CoreFoundation

// The main queue can be suspended. Never infer freshness from which callback
// runs first. Only a matching, live request can change the visible result.
struct WristDelivery {
    enum State { case idle, pending, accepted, retry }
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

    mutating func clear() {
        pending = nil
        state = .idle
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

    func clear() { request.clear() }

    func send(_ value: Int) {
        guard let ticket = request.begin() else { return }
        connect()
        guard WCSession.isSupported(), WCSession.default.activationState == .activated,
              WCSession.default.isReachable,
              let message = WristAction.message(value: value, now: Date().timeIntervalSince1970) else {
            request.finish(ticket, accepted: false)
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
    private var inbox = WristInbox()

    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) {
        DispatchQueue.main.async { [weak self] in self?.connect() }
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any],
                 replyHandler: @escaping ([String: Any]) -> Void) {
        DispatchQueue.main.async { [weak self] in
            let now = Date().timeIntervalSince1970
            let reply: (Bool) -> Void = { replyHandler(["accepted": $0]) }
            guard let self, session.activationState == .activated, session.isPaired, session.isWatchAppInstalled,
                  let action = self.inbox.receive(message, now: now),
                  UIApplication.shared.applicationState == .active, UIApplication.shared.isProtectedDataAvailable
            else { return reply(false) }
            self.handle(action, reply: reply)
        }
    }

    private func handle(_ action: WristAction, reply: @escaping (Bool) -> Void) {
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                  .first(where: { $0.activationState == .foregroundActive }),
              let root = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController as? CAPBridgeViewController,
              root.presentedViewController == nil, let page = root.webView,
              !page.isLoading, page.url?.scheme == "capacitor", page.url?.host == "localhost" else {
            return reply(false)
        }
        // A fixed, local event with typed arguments. No watch-provided script, URL or HTML.
        // The UI must explicitly accept it in the current state. Never queue a future write.
        page.callAsyncJavaScript("""
            if (location.protocol !== 'capacitor:' || location.hostname !== 'localhost' ||
                document.hidden || !document.hasFocus() || Date.now() < expiry - 12000 ||
                Date.now() >= expiry) return false;
            return !window.dispatchEvent(new CustomEvent('watch-quick-action', {
                cancelable: true, detail: { action: name, value: amount }
            }));
            """, arguments: ["name": WristAction.name, "amount": action.value, "expiry": action.expires * 1000],
             in: nil, in: .page) { result in
            switch result {
            case .success(let response): reply(response as? Bool == true)
            case .failure: reply(false)
            }
        }
    }
    #endif
}
#endif
