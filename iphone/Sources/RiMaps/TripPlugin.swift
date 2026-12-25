import ActivityKit
import Capacitor
import CoreLocation
import OSLog
import TripShared
import UIKit
import WidgetKit

/// Keeps the widgets and the live trip up to date, also while the app is in the background or the screen is off.
@objc(TripPlugin)
final class TripPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    let identifier = "TripPlugin"
    let jsName = "Trip"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "plan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "moved", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    private static let offRoute = 250.0
    private static let log = Logger(subsystem: "com.rimaps.app", category: "live trip")

    private lazy var location: CLLocationManager = {
        let manager = CLLocationManager()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        manager.distanceFilter = 20
        manager.pausesLocationUpdatesAutomatically = false
        return manager
    }()
    private var activity: Activity<TripAttributes>?
    private var card: TripCard?
    private var route: Route?
    private var done = 0.0
    /// The song the app says is playing, when it plays the music itself.
    private var playing: Int?
    private var lastLeft: Int?
    private var turns: [Turn] = []
    private var metres = 0.0
    private var miles = false
    private var speed = 0.0
    /// What the live trip shows now, so that nothing is sent twice.
    private var shown: TripAttributes.ContentState?
    /// Turns that have already popped out of the Dynamic Island.
    private var called = Set<Double>()

    struct Turn {
        /// Its share of the route, 0 to 1.
        var at: Double
        var symbol: String
        var road: String
    }

    // MARK: Called by the app

    /// A trip is on screen, or none is.
    @objc func plan(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.activity == nil else { return call.resolve() } // a trip is on its way: leave it alone
            self.stop(dismiss: .immediate) // one left over from a run that was closed on the way
            let shared = TripStore.save(self.decode(call))
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve(["shared": shared])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard var card = self.decode(call), let points = call.getArray("line") as? [[Double]] else {
                return call.reject("The trip could not be read")
            }
            card.state = .travelling
            card.startedAt = .now
            self.card = card
            self.route = Route(points)
            self.metres = call.getDouble("metres") ?? 0
            self.miles = call.getBool("miles") ?? false
            self.turns = (call.getArray("turns") as? [[String: Any]] ?? []).compactMap {
                guard let at = $0["at"] as? Double, let symbol = $0["symbol"] as? String else { return nil }
                return Turn(at: at, symbol: symbol, road: String(($0["road"] as? String ?? "").prefix(60)))
            }
            self.done = 0
            self.playing = nil
            self.lastLeft = nil
            self.shown = nil
            self.called = []
            let trouble = self.startActivity(card)
            if call.getBool("pretend") ?? false {
                // A trip that isn't really happening: the app says where the car is, not the phone.
                self.location.stopUpdatingLocation()
            } else if self.activity != nil {
                // Only follow the traveller in the background when there is a live trip to keep up to date.
                self.location.allowsBackgroundLocationUpdates = true
                self.location.showsBackgroundLocationIndicator = true
                self.location.activityType = card.walking ? .fitness : .automotiveNavigation
                self.location.startUpdatingLocation()
            }
            self.publish()
            call.resolve(["live": self.activity != nil, "why": trouble ?? ""])
        }
    }

    @objc func playing(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.playing = call.getInt("index")
            self.publish()
            call.resolve()
        }
    }

    /// Where the car is on a pretend trip, 0 to 1.
    @objc func moved(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.done = min(1, max(0, call.getDouble("done") ?? 0))
            self.publish()
            call.resolve()
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.stop(dismiss: .immediate)
            TripStore.save(nil)
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve()
        }
    }

    // MARK: On the way

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let here = locations.last, here.horizontalAccuracy < 200, let route, card != nil else { return }
        let progress = route.progress(at: here.coordinate)
        guard progress.off <= Self.offRoute else { return } // off the route, keep the last count
        speed = max(0, here.speed)
        // By distance: a share of a long trip is kilometres.
        let left = metres * (1 - progress.done)
        done = progress.done >= 1 || (metres > 0 && left < (card?.walking == true ? 25 : 45)) ? 1 : progress.done
        publish()
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // No position for a moment. The count goes on when the next one comes.
    }

    private func publish() {
        guard var card else { return }
        let left = card.left(at: done)
        card.state = done >= 1 ? .arrived : .travelling
        card.startedAt = Date(timeIntervalSinceNow: -card.seconds * done)
        self.card = card

        let state = self.state(of: card)
        // After this moment the system shows the count as out of date, in case the app was closed.
        let content = ActivityContent(state: state, staleDate: state.arrival.addingTimeInterval(15 * 60))
        if let activity, !same(state, shown) || state.arrived {
            shown = state
            let alert = self.alert(for: state, to: card.to)
            Task { await activity.update(content, alertConfiguration: alert) }
        }

        // Home screen widgets count down by themselves, so they only need to hear about a new song or an arrival.
        if left != lastLeft {
            lastLeft = left
            TripStore.save(card)
            WidgetCenter.shared.reloadAllTimelines()
        }
        if done >= 1 { stop(dismiss: .after(Date(timeIntervalSinceNow: 5 * 60)), final: content) }
    }

    private func state(of card: TripCard) -> TripAttributes.ContentState {
        let index = min(playing ?? card.ends.filter { $0 <= done }.count, card.songs.count - 1)
        let song = index >= 0 ? card.songs[index] : nil
        return TripAttributes.ContentState(
            left: card.left(at: done), title: String((song?.title ?? "").prefix(80)), colour: song?.colour ?? "#d6b36a",
            done: (done * 1000).rounded() / 1000, arrival: Date(timeIntervalSinceNow: card.seconds * (1 - done)), arrived: done >= 1,
            turn: nextTurn(walking: card.walking), road: TripAttributes.road(of: card)
        )
    }

    private func away(_ turn: Turn) -> Double { max(0, (turn.at - done) * metres) }

    private func nextTurn(walking: Bool) -> NextTurn? {
        guard metres > 0, let turn = turns.first(where: { $0.at > done }) else { return nil }
        return NextTurn(symbol: turn.symbol, road: turn.road, away: NextTurn.say(away(turn), miles: miles), near: away(turn) < (walking ? 150 : 1000))
    }

    /// Nothing worth drawing again: the time of arrival slides by a second or two with every position.
    private func same(_ a: TripAttributes.ContentState, _ b: TripAttributes.ContentState?) -> Bool {
        guard var b, abs(a.arrival.timeIntervalSince(b.arrival)) < 45 else { return false }
        b.arrival = a.arrival
        return a == b
    }

    /// A turn coming up, or the arrival, opens the Dynamic Island for a moment and lights the screen. Each happens once,
    /// and only while another app or the lock screen is in front. Turns are silent, because the voice says them.
    private func alert(for state: TripAttributes.ContentState, to: String) -> AlertConfiguration? {
        guard UIApplication.shared.applicationState != .active else { return nil }
        if state.arrived { return AlertConfiguration(title: "You’ve arrived", body: "\(to)", sound: .default) }
        guard let next = state.turn, let turn = turns.first(where: { $0.at > done }), !called.contains(turn.at),
              away(turn) < (card?.walking == true ? 60 : max(200, speed * 16)) else { return nil }
        called.insert(turn.at)
        return AlertConfiguration(title: "In \(next.away)", body: "\(next.road.isEmpty ? to : next.road)", sound: .named("silence.caf"))
    }

    /// Says what went wrong, if it did.
    private func startActivity(_ card: TripCard) -> String? {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            Self.log.error("Live Activities are off for this app")
            return "off"
        }
        // A new route on the same trip goes on in the same live trip. Starting another isn't allowed from the background.
        let all = Activity<TripAttributes>.activities
        let attributes = TripAttributes(card)
        let mine = all.first { $0.attributes == attributes && ($0.activityState == .active || $0.activityState == .stale) }
        // Listed before a new one is asked for, so that one can never be among them.
        let old = all.filter { $0.id != mine?.id }
        Task { for one in old { await one.end(nil, dismissalPolicy: .immediate) } }
        activity = mine
        if mine != nil { return nil }
        do {
            let state = self.state(of: card)
            activity = try Activity.request(attributes: attributes, content: ActivityContent(state: state, staleDate: state.arrival.addingTimeInterval(15 * 60)))
            shown = state
            Self.log.notice("Live trip started")
            return nil
        } catch {
            Self.log.error("Live trip refused: \(String(describing: error), privacy: .public)")
            return String(describing: error)
        }
    }

    private func stop(dismiss: ActivityUIDismissalPolicy, final: ActivityContent<TripAttributes.ContentState>? = nil) {
        location.stopUpdatingLocation()
        location.allowsBackgroundLocationUpdates = false
        let finished = activity.map { [$0] } ?? (final == nil ? Activity<TripAttributes>.activities : [])
        activity = nil
        shown = nil
        Task { for one in finished { await one.end(final, dismissalPolicy: dismiss) } }
    }

    private func decode(_ call: CAPPluginCall) -> TripCard? {
        guard let json = call.getString("card") else { return nil }
        return try? JSONDecoder().decode(TripCard.self, from: Data(json.utf8))
    }
}

