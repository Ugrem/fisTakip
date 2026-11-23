/* ===== v1.2: marketfiyati.org.tr'den otomatik güncel fiyat (telefondan çekilir) ===== */
const MF_API = "https://api.marketfiyati.org.tr/api/v2/";
const MF_CHAIN = { a101:"A101", bim:"BİM", sok:"ŞOK", migros:"Migros", carrefour:"CarrefourSA", hakmar:"Hakmar", tarim_kredi:"Tarım Kredi" };
const MF_KEY = "fis-takip-autoprice-v2";
const mfCfg = () => { try { return JSON.parse(localStorage.getItem(MF_KEY)) || {}; } catch { return {}; } };
const mfSave = (c) => { try { localStorage.setItem(MF_KEY, JSON.stringify({ ...mfCfg(), ...c })); } catch {} };
const mfOn = () => mfCfg().enabled !== false; // varsayılan: açık
let mfRunning = false;

/* --- Hesap sekmesine ayar kartı --- */
$("#v-settings .card").insertAdjacentHTML("afterend", `
<div class="card" id="mfCard">
  <h3>🌐 Otomatik fiyat güncelleme</h3>
  <label class="row" style="cursor:pointer;margin-bottom:6px"><span>Yakındaki marketlerin güncel fiyatlarını otomatik çek</span>
    <input type="checkbox" id="mfToggle" style="flex:0;width:22px;height:22px;accent-color:var(--brand)"></label>
  <p class="small muted" style="margin:0 0 10px">Açıkken uygulamayı açtığında günde bir kez, fişlerindeki ürünlerin fiyatı marketfiyati.org.tr'den (A101, BİM, ŞOK, Migros, Tarım Kredi…) çekilir. Konum izni gerekir. Kapalıysa sadece kendi fiş/afişlerin kullanılır.</p>
  <div class="small" id="mfStatus"></div>
  <div class="row" style="margin-top:10px"><button class="btn ghost sm" id="mfNow">Şimdi güncelle</button><button class="btn light sm" id="mfLoc">Konumu yenile</button></div>
</div>`);
function mfRenderStatus(msg){
  const c = mfCfg();
  $("#mfToggle").checked = mfOn();
  $("#mfStatus").innerHTML = msg ? esc(msg) :
    (c.lastRun ? `Son güncelleme: <b>${fmtDT(c.lastRun)}</b> · ${c.lastCount ?? 0} fiyat${c.lat ? ` · ${c.radius || 2} km çevre` : ""}` : `<span class="muted">Henüz güncellenmedi.</span>`);
}
$("#mfToggle").onchange = (e) => { mfSave({ enabled: e.target.checked }); mfRenderStatus(); if (e.target.checked) mfRun(true); };
$("#mfNow").onclick = () => mfRun(true);
$("#mfLoc").onclick = async () => { mfSave({ lat: null, lon: null }); await mfLocate(); mfRenderStatus(); };
mfRenderStatus();

function mfLocate(){
  return new Promise((resolve) => {
    const c = mfCfg();
    if (c.lat && c.lon) return resolve(c);
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => { mfSave({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }); resolve(mfCfg()); },
      () => resolve(null), { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600e3 });
  });
}

