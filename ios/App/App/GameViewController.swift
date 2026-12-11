// Islam Dunk (v9.37.0): the game's view controller and the app's one native plugin.
//   GameViewController: Capacitor's bridge view controller, landscape only, and it registers IDNativePlugin.
//   (The status bar, the home indicator and the edge swipes are also set in App.swift with SwiftUI's own modifiers.)
//   IDNativePlugin ("IDNative" in JavaScript, used by mobile/ios-layer.js):
//     event  "unplugged"  headphones or a Bluetooth speaker went away (iOS would carry on through the speaker), so the
//                         game stops its sound until the next tap
//     thermal()           the phone's temperature state: nominal, fair, serious or critical (for the performance report)
import UIKit
import AVFoundation
import Capacitor

class GameViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(IDNativePlugin())
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
}

@objc(IDNativePlugin)
public class IDNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IDNativePlugin"
    public let jsName = "IDNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "thermal", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(routeChanged(_:)),
                                               name: AVAudioSession.routeChangeNotification, object: nil)
    }

    @objc private func routeChanged(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: raw),
              reason == .oldDeviceUnavailable else { return }
        notifyListeners("unplugged", data: [:])
    }

    @objc func thermal(_ call: CAPPluginCall) {
        let names: [ProcessInfo.ThermalState: String] = [.nominal: "nominal", .fair: "fair", .serious: "serious", .critical: "critical"]
        call.resolve(["state": names[ProcessInfo.processInfo.thermalState] ?? "unknown"])
    }
}
