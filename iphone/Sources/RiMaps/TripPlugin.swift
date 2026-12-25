import ActivityKit
import Capacitor
import CoreLocation
import TripShared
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
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    private static let offRoute = 250.0
    private static let arrivedAt = 0.985

    private lazy var location: CLLocationManager = {
        let manager = CLLocationManager()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        manager.distanceFilter = 40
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

    // MARK: Called by the app

    /// A trip is on screen, or none is.
    @objc func plan(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.activity == nil else { return call.resolve() } // a trip is on its way: leave it alone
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
            self.done = 0
            self.playing = nil
            self.lastLeft = nil
            self.startActivity(card)
            if self.activity != nil {
                // Only follow the traveller in the background when there is a live trip to keep up to date.
                self.location.allowsBackgroundLocationUpdates = true
                self.location.showsBackgroundLocationIndicator = true
                self.location.activityType = card.walking ? .fitness : .automotiveNavigation
                self.location.startUpdatingLocation()
            }
            self.publish()
            call.resolve(["live": self.activity != nil])
        }
    }

    @objc func playing(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.playing = call.getInt("index")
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
        done = progress.done >= Self.arrivedAt ? 1 : progress.done
        publish()
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // No position for a moment. The count goes on when the next one comes.
    }

    private func publish() {
        guard var card else { return }
        let left = card.left(at: done)
        let ends = card.ends
        let index = min(playing ?? ends.filter { $0 <= done }.count, card.songs.count - 1)
        let remaining = card.seconds * (1 - done)
        card.state = done >= 1 ? .arrived : .travelling
        card.startedAt = Date(timeIntervalSinceNow: -card.seconds * done)
        self.card = card

        let state = TripAttributes.ContentState(
            left: left, title: index >= 0 ? card.songs[index].title : "", done: done,
            arrival: Date(timeIntervalSinceNow: remaining), arrived: done >= 1
        )
        // After this moment the system shows the count as out of date, in case the app was closed.
        let content = ActivityContent(state: state, staleDate: Date(timeIntervalSinceNow: remaining + 15 * 60))
        if let activity { Task { await activity.update(content) } }

        // Home screen widgets count down by themselves, so they only need to hear about a new song or an arrival.
        if left != lastLeft {
            lastLeft = left
            TripStore.save(card)
            WidgetCenter.shared.reloadAllTimelines()
        }
        if done >= 1 { stop(dismiss: .after(Date(timeIntervalSinceNow: 10 * 60)), final: content) }
    }

    private func startActivity(_ card: TripCard) {
        stop(dismiss: .immediate)
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let state = TripAttributes.ContentState(
            left: card.songs.count, title: card.songs.first?.title ?? "", done: 0,
            arrival: Date(timeIntervalSinceNow: card.seconds), arrived: false
        )
        activity = try? Activity.request(attributes: TripAttributes(card), content: ActivityContent(state: state, staleDate: nil))
    }

    private func stop(dismiss: ActivityUIDismissalPolicy, final: ActivityContent<TripAttributes.ContentState>? = nil) {
        location.stopUpdatingLocation()
        let finished = activity
        activity = nil
        Task {
            await finished?.end(final, dismissalPolicy: dismiss)
            // Any left from a run that was closed halfway
            for old in Activity<TripAttributes>.activities where old.id != finished?.id && old.id != self.activity?.id {
                await old.end(nil, dismissalPolicy: .immediate)
            }
        }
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
