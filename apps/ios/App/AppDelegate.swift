import AVFoundation
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // A recitation is spoken audio meant to be listened to: it plays with
        // the ring/silent switch on silent, and carries on in the background
        // and on the lock screen (UIBackgroundModes: audio in Info.plist),
        // where the page's Media Session controls appear.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.rootViewController = WebViewController()
        w.makeKeyAndVisible()
        window = w
        return true
    }
}
