# Fiş Takip

Market fişi, indirim afişi, dekont ve nakit harcamaları takip eden PWA (telefonda uygulama gibi çalışır).

- **Canlı:** https://fis-takip-two.vercel.app
- **Veritabanı + giriş + fotoğraf depolama:** Supabase (proje `eproeigcvolrhjkevyhh`)
- **Fiş/afiş/dekont okuma:** Supabase Edge Function `parse-image` → Gemini API (`GEMINI_API_KEY` secret)

## Klasörler
- `web/` — sitenin kendisi (statik HTML/CSS/JS, derleme gerekmez). Vercel/Netlify'a olduğu gibi yüklenir.
- `supabase/functions/parse-image/` — fotoğraf okuma fonksiyonu.
- `SURUMLER.md` — sürüm geçmişi ve geri dönme talimatı.

## Sürümler
Her sürüm ayrı bir dalda saklanır: `surum/v1.0`, `surum/v1.1`, … GitHub'da sol üstteki **main** düğmesine bas → sürümü seç → **Code → Download ZIP**.
