import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// v1.3: Güncel market fiyatlarını Gemini + Google Arama ile bulur (resmi API, scraping yok).
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const CHAINS = ["A101", "BİM", "ŞOK", "Migros", "CarrefourSA"];
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

function prompt(products: { name: string; unit: string }[], today: string) {
  const list = products.map((p, i) => `${i + 1}. ${p.name} (${p.unit === "kg" ? "kg ile satılır" : "adet/paket"})`).join("\n");
  return `Bugün ${today}. Türkiye'deki şu zincir marketlerin GÜNCEL raf/online fiyatlarını Google'da ara: ${CHAINS.join(", ")}.
Ürünler:
${list}

Kurallar:
- Sadece bulduğun gerçek fiyatları yaz, tahmin etme. Bulamadığını hiç yazma.
- "kg ile satılır" ürünlerde price = 1 kg fiyatı, pack_size = null.
- Adında gramaj/hacim olan ürünlerde (ör. "kaşar peyniri 600 gr") SADECE aynı gramajlı ürünü yaz; pack_size o gramaj.
- Adında gramaj olmayan adet ürünlerde, ürünün o markette satıldığı gramajı pack_size'a mutlaka yaz (ör. "500 gr").
- unit_price: kg/lt başına fiyat (hesaplayabiliyorsan), unit_label "kg" | "lt" | "adet".
- title: markette görünen tam ürün adı (marka dahil).
- Son 30 günden eski fiyatları alma.
Cevabı SADECE şu JSON olarak ver, başka metin yazma:
{"prices":[{"i":1,"chain":"BİM","price":69.5,"title":"...","pack_size":"1 kg" ,"unit_price":69.5,"unit_label":"kg","date":"YYYY-MM-DD"}]}`;
}

async function ask(apiKey: string, text: string, search = true) {
  let last = "";
  for (const model of MODELS) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 45000);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", signal: ac.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text }] }], ...(search ? { tools: [{ google_search: {} }] } : {}), generationConfig: { temperature: 0.1 } }),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) { last += ` | ${model} ${r.status} ${b?.error?.message ?? ""}`.slice(0, 160); console.log(last); continue; }
      const out = (b.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
      const m = out.match(/\{[\s\S]*\}/);
      if (!m) { last += ` | ${model}: JSON yok ${out.slice(0,200)}`; continue; }
      return { model, data: JSON.parse(m[0]) };
    } catch (e) { last += ` | ${model}: ${e}`; console.log(last); }
    finally { clearTimeout(t); }
  }
  throw new Error(last || "model yanıt vermedi");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const env = Deno.env.toObject();
    const keyName = ["GEMINI_API_KEY", "GOOGLE_API_KEY"].find((k) => env[k]?.trim()) ?? Object.keys(env).find((k) => /gemini/i.test(k));
    const apiKey = keyName ? env[keyName].trim() : "";
    if (!apiKey) return json({ error: "GEMINI_API_KEY yok" }, 500);
    const { products = [], nosearch = false } = await req.json();
    if (!Array.isArray(products) || !products.length) return json({ rows: [] });
    const ps = products.slice(0, 12);
    const today = new Date().toISOString().slice(0, 10);
    const { model, data } = await ask(apiKey, prompt(ps, today), !nosearch);
    const rows: any[] = [];
    for (const x of data.prices ?? []) {
      const p = ps[(x.i | 0) - 1];
      const chain = CHAINS.find((c) => c.toLocaleLowerCase("tr") === String(x.chain ?? "").toLocaleLowerCase("tr").replace("carrefour", "carrefoursa").replace("carrefoursasa", "carrefoursa"));
      const price = +x.price;
      if (!p || !chain || !(price > 0) || price > 100000) continue;
      if (p.unit !== "kg" && !x.pack_size) continue;
      const d = /^\d{4}-\d{2}-\d{2}$/.test(x.date ?? "") ? x.date : today;
      if (Date.now() - new Date(d).getTime() > 31 * 864e5) continue;
      rows.push({
        product_id: p.id, chain, price, unit: p.unit, observed_at: new Date(d + "T12:00:00+03:00").toISOString(),
        title: String(x.title ?? "").slice(0, 120), branch: "online", unit_price: +x.unit_price || null,
        unit_label: ["kg", "lt", "adet"].includes(x.unit_label) ? x.unit_label : null, pack_size: p.unit === "kg" ? null : String(x.pack_size).slice(0, 20),
      });
    }
    // aynı ürün+market için en ucuzu tut
    const best: Record<string, any> = {};
    for (const r of rows) { const k = r.product_id + "|" + r.chain; if (!best[k] || r.price < best[k].price) best[k] = r; }
    return json({ model, rows: Object.values(best) });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 502);
  }
});
