import ActivityKit
import SwiftUI
import TripShared
import WidgetKit

/// The trip while you travel: lock screen, Dynamic Island, and the CarPlay dashboard.
///
/// Small, the island has the next turn on the left, or the traveller while it is far off, and the songs to go on the
/// right. Opened, each stays on its own side, with the road and the song below.
struct LiveTrip: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TripAttributes.self) { context in
            LiveSign(trip: context.attributes, state: context.state, stale: context.isStale)
        } dynamicIsland: { context in
            let (trip, state) = (context.attributes, context.state)
            let look = Look(theme: "dark", scheme: .dark, hyper: trip.hyper)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    TurnMark(turn: state.arrived ? nil : state.turn, who: trip.who, size: 44)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    SongsToGo(state: state, size: 34)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(headline(trip, state)).font(face(19)).monospacedDigit().contentTransition(.numericText())
                        Text(subline(trip, state)).font(face(14, bold: false)).foregroundStyle(.white.opacity(0.75))
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        SongLine(state: state, stale: context.isStale)
                        RoadStrip(road: state.road, done: state.done, who: trip.who, look: look, height: 9)
                    }
                    .padding(.top, 6)
                }
            } compactLeading: {
                if let turn = state.turn, turn.near, !state.arrived {
                    HStack(spacing: 3) {
                        Image(systemName: turn.symbol).font(.system(size: 13, weight: .bold)).foregroundStyle(Look.brass)
                        Text(turn.away).font(face(14)).monospacedDigit().contentTransition(.numericText())
                    }
                } else {
                    Crossing(who: trip.who, size: 24)
                }
            } compactTrailing: {
                if state.arrived {
                    Image(systemName: "mappin").font(.system(size: 14, weight: .bold)).foregroundStyle(Look.brass)
                } else {
                    HStack(spacing: 2) {
                        Text("\(state.left)").font(face(15)).monospacedDigit().contentTransition(.numericText(countsDown: true))
                        Image(systemName: "music.note").font(.system(size: 11, weight: .bold))
                    }
                    .foregroundStyle(Look.brass)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(state.left) \(songsWord(state.left)) to go")
                }
            } minimal: {
                if let turn = state.turn, turn.near, !state.arrived {
                    Image(systemName: turn.symbol).font(.system(size: 13, weight: .bold)).foregroundStyle(Look.brass)
                } else if state.arrived {
                    Image(systemName: "mappin").font(.system(size: 13, weight: .bold)).foregroundStyle(Look.brass)
                } else {
                    Text("\(state.left)").font(face(15)).foregroundStyle(Look.brass).contentTransition(.numericText(countsDown: true))
                }
            }
            .keylineTint(Color(hex: state.colour))
            .widgetURL(URL(string: "rimaps://trip"))
        }
        .supplementalActivityFamilies([.small]) // what CarPlay and Apple Watch show
    }
}

private func headline(_ trip: TripAttributes, _ state: TripAttributes.ContentState) -> String {
    if state.arrived { return "You’ve arrived" }
    guard let turn = state.turn else { return trip.to }
    return "In \(turn.away)"
}

private func subline(_ trip: TripAttributes, _ state: TripAttributes.ContentState) -> String {
    guard !state.arrived, let turn = state.turn, !turn.road.isEmpty else { return trip.to }
    return turn.road
}

/// The arrow of the next turn, or whoever is travelling when there is none.
struct TurnMark: View {
    let turn: NextTurn?
    let who: String
    let size: CGFloat

    var body: some View {
        if let turn {
            Image(systemName: turn.symbol)
                .font(.system(size: size * 0.5, weight: .bold))
                .foregroundStyle(Color(hex: "#16181d"))
                .frame(width: size, height: size)
                .background(Look.brass, in: .rect(cornerRadius: size * 0.3))
                .accessibilityHidden(true)
        } else {
            Crossing(who: who, size: size)
        }
    }
}

struct SongsToGo: View {
    let state: TripAttributes.ContentState
    let size: CGFloat

    var body: some View {
        if state.arrived {
            Image(systemName: "mappin").font(.system(size: size * 0.7, weight: .bold)).foregroundStyle(Look.brass)
        } else {
            VStack(spacing: -3) {
                Text("\(state.left)").font(face(size)).foregroundStyle(Look.brass).contentTransition(.numericText(countsDown: true))
                Text(songsWord(state.left)).font(face(12)).foregroundStyle(.white.opacity(0.75))
            }
            .lineLimit(1)
        }
    }
}

/// The song playing, marked with its own colour of road, and when you get there.
struct SongLine: View {
    let state: TripAttributes.ContentState
    let stale: Bool

    var body: some View {
        HStack(spacing: 7) {
            if stale, !state.arrived {
                Text("Open Ri Maps to go on counting")
            } else {
                if !state.title.isEmpty, !state.arrived {
                    RoundedRectangle(cornerRadius: 2).fill(Color(hex: state.colour)).frame(width: 4, height: 15)
                    Text(state.title)
                }
                Spacer(minLength: 8)
                if !state.arrived { Text(state.arrival, style: state.arrival.timeIntervalSinceNow > 20 * 3600 ? .date : .time).monospacedDigit().foregroundStyle(.white.opacity(0.75)).fixedSize() }
            }
        }
        .font(face(14, bold: false))
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct LiveSign: View {
    let trip: TripAttributes
    let state: TripAttributes.ContentState
    let stale: Bool
    @Environment(\.activityFamily) private var family
    @Environment(\.colorScheme) private var scheme

    private var look: Look { Look(theme: trip.theme, scheme: scheme, hyper: trip.hyper) }
    private var compact: Bool { family == .small }

    var body: some View {
        VStack(alignment: .leading, spacing: compact ? 5 : 10) {
            HStack(spacing: compact ? 8 : 12) {
                TurnMark(turn: state.arrived ? nil : state.turn, who: trip.who, size: compact ? 34 : 46)
                VStack(alignment: .leading, spacing: 0) {
                    Text(headline(trip, state)).font(face(compact ? 17 : 21)).monospacedDigit().contentTransition(.numericText())
                    Text(subline(trip, state)).font(face(compact ? 13 : 15, bold: false)).foregroundStyle(.white.opacity(0.75))
                }
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                Spacer(minLength: 0)
                SongsToGo(state: state, size: compact ? 28 : 36)
            }
            if !compact { SongLine(state: state, stale: stale) }
            RoadStrip(road: state.road, done: state.done, who: trip.who, look: look, height: compact ? 7 : 10)
        }
        .foregroundStyle(.white)
        .padding(compact ? 10 : 14)
        .activityBackgroundTint(look.sign)
        .activitySystemActionForegroundColor(.white)
        .accessibilityElement(children: .combine)
    }
}
