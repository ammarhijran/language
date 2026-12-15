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
