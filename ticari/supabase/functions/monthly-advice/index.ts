import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// v1.4: Aylık özet için kişisel tavsiyeler (sadece toplu istatistik gönderilir, fiş fotoğrafı yok).
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const env = Deno.env.toObject();
    const keyName = ["GEMINI_API_KEY", "GOOGLE_API_KEY"].find((k) => env[k]?.trim()) ?? Object.keys(env).find((k) => /gemini/i.test(k));
    const apiKey = keyName ? env[keyName].trim() : "";
    if (!apiKey) return json({ error: "GEMINI_API_KEY yok" }, 500);
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: cr, error: ce } = await user.rpc("my_credits");
    if (ce || cr?.plan !== "pro") return json({ error: "Pro'ya özel" }, 402);
    const { summary } = await req.json();
    if (!summary) return json({ error: "özet yok" }, 400);
    const prompt = `Sen Türkiye'de yaşayan bir kullanıcıya market ve harcama tasarrufu öneren, samimi ama net bir asistansın.
Aşağıda kullanıcının bir aylık harcama özeti var (TL). Buna göre 5 adet KISA, SOMUT, bu veriye özel tavsiye yaz.
- Her tavsiye 1-2 cümle, Türkçe, "sen" diliyle.
- Rakam kullan (ör. "atıştırmalığa 850 ₺ harcamışsın, bu toplamın %12'si").
- "Daha ucuz yer" verisi varsa onu mutlaka kullan.
- Genel geçer laf ("bütçe yap" gibi) yazma; veride dayanağı olmayan şey uydurma, market kampanyası/kart uydurma.
Sadece JSON ver: {"tips":["...","..."]}

ÖZET:
${JSON.stringify(summary).slice(0, 6000)}`;
    let last = "";
    for (const model of MODELS) {
      const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 30000);
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST", signal: ac.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.4 } }),
        });
        const b = await r.json().catch(() => ({}));
        if (!r.ok) { last += ` | ${model} ${r.status}`; continue; }
        const out = (b.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
        const tips = (JSON.parse(out.match(/\{[\s\S]*\}/)?.[0] ?? "{}").tips ?? []).filter((x: unknown) => typeof x === "string").slice(0, 6);
        if (tips.length) return json({ model, tips });
        last += ` | ${model}: boş`;
      } catch (e) { last += ` | ${model}: ${e}`; }
      finally { clearTimeout(t); }
    }
    return json({ error: last || "yanıt yok" }, 502);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
