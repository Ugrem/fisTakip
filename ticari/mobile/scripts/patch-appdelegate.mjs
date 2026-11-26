// iOS AppDelegate'e Firebase başlatma ve APNs token yönlendirmesini ekler (bir kez; tekrar çalıştırmak güvenli).
import fs from "node:fs";
const f = "ios/App/App/AppDelegate.swift";
let s = fs.readFileSync(f, "utf8");
if (!s.includes("import FirebaseCore")) s = s.replace("import Capacitor", "import Capacitor\nimport FirebaseCore\nimport FirebaseMessaging");
if (!s.includes("FirebaseApp.configure()")) s = s.replace(/didFinishLaunchingWithOptions[^{]*\{/, (m) => m + "\n        FirebaseApp.configure()");
if (!s.includes("didRegisterForRemoteNotificationsWithDeviceToken")) s = s.replace(/\n}\s*$/, `

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Messaging.messaging().apnsToken = deviceToken
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
}
`);
fs.writeFileSync(f, s);
console.log("AppDelegate hazır");
