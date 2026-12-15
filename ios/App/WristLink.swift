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
              let rawID = fields["id"] as? String, rawID.count == 36, let id = UUID(uuidString: rawID),
              let raw = fields["value"] as? String, raw.count <= 8,
              let value = Int(raw), raw == String(value), Self.allowed.contains(value),
              let stamp = fields["sent"] as? String, stamp.count <= 25,
              let sent = Double(stamp), now.isFinite, sent.isFinite,
              now >= sent - 2, now < sent + 10 else { return nil }
        self.id = id
        self.value = value
        self.expires = sent + 10
    }
}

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

    func connect() {
        #if os(iOS)
        guard !ProcessInfo.processInfo.isiOSAppOnMac, UIDevice.current.userInterfaceIdiom == .phone else { return }
        #endif
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.delegate == nil {
            session.delegate = self
            session.activate()
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}

    #if os(watchOS)
    enum Delivery { case idle, pending, accepted, retry }
    @Published private(set) var delivery = Delivery.idle
    private var pending: UUID?

    func clear() {
        pending = nil
        delivery = .idle
    }

    func send(_ value: Int) {
        guard pending == nil else { return }
        connect()
        guard WCSession.isSupported(), WCSession.default.activationState == .activated,
              WCSession.default.isReachable,
              let message = WristAction.message(value: value, now: Date().timeIntervalSince1970) else {
            delivery = .retry
            return
        }
        let ticket = UUID()
        pending = ticket
        delivery = .pending
        func finish(_ result: Bool) {
            DispatchQueue.main.async { [weak self] in
                guard let self, self.pending == ticket else { return }
                self.pending = nil
                self.delivery = result ? .accepted : .retry
            }
        }
        WCSession.default.sendMessage(message, replyHandler: { response in
            finish(response["accepted"] as? Bool == true)
        }, errorHandler: { _ in finish(false) })
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { finish(false) }
    }
    #else
    private var received: [UUID: Double] = [:]

    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any],
                 replyHandler: @escaping ([String: Any]) -> Void) {
        DispatchQueue.main.async { [weak self] in
            let now = Date().timeIntervalSince1970
            let reply: (Bool) -> Void = { replyHandler(["accepted": $0]) }
            guard let self, session.activationState == .activated, session.isPaired, session.isWatchAppInstalled,
                  UIApplication.shared.applicationState == .active, UIApplication.shared.isProtectedDataAvailable,
                  let action = WristAction(message, now: now) else { return reply(false) }
            self.received = self.received.filter { $0.value > now }
            guard self.received[action.id] == nil, self.received.count < 12 else { return reply(false) }
            self.received[action.id] = action.expires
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
                document.hidden || Date.now() >= expiry) return false;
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