/// The route as the app drew it, to tell how far along a position is.
struct Route {
    private let points: [CLLocationCoordinate2D]
    private let distances: [Double]

    init?(_ line: [[Double]]) {
        let points = line.compactMap { $0.count == 2 ? CLLocationCoordinate2D(latitude: $0[1], longitude: $0[0]) : nil }
        guard points.count > 1 else { return nil }
        self.points = points
        var sum = 0.0
        distances = [0] + zip(points, points.dropFirst()).map { a, b in
            sum += Self.metres(a, b)
            return sum
        }
    }

    func progress(at here: CLLocationCoordinate2D) -> (done: Double, off: Double) {
        let squeeze = cos(here.latitude * .pi / 180)
        var best = (done: 0.0, off: Double.infinity)
        for i in 1..<points.count {
            let (a, b) = (points[i - 1], points[i])
            let (dx, dy) = ((b.longitude - a.longitude) * squeeze, b.latitude - a.latitude)
            let length = dx * dx + dy * dy
            let along = ((here.longitude - a.longitude) * squeeze * dx + (here.latitude - a.latitude) * dy) / max(length, .leastNonzeroMagnitude)
            let t = length > 0 ? min(1, max(0, along)) : 0
            let nearest = CLLocationCoordinate2D(latitude: a.latitude + dy * t, longitude: a.longitude + (b.longitude - a.longitude) * t)
            let off = Self.metres(here, nearest)
            if off < best.off {
                best = ((distances[i - 1] + (distances[i] - distances[i - 1]) * t) / max(1, distances[distances.count - 1]), off)
            }
        }
        return best
    }

    private static func metres(_ a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D) -> Double {
        let radians = Double.pi / 180
        let h = pow(sin((b.latitude - a.latitude) * radians / 2), 2)
            + cos(a.latitude * radians) * cos(b.latitude * radians) * pow(sin((b.longitude - a.longitude) * radians / 2), 2)
        return 12_742_000 * asin(sqrt(h))
    }
}
