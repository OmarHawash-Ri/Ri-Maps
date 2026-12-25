import ActivityKit
import SwiftUI
import TripShared
import WidgetKit

/// The trip while you travel: lock screen, Dynamic Island, and the CarPlay dashboard.
struct LiveTrip: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TripAttributes.self) { context in
            LiveSign(trip: context.attributes, state: context.state, stale: context.isStale)
        } dynamicIsland: { context in
            let look = Look(theme: "dark", scheme: .dark, hyper: context.attributes.hyper)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Crossing(who: context.attributes.who, size: 40) }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.arrived ? "Here" : "\(context.state.left)").font(face(context.state.arrived ? 24 : 38)).contentTransition(.numericText(countsDown: true))
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 0) {
                        Text(context.attributes.to).font(face(17)).lineLimit(1)
                        Text(context.state.arrived ? "You made it" : "\(songsWord(context.state.left)) to go").font(face(13, bold: false))
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        RoadStrip(road: context.attributes.road, done: context.state.done, who: nil, look: look, height: 10)
                        if !context.state.title.isEmpty, !context.state.arrived { Text(context.state.title).font(face(13, bold: false)).lineLimit(1) }
                    }
                }
            } compactLeading: {
                Crossing(who: context.attributes.who, size: 24)
            } compactTrailing: {
                Text(context.state.arrived ? "Here" : "\(context.state.left)").font(face(16)).foregroundStyle(Look.brass).contentTransition(.numericText(countsDown: true))
            } minimal: {
                Text(context.state.arrived ? "✓" : "\(context.state.left)").font(face(15)).foregroundStyle(Look.brass)
            }
            .widgetURL(URL(string: "rimaps://trip"))
        }
        .supplementalActivityFamilies([.small]) // what CarPlay and Apple Watch show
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
        VStack(alignment: .leading, spacing: compact ? 4 : 8) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(trip.to).font(face(compact ? 17 : 21)).lineLimit(compact ? 1 : 2).minimumScaleFactor(0.75)
                    if state.arrived {
                        Text("You made it").font(face(14, bold: false))
                    } else if stale {
                        Text("Open Ri Maps to go on counting").font(face(13, bold: false)).lineLimit(1)
                    } else {
                        if !compact, !state.title.isEmpty { Text(state.title).font(face(14, bold: false)).lineLimit(1) }
                        Text("There at \(Text(state.arrival, style: .time))").font(face(14, bold: false)).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: compact ? -4 : -6) {
                    Text(state.arrived ? "Here" : "\(state.left)").font(face(state.arrived ? 28 : compact ? 38 : 50)).foregroundStyle(Look.brass).contentTransition(.numericText(countsDown: true))
                    if !state.arrived { Text("\(songsWord(state.left)) to go").font(face(compact ? 11 : 13)) }
                }
            }
            RoadStrip(road: trip.road, done: state.done, who: trip.who, look: look, height: compact ? 8 : 11)
        }
        .foregroundStyle(.white)
        .padding(compact ? 12 : 18)
        .activityBackgroundTint(look.sign)
        .activitySystemActionForegroundColor(.white)
        .accessibilityElement(children: .combine)
    }
}
