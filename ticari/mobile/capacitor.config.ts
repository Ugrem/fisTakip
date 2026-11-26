import type { CapacitorConfig } from "@capacitor/cli";

/* TEK KOD, ÜÇ PLATFORM
   Android ve iOS uygulamaları, web uygulamasını (APP_URL) canlı olarak açar.
   → web/ klasöründe yapılan her değişiklik Vercel'e yüklendiği an web + Android + iOS'ta birlikte güncellenir,
     mağazaya yeniden göndermek gerekmez.
   Sadece bu klasördeki yerel ayarlar (ikon, izinler, eklentiler) değişirse mağazaya yeni sürüm gönderilir. */
const APP_URL = process.env.APP_URL || "https://app.ALANADIN.com";
const APP_ID = process.env.APP_ID || "com.ALANADIN.fistakip";

const config: CapacitorConfig = {
  appId: APP_ID,
  appName: "Fiş Takip",
  webDir: "www",                                   // sadece çevrimdışı/hata sayfası
  server: {
    url: APP_URL,
    androidScheme: "https",
    allowNavigation: [new URL(APP_URL).host],      // dış linkler (reklam vb.) sistem tarayıcısında açılır
    errorPath: "offline.html",                      // internet yoksa gösterilir
  },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: { contentInset: "automatic", limitsNavigationsToAppBoundDomains: false },
  plugins: {
    SplashScreen: { launchShowDuration: 900, backgroundColor: "#0f766e", showSpinner: false },
    FirebaseMessaging: { presentationOptions: ["badge", "sound", "alert"] },
  },
};
export default config;
