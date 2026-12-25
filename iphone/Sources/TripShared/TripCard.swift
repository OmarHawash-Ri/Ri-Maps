import ActivityKit
import Foundation

/// What the app tells the widgets about the current trip.
public struct TripCard: Codable, Hashable, Sendable {
    public struct Song: Codable, Hashable, Sendable {
        public var title: String
        public var seconds: Double
        /// The song's stretch of road, as "#rrggbb".
        public var colour: String
    }

    public enum State: String, Codable, Sendable { case planned, travelling, arrived }

    public var to: String
    public var distance: String
    public var songs: [Song]
    public var walking: Bool
    public var hyper: Bool
    /// A traveller's name, such as "cat", or an emoji.
    public var who: String
    /// "auto", "light" or "dark".
    public var theme: String
    public var state: State
    /// When the first song began, moved as the traveller gets ahead or falls behind.
    public var startedAt: Date?

    public var seconds: Double { songs.reduce(0) { $0 + $1.seconds } }

    /// Where each song ends, 0 to 1 along the trip.
    public var ends: [Double] {
        let total = max(1, seconds)
        var sum = 0.0
        return songs.map { sum += $0.seconds; return sum / total }
    }

    /// Songs still to hear, counting the current one.
    public func left(at done: Double) -> Int {
        done >= 1 ? 0 : songs.count - ends.dropLast().filter { $0 <= done }.count
    }

    public func done(at date: Date) -> Double {
        guard state != .arrived else { return 1 }
        guard state == .travelling, let startedAt else { return 0 }
        return min(1, max(0, date.timeIntervalSince(startedAt) / max(1, seconds)))
    }
}

/// The one place the app and its widgets both can read.
public enum TripStore {
    private static var file: URL? {
        // Signing with a personal account puts a prefix on the app's name, and the same one on the group.
        var app = Bundle.main.bundleIdentifier ?? "com.rimaps.app"
        if app.hasSuffix(".RiWidget") { app.removeLast(".RiWidget".count) }
        return FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: "group.\(app)")?
            .appendingPathComponent("trip.json")
    }

    public static func load() -> TripCard? {
        guard let file, let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(TripCard.self, from: data)
    }

    /// False when the shared place isn't available, for example if the app was signed without it.
    @discardableResult
    public static func save(_ card: TripCard?) -> Bool {
        guard let file else { return false }
        guard let card else {
            try? FileManager.default.removeItem(at: file)
            return true
        }
        guard let data = try? JSONEncoder().encode(card) else { return false }
        return (try? data.write(to: file, options: .atomic)) != nil
    }
}

/// The live trip on the lock screen, in the Dynamic Island and in CarPlay.
public struct TripAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable, Sendable {
        public var left: Int
        public var title: String
        public var done: Double
        public var arrival: Date
        public var arrived: Bool
        public init(left: Int, title: String, done: Double, arrival: Date, arrived: Bool) {
            self.left = left
            self.title = title
            self.done = done
            self.arrival = arrival
            self.arrived = arrived
        }
    }

    public var to: String
    public var who: String
    public var walking: Bool
    public var hyper: Bool
    public var theme: String
    /// At most 24 stretches, because Apple allows a live trip only 4 KB.
    public var road: [Stretch]

    public struct Stretch: Codable, Hashable, Sendable {
        public var share: Double
        public var colour: String
    }

    public init(_ card: TripCard) {
        to = card.to
        who = card.who
        walking = card.walking
        hyper = card.hyper
        theme = card.theme
        road = Self.road(of: card)
    }

    /// The trip as coloured stretches. On long trips, neighbouring songs of one shade are drawn together.
    public static func road(of card: TripCard) -> [Stretch] {
        let total = max(1, card.seconds)
        return card.songs.reduce(into: []) { road, song in
            let share = song.seconds / total
            if card.songs.count > 24, road.last?.colour == song.colour {
                road[road.count - 1].share += share
            } else {
                road.append(Stretch(share: share, colour: song.colour))
            }
        }
    }
}
