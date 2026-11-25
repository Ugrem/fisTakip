/* Ticari sürüm ayarları — yayına almadan önce doldur (bkz. ticari/README.md) */
window.APP_CONFIG = {
  APP_NAME: "Fiş Takip",
  SUPABASE_URL: "https://YENI-PROJE.supabase.co",      // ticari sürüm için AYRI Supabase projesi
  SUPABASE_ANON_KEY: "YENI_PROJE_ANON_KEY",            // anon (public) anahtar; gizli değildir
  VAPID_PUBLIC_KEY: "VAPID_PUBLIC_KEY_BURAYA",         // web push için (npx web-push generate-vapid-keys)
  SITE_URL: "https://alanadin.com",                    // e-posta onay linkinin döneceği adres
  FREE_MONTHLY_SCANS: 30,                              // ücretsiz pakette aylık fiş okuma hakkı
};
