import AVFoundation
import Capacitor
import SwiftUI
import WebKit

@main
struct RiMapsApp: App {
    init() {
        // Keeps the traveller's own songs playing with the screen off, on the car's speakers and in CarPlay's Now Playing.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
    }

    var body: some Scene {
        WindowGroup {
            WebApp()
                .ignoresSafeArea()
                .onOpenURL { SceneDelegateProxy.shared.handle(openURL: $0) }
        }
    }
}

struct WebApp: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> RootViewController { RootViewController() }
    func updateUIViewController(_ controller: RootViewController, context: Context) {}
}

final class RiViewController: CAPBridgeViewController {
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        RiWebView(frame: frame, configuration: configuration)
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TripPlugin())
        bridge?.registerPluginInstance(NativeMapPlugin())
        bridge?.registerPluginInstance(VoicePlugin())
    }
}
