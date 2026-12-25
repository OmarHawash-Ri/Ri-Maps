import SwiftUI
import TripShared
import WidgetKit

@main
struct RiWidgets: WidgetBundle {
    var body: some Widget {
        TripWidget()
        LiveTrip()
    }
}

struct TripEntry: TimelineEntry {
    let date: Date
    let card: TripCard?
    var done: Double { card?.done(at: date) ?? 0 }
    var left: Int { card?.left(at: done) ?? 0 }
}

struct TripTimeline: TimelineProvider {
    func placeholder(in context: Context) -> TripEntry { TripEntry(date: .now, card: nil) }

    func getSnapshot(in context: Context, completion: @escaping (TripEntry) -> Void) {
        completion(TripEntry(date: .now, card: TripStore.load()))
    }

    /// On the way there is one entry for each song change, so the sign counts down without the app.
    func getTimeline(in context: Context, completion: @escaping (Timeline<TripEntry>) -> Void) {
        let now = Date.now
        guard let card = TripStore.load(), card.state == .travelling, let start = card.startedAt else {
            return completion(Timeline(entries: [TripEntry(date: now, card: TripStore.load())], policy: .never))
        }
        let changes = card.ends.map { start.addingTimeInterval($0 * card.seconds + 1) }.filter { $0 > now }
        completion(Timeline(entries: ([now] + changes.prefix(60)).map { TripEntry(date: $0, card: card) }, policy: .atEnd))
    }
}

struct TripWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Trip", provider: TripTimeline()) { TripWidgetView(entry: $0) }
            .configurationDisplayName("Songs to go")
            .description("Your trip, counted in songs. Works in CarPlay too.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
            .contentMarginsDisabled()
    }
}

struct TripWidgetView: View {
    let entry: TripEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    private var look: Look { Look(theme: entry.card?.theme ?? "auto", scheme: scheme, hyper: entry.card?.hyper ?? false) }

    var body: some View {
        switch family {
        case .accessoryInline:
            if let card = entry.card { Text("\(entry.left) \(songsWord(entry.left)) to \(card.to)") } else { Text("Where to?") }
        case .accessoryCircular:
            Gauge(value: entry.done) { Text("songs") } currentValueLabel: { Text(entry.card == nil ? "?" : "\(entry.left)").font(face(22)) }
                .gaugeStyle(.accessoryCircular)
                .containerBackground(.clear, for: .widget)
                .accessibilityLabel(spoken)
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.card?.to ?? "Where to?").font(face(15)).lineLimit(1)
                Text(entry.card == nil ? "Count it in songs" : "\(entry.left) \(songsWord(entry.left)) to go").font(face(15, bold: false))
                ProgressView(value: entry.done).tint(.white)
            }
            .containerBackground(.clear, for: .widget)
        case .systemMedium:
            HStack(spacing: 0) {
                SignFace(entry: entry, look: look).background(look.sign, in: .rect(cornerRadius: 14)).padding(8)
                NextSongs(entry: entry, look: look).padding(.vertical, 14).padding(.trailing, 14).padding(.leading, 4)
            }
            .containerBackground(look.paper, for: .widget)
        default:
            SignFace(entry: entry, look: look).containerBackground(look.sign, for: .widget)
        }
    }

    private var spoken: String {
        guard let card = entry.card else { return "No trip yet" }
        return "\(entry.left) \(songsWord(entry.left)) to \(card.to)"
    }
}

/// The trip card: where to, and how many songs away it is.
struct SignFace: View {
    let entry: TripEntry
    let look: Look

    private var arrived: Bool { entry.card?.state == .arrived || (entry.card?.state == .travelling && entry.done >= 1) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 6) {
                Text(entry.card?.to ?? "Where to?").font(face(18)).lineLimit(2).minimumScaleFactor(0.75)
                Spacer(minLength: 0)
                Image(systemName: look.night ? "moon.fill" : "sun.max.fill")
                    .font(.system(size: 13)).foregroundStyle(look.night ? Color(hex: "#f1ead0") : Look.brass).accessibilityHidden(true)
            }
            Spacer(minLength: 0)
            HStack(alignment: .lastTextBaseline, spacing: 6) {
                VStack(alignment: .leading, spacing: 0) {
                    if let card = entry.card, !arrived { Text(card.distance).font(face(13, bold: false)).lineLimit(1).minimumScaleFactor(0.7) }
                    Text(arrived ? "You made it" : songsWord(entry.card == nil ? 0 : entry.left)).font(face(15))
                }
                Spacer(minLength: 0)
                Text(entry.card == nil ? "?" : arrived ? "Here" : "\(entry.left)")
                    .font(face(arrived ? 34 : 56)).foregroundStyle(Look.brass).lineLimit(1).minimumScaleFactor(0.5).widgetAccentable()
                    .contentTransition(.numericText(countsDown: true))
            }
            if let card = entry.card {
                RoadStrip(road: TripAttributes.road(of: card), done: entry.done, who: card.state == .travelling ? card.who : nil, look: look, height: 10).padding(.top, 4)
            }
        }
        .foregroundStyle(.white)
        .padding(16)
        .widgetURL(URL(string: "rimaps://trip"))
        .accessibilityElement(children: .combine)
    }
}

/// The songs coming up, each with its number on its own colour of road.
struct NextSongs: View {
    let entry: TripEntry
    let look: Look

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            if let card = entry.card, !card.songs.isEmpty {
                let first = min(card.songs.count - max(1, entry.left), card.songs.count - 1)
                ForEach(Array(card.songs.indices.dropFirst(first).prefix(4)), id: \.self) { i in
                    HStack(spacing: 7) {
                        Text("\(i + 1)").font(face(12)).monospacedDigit()
                            .foregroundStyle(isPale(card.songs[i].colour) ? .black : .white)
                            .frame(minWidth: 22, minHeight: 22).background(Color(hex: card.songs[i].colour), in: .circle)
                        Text(card.songs[i].title).font(face(14, bold: i == first)).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
            } else {
                Text("Pick a place in Ri Maps and see how many songs away it is.").font(face(14, bold: false))
            }
        }
        .foregroundStyle(look.ink)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func isPale(_ hex: String) -> Bool {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0
        return 0.299 * Double(value >> 16 & 255) + 0.587 * Double(value >> 8 & 255) + 0.114 * Double(value & 255) > 110
    }
}
