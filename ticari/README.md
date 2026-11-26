# Fiş Takip — Ticari Sürüm (v2.2, YAYINLANMADI)

Bu klasör satışa hazırlanan sürümdür. Canlıdaki uygulamaya (fis-takip-two.vercel.app, `main` dalı) **dokunmaz**: ayrı Supabase projesi, ayrı alan adı, ayrı mağaza uygulaması kullanır.

## Mevcut sürüme göre farklar
| Konu | Mevcut (v1.4) | Ticari (v2.0) |
|---|---|---|
| Kayıt | Otomatik onay | **E-posta onayı zorunlu**, güçlü şifre, şifremi unuttum, tekrar gönder |
| Yasal | Yok | Gizlilik/KVKK + Kullanım Koşulları, kayıtta onay kutusu, **Verilerimi indir**, **Hesabımı sil** |
| Bildirim | Yok | **Web Push** (tarayıcı/ana ekran) + **FCM/APNs** (APK/iOS): fiyat düşüşü, aylık özet hazır, haftalık hatırlatma; tercihler ayarlardan |
| Paketler | Yok | **Kredi sistemi:** her fiş/afiş/dekont = 1 kredi, elle giriş ücretsiz. **Ücretsiz:** ayda 20 kredi. **Pro:** ayda 100 kredi — aylık **15 $**, yıllık kampanya **11 $/ay** (132 $/yıl). Başarısız okumada kredi iadesi. Admin hediye kredisi (süresiz). |
| Ödeme | Yok | **Paddle Billing** (Merchant of Record: KDV/fatura Paddle'da), imzalı webhook, müşteri portalı (iptal/kart değişikliği) |
| Pro özellikleri | Herkese açık | Fiyat düşüş bildirimi ve aylık PDF özet + AI tavsiye **Pro'ya özel** (sunucuda da kontrol edilir) |
| Admin | Yok | `admin.html`: KPI'lar (kullanıcı, aktif, Pro, MRR, okuma, iade), 14 günlük grafikler, kullanıcı arama/paket değiştirme/kredi verme, toplu bildirim, paket ayarları, işlem kayıtları |
| Kötüye kullanım | Limitsiz | Kredi limiti, giriş zorunlu, eşzamanlı harcamada kilit, 8 MB foto sınırı, `diag` kapalı |
| Davet kodu | 6 hane | 8 hane, saatte 10 deneme, hane en fazla 8 kişi |
| Ortak havuz | Ham | **Aykırı fiyat filtresi** (medyanın %40 altı / 2,5 katı üstü gösterilmez) |
| Fotoğraflar | Sonsuza kadar | **30 gün sonra otomatik silinir** |
| Platform | Web/PWA | **Tek kod → Web + Android + iOS.** Mobil uygulamalar canlı web uygulamasını açar: web'e yüklenen her değişiklik üçünde birden anında görünür, mağazaya yeniden göndermek gerekmez. GitHub Actions web'i yayınlar, Android (AAB/APK) ve iOS (TestFlight) derler. |
| Hatırlatmalar | Yok | **İzin isteyerek:** önce uygulama içinde sorulur ("Hatırlatma ister misin?"), kabul edilirse cihaz izni istenir; en fazla 2 kez, 14 gün arayla sorulur. Türler ayrı ayrı açılıp kapanır: fiş hatırlatması (4 gün okuma yoksa), ay sonu, aktüel günü (Salı/Cuma), haftalık ipucu, fiyat düşüşü (Pro), aylık özet. Kişi başı **48 saatte en fazla 1** hatırlatma, gece gönderilmez. |
| Reklam | Yok | 4 reklam yeri (Panel üstü/altı, Fiyatlar, Yükle ekranı). Admin panelinden görselli reklam ekle/düzenle/durdur, tarih aralığı, ağırlık, gösterim/tıklama/oran. "Reklam" etiketli, kişiye özel hedefleme yok. **Pro reklamsız.** |

## Klasörler
- `web/` — uygulama (app.ALANADIN.com). Ayarlar `web/config.js` içinde. Yönetim paneli: `web/admin.html`.
- `landing/` — tanıtım sayfası (ALANADIN.com): anlatım + Google Play / App Store / Web linkleri.
- `mobile/` — Capacitor ile Android/iOS kabuğu (canlı web uygulamasını açar; ikon, izinler ve bildirim ayarları burada).
- `supabase/migrations/100_ticari.sql` — mevcut şemanın üstüne eklenen değişiklikler.
- `supabase/functions/` — `parse-image` (kredili), `monthly-advice` (Pro), `send-push`, `delete-account`, `cleanup-images`, `billing-webhook`, `billing-portal`.

## Yayına alma adımları (sırayla)
1. **Alan adı al** (ör. fistakip.com). `ALANADIN` geçen tüm yerleri değiştir.
2. **Yeni Supabase projesi** aç (migrasyonlar: önce `100_ticari.sql`, sonra `110_hatirlatma_reklam.sql`) (ticari ayrı olmalı). Ücretsiz planda 2 aktif proje sınırı var; gerekirse Pro plan.
   - Mevcut projedeki migrasyonları uygula, **`auto_confirm_email` HARİÇ** (Claude'a "ticari projeye şemayı kur" demen yeterli; kaynak: eski projenin `supabase_migrations.schema_migrations` tablosu).
   - Sonra `100_ticari.sql`'i uygula.
   - Auth → **Confirm email: AÇIK**, Site URL = `https://app.ALANADIN.com`, Redirect URLs'e aynı adres.
   - Auth → **SMTP**: Supabase'in kendi e-postası saatte çok az mail atar; **Resend / Brevo** gibi bir SMTP bağla (alan adınla, SPF/DKIM ayarlı).
   - Auth → şifre en az 8 karakter, **sızdırılmış şifre koruması** açık; CAPTCHA (hCaptcha/Turnstile) önerilir.
3. **Secret'lar** (Edge Functions → Secrets): `GEMINI_API_KEY` (ücretli plan önerilir), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:destek@ALANADIN.com`, Paddle için `PADDLE_WEBHOOK_SECRET`, `PADDLE_API_KEY`, `PADDLE_ENV`, `PADDLE_PRICE_MONTHLY`, `PADDLE_PRICE_YEARLY`; mobil için `FCM_SERVICE_ACCOUNT` + `FCM_PROJECT_ID`.
   - VAPID anahtarı: `npx web-push generate-vapid-keys` → public olanı `web/config.js`'e de yaz.
4. **Fonksiyonları yükle**: `parse-image`, `monthly-advice`, `send-push`, `delete-account`, `billing-portal` (JWT doğrulama açık); `cleanup-images` ve `billing-webhook` (JWT kapalı; ilki service-role, ikincisi Paddle imzası ile korunur).
   - **Paddle**: hesap aç (önce *sandbox*). Ürün "Fiş Takip Pro" → 2 fiyat: **15 USD / ay** ve **132 USD / yıl**. Webhook: `https://<proje>.supabase.co/functions/v1/billing-webhook`, olaylar `subscription.*`. Price ID'leri ve client token'ı `web/config.js`'e, secret'ları Supabase'e yaz. Paddle'ın Türkiye'deki satıcıları kabul ettiğini ve ödeme (payout) yöntemini başvuruda teyit et.
   - **İlk admin**: kendi hesabınla kayıt ol, sonra SQL: `insert into admins(user_id) select id from auth.users where email = 'senin@mailin';`
5. **Zamanlanmış işler**: Vault'a `project_url` ve `service_role_key` ekle; `100_ticari.sql` ve `110_hatirlatma_reklam.sql` sonundaki `cron.schedule` satırlarını aç ve çalıştır.
6. **Web**: `web/config.js`'i doldur → `web/` klasörünü app.ALANADIN.com'a, `landing/`'i ALANADIN.com'a yayınla (Vercel, iki ayrı proje).
7. **Firebase** (bildirimler, ücretsiz): proje aç → Android uygulaması ekle (`google-services.json`) + iOS uygulaması ekle (`GoogleService-Info.plist`) → iOS için Apple'dan APNs anahtarı (.p8) alıp Firebase'e yükle → Servis hesabı JSON'unu Supabase'e `FCM_SERVICE_ACCOUNT` olarak yaz.
8. **Mobil derleme otomatik (GitHub Actions, `.github/workflows/ticari.yml`)** — Mac gerekmez, iOS GitHub'ın macOS sunucusunda derlenir. GitHub → Settings → Secrets'a ekle:
   - Web: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_APP`, `VERCEL_PROJECT_ID_LANDING`
   - Android: `ANDROID_GOOGLE_SERVICES_JSON_B64`, `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, (Play'e otomatik yükleme için) `PLAY_SERVICE_ACCOUNT_JSON`
   - iOS: `IOS_GOOGLE_SERVICE_INFO_PLIST_B64`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8_B64` (App Store Connect API anahtarı), `APPLE_TEAM_ID`
   - Variables: `APP_URL` (https://app.alanadin.com), `APP_ID` (com.alanadin.fistakip)
   - Akış: `ticari/web` değişirse → sadece web yayınlanır (3 platform birden güncellenir). `ticari/mobile` değişirse veya Actions'tan elle "Run workflow" → Android AAB/APK (Play dahili test) + iOS (TestFlight) derlenir. Secret eksikse o adım atlanır, test derlemesi yapılır.
   - İlk mağaza kaydı bir kez elle yapılır: Google Play Console (tek seferlik ücret) ve App Store Connect (yıllık geliştirici ücreti) — uygulama kaydı, ekran görüntüleri, gizlilik formu.
9. **Mağaza zorunlulukları**: gizlilik politikası linki, hesap silme (uygulama içinde var), veri güvenliği formu (Google) / gizlilik etiketleri (Apple), ekran görüntüleri.
10. Yasal metinleri ([köşeli parantezli] alanlar) doldur ve **avukata kontrol ettir**. Ücretli paket açılınca mesafeli satış sözleşmesi + ödeme altyapısı (mağaza içi satın alma veya iyzico) eklenecek.

## Bilinen eksikler / sonraki iş
- **Mobil uygulama içi satın alma yok:** Apple/Google dijital abonelikte kendi ödeme sistemlerini şart koşar; bu yüzden APK/iOS içinde satın al butonu gizlidir (paket ve kredi görünür). Uygulama içi satış istenirse RevenueCat + mağaza aboneliği eklenmeli (mağaza ~%15-30 komisyon alır).
- Paddle dışındaki bir sağlayıcıya (iyzico vb.) geçilirse sadece `billing-webhook` ve `config.js`'teki checkout kısmı değişir; veritabanı `billing_apply` ile sağlayıcıdan bağımsızdır.
- Native kamera şu an web `<input capture>` ile çalışıyor (Android/iOS'ta kamera açılır); daha akıcı deneyim için ileride `@capacitor/camera`'ya geçilebilir.
- **Apple incelemesi:** web sitesini açan uygulamalar "yetersiz işlev" (Kural 4.2) gerekçesiyle reddedilebilir. Yerel bildirim, kamera, çevrimdışı ekranı ve ana ekran ikonu bu riski azaltır ama sıfırlamaz; reddedilirse bir yerel özellik (ör. ana ekran widget'ı, Face ID kilidi) eklenir.
- Mobil derleme hattı (`ticari.yml`) gerçek hesaplarla ilk çalıştırmada doğrulanmalı; paket sürümleri `latest`, ilk başarılı derlemeden sonra `package-lock.json` commit'lenip sabitlenmeli.
- Paket sürümleri (`mobile/package.json`) kurulum anında en güncele çekilmeli.

## Test
- `supabase/migrations/100_ticari.sql` yerel PostgreSQL 16'da sıfırdan ve tekrar tekrar (idempotent) uygulandı; kredi harcama/iade/limit, Pro/iptal/süre bitişi, sıra dışı webhook, admin yetkileri, RLS, fiyat düşüş bildirimi, aykırı fiyat filtresi, davet kodu deneme sınırı ve hesap silme senaryoları test edildi.
- Paddle imza doğrulaması (geçerli / değiştirilmiş / eski / boş) test edildi.
- Web arayüzü sahte Supabase ile tarayıcıda uçtan uca test edildi (tanıtım sayfası, kayıt/onay/şifre sıfırlama, panel, paket kartı, Pro özeti, derin linkler, reklam alanları, izinli bildirim sorusu, admin paneli ve reklam yönetimi, XSS kaçışı): 72/72 geçti.
- Hatırlatma kuyruğu (izin, tercih, 48 saat sınırı, aktif kullanıcıya gönderilmemesi) ve reklam yetkileri (Pro'ya gösterilmemesi, https zorunluluğu, admin dışı erişim) veritabanında test edildi.
- Gerçek Supabase/Paddle/Gemini ile canlı test, yeni proje kurulunca yapılmalı (README adım 2-7).
