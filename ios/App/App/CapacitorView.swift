import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        GameViewController()   // (v9.37.0: landscape only, and the AudioRoute plugin; GameViewController.swift)
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
