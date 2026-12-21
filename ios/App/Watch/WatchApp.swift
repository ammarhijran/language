import Foundation

struct PhraseRound {
    // The essentials list from Verbuzo's Arabic course, usable without a phone or network.
    static let cards = [
        ("مَرْحَبًا", "marḥaban", "Hello"),
        ("صَبَاحُ الْخَيْرِ", "ṣabāḥ al-khayr", "Good morning"),
        ("مَسَاءُ الْخَيْرِ", "masāʾ al-khayr", "Good evening"),
        ("مَعَ السَّلَامَةِ", "maʿa-s-salāma", "Goodbye"),
        ("شُكْرًا", "shukran", "Thank you"),
        ("نَعَمْ", "naʿam", "Yes"),
        ("لَا", "lā", "No")
    ]
    private(set) var queue = Array(cards.indices)
    private(set) var revealed = false
    var next: (String, String, String)? { queue.first.map { Self.cards[$0] } }

    enum Action { case reveal, gotIt, repeatLater, restart }
    // Even the same word can be shown again on the last repeat or in a new round.
    private var controls = UUID()

    mutating func interrupt() { controls = UUID() }

    // Keep offline practice available during delivery. A phone button shown
    // while disabled has no usable ID, even if its callback runs after timeout.
    func displayedIDs(active: Bool, delivery: WristDelivery.State) -> (card: UUID?, phone: UUID?) {
        guard active else { return (nil, nil) }
        return (controls, delivery == .pending ? nil : controls)
    }

    mutating func apply(_ action: Action, from shown: UUID?, active: Bool) {
        guard active, shown == controls else { return }
        switch action {
        case .reveal:
            guard !revealed, !queue.isEmpty else { return }
            revealed = true
        case .gotIt, .repeatLater:
            guard revealed, !queue.isEmpty else { return }
            let index = queue.removeFirst()
            if action == .repeatLater { queue.append(index) }
            revealed = false
        case .restart:
            guard queue.isEmpty else { return }
            queue = Array(Self.cards.indices)
        }
        controls = UUID()
    }

    mutating func requestPractice(from shown: UUID?, active: Bool, delivery: WristDelivery.State) -> Bool {
        guard active, shown == controls, delivery != .pending else { return false }
        controls = UUID()
        return true
    }
}

#if os(watchOS)
import SwiftUI
import WatchKit

@main
struct VerbuzoWatch: App {
    var body: some Scene { WindowGroup { PocketPractice() } }
}

private struct PocketPractice: View {
    @Environment(\.scenePhase) private var scene
    @StateObject private var link = WristLink.shared
    @State private var round = PhraseRound()
    private let lilac = Color(red: 0.75, green: 0.68, blue: 1.0)

    private var active: Bool {
        scene == .active && WKApplication.shared().applicationState == .active
    }

    private func interrupt() {
        round.interrupt()
        link.interrupt()
    }

    private var phoneStatus: String {
        switch link.delivery {
        case .idle: return ""
        case .pending: return "Requesting practice on iPhone…"
        case .accepted: return "Choose practice on iPhone."
        case .unavailable: return "Request not sent. Connect your iPhone and open Verbuzo."
        case .retry: return "Request unconfirmed. Check Verbuzo on iPhone before trying again."
        }
    }

    var body: some View {
        let shown = round.displayedIDs(active: scene == .active, delivery: link.delivery)
        ScrollView {
            VStack(spacing: 8) {
                Label("Arabic essentials", systemImage: "rectangle.stack").font(.headline).foregroundStyle(lilac)
                if let card = round.next {
                    ProgressView(value: Double(PhraseRound.cards.count - round.queue.count),
                                 total: Double(PhraseRound.cards.count)).tint(lilac)
                    Text(card.0).font(.title2.bold()).fixedSize(horizontal: false, vertical: true)
                        .environment(\.layoutDirection, .rightToLeft)
                        .environment(\.locale, Locale(identifier: "ar"))
                    if round.revealed {
                        Text(card.1).foregroundStyle(lilac)
                        Text(card.2).font(.headline)
                        Button("Got it") { round.apply(.gotIt, from: shown.card, active: active) }
                            .buttonStyle(.borderedProminent).tint(lilac).foregroundStyle(.black)
                        Button("Repeat later") { round.apply(.repeatLater, from: shown.card, active: active) }
                    } else {
                        Button("Reveal") { round.apply(.reveal, from: shown.card, active: active) }
                            .buttonStyle(.borderedProminent).tint(lilac).foregroundStyle(.black)
                    }
                    Text("\(round.queue.count) left on watch").font(.footnote).foregroundStyle(.secondary)
                } else {
                    Image(systemName: "checkmark.circle.fill").font(.title).foregroundStyle(lilac)
                    Text("Round complete")
                    Button("Practice again") { round.apply(.restart, from: shown.card, active: active) }
                }
                Divider()
                Button("Practice on iPhone") {
                    if round.requestPractice(from: shown.phone, active: active, delivery: link.delivery) {
                        link.send(0)
                    }
                }
                .id(shown.phone)
                .disabled(shown.phone == nil)
                .accessibilityValue(Text(phoneStatus))
                if !phoneStatus.isEmpty {
                    Text(phoneStatus).font(.footnote).accessibilityHidden(true)
                }
                Text("Cards stay on this watch.").font(.footnote).foregroundStyle(.secondary)
            }
            .id(shown.card)
            .multilineTextAlignment(.center)
        }
        .disabled(shown.card == nil)
        .onAppear { link.connect() }
        .onChange(of: scene) { _, phase in
            // Keep the local deck. A late phone reply belongs to the previous visit.
            if phase != .active { interrupt() }
        }
        .onDisappear { interrupt() }
    }
}
#endif
