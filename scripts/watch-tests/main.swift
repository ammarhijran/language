import Foundation

let now = 1_800_000_000.0
let minimum = WristAction.allowed.lowerBound
let maximum = WristAction.allowed.upperBound
precondition(WristAction.message(value: minimum - 1, now: now) == nil)
precondition(WristAction.message(value: maximum + 1, now: now) == nil)
for value in [minimum, maximum] {
    let message = WristAction.message(value: value, now: now)!
    precondition(WristAction(message, now: now)?.value == value)
    precondition(WristAction(message, now: now + 10) == nil)
    precondition(WristAction(message, now: now - 3) == nil)
    for (field, invalid) in [
        ("action", "unknown" as Any), ("value", true), ("value", -1),
        ("value", String(maximum + 1)), ("value", "01"), ("value", "1.0"),
        ("id", "ab"), ("sent", "infinity"), ("sent", "nan"), ("note", "extra")
    ] {
        var copy = message
        copy[field] = invalid
        precondition(WristAction(copy, now: now) == nil, "Accepted invalid \(field)")
    }
}
print("Verified live \(WristAction.name) message format, bounds, lifetime and malformed requests.")

func verifyInbox() {
    var inbox = WristInbox()
    let action = WristAction.message(value: minimum, now: now)!
    precondition(inbox.receive(action, now: now) != nil)
    precondition(inbox.receive(action, now: now) == nil)
    precondition(inbox.receive(action, now: now + 10) == nil)
    var reordered = WristInbox()
    let earlier = WristAction.message(value: minimum, now: now - 1)!
    precondition(reordered.receive(action, now: now) != nil)
    precondition(reordered.receive(earlier, now: now) == nil)
    let fresh = WristAction.message(value: minimum, now: now + 1)!
    precondition(reordered.receive(fresh, now: now + 1) != nil)
    var busy = WristInbox()
    for _ in 0..<12 {
        let live = WristAction.message(value: minimum, now: now)!
        precondition(busy.receive(live, now: now) != nil)
    }
    precondition(busy.receive(action, now: now) == nil)
    // A later tap declined at capacity is still live when the first twelve expire.
    let overflow = WristAction.message(value: minimum, now: now + 3)!
    precondition(busy.receive(overflow, now: now + 3) == nil)
    precondition(busy.receive(overflow, now: now + 10) == nil)
    let after = WristAction.message(value: minimum, now: now + 10)!
    precondition(busy.receive(after, now: now + 10) != nil)
}
verifyInbox()
print("Verified phone duplicate rejection, request limits and expiry.")

func verifyVisit() {
    let visit = WristVisit()
    visit.interrupt()
    precondition(visit.capture() == nil)
    let sleeping = visit.capture()
    precondition(!visit.includes(sleeping))
    visit.enter()
    let first = visit.capture()
    precondition(visit.includes(first) && !visit.includes(sleeping))
    visit.interrupt()
    let newWatch = visit.capture()
    precondition(!visit.includes(first) && visit.includes(newWatch))
    visit.leave()
    precondition(!visit.includes(newWatch))
    precondition(!visit.includes(first))
    let interrupted = visit.capture()
    visit.enter()
    precondition(!visit.includes(first) && !visit.includes(interrupted))
    let next = visit.capture()
    precondition(visit.includes(next))
    // Even if a lifecycle notification was missed, a new activation
    // cannot inherit queued work from an older foreground visit.
    visit.enter()
    precondition(!visit.includes(next) && visit.includes(visit.capture()))
}
verifyVisit()
print("Verified active delivery and rejection across interruption, resume and reactivation.")

func verifyWatchPage() {
    for path in ["", "/", "/index.html", "/#/practice", "/index.html#/train"] {
        precondition(isWatchPage(URL(string: "capacitor://localhost" + path)))
    }
    precondition(!isWatchPage(nil))
    for url in [
        "https://localhost/", "capacitor://other/", "capacitor://localhost:8080/",
        "capacitor://user@localhost/", "capacitor://localhost/second.html",
        "capacitor://localhost/index.html?source=elsewhere", "capacitor://localhost/%69ndex.html"
    ] {
        precondition(!isWatchPage(URL(string: url)))
    }
}
verifyWatchPage()
print("Verified that only the bundled app entry point and its fragment routes are eligible.")

func verifyDelivery() {
    precondition(WristDelivery.accepted(["accepted": true]))
    precondition(WristDelivery.accepted(["accepted": NSNumber(value: true)]))
    for invalid: [String: Any] in [
        [:], ["accepted": false], ["accepted": 1], ["accepted": 1.0],
        ["accepted": "true"], ["accepted": true, "other": "value"]
    ] {
        precondition(!WristDelivery.accepted(invalid))
    }
    let start = ContinuousClock.now
    var delivery = WristDelivery()
    let cancelled = delivery.begin(at: start)!
    precondition(delivery.state == .pending && delivery.begin() == nil)
    delivery.clear()
    delivery.finish(cancelled, accepted: true, at: start)
    precondition(delivery.state == .idle)
    let first = delivery.begin(at: start)!
    delivery.finish(cancelled, accepted: false, at: start)
    precondition(delivery.state == .pending)
    delivery.finish(first, accepted: true, at: start.advanced(by: .milliseconds(11999)))
    delivery.finish(first, accepted: false, at: start.advanced(by: .seconds(12)))
    precondition(delivery.state == .accepted)
    for seconds in [-1, 12, 60] {
        let late = delivery.begin(at: start)!
        delivery.finish(late, accepted: true, at: start.advanced(by: .seconds(seconds)))
        precondition(delivery.state == .retry)
    }
    let retry = delivery.begin(at: start)!
    delivery.finish(retry, accepted: false, at: start)
    delivery.finish(retry, accepted: true, at: start)
    precondition(delivery.state == .retry)
}
verifyDelivery()
print("Verified watch response shape, deadlines, interruption, duplicate callbacks and retry.")

precondition(WristAction.name == "practice")
var round = PhraseRound()
precondition(round.queue.count == 7)
let original = round.next!.0
round.advance(review: false)
precondition(round.next!.0 == original)
round.reveal()
round.advance(review: true)
precondition(round.next!.0 != original)
for _ in 1...6 { round.reveal(); round.advance(review: false) }
precondition(round.next!.0 == original)
round.reveal()
round.advance(review: false)
precondition(round.next == nil)
round.reveal()
precondition(!round.revealed)
print("Verified reveal, repeat queue, completion and empty state.")
