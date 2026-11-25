# Fiş Takip — Ticari Sürüm (v2.1, YAYINLANMADI)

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
| Platform | Web/PWA | Web + **Android APK** + **iOS** (Capacitor) + tanıtım sayfası |

## Klasörler
- `web/` — uygulama (app.ALANADIN.com). Ayarlar `web/config.js` içinde. Yönetim paneli: `web/admin.html`.
- `landing/` — tanıtım sayfası (ALANADIN.com): anlatım + Google Play / App Store / Web linkleri.
- `mobile/` — Capacitor ile Android/iOS paketi (`web/` klasörünü sarar).
- `supabase/migrations/100_ticari.sql` — mevcut şemanın üstüne eklenen değişiklikler.
- `supabase/functions/` — `parse-image` (kredili), `monthly-advice` (Pro), `send-push`, `delete-account`, `cleanup-images`, `billing-webhook`, `billing-portal`.

## Yayına alma adımları (sırayla)
1. **Alan adı al** (ör. fistakip.com). `ALANADIN` geçen tüm yerleri değiştir.
2. **Yeni Supabase projesi** aç (ticari ayrı olmalı). Ücretsiz planda 2 aktif proje sınırı var; gerekirse Pro plan.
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
5. **Zamanlanmış işler**: Vault'a `project_url` ve `service_role_key` ekle, `100_ticari.sql` sonundaki 4 `cron.schedule` satırını aç ve çalıştır.
6. **Web**: `web/config.js`'i doldur → `web/` klasörünü app.ALANADIN.com'a, `landing/`'i ALANADIN.com'a yayınla (Vercel, iki ayrı proje).
7. **Android**: Firebase projesi aç → `google-services.json`'u `mobile/android/app/` içine koy. `cd mobile && npm i && npx cap add android && npm run android` → Android Studio'da **Build → Generate Signed Bundle (AAB)** → Google Play Console (tek seferlik kayıt ücreti).
8. **iOS**: Mac + Xcode gerekir (yoksa bulut derleme servisi). `npx cap add ios && npm run ios` → Push Notifications yeteneğini aç, APNs anahtarını Firebase'e yükle → App Store Connect (yıllık geliştirici ücreti).
9. **Mağaza zorunlulukları**: gizlilik politikası linki, hesap silme (uygulama içinde var), veri güvenliği formu (Google) / gizlilik etiketleri (Apple), ekran görüntüleri.
10. Yasal metinleri ([köşeli parantezli] alanlar) doldur ve **avukata kontrol ettir**. Ücretli paket açılınca mesafeli satış sözleşmesi + ödeme altyapısı (mağaza içi satın alma veya iyzico) eklenecek.

## Bilinen eksikler / sonraki iş
- **Mobil uygulama içi satın alma yok:** Apple/Google dijital abonelikte kendi ödeme sistemlerini şart koşar; bu yüzden APK/iOS içinde satın al butonu gizlidir (paket ve kredi görünür). Uygulama içi satış istenirse RevenueCat + mağaza aboneliği eklenmeli (mağaza ~%15-30 komisyon alır).
- Paddle dışındaki bir sağlayıcıya (iyzico vb.) geçilirse sadece `billing-webhook` ve `config.js`'teki checkout kısmı değişir; veritabanı `billing_apply` ile sağlayıcıdan bağımsızdır.
- Native kamera şu an web `<input capture>` ile çalışıyor; daha iyi deneyim için `@capacitor/camera`'ya geçilebilir.
- Paket sürümleri (`mobile/package.json`) kurulum anında en güncele çekilmeli.

## Test
- `supabase/migrations/100_ticari.sql` yerel PostgreSQL 16'da sıfırdan ve tekrar tekrar (idempotent) uygulandı; kredi harcama/iade/limit, Pro/iptal/süre bitişi, sıra dışı webhook, admin yetkileri, RLS, fiyat düşüş bildirimi, aykırı fiyat filtresi, davet kodu deneme sınırı ve hesap silme senaryoları test edildi.
- Paddle imza doğrulaması (geçerli / değiştirilmiş / eski / boş) test edildi.
- Web arayüzü sahte Supabase ile tarayıcıda uçtan uca test edildi (tanıtım sayfası, kayıt/onay/şifre sıfırlama, panel, paket kartı, Pro özeti, derin linkler, admin paneli, XSS kaçışı): 54/54 geçti.
- Gerçek Supabase/Paddle/Gemini ile canlı test, yeni proje kurulunca yapılmalı (README adım 2-7).
