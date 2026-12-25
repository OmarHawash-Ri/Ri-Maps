// swift-tools-version: 6.0
import PackageDescription

// The iPhone app for xtool, which builds it on Linux. The Capacitor plugins come from the package `cap sync` keeps up to date.
// Signing adds a few lines to the start of the app file. This leaves room for them.
let roomToSign: [LinkerSetting] = [.unsafeFlags(["-Xlinker", "-headerpad", "-Xlinker", "0x4000"])]

// Capacitor adds functions to its classes from separate files that nothing calls by name. Without this flag the linker
// leaves those files out, and the app stops the moment it starts.
let wholeCapacitor: [LinkerSetting] = [.unsafeFlags(["-Xlinker", "-ObjC"])]

// A widget is started by the system, not by its own code, so the linker would throw that code away as unused.
let keepWidget: [LinkerSetting] = [.unsafeFlags(["-Xlinker", "-u", "-Xlinker", "_main"])]

let package = Package(
    name: "RiMaps",
    platforms: [.iOS(.v18)],
    products: [
        .library(name: "RiMaps", targets: ["RiMaps"]),
        .library(name: "RiWidget", targets: ["RiWidget"]),
    ],
    dependencies: [.package(path: "../ios/App/CapApp-SPM")],
    targets: [
        .target(name: "TripShared", swiftSettings: [.swiftLanguageMode(.v5)]),
        .target(
            name: "RiMaps",
            dependencies: ["TripShared", .product(name: "CapApp-SPM", package: "CapApp-SPM")],
            swiftSettings: [.swiftLanguageMode(.v5)],
            linkerSettings: roomToSign + wholeCapacitor
        ),
        .target(name: "RiWidget", dependencies: ["TripShared"], swiftSettings: [.swiftLanguageMode(.v5)], linkerSettings: roomToSign + keepWidget),
    ]
)
