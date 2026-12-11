import SwiftUI
import WidgetKit

private struct Card: TimelineEntry {
    let date: Date
    static let deck = [
        ("Merhaba", "Turkish · Hello"),
        ("Дякую", "Ukrainian · Thank you"),
        ("おはよう", "Japanese · Good morning"),
        ("كيف حالك؟", "Arabic · How are you?"),
        ("Görüşürüz", "Turkish · See you"),
        ("Будь ласка", "Ukrainian · Please"),
        ("また明日", "Japanese · See you tomorrow"),
        ("صباح الخير", "Arabic · Good morning"),
        ("Teşekkürler", "Turkish · Thanks"),
        ("Привіт", "Ukrainian · Hi"),
        ("ありがとう", "Japanese · Thank you"),
        ("إلى اللقاء", "Arabic · Goodbye")
    ]
    var content: (String, String) {
        let calendar = Calendar(identifier: .gregorian)
        let number = calendar.ordinality(of: .day, in: .year, for: date) ?? 1
        return Self.deck[(number - 1) % Self.deck.count]
    }
}

private struct DailyProvider: TimelineProvider {
    func placeholder(in context: Context) -> Card { Card(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (Card) -> Void) {
        completion(placeholder(in: context))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Card>) -> Void) {
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: Date())
        let entries = (0..<8).compactMap { calendar.date(byAdding: .day, value: $0, to: start).map(Card.init(date:)) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

@main
struct DailyWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "com.ammarmahdi.lisan.daily", provider: DailyProvider()) { entry in
            VStack(alignment: .leading, spacing: 6) {
                Label("Verbuzo", systemImage: "text.bubble.fill").font(.caption.bold()).foregroundStyle(Color(red: 0.980, green: 0.867, blue: 0.624))
                Text(entry.content.0).font(.title3.bold())
                Text(entry.content.1).font(.subheadline)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .foregroundStyle(.white)
            .containerBackground(for: .widget) {
                LinearGradient(colors: [Color(red: 0.208, green: 0.094, blue: 0.373), Color(red: 0.388, green: 0.220, blue: 0.580)], startPoint: .topLeading, endPoint: .bottomTrailing)
            }
        }
        .configurationDisplayName("Verbuzo Daily")
        .description("A new phrase to practice each day.")
        .supportedFamilies([.systemMedium])
    }
}
