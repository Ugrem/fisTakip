/* Ticari sürüm ayarları — yayına almadan önce doldur (bkz. ticari/README.md) */
window.APP_CONFIG = {
  APP_NAME: "Fiş Takip",
  SUPABASE_URL: "https://YENI-PROJE.supabase.co",      // ticari sürüm için AYRI Supabase projesi
  SUPABASE_ANON_KEY: "YENI_PROJE_ANON_KEY",            // anon (public) anahtar; gizli değildir
  VAPID_PUBLIC_KEY: "VAPID_PUBLIC_KEY_BURAYA",         // web push için (npx web-push generate-vapid-keys)
  SITE_URL: "https://app.alanadin.com",                // web uygulamasının adresi (e-posta onay linki buraya döner)
  // Ödeme: Paddle Billing (Merchant of Record — KDV/fatura Paddle'da). Önce sandbox ile test et.
  PADDLE_ENV: "sandbox",                               // "sandbox" | "production"
  PADDLE_CLIENT_TOKEN: "test_xxx",                     // Paddle → Developer tools → Authentication → client-side token
  PADDLE_PRICE_MONTHLY: "pri_aylik",                   // Pro Aylık: 15 USD / ay
  PADDLE_PRICE_YEARLY: "pri_yillik",                   // Pro Yıllık: 132 USD / yıl (= 11 USD / ay)
  PRICE_MONTHLY_USD: 15,
  PRICE_YEARLY_USD_PER_MONTH: 11,
};
