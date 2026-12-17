import Foundation
import UIKit
import StoreKit
import GameKit
import Capacitor

// Islam Dunk's own native calls (docs/plans/app-store.md, steps 4-6), reached from the page as
// Capacitor.nativePromise('IslamDunk', <method>, <options>) by ios/web-bridge.js:
//   storeStatus  -> { owned, price?, product? }   does this Apple account own the full game (StoreKit 2, works offline)
//   storeBuy     -> { owned, outcome }            outcome: 'bought' | 'cancelled' | 'pending' | 'unverified' | 'none'
//   storeRestore -> { owned }                     asks the App Store to sync this account's purchases (Restore Purchases)
//   storeReceipt -> { jws? }                      the signed transaction for the full game (the Worker's App Store pass)
//   gcAuth       -> { on }                        Game Center sign-in (quiet: shown once, by the system, never blocking)
//   gcUnlock     { ids: [String] }               achievements reported as complete (Game Center ids)
//   gcShow                                        the Game Center achievements screen
//   haptic       { kind: 'light'|'medium'|'heavy'|'success' }
@objc(IslamDunkPlugin)
public class IslamDunkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IslamDunkPlugin"
    public let jsName = "IslamDunk"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "storeStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storeBuy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storeRestore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storeReceipt", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gcAuth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gcUnlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gcShow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise)
    ]

    // the one in-app purchase: the full game (a non-consumable; App Store Connect > the app > In-App Purchases)
    static let fullGame = "com.masaajidgames.islamdunk.fullgame"
    private var updates: Task<Void, Never>?

    override public func load() {
        // purchases finished outside the app (Ask to Buy approved, a purchase on another device, a refund)
        updates = Task.detached { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let t) = result { await t.finish() }
                await self?.notifyOwnership()
            }
        }
    }

    deinit { updates?.cancel() }

    private func owned() async -> (Bool, String?) {
        guard let result = await Transaction.currentEntitlement(for: Self.fullGame) else { return (false, nil) }
        if case .verified(let t) = result, t.revocationDate == nil { return (true, result.jwsRepresentation) }
        return (false, nil)
    }

    private func notifyOwnership() async {
        let (own, _) = await owned()
        notifyListeners("ownership", data: ["owned": own])
    }

    @objc func storeStatus(_ call: CAPPluginCall) {
        Task {
            let (own, _) = await owned()
            var out: [String: Any] = ["owned": own]
            if let p = try? await Product.products(for: [Self.fullGame]).first {
                out["price"] = p.displayPrice
                out["product"] = p.displayName
            }
            call.resolve(out)
        }
    }

    @objc func storeBuy(_ call: CAPPluginCall) {
        Task {
            do {
                guard let product = try await Product.products(for: [Self.fullGame]).first else {
                    call.resolve(["owned": false, "outcome": "none"]); return
                }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    if case .verified(let t) = verification {
                        await t.finish()
                        call.resolve(["owned": true, "outcome": "bought"])
                    } else {
                        call.resolve(["owned": false, "outcome": "unverified"])
                    }
                case .userCancelled:
                    call.resolve(["owned": false, "outcome": "cancelled"])
                case .pending:
                    call.resolve(["owned": false, "outcome": "pending"])
                @unknown default:
                    call.resolve(["owned": false, "outcome": "none"])
                }
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func storeRestore(_ call: CAPPluginCall) {
        Task {
            do { try await AppStore.sync() } catch { call.reject(error.localizedDescription); return }
            let (own, _) = await owned()
            call.resolve(["owned": own])
        }
    }

    @objc func storeReceipt(_ call: CAPPluginCall) {
        Task {
            let (_, jws) = await owned()
            if let jws = jws { call.resolve(["jws": jws]) } else { call.resolve([:]) }
        }
    }

    // ---- Game Center
    @objc func gcAuth(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let player = GKLocalPlayer.local
            if player.isAuthenticated { call.resolve(["on": true]); return }
            var answered = false
            player.authenticateHandler = { [weak self] viewController, _ in
                if let vc = viewController {
                    // the system's sign-in sheet: shown once over the game; the player may close it
                    self?.bridge?.viewController?.present(vc, animated: true)
                    return
                }
                if !answered { answered = true; call.resolve(["on": GKLocalPlayer.local.isAuthenticated]) }
            }
        }
    }

    @objc func gcUnlock(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        guard GKLocalPlayer.local.isAuthenticated, !ids.isEmpty else { call.resolve(["sent": 0]); return }
        let list = ids.map { id -> GKAchievement in
            let a = GKAchievement(identifier: id)
            a.percentComplete = 100
            a.showsCompletionBanner = false          // the game shows its own toast
            return a
        }
        GKAchievement.report(list) { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve(["sent": list.count]) }
        }
    }

    @objc func gcShow(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard GKLocalPlayer.local.isAuthenticated else { call.resolve(["shown": false]); return }
            GKAccessPoint.shared.trigger(state: .achievements) { }
            call.resolve(["shown": true])
        }
    }

    // ---- haptics
    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "medium"
        DispatchQueue.main.async {
            switch kind {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "light": UIImpactFeedbackGenerator(style: .light).impactOccurred()
            case "heavy": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            }
            call.resolve()
        }
    }
}