async function mfPost(path, body){
  const r = await fetch(MF_API + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("marketfiyati " + r.status);
  return r.json();
}

/* --- ürün adı eşleştirme --- */
const mfNorm = (s) => String(s || "").toLocaleLowerCase("tr").replace(/[%'’.,()/-]/g, " ").replace(/\s+/g, " ").trim();
const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(kg|gr|g|ml|lt|l|cl|lu|li|lı|lü|adet)\b/g;
function mfSplit(name){
  const n = mfNorm(name);
  const sizes = [...n.matchAll(SIZE_RE)].map(m => m[1].replace(",", "."));
  const base = n.replace(SIZE_RE, " ").replace(/\b\d+\b/g, " ").replace(/\s+/g, " ").trim();
  return { base, sizes };
}
const FILLER = new Set(["kg","gr","g","ml","lt","l","adet","1","demet","paket","dökme","dokme","taze","yerli","kilo"]);
function mfScore(product, item){
  const { base, sizes } = mfSplit(product.name);
  const t = mfNorm(item.title);
  const btoks = base.split(" ").filter(Boolean);
  if (!btoks.length) return -99;
  const ttoks = t.split(" ").filter(w => !FILLER.has(w) && !/^\d+([.,]\d+)?$/.test(w));
  const all = btoks.every(b => ttoks.some(w => w.startsWith(b)));
  if (!all) return -99;
  let s = 5;
  if (t.startsWith(btoks[0])) s += 8;
  const extra = ttoks.filter(w => !btoks.some(b => w.startsWith(b))).length;
  s -= 2 * extra;
  if (sizes.length) s += sizes.every(z => t.includes(z)) ? 6 : -6;
  const isKg = /kg/i.test(item.refinedVolumeOrWeight || "") || /\bkg\b/.test(t);
  if (product.unit === "kg") s += isKg ? 3 : -2;
  return s;
}
function mfUnit(d){ // "679,92 ₺/Kg" -> {val:679.92, label:"kg"}
  const m = String(d.unitPrice || "").match(/([\d.]+,\d+|\d+)\s*₺\s*\/\s*(kg|lt|l|adet)/i);
  if (!m) return null;
  const lab = m[2].toLowerCase();
  return { val: +m[1].replace(/\./g, "").replace(",", "."), label: lab === "l" ? "lt" : lab };
}
const mfPack = (it) => String(it.refinedVolumeOrWeight || it.refinedQuantityUnit || "").toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
function mfParseTime(s){ // "23.11.2026 07:46"
  const m = String(s || "").match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00+03:00` : new Date().toISOString();
}

async function mfRun(force){
  if (mfRunning || !info) return;
  if (!mfOn() && !force) return;
  const c0 = mfCfg();
  if (!force && c0.lastRun && Date.now() - new Date(c0.lastRun) < 12 * 3600e3) return;
  mfRunning = true; mfRenderStatus("Konum alınıyor…");
  try {
    const loc = await mfLocate();
    if (!loc?.lat) { mfRenderStatus("Konum izni verilmedi. Tarayıcı ayarlarından bu siteye konum izni ver, sonra 'Şimdi güncelle'ye bas."); return; }
    const radius = loc.radius || 2;
    mfRenderStatus("Yakındaki marketler bulunuyor…");
    const near = await mfPost("nearest", { latitude: loc.lat, longitude: loc.lon, distance: radius });
    const depots = (near || []).map(d => d.id);
    if (!depots.length) { mfRenderStatus("Yakında kayıtlı market şubesi bulunamadı."); return; }
    const { data: prods } = await sb.rpc("tracked_products", { p_limit: 40 });
    if (!prods?.length) { mfRenderStatus("Önce birkaç market fişi yükle, sonra o ürünlerin fiyatları takip edilir."); return; }
    const rows = []; let done = 0;
    const work = async (p) => {
      try {
        const { base } = mfSplit(p.name);
        const j = await mfPost("search", { keywords: base || p.name, latitude: loc.lat, longitude: loc.lon, distance: radius, depots, pages: 0, size: 30 });
        const cands = (j.content || []).map(it => ({ it, s: mfScore(p, it) })).filter(x => x.s > -50);
        if (!cands.length) return;
        const best = Math.max(...cands.map(x => x.s));
        const byChain = {};
        const hasSize = mfSplit(p.name).sizes.length > 0;
        for (const { it, s } of cands) {
          if (s < best - 3) continue;
          for (const d of it.productDepotInfoList || []) {
            const chain = MF_CHAIN[d.marketAdi] || d.marketAdi;
            const u = mfUnit(d);
            // gramajı belirsiz adet ürünlerde sadece "adet" fiyatlı ürünleri al (ekmek, maydanoz…); farklı gramajlar karışmasın
            if (p.unit !== "kg" && !hasSize && (!u || u.label !== "adet")) continue;
            if (p.unit === "kg" && (!u || u.label !== "kg")) continue;
            const price = p.unit === "kg" ? u.val : +d.price; // kg ürün: kg fiyatı; adet ürün: paket fiyatı (aynı gramaj)
            if (!(price > 0)) continue;
            if (!byChain[chain] || price < byChain[chain].price)
              byChain[chain] = { product_id: p.id, chain, price, unit: p.unit, observed_at: mfParseTime(d.indexTime),
                title: it.title, branch: d.depotName, unit_price: u?.val ?? null, unit_label: u?.label ?? null, pack_size: mfPack(it) };
          }
        }
        rows.push(...Object.values(byChain));
      } catch {}
      finally { done++; mfRenderStatus(`Fiyatlar çekiliyor… ${done}/${prods.length}`); }
    };
    const queue2 = [...prods];
    await Promise.all(Array.from({ length: 4 }, async () => { while (queue2.length) await work(queue2.shift()); }));
    const { data: n, error } = await sb.rpc("save_online_prices", { p: rows });
    if (error) throw error;
    mfSave({ lastRun: new Date().toISOString(), lastCount: rows.length, radius });
    mfRenderStatus();
    if (force) toast(`${rows.length} güncel fiyat alındı ✓`);
  } catch (e) {
    mfRenderStatus("Güncelleme başarısız: " + (e.message || e) + ". marketfiyati.org.tr şu an erişilemiyor olabilir.");
  } finally { mfRunning = false; }
}

/* giriş yapılınca (günde bir) arka planda çalıştır */
(function waitLogin(){ if (info && me) setTimeout(() => mfRun(false), 1500); else setTimeout(waitLogin, 1000); })();

/* --- Fiyatlar ekranında çevrimiçi fiyat rozeti --- */
window.search = async function(){
  const q = lowerTR($("#q").value);
  if (q.length < 2) { $("#pResults").innerHTML = ""; return; }
  const { data, error } = await sb.rpc("compare_prices", { q });
  if (error) return toast(error.message);
  if (!data.length) { $("#pResults").innerHTML = `<div class="empty">"${esc(q)}" için kayıtlı fiyat yok.</div>`; return; }
  const g = {}; data.forEach(r => (g[r.product_name] ??= []).push(r));
  $("#pResults").innerHTML = Object.entries(g).map(([name, rs]) => {
    rs.sort((a,b) => a.price - b.price);
    return `<div class="card prod"><h4>${esc(name)}</h4><div class="list">${rs.map((r,i) => {
      const src = r.source === "flyer" ? `<span class="pill flyer">afiş${r.valid_to?` · ${fmtDate(r.valid_to)}'e kadar`:""}</span>`
        : r.source === "online" ? `<span class="pill" style="background:#e0f2fe;color:#075985">🌐 güncel · ${daysAgo(r.observed_at)}</span> ${esc(r.matched_title || "")}${r.branch?` · ${esc(r.branch)}`:""}`
        : `fiş · ${fmtDate(r.observed_at)} (${daysAgo(r.observed_at)})`;
      return `<div class="it"><div class="l"><b>${esc(r.chain)} ${i===0 && rs.length>1 ? `<span class="pill best">en ucuz</span>` : ""}</b>
        <span class="small muted" style="white-space:normal">${src}</span></div>
        <div style="text-align:right;white-space:nowrap"><b>${money(r.price)}<span class="small muted">/${r.unit === "kg" ? "kg" : (r.pack_size || "adet")}</span></b>${r.unit_price && r.unit_label && r.unit_label !== "adet" && r.unit !== "kg" ? `<div class="small muted">${money(r.unit_price)}/${r.unit_label}</div>` : ""}</div></div>`;
    }).join("")}</div></div>`;
  }).join("");
};
