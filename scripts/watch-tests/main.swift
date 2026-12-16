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
    let inbox = WristInbox()
    let action = WristAction.message(value: minimum, now: now)!
    let waiting = inbox.receive(action, now: now)!
    precondition(inbox.isCurrent(waiting, now: now))
    precondition(!inbox.isCurrent(waiting, now: now + 10))
    precondition(!inbox.isCurrent(waiting, now: now - 2.01))
    precondition(inbox.receive(action, now: now) == nil)
    precondition(inbox.receive(action, now: now + 10) == nil)
    let reordered = WristInbox()
    let earlier = WristAction.message(value: minimum, now: now - 1)!
    precondition(reordered.receive(action, now: now) != nil)
    precondition(reordered.receive(earlier, now: now) == nil)
    let fresh = WristAction.message(value: minimum, now: now + 1)!
    precondition(reordered.receive(fresh, now: now + 1) != nil)
    let latest = inbox.receive(fresh, now: now + 1)!
    precondition(!inbox.isCurrent(waiting, now: now + 1))
    precondition(inbox.isCurrent(latest, now: now + 1))
    let busy = WristInbox()
    let first = busy.receive(WristAction.message(value: minimum, now: now)!, now: now)!
    for _ in 1..<12 {
        let live = WristAction.message(value: minimum, now: now)!
        precondition(busy.receive(live, now: now) != nil)
    }
    precondition(busy.isCurrent(first, now: now))
    precondition(busy.receive(action, now: now) == nil)
    // A later tap declined at capacity is still live when the first twelve expire.
    let overflow = WristAction.message(value: minimum, now: now + 3)!
    precondition(busy.receive(overflow, now: now + 3) == nil)
    precondition(!busy.isCurrent(first, now: now + 3))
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
    delivery.interrupt()
    precondition(delivery.state == .idle)
    let disconnected = delivery.begin(at: start)!
    delivery.notSent(UUID())
    precondition(delivery.state == .pending)
    delivery.notSent(disconnected)
    delivery.finish(disconnected, accepted: true, at: start)
    precondition(delivery.state == .unavailable)
    delivery.interrupt()
    precondition(delivery.state == .idle)
    let interrupted = delivery.begin(at: start)!
    precondition(delivery.state == .pending && delivery.begin() == nil)
    delivery.interrupt()
    precondition(delivery.state == .retry)
    delivery.interrupt()
    delivery.notSent(interrupted)
    delivery.finish(interrupted, accepted: true, at: start)
    precondition(delivery.state == .retry)
    let first = delivery.begin(at: start)!
    delivery.notSent(disconnected)
    delivery.finish(interrupted, accepted: false, at: start)
    precondition(delivery.state == .pending)
    delivery.finish(first, accepted: true, at: start.advanced(by: .milliseconds(11999)))
    delivery.finish(first, accepted: false, at: start.advanced(by: .seconds(12)))
    delivery.notSent(first)
    precondition(delivery.state == .accepted)
    delivery.interrupt()
    precondition(delivery.state == .idle)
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
print("Verified unsent and unconfirmed requests, watch response shape, deadlines, interruptions and late callbacks.")

precondition(WristAction.name == "practice")
func verifyRound() {
    var round = PhraseRound()
    func tap(_ action: PhraseRound.Action) {
        let shown = round.displayedIDs(active: true, delivery: .idle)
        round.apply(action, from: shown.card, active: true)
    }
    precondition(round.queue.count == 7)
    let original = round.next!.0
    tap(.gotIt)
    precondition(round.next!.0 == original)
    tap(.reveal)
    tap(.repeatLater)
    precondition(round.next!.0 != original)
    for _ in 1...6 { tap(.reveal); tap(.gotIt) }
    precondition(round.next!.0 == original)
    tap(.reveal)
    tap(.gotIt)
    precondition(round.next == nil)
    tap(.reveal)
    precondition(!round.revealed)
}
verifyRound()
print("Verified reveal, repeat queue, completion and empty state.")

