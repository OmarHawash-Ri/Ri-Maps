import SwiftUI
import TripShared

/// The same colours as the app: a graphite card with one brass accent, on white by day and on charcoal by night.
struct Look {
    let night: Bool
    let hyper: Bool

    init(theme: String, scheme: ColorScheme, hyper: Bool) {
        night = theme == "dark" || (theme != "light" && scheme == .dark)
        self.hyper = hyper
    }

    var sign: Color {
        switch (hyper, night) {
        case (true, false): Color(hex: "#8c3f1d")
        case (true, true): Color(hex: "#6b2f15")
        case (false, false): Color(hex: "#16181d")
        case (false, true): Color(hex: "#101216")
        }
    }
    var paper: Color { Color(hex: night ? "#16181c" : "#ffffff") }
    var ink: Color { Color(hex: night ? "#f2f1ee" : "#14161a") }
    var asphalt: Color { Color(hex: night ? "#000000" : "#2b2e36") }
    static let brass = Color(hex: "#d6b36a")
}

extension Color {
    init(hex: String) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(red: Double(value >> 16 & 255) / 255, green: Double(value >> 8 & 255) / 255, blue: Double(value & 255) / 255)
    }
}

/// The phone's own type, as in the app.
func face(_ size: CGFloat, bold: Bool = true) -> Font {
    .system(size: size, weight: bold ? .semibold : .regular)
}

func songsWord(_ n: Int) -> String { n == 1 ? "song" : "songs" }

/// Whoever is travelling, on a round marker.
struct Crossing: View {
    let who: String
    var size: CGFloat = 26

    private var symbol: String? {
        [
            "car": "car.fill", "walker": "figure.walk", "bike": "bicycle", "motorbike": "motorcycle.fill", "bus": "bus.fill",
            "truck": "truck.box.fill", "cat": "cat.fill", "dog": "dog.fill", "rabbit": "hare.fill", "turtle": "tortoise.fill",
            "snail": "tortoise.fill", "rocket": "paperplane.fill",
        ][who]
    }

    var body: some View {
        ZStack {
            Circle()
                .fill(.white)
                .stroke(Look.brass, lineWidth: size * 0.07)
                .frame(width: size * 0.86, height: size * 0.86)
            if let symbol {
                Image(systemName: symbol).font(.system(size: size * 0.4, weight: .semibold)).foregroundStyle(Color(hex: "#16181d"))
            } else {
                Text(who).font(.system(size: size * 0.44))
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// The trip as a strip of road, one stretch per song, with the traveller on it.
struct RoadStrip: View {
    let road: [TripAttributes.Stretch]
    let done: Double
    let who: String?
    let look: Look
    var height: CGFloat = 12

    var body: some View {
        GeometryReader { area in
            let gap = road.count > 12 ? 0 : 1.5
            let room = area.size.width - 4 - gap * CGFloat(max(0, road.count - 1))
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 3).fill(look.asphalt)
                HStack(spacing: gap) {
                    ForEach(Array(road.enumerated()), id: \.offset) { _, stretch in
                        Rectangle().fill(Color(hex: stretch.colour)).frame(width: max(0, room * stretch.share))
                    }
                }
                .padding(2)
                if let who {
                    let size = height * 2.1
                    Crossing(who: who, size: size).offset(x: min(area.size.width - size, max(0, area.size.width * done - size / 2)))
                }
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}
