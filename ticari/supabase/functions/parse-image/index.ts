import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CATEGORIES = [
  "Sebze-Meyve", "Et-Tavuk-Balık", "Süt-Kahvaltılık", "Fırın-Ekmek", "Temel Gıda",
  "Atıştırmalık", "İçecek", "Dondurulmuş", "Temizlik", "Kişisel Bakım", "Bebek", "Ev-Diğer", "Diğer",
];
const EXP_CATEGORIES = [
  "Market", "Yemek-Restoran", "Giyim", "Elektronik", "Ulaşım", "Fatura-Abonelik", "Sağlık",
  "Eğitim", "Eğlence", "Kişisel Bakım", "Ev-Diğer", "Diğer",
];
const CHAINS = ["A101", "BİM", "ŞOK", "File", "Çağrı", "Migros", "CarrefourSA", "Hakmar", "Macrocenter", "Metro", "Bizim Toptan", "Onur Market"];

const NAME_RULES = `product_name kuralı: kısa, küçük harf, Türkçe, genel ürün adı + varsa miktar/boyut; marka ve çeşit (salkım, çeri vb.) yazma (ürünün kimliği markaya bağlıysa, ör. kola, yaz).
Örnekler: "DMTS SLKM KG" -> "domates", "PINAR SUT 1L" -> "süt 1 lt", "YUMURTA 30LU" -> "yumurta 30'lu", "AYCICEK YAGI 5L" -> "ayçiçek yağı 5 lt", "EKMEK 200G" -> "ekmek".
raw_name sadece ürün adı satırı olsun (miktar satırını ekleme).
Mevcut ürün listesinde aynı ürün varsa AYNEN o adı kullan.`;

function receiptPrompt(today: string, known: string) {
  return `Bu bir Türkiye market fişi fotoğrafı. Bugün: ${today}. Sadece JSON döndür:
{"chain": string, "branch": string|null, "purchased_at": "YYYY-MM-DDTHH:MM:00+03:00", "total": number, "payment_method": "nakit"|"kart"|null,
 "items": [{"raw_name": string, "product_name": string, "category": string, "quantity": number, "unit": "kg"|"lt"|"adet", "unit_price": number, "line_total": number}],
 "confidence": "high"|"medium"|"low", "notes": string|null}
Kurallar:
- chain: şu listeden biri olmalı: ${CHAINS.join(", ")}; değilse fişte yazan mağaza adı.
- branch: şube/mahalle adı (varsa, kısa).
- total: indirimler düşülmüş ödenen TOPLAM.
- payment_method: fişte NAKİT yazıyorsa "nakit", KREDİ KARTI/BANKA KARTI yazıyorsa "kart", yoksa null.
- raw_name: fişte yazdığı gibi.
- Tartılı ürünlerde (ör. "1,235 KG X 34,90") quantity=kg, unit="kg", unit_price=kg fiyatı.
- Adetli ürünlerde ("3 AD X 12,50") quantity=adet, unit_price=adet fiyatı.
- Ürünün altındaki İNDİRİM/KAMPANYA satırını o ürünün line_total'ından düş ve unit_price = line_total/quantity yap.
- KDV, ara toplam, ödeme, kart, para üstü satırlarını ürün olarak ALMA. Poşet bir üründür (category "Diğer").
- category şu listeden: ${CATEGORIES.join(", ")}.
- Sayılar nokta ondalıklı number olsun (34.90).
- Okunamayan alanı tahmin etme; confidence'ı düşür ve notes'a yaz.
${NAME_RULES}
Mevcut ürün listesi: ${known}`;
}

function dekontPrompt(today: string) {
  return `Bu bir harcama belgesi: kart slipi, banka/uygulama ödeme dekontu, e-fatura veya online sipariş özeti ekran görüntüsü (Trendyol, Hepsiburada, Getir, Yemeksepeti, Amazon vb.). Bugün: ${today}. Sadece JSON döndür:
{"chain": string, "purchased_at": "YYYY-MM-DDTHH:MM:00+03:00", "total": number, "payment_method": "kart"|"online"|"nakit"|"diger",
 "category": string, "note": string|null,
 "items": [{"raw_name": string, "product_name": string, "category": string, "quantity": number, "unit": "kg"|"lt"|"adet", "unit_price": number, "line_total": number}],
 "confidence": "high"|"medium"|"low", "notes": string|null}
Kurallar:
- chain: paranın ödendiği işyeri/satıcı/platform adı, kısa ve okunur (ör. "Trendyol", "Getir", "Shell", "Starbucks"). Banka adını yazma.
- total: ödenen toplam tutar (TL). Kargo dahil, iade/indirim düşülmüş.
- payment_method: online sipariş/uygulama ise "online", kart slipi/POS ise "kart", nakitse "nakit".
- category şu listeden: ${EXP_CATEGORIES.join(", ")}.
- note: ne alındığını özetleyen kısa not (ör. "2 tişört", "akşam yemeği"), yoksa null.
- items: sadece belgede ürünler tek tek listelenmişse doldur, yoksa []. items içindeki category de aynı listeden olsun.
- Kart numarası, IBAN, hesap numarası gibi bilgileri ASLA yazma.
- Tarih yoksa bugünü kullan ve notes'a yaz. Saat yoksa 12:00.
- Sayılar nokta ondalıklı number olsun.
${NAME_RULES}`;
}

