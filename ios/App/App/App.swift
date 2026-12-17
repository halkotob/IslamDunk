import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                // Islam Dunk: a game's whole screen. No status bar; the home bar fades away; a swipe from an edge
                // (home, Control Center, Notification Center) needs a second swipe, so a dribble near the edge
                // doesn't leave the game (docs/plans/app-store.md, step 2)
                .statusBarHidden(true)
                .persistentSystemOverlays(.hidden)
                .defersSystemGestures(on: .all)
                .background(Color(red: 6 / 255, green: 12 / 255, blue: 20 / 255))
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
