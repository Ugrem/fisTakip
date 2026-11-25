# Fiş Takip — Sürüm Geçmişi

## Eski sürüme nasıl dönülür
**Site (en hızlı):** vercel.com/ugrems-projects/fis-takip → **Deployments** → aşağıdaki deployment ID'li satır → **⋯ → Promote to Production**.

**Dosyalardan:** GitHub'da sol üstteki **main** düğmesi → istediğin sürüm dalı (ör. `surum/v1.0`) → **Code → Download ZIP** → içindeki `web/` klasörünü Vercel/Netlify'a yükle.

**Fiş okuma fonksiyonu:** Claude'a "parse-image'i vX.X'teki hâline döndür" demen yeterli (kod `supabase/functions/parse-image/` altında).

Veritabanı değişiklikleri geriye uyumlu yapılır; eski arayüz yeni veritabanıyla çalışır.

## v1.2.1 — 23 Kasım 2026
**Düzeltme: gramaj karışıklığı**
- Gramajı yazan ürünlerde (ör. kaşar peyniri 600 gr) sadece aynı gramaj karşılaştırılır
- Gramajı belirsiz adet ürünlerde (ör. sadece "çikolata") farklı gramajlar karışmasın diye çevrimiçi fiyat alınmaz; sadece tane fiyatlı ürünler (ekmek, maydanoz…) alınır
- Fiyatlar ekranında paket boyutu ("399 ₺ / 600 gr") ve kg/lt fiyatı ("665 ₺/kg") birlikte gösterilir
- Eski mantıkla kaydedilen çevrimiçi fiyatlar silindi, ilk açılışta yeniden çekilir
- Vercel deployment: `dpl_3iLn89fX7zDvML2jyA5uEkuBJzd7`; DB: `unit_price`, `unit_label`, `pack_size` sütunları

## v1.2 — 23 Kasım 2026
**Yenilikler**
- 🌐 Otomatik güncel fiyat: fişlerindeki ürünlerin fiyatı marketfiyati.org.tr'den (TÜBİTAK) yakındaki A101, BİM, ŞOK, Migros, Tarım Kredi… şubelerinden çekilir
- Hesap sekmesinde **Açık/Kapalı** düğmesi (varsayılan açık), "Şimdi güncelle" ve "Konumu yenile"
- Uygulama açılınca günde bir kez arka planda çalışır; konum izni gerekir
- Fiyatlar ekranında 🌐 "güncel" rozeti, eşleşen ürün adı ve şube

**Teknik**
- Fiyatlar telefondan çekilir (site yurt dışı sunuculara 418 "Blocked" veriyor; Türk IP'den çalışıyor)
- Vercel deployment: `dpl_Cav6hRdkmmbb9kpkKD3tUK7Ssqx3` (yeni dosya: `web/app6.js`)
- DB: `price_observations.source` artık `online` alabilir; `matched_title`, `branch` sütunları; `tracked_products`, `save_online_prices` fonksiyonları
- Geri dönüş: v1.1 deployment'ını Promote etmek yeterli; online fiyatlar veritabanında kalır ama eski arayüz onları normal fiyat gibi gösterir

## v1.1 — 21 Kasım 2026
**Yenilikler**
- 💵 Nakit harcamayı elle girme (nereye, tutar, tarih, ödeme, kategori, not, isteğe bağlı ürünler)
- 💳 Dekont / kart slibi / online sipariş ekran görüntüsü okutma (Trendyol, Getir, Hepsiburada…)
- Fişlerde ödeme yöntemi (nakit/kart), fişte yazıyorsa otomatik
- Panelde "Ödeme yöntemine göre" grafiği; harcama listesinde 🧾/💳/💵 simgeleri
- Fiş okuma ana modeli Gemini 3.5 Flash-Lite (ücretsiz ~500/gün); Flash modelleri yedek (~20/gün)

**Teknik**
- Vercel deployment: `dpl_GWcg5fuGfmfjcKh87vdeYar6zqN2` (yeni dosya: `web/app5.js`)
- Edge function `parse-image`: Supabase sürüm 12 (kind: receipt | flyer | dekont)
- DB: `receipts` tablosuna `source`, `payment_method`, `category`, `note` sütunları; `save_receipt` ve `monthly_stats` güncellendi

**Bilinen durum**
- `vercel.app` bazı Türk internet sağlayıcılarında (Wi-Fi/bilgisayar) engelli; telefonda mobil veriyle açılıyor. Yedek: Netlify projesi `fis-takip.netlify.app`.

## v1.0 — 16 Kasım 2026
- E-posta ile giriş, aile/hane davet kodu
- Fiş ve afiş fotoğrafı okuma (Gemini), kontrol/düzelt ekranı
- Aylık panel: toplam, kategori, mağaza, en çok alınan ürünler, mağaza bazında en çok alınanlar
- Fiyat karşılaştırma (her mağazada en son fiyat; süresi biten afiş fiyatı sayılmaz), alışveriş listesi
- Vercel deployment: `dpl_3DukRmxMrDMB5YixgMJf7QMirejH`

## v1.3 — Ortak fiyat havuzu (2026-11-23)
- marketfiyati.org.tr dış sitelere erişimi kapattı → otomatik çekme kaldırıldı.
- Yeni: **Ortak fiyat havuzu.** Herkesin fiş/afişindeki ürün fiyatları (sadece ürün adı + market + fiyat + tarih) tüm kullanıcılarda görünür; fiş toplamı, şube, kimin aldığı paylaşılmaz. Varsayılan açık, Hesap → "Ortak fiyat havuzu"ndan kapatılabilir. Fiyatlar ekranında "👥 ortak" rozetiyle görünür; aynı ürün+market için en yeni fiyat gösterilir (60 günden eski ortak fiyat gösterilmez).
- `web-prices` edge function (Gemini + Google Arama) hazır ama ücretsiz Gemini planında Google Arama kapalı (429); Gemini'ye fatura tanımlanırsa açılabilir.
- DB: `households.share_prices`, `set_share_prices`, `my_share_prices`, `compare_prices` yeniden yazıldı.
- Vercel: dpl_FfZithohXauegpL2oirE9Tsxa4D7 · Dal: `surum/v1.3`
- Geri dönüş: Vercel'de v1.2.1 (dpl_3iLn89fX7zDvML2jyA5uEkuBJzd7) → Promote to Production.

## v1.4 — Aylık özet indir (2026-11-26)
- Panelde "📄 Aylık özet indir": toplam, kategori, market, ödeme yöntemi, en çok alınanlar, "daha ucuza alabilirdin" tablosu (senin + ortak havuz fiyatları), AI tavsiyeleri, en çok harcanan marketin kart/fırsat bilgisi. "PDF olarak kaydet" ile indirilir.
- Yeni edge function `monthly-advice` (Gemini, sadece toplu özet gönderilir). Gemini yanıt vermezse kural tabanlı tavsiyeler.
- Market kart bilgileri (Migros Money, A101 uygulaması/Hadi, BİM, Cepte ŞOK, CarrefourSA Kart, File) Kasım 2026'da kontrol edildi, `web/app7.js` içinde.
- Vercel: dpl_DLC45bL2UwfzcoqpDsnbjwndUnLT · Dal: `surum/v1.4` · Geri dönüş: v1.3 (dpl_FfZithohXauegpL2oirE9Tsxa4D7) → Promote.
