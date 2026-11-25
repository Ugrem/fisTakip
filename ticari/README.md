# Fiş Takip — Ticari Sürüm (v2.0, YAYINLANMADI)

Bu klasör satışa hazırlanan sürümdür. Canlıdaki uygulamaya (fis-takip-two.vercel.app, `main` dalı) **dokunmaz**: ayrı Supabase projesi, ayrı alan adı, ayrı mağaza uygulaması kullanır.

## Mevcut sürüme göre farklar
| Konu | Mevcut (v1.4) | Ticari (v2.0) |
|---|---|---|
| Kayıt | Otomatik onay | **E-posta onayı zorunlu**, güçlü şifre, şifremi unuttum, tekrar gönder |
| Yasal | Yok | Gizlilik/KVKK + Kullanım Koşulları, kayıtta onay kutusu, **Verilerimi indir**, **Hesabımı sil** |
| Bildirim | Yok | **Web Push** (tarayıcı/ana ekran) + **FCM/APNs** (APK/iOS): fiyat düşüşü, aylık özet hazır, haftalık hatırlatma; tercihler ayarlardan |
| Kötüye kullanım | Limitsiz | Aylık **30 ücretsiz okuma** (premium sınırsız), giriş zorunlu, 8 MB foto sınırı, `diag` kapalı |
| Davet kodu | 6 hane | 8 hane, saatte 10 deneme, hane en fazla 8 kişi |
| Ortak havuz | Ham | **Aykırı fiyat filtresi** (medyanın %40 altı / 2,5 katı üstü gösterilmez) |
| Fotoğraflar | Sonsuza kadar | **30 gün sonra otomatik silinir** |
| Platform | Web/PWA | Web + **Android APK** + **iOS** (Capacitor) + tanıtım sayfası |

## Klasörler
- `web/` — uygulama (app.ALANADIN.com). Ayarlar `web/config.js` içinde.
- `landing/` — tanıtım sayfası (ALANADIN.com): anlatım + Google Play / App Store / Web linkleri.
- `mobile/` — Capacitor ile Android/iOS paketi (`web/` klasörünü sarar).
- `supabase/migrations/100_ticari.sql` — mevcut şemanın üstüne eklenen değişiklikler.
- `supabase/functions/` — `parse-image` (limitli), `monthly-advice`, `send-push`, `delete-account`, `cleanup-images`.

## Yayına alma adımları (sırayla)
1. **Alan adı al** (ör. fistakip.com). `ALANADIN` geçen tüm yerleri değiştir.
2. **Yeni Supabase projesi** aç (ticari ayrı olmalı). Ücretsiz planda 2 aktif proje sınırı var; gerekirse Pro plan.
   - Mevcut projedeki migrasyonları uygula, **`auto_confirm_email` HARİÇ** (Claude'a "ticari projeye şemayı kur" demen yeterli; kaynak: eski projenin `supabase_migrations.schema_migrations` tablosu).
   - Sonra `100_ticari.sql`'i uygula.
   - Auth → **Confirm email: AÇIK**, Site URL = `https://app.ALANADIN.com`, Redirect URLs'e aynı adres.
   - Auth → **SMTP**: Supabase'in kendi e-postası saatte çok az mail atar; **Resend / Brevo** gibi bir SMTP bağla (alan adınla, SPF/DKIM ayarlı).
   - Auth → şifre en az 8 karakter, **sızdırılmış şifre koruması** açık; CAPTCHA (hCaptcha/Turnstile) önerilir.
3. **Secret'lar** (Edge Functions → Secrets): `GEMINI_API_KEY` (ücretli plan önerilir), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:destek@ALANADIN.com`, `FREE_MONTHLY_SCANS=30`, mobil için `FCM_SERVICE_ACCOUNT` + `FCM_PROJECT_ID`.
   - VAPID anahtarı: `npx web-push generate-vapid-keys` → public olanı `web/config.js`'e de yaz.
4. **Fonksiyonları yükle**: `parse-image`, `monthly-advice`, `send-push`, `delete-account` (JWT doğrulama açık); `cleanup-images` (JWT kapalı, kendi içinde service-role kontrolü yapar).
5. **Zamanlanmış işler**: Vault'a `project_url` ve `service_role_key` ekle, `100_ticari.sql` sonundaki 4 `cron.schedule` satırını aç ve çalıştır.
6. **Web**: `web/config.js`'i doldur → `web/` klasörünü app.ALANADIN.com'a, `landing/`'i ALANADIN.com'a yayınla (Vercel, iki ayrı proje).
7. **Android**: Firebase projesi aç → `google-services.json`'u `mobile/android/app/` içine koy. `cd mobile && npm i && npx cap add android && npm run android` → Android Studio'da **Build → Generate Signed Bundle (AAB)** → Google Play Console (tek seferlik kayıt ücreti).
8. **iOS**: Mac + Xcode gerekir (yoksa bulut derleme servisi). `npx cap add ios && npm run ios` → Push Notifications yeteneğini aç, APNs anahtarını Firebase'e yükle → App Store Connect (yıllık geliştirici ücreti).
9. **Mağaza zorunlulukları**: gizlilik politikası linki, hesap silme (uygulama içinde var), veri güvenliği formu (Google) / gizlilik etiketleri (Apple), ekran görüntüleri.
10. Yasal metinleri ([köşeli parantezli] alanlar) doldur ve **avukata kontrol ettir**. Ücretli paket açılınca mesafeli satış sözleşmesi + ödeme altyapısı (mağaza içi satın alma veya iyzico) eklenecek.

## Bilinen eksikler / sonraki iş
- Premium satın alma akışı yok (`profiles.plan` elle `premium` yapılabiliyor). 1000 kullanıcıdan sonra eklenecek.
- Native kamera şu an web `<input capture>` ile çalışıyor; daha iyi deneyim için `@capacitor/camera`'ya geçilebilir.
- Paket sürümleri (`mobile/package.json`) kurulum anında en güncele çekilmeli.
