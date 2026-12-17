import UIKit
import Capacitor

// The game's web view controller: Capacitor's, with Islam Dunk's own plugin registered (IslamDunkPlugin.swift).
class GameViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(IslamDunkPlugin())
    }
}
