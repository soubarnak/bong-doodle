// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "DoodleCore",
    /* CryptoKit (AppleSignIn) needs 10.15 when the checks run on macOS */
    platforms: [.macOS(.v10_15), .iOS(.v16)],
    products: [.library(name: "DoodleCore", targets: ["DoodleCore"])],
    targets: [
        .target(name: "DoodleCore", path: "Doodle/Core"),
        .executableTarget(name: "DoodleCoreChecks", dependencies: ["DoodleCore"], path: "Tests")
    ]
)