func verifyCardControls() {
    var round = PhraseRound()
    var card: UUID? { round.displayedIDs(active: true, delivery: .idle).card }
    let first = card
    let disabled = round.displayedIDs(active: false, delivery: .idle)
    round.apply(.reveal, from: first, active: false)
    round.apply(.reveal, from: disabled.card, active: true)
    precondition(!round.revealed)
    round.apply(.reveal, from: first, active: true)
    let held = card
    round.interrupt()
    round.apply(.gotIt, from: held, active: true)
    round.apply(.repeatLater, from: held, active: true)
    precondition(round.revealed && round.queue == Array(0...6))

    let previous = card
    round.apply(.gotIt, from: previous, active: true)
    round.apply(.reveal, from: first, active: true)
    precondition(!round.revealed)
    round.apply(.reveal, from: card, active: true)
    round.apply(.gotIt, from: previous, active: true)
    round.apply(.repeatLater, from: previous, active: true)
    round.apply(.restart, from: card, active: true)
    precondition(round.revealed && round.queue == Array(1...6))
    round.apply(.gotIt, from: card, active: true)
    for _ in 2...5 {
        round.apply(.reveal, from: card, active: true)
        round.apply(.gotIt, from: card, active: true)
    }
    round.apply(.reveal, from: card, active: true)
    let last = card
    round.apply(.repeatLater, from: last, active: true)
    round.apply(.reveal, from: card, active: true)
    round.apply(.gotIt, from: last, active: true)
    precondition(round.revealed && round.queue == [6])
    round.apply(.gotIt, from: card, active: true)
    let restart = card
    round.interrupt()
    round.apply(.restart, from: restart, active: true)
    precondition(round.next == nil)
    round.apply(.restart, from: card, active: true)
    round.apply(.reveal, from: first, active: true)
    precondition(!round.revealed && round.queue == Array(0...6))
}
verifyCardControls()
print("Verified interrupted and previous card controls stay inactive across reveals, repeats and round restarts.")

func verifyPracticeControls() {
    var round = PhraseRound()
    var delivery = WristDelivery()
    let start = ContinuousClock.now
    var shown: (card: UUID?, phone: UUID?) { round.displayedIDs(active: true, delivery: delivery.state) }
    func canSend(_ id: UUID?, active: Bool = true) -> Bool {
        round.requestPractice(from: id, active: active, delivery: delivery.state)
    }
    let first = shown
    let inactive = round.displayedIDs(active: false, delivery: .idle)
    precondition(!canSend(first.phone, active: false) && !canSend(inactive.phone))
    round.apply(.reveal, from: first.card, active: true)
    precondition(!canSend(first.phone))
    let request = shown.phone
    precondition(canSend(request))
    let disconnected = delivery.begin(at: start)!
    delivery.notSent(disconnected)
    precondition(delivery.state == .unavailable && !canSend(request))
    precondition(round.revealed && round.queue == Array(0...6))
    precondition(canSend(shown.phone))
    let pending = delivery.begin(at: start)!
    let disabled = shown
    precondition(disabled.phone == nil && !canSend(request))
    // A phone timeout must neither revive the disabled control nor block the next offline card.
    round.apply(.gotIt, from: disabled.card, active: true)
    precondition(round.queue.first == 1 && !round.revealed)
    let stillDisabled = shown.phone
    delivery.finish(pending, accepted: true, at: start.advanced(by: .seconds(12)))
    precondition(delivery.state == .retry && !canSend(stillDisabled))
    let retry = shown.phone
    round.interrupt()
    delivery.interrupt()
    precondition(delivery.state == .retry)
    precondition(!canSend(retry) && canSend(shown.phone))
    let old = delivery.begin(at: start)!
    let waiting = shown
    round.interrupt()
    delivery.interrupt()
    precondition(delivery.state == .retry && !canSend(waiting.phone))
    round.apply(.reveal, from: waiting.card, active: true)
    precondition(!round.revealed)
    let fresh = shown.phone
    precondition(canSend(fresh))
    let current = delivery.begin(at: start)!
    delivery.finish(old, accepted: true, at: start)
    precondition(delivery.state == .pending)
    delivery.finish(current, accepted: true, at: start)
    precondition(delivery.state == .accepted && !canSend(fresh))
    round.interrupt()
    delivery.interrupt()
    precondition(delivery.state == .idle)
    precondition(round.queue == Array(1...6) && !round.revealed)
}
verifyPracticeControls()
print("Verified only fresh Practice controls work after disconnection, resume, timeout or a new card.")
