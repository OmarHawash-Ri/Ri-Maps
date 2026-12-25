import Capacitor
import MapKit
import UIKit
import WebKit

/// The web view the app runs in. Where Apple's map shows through it, touches go to the map.
final class RiWebView: WKWebView {
    /// Where the map is, and what sits on top of it, in this view's points.
    var hole = CGRect.null
    var covers: [CGRect] = []

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if hole.contains(point), !covers.contains(where: { $0.contains(point) }) { return nil }
        return super.hitTest(point, with: event)
    }
}

/// The app's screens, with room underneath them for Apple's map.
final class RootViewController: UIViewController {
    private let web = RiViewController()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        addChild(web)
        web.view.frame = view.bounds
        web.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(web.view)
        web.didMove(toParent: self)
    }

    override var childForStatusBarStyle: UIViewController? { web }
    override var childForStatusBarHidden: UIViewController? { web }
    override var childForHomeIndicatorAutoHidden: UIViewController? { web }
}

final class RiLine: MKPolyline {
    var colour = UIColor(red: 74 / 255, green: 99 / 255, blue: 168 / 255, alpha: 1)
    var width: CGFloat = 6
}

/// Apple's own map for the iPhone app. It needs no key, and draws what `src/map/apple.ts` asks for.
final class NativeMapPlugin: CAPPlugin, CAPBridgedPlugin, MKMapViewDelegate, UIGestureRecognizerDelegate {
    let identifier = "NativeMapPlugin"
    let jsName = "NativeMap"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "layout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "style", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "route", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fit", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "look", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "follow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "search", returnType: CAPPluginReturnPromise),
    ]

    private var map: MKMapView?
    private var web: RiWebView? { bridge?.webView as? RiWebView }

    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let web = self.web, let parent = web.superview else { return call.reject("The map could not be shown") }
            let map = self.map ?? self.makeMap(in: parent)
            parent.insertSubview(map, belowSubview: web)
            map.isHidden = false
            self.seeThrough(web, true)
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.map?.isHidden = true
            if let web = self.web {
                web.hole = .null
                web.covers = []
                self.seeThrough(web, false)
            }
            call.resolve()
        }
    }

    @objc func layout(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let map = self.map, let web = self.web, let frame = Self.rect(call.getArray("frame")) else { return call.resolve() }
            web.hole = frame
            web.covers = (call.getArray("covers") as? [[Any]] ?? []).compactMap { Self.rect($0) }
            let placed = web.convert(frame, to: map.superview)
            if map.frame != placed {
                // The sheet uncovers more or less of the map. What was showing stays put, as if the map went on underneath.
                let old = map.frame, shown = map.visibleMapRect
                let stays = old.origin == placed.origin && old.width == placed.width && old.height > 0 && map.camera.heading == 0
                map.frame = placed
                map.layoutIfNeeded()
                if stays {
                    let size = MKMapSize(width: shown.width, height: shown.height * placed.height / old.height)
                    map.setVisibleMapRect(MKMapRect(origin: shown.origin, size: size), animated: false)
                }
            }
            call.resolve()
            self.report("settle")
        }
    }

    @objc func style(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let map = self.map else { return call.resolve() }
            map.overrideUserInterfaceStyle = call.getBool("dark") == true ? .dark : .light
            map.showsTraffic = call.getBool("traffic") == true
            call.resolve()
        }
    }

    @objc func route(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let map = self.map else { return call.resolve() }
            let edge = Self.colour(call.getString("casing")) ?? .white
            var under: [RiLine] = []
            var over: [RiLine] = []
            for band in call.getArray("bands") as? [[String: Any]] ?? [] {
                let points = (band["coords"] as? [[Any]] ?? []).compactMap { Self.coordinate($0) }
                guard points.count > 1 else { continue }
                let casing = RiLine(coordinates: points, count: points.count)
                casing.colour = edge
                casing.width = 11
                under.append(casing)
                let line = RiLine(coordinates: points, count: points.count)
                line.colour = Self.colour(band["colour"] as? String) ?? UIColor(red: 74 / 255, green: 99 / 255, blue: 168 / 255, alpha: 1)
                line.width = 7
                over.append(line)
            }
            map.removeOverlays(map.overlays)
            map.addOverlays(under, level: .aboveRoads)
            map.addOverlays(over, level: .aboveRoads)
            call.resolve()
        }
    }

    @objc func fit(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let points = (call.getArray("points") as? [[Any]] ?? []).compactMap { Self.coordinate($0) }
            guard let map = self.map, let first = points.first else { return call.resolve() }
            var rect = points.reduce(MKMapRect.null) { $0.union(MKMapRect(origin: MKMapPoint($1), size: MKMapSize(width: 0, height: 0))) }
            // Two places next door to each other shouldn't fill the screen with one rooftop.
            let least = MKMapPointsPerMeterAtLatitude(first.latitude) * 600
            if rect.width < least { rect = rect.insetBy(dx: (rect.width - least) / 2, dy: 0) }
            if rect.height < least { rect = rect.insetBy(dx: 0, dy: (rect.height - least) / 2) }
            let pad = Self.numbers(call.getArray("padding"))
            let edges = pad.count == 4 ? UIEdgeInsets(top: pad[0], left: pad[3], bottom: pad[2], right: pad[1]) : .zero
            map.setVisibleMapRect(rect, edgePadding: edges, animated: call.getBool("animate") == true)
            call.resolve()
        }
    }

    @objc func look(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let map = self.map, let at = Self.coordinate(call.getArray("at")) else { return call.resolve() }
            let size = map.bounds.width > 0 ? map.bounds.size : UIScreen.main.bounds.size
            // The same zoom numbers as the web map: the world is 512 points wide at zoom 0.
            let width = MKMapSize.world.width * size.width / (512 * pow(2, call.getDouble("zoom") ?? 12))
            let height = width * size.height / size.width
            let centre = MKMapPoint(at)
            map.setVisibleMapRect(MKMapRect(x: centre.x - width / 2, y: centre.y - height / 2, width: width, height: height), animated: false)
            call.resolve()
        }
    }

    @objc func follow(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let map = self.map, let at = Self.coordinate(call.getArray("at")) else { return call.resolve() }
            let metresPerPoint = cos(at.latitude * .pi / 180) * 40_075_016 / (512 * pow(2, call.getDouble("zoom") ?? 15.5))
            // Apple's camera sees about 0.54 metres of ground for each metre it stands back.
            let distance = metresPerPoint * Double(max(map.bounds.height, 200)) / 0.536
            let camera = MKMapCamera(lookingAtCenter: at, fromDistance: distance, pitch: 0, heading: call.getDouble("bearing") ?? 0)
            map.setCamera(camera, animated: call.getBool("animate") == true)
            call.resolve()
        }
    }

    /// Places by name, from Apple's own search. `near` ranks what is close first; without it, only cities, streets and countries.
    @objc func search(_ call: CAPPluginCall) {
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = call.getString("query")
        if let near = Self.coordinate(call.getArray("near")) {
            request.region = MKCoordinateRegion(center: near, latitudinalMeters: 60_000, longitudinalMeters: 60_000)
            request.resultTypes = [.address, .pointOfInterest]
        } else {
            request.resultTypes = .address
        }
        DispatchQueue.main.async {
            let search = MKLocalSearch(request: request)
            search.start { found, error in
                // Nothing by that name counts as an answer. Anything else lets the app ask elsewhere.
                if let error, (error as? MKError)?.code != .placemarkNotFound { return call.reject(error.localizedDescription) }
                let places = (found?.mapItems ?? []).prefix(8).map { item -> [String: Any] in
                    let mark = item.placemark
                    let street = [mark.subThoroughfare, mark.thoroughfare].compactMap { $0 }.joined(separator: " ")
                    return [
                        "name": item.name ?? mark.locality ?? "", "street": street, "city": mark.locality ?? "",
                        "state": mark.administrativeArea ?? "", "country": mark.country ?? "",
                        "kind": item.pointOfInterestCategory?.rawValue ?? "", "lng": mark.coordinate.longitude, "lat": mark.coordinate.latitude,
                    ]
                }
                call.resolve(["places": Array(places)])
            }
        }
    }

    // MARK: The map

    private func makeMap(in parent: UIView) -> MKMapView {
        let map = MKMapView(frame: parent.bounds)
        map.delegate = self
        // Flat and unturned by hand, so the app's own markers stay exactly on their places.
        map.isRotateEnabled = false
        map.isPitchEnabled = false
        map.showsCompass = false
        let look = MKStandardMapConfiguration(elevationStyle: .flat, emphasisStyle: .default)
        look.pointOfInterestFilter = MKPointOfInterestFilter(including: [.airport, .publicTransport, .park, .beach, .gasStation, .evCharger, .hospital])
        map.preferredConfiguration = look
        for gesture in [UIPanGestureRecognizer(target: self, action: #selector(moved)), UIPinchGestureRecognizer(target: self, action: #selector(moved))] {
            gesture.delegate = self
            map.addGestureRecognizer(gesture)
        }
        let hold = UILongPressGestureRecognizer(target: self, action: #selector(held))
        hold.minimumPressDuration = 0.46
        hold.delegate = self
        map.addGestureRecognizer(hold)
        self.map = map
        return map
    }

    private func seeThrough(_ web: RiWebView, _ on: Bool) {
        web.isOpaque = !on
        web.backgroundColor = on ? .clear : .systemBackground
        web.scrollView.backgroundColor = on ? .clear : .systemBackground
    }

    /// Tells the app where the map is looking, so its own markers can follow.
    private func report(_ event: String) {
        guard let map, !map.isHidden, map.bounds.width > 0 else { return }
        let centre = map.convert(CGPoint(x: map.bounds.midX, y: map.bounds.midY), toCoordinateFrom: map)
        let a = map.convert(centre, toPointTo: map)
        let b = map.convert(CLLocationCoordinate2D(latitude: centre.latitude, longitude: centre.longitude + 0.01), toPointTo: map)
        // ex, ey: how far on screen one trip east around the whole world would be.
        notifyListeners(event, data: ["lng": centre.longitude, "lat": centre.latitude, "x": Double(a.x), "y": Double(a.y), "ex": Double(b.x - a.x) * 36_000, "ey": Double(b.y - a.y) * 36_000])
    }

    func mapViewDidChangeVisibleRegion(_ mapView: MKMapView) { report("camera") }

    func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool) {
        report("camera")
        report("settle")
    }

    func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
        guard let line = overlay as? RiLine else { return MKOverlayRenderer(overlay: overlay) }
        let renderer = MKPolylineRenderer(polyline: line)
        renderer.strokeColor = line.colour
        renderer.lineWidth = line.width
        renderer.lineCap = .round
        renderer.lineJoin = .round
        return renderer
    }

    @objc private func held(_ gesture: UIGestureRecognizer) {
        guard gesture.state == .began, let map else { return }
        let at = map.convert(gesture.location(in: map), toCoordinateFrom: map)
        notifyListeners("hold", data: ["lng": at.longitude, "lat": at.latitude])
    }

    @objc private func moved(_ gesture: UIGestureRecognizer) {
        if gesture.state == .began { notifyListeners("drag", data: [:]) }
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

    // MARK: Reading what the app sends

    private static func numbers(_ list: [Any]?) -> [Double] { (list ?? []).compactMap { ($0 as? NSNumber)?.doubleValue } }

    private static func coordinate(_ list: [Any]?) -> CLLocationCoordinate2D? {
        let n = numbers(list)
        return n.count == 2 ? CLLocationCoordinate2D(latitude: n[1], longitude: n[0]) : nil
    }

    private static func rect(_ list: [Any]?) -> CGRect? {
        let n = numbers(list)
        return n.count == 4 ? CGRect(x: n[0], y: n[1], width: n[2], height: n[3]) : nil
    }

    private static func colour(_ hex: String?) -> UIColor? {
        guard let hex, hex.hasPrefix("#"), hex.count == 7, let n = Int(hex.dropFirst(), radix: 16) else { return nil }
        return UIColor(red: CGFloat((n >> 16) & 255) / 255, green: CGFloat((n >> 8) & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
    }
}
