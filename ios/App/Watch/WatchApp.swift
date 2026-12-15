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
    mutating func reveal() { revealed = !queue.isEmpty }
    mutating func advance(review: Bool) {
        guard revealed, !queue.isEmpty else { return }
        let index = queue.removeFirst()
        if review { queue.append(index) }
        revealed = false
    }
}

#if os(watchOS)
import SwiftUI

@main
struct VerbuzoWatch: App {
    var body: some Scene { WindowGroup { PocketPractice() } }
}

private struct PocketPractice: View {
    @Environment(\.scenePhase) private var scene
    @StateObject private var link = WristLink.shared
    @State private var round = PhraseRound()
    private let lilac = Color(red: 0.75, green: 0.68, blue: 1.0)

    private var phoneStatus: String {
        switch link.delivery {
        case .idle: return ""
        case .pending: return "Requesting practice on iPhone…"
        case .accepted: return "Choose practice on iPhone."
        case .retry: return "Open Verbuzo on iPhone and finish your current activity."
        }
    }

    var body: some View {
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
                        Button("Got it") { round.advance(review: false) }
                            .buttonStyle(.borderedProminent).tint(lilac).foregroundStyle(.black)
                        Button("Repeat later") { round.advance(review: true) }
                    } else {
                        Button("Reveal") { round.reveal() }
                            .buttonStyle(.borderedProminent).tint(lilac).foregroundStyle(.black)
                    }
                    Text("\(round.queue.count) left on watch").font(.footnote).foregroundStyle(.secondary)
                } else {
                    Image(systemName: "checkmark.circle.fill").font(.title).foregroundStyle(lilac)
                    Text("Round complete")
                    Button("Practice again") { round = PhraseRound() }
                }
                Divider()
                Button("Practice on iPhone") { link.send(0) }
                    .disabled(scene != .active || link.delivery == .pending)
                    .accessibilityValue(Text(phoneStatus))
                if !phoneStatus.isEmpty {
                    Text(phoneStatus).font(.footnote).accessibilityHidden(true)
                }
                Text("Cards stay on this watch.").font(.footnote).foregroundStyle(.secondary)
            }.multilineTextAlignment(.center)
        }
        .onAppear { link.connect() }
        .onChange(of: scene) { _, phase in
            // Keep the local deck. A late phone reply belongs to the previous visit.
            if phase != .active { link.clear() }
        }
    }
}
#endif