function flyerPrompt(today: string, known: string) {
  return `Bu bir Türkiye market afişi/broşürü/raf etiketi fotoğrafı. Bugün: ${today}. Sadece JSON döndür:
{"chain": string|null, "valid_from": "YYYY-MM-DD"|null, "valid_to": "YYYY-MM-DD"|null,
 "items": [{"raw_name": string, "product_name": string, "category": string, "unit": "kg"|"lt"|"adet", "price": number, "old_price": number|null}],
 "confidence": "high"|"medium"|"low", "notes": string|null}
Kurallar:
- chain: ${CHAINS.join(", ")} listesinden biri (logo/renkten anla); emin değilsen null.
- Afişte tarih aralığı varsa valid_from/valid_to; yıl yazmıyorsa bugünün yılını kullan.
- price: indirimli (geçerli) fiyat; kg fiyatı yazıyorsa unit="kg".
- category şu listeden: ${CATEGORIES.join(", ")}.
- Sayılar nokta ondalıklı number olsun.
${NAME_RULES}
Mevcut ürün listesi: ${known}`;
}

async function timedFetch(url: string, init: RequestInit, ms: number) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...init, signal: ac.signal }); } finally { clearTimeout(t); }
}

async function callGemini(apiKey: string, model: string, mime: string, data: string, prompt: string, ms: number, thinking: string | null) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const t0 = Date.now();
  try {
    const res = await timedFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: mime, data } }, { text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.1, ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) },
      }),
    }, ms);
    const body = await res.json().catch(() => ({}));
    console.log(`gemini ${model} -> ${res.status} in ${Date.now() - t0}ms`, res.ok ? "" : JSON.stringify(body).slice(0, 300));
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    console.log(`gemini ${model} failed after ${Date.now() - t0}ms: ${e}`);
    return { ok: false, status: 599, body: { error: { message: `Zaman aşımı / bağlantı hatası: ${e}` } } };
  }
}

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let refundOnCrash: (() => Promise<void>) | null = null;
  try {
    const env = Deno.env.toObject();
    const keyName = ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_KEY"].find((k) => env[k]?.trim())
      ?? Object.keys(env).find((k) => /gemini|google_api/i.test(k) && env[k]?.trim());
    const apiKey = keyName ? env[keyName].trim() : "";
    if (!apiKey) return json({ error: "GEMINI_API_KEY tanımlı değil" }, 500);

    const payload = await req.json();
    if (payload.diag && Deno.env.get("ALLOW_DIAG") === "1") {
      const r = await timedFetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": apiKey } }, 15000)
        .then(async (x) => ({ status: x.status, body: await x.json() })).catch((e) => ({ status: 0, body: String(e) }));
      const names = (r.body?.models ?? []).filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent")).map((m: any) => m.name);
      return json({ keyName, status: r.status, error: r.body?.error?.message, models: names });
    }
    const { image, mime = "image/jpeg", kind = "receipt" } = payload;
    console.log(`parse start kind=${kind} bytes=${image?.length ?? 0}`);
    if (!image) return json({ error: "Fotoğraf yok" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    // TİCARİ: giriş zorunlu + kredi (fiş/afiş/dekont = 1 kredi; başarısız okumada iade)
    const { data: who } = await supabase.auth.getUser();
    if (!who?.user) return json({ error: "Giriş gerekli" }, 401);
    if (!["receipt", "flyer", "dekont"].includes(kind)) return json({ error: "Geçersiz tür" }, 400);
    if (image.length > 8_000_000) return json({ error: "Fotoğraf çok büyük" }, 413);
    const { data: creditId, error: credErr } = await supabase.rpc("consume_credit", { p_kind: kind });
    if (credErr) {
      const noCredit = /^KREDI:/.test(credErr.message);
      return json({ error: credErr.message.replace(/^KREDI:\s*/, ""), no_credit: noCredit }, noCredit ? 402 : 500);
    }
    const refund = () => supabase.rpc("refund_credit", { p_id: creditId }).then(() => {}, () => {});
    refundOnCrash = refund;
    const { data: prods } = await Promise.race([
      supabase.from("products").select("name").order("name").limit(500),
      new Promise<any>((r) => setTimeout(() => r({ data: [] }), 5000)),
    ]);
    const known = (prods ?? []).map((p: { name: string }) => p.name).join(" | ") || "(boş)";

    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
    const prompt = kind === "flyer" ? flyerPrompt(today, known) : kind === "dekont" ? dekontPrompt(today) : receiptPrompt(today, known);

    // Free tier: Flash-Lite ~500/day, Flash models only ~20/day -> Lite first, Flash as backup
    const plan: [string, number, string | null][] = [
      ["gemini-3.5-flash-lite", 35000, "minimal"],
      ["gemini-flash-lite-latest", 30000, "minimal"],
      ["gemini-3.5-flash", 45000, null],
      ["gemini-3.8-flash", 40000, "low"],
    ];
    let last: { status: number; body: any } | null = null;
    const started = Date.now();
    for (const [m, ms, th] of plan) {
      if (Date.now() - started > 100000) break;
      const r = await callGemini(apiKey, m, mime, image, prompt, ms, th);
      if (r.ok) {
        const text = r.body?.candidates?.[0]?.content?.parts?.map((p: any) => p.thought ? "" : (p.text ?? "")).join("") ?? "";
        const cleaned = text.replace(/^```(json)?/i, "").replace(/```$/, "").trim();
        try {
          return json({ model: m, result: JSON.parse(cleaned) });
        } catch {
          last = { status: 502, body: { error: { message: "AI cevabı okunamadı" } } };
          continue;
        }
      }
      last = r;
    }
    await refund();
    const limit = last?.status === 429;
    return json({ error: limit ? "Okuma servisi şu an yoğun, krediniz iade edildi. Birazdan tekrar dene ya da elle gir" : "Okunamadı, kredin iade edildi. Birazdan tekrar dene", status: last?.status, detail: last?.body?.error?.message }, 502);
  } catch (e) {
    await refundOnCrash?.();
    return json({ error: String(e) }, 500);
  }
});
