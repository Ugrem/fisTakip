/* ===== v1.4: Aylık özet indir (PDF) + tavsiyeler + en çok harcanan marketin kart/fırsat bilgisi ===== */
let __stats = null, __statsMonth = null;
(function wrapRpc(){
  const prev = sb.rpc.bind(sb);
  sb.rpc = function(fn, args){
    const q = prev(fn, args);
    if (fn !== "monthly_stats") return q;
    return Promise.resolve(q).then(res => { if (res.data) { __stats = res.data; __statsMonth = args?.p_month; } return res; });
  };
})();

/* Market kart / fırsat bilgileri — Kasım 2026'da kontrol edildi; kampanyalar sık değişir, uygulamadan teyit et. */
const CHAIN_TIPS = {
  "Migros": { card: "Money (Migros'un sadakat programı)", items: [
    "Ücretsiz Money üyeliği aç: kasada telefon numaranı tuşlayıp Money kazanırsın, kazandığın Money'yi sonraki alışverişte harcarsın.",
    "Money / Migros uygulamasında sana özel indirimler ve Money hediye kampanyaları çıkıyor; alışverişten önce bak.",
    "Money Bonus kredi kartı ile Money kampanyaları ve Bonus puan birlikte işler (kart başvurusu bankaya tabidir)."] },
  "A101": { card: "A101 uygulaması + Hadi", items: [
    "A101 uygulamasında (A101 Ekstra / Kapıda) uygulamaya özel indirim kodları ve kampanyalar çıkıyor.",
    "Tom Bank Hadi uygulaması / Hadi kart ile A101'de ödemede nakit iade kampanyaları var (oranı dönem dönem değişir).",
    "Bonus gibi kredi kartı puanların A101'de geçer; banka kampanyalarını takip et."] },
  "BİM": { card: "BİM'in sadakat kartı yok", items: [
    "BİM'de sadakat kartı ve kredi kartı puanı kullanımı yok; tasarruf aktüel ürünlerde.",
    "BİM Market uygulamasından Salı ve Cuma aktüellerini önceden gör, ihtiyacın olanı o gün al.",
    "BİMPARA uygulaması ödeme içindir; dönemsel banka/QR (ör. Paycell, Troy) kampanyalarını kontrol et."] },
  "ŞOK": { card: "Cepte ŞOK uygulaması", items: [
    "Cepte ŞOK uygulamasına üye ol: uygulamaya özel fiyatlar ve dönemsel para iade kampanyaları çıkıyor.",
    "Kasada uygulamadaki kodu okutarak uygulama indirimlerinden mağazada da yararlanabilirsin (kampanya koşuluna bak).",
    "Bonus gibi kredi kartı puanların ŞOK'ta geçer."] },
  "CarrefourSA": { card: "CarrefourSA Kart", items: [
    "CarrefourSA Kart uygulaması ücretsiz; alışveriş geçmişine göre sana özel indirim kuponları tanımlar.",
    "Bonus gibi kredi kartı puanları CarrefourSA'da ve online sitesinde geçer."] },
  "File": { card: "File Market uygulaması", items: [
    "File'nin ayrı bir sadakat kartı bulunamadı; File Market uygulamasındaki online kampanyaları takip et."] },
};
const GENERIC_TIPS = ["Bu marketin mobil uygulamasını indir ve üye ol; çoğu zincir uygulamaya özel indirim veriyor.",
  "Kredi kartı / banka uygulamalarında bu market için dönemsel indirim kampanyalarını kontrol et."];

/* Panel üstüne buton */
document.querySelector(".monthbar")?.insertAdjacentHTML("afterend",
  `<button class="btn ghost block" id="repBtn" style="margin:0 0 12px">📄 Aylık özet indir</button>`);
$("#repBtn").onclick = buildReport;

/* Yazdırma: sadece rapor görünsün */
document.head.insertAdjacentHTML("beforeend", `<style>
#report{display:none}
@media print{
  body > *:not(#report){display:none !important}
  #report{display:block !important;position:static !important;overflow:visible !important;color:#000;background:#fff;padding:0 !important}
  .noprint{display:none !important}
  @page{margin:14mm}
}
#report h1{font-size:22px;margin:0 0 4px} #report h2{font-size:16px;margin:18px 0 8px;border-bottom:2px solid #0f766e;padding-bottom:4px}
#report table{width:100%;border-collapse:collapse;font-size:13px} #report td,#report th{padding:5px 4px;border-bottom:1px solid #e5e7eb;text-align:left}
#report td.r,#report th.r{text-align:right} #report .kpi{display:flex;gap:10px;flex-wrap:wrap} #report .kpi div{flex:1;min-width:120px;border:1px solid #e5e7eb;border-radius:10px;padding:8px}
#report .kpi b{display:block;font-size:18px} #report li{margin:4px 0;line-height:1.4} #report .note{font-size:11px;color:#666}
</style>`);
document.body.insertAdjacentHTML("beforeend", `<div id="report"></div>`);

const pct = (a, b) => b > 0 ? `%${Math.round(a / b * 100)}` : "";

async function savingsFor(top){
  const out = [];
  for (const p of (top || []).slice(0, 8)) {
    const qty = +p.qty, paid = qty > 0 ? +p.amount / qty : 0;
    if (!(paid > 0)) continue;
    const { data } = await sb.rpc("compare_prices", { q: p.name });
    const rows = (data || []).filter(r => r.product_name === p.name && +r.price > 0);
    if (!rows.length) continue;
    const best = rows.reduce((a, b) => (+a.price <= +b.price ? a : b));
    if (+best.price < paid * 0.95) out.push({ name: p.name, paid, best: +best.price, chain: best.chain, save: (paid - best.price) * qty });
  }
  return out.sort((a, b) => b.save - a.save);
}

function ruleTips(s, sav){
  const t = [];
  const tot = +s.total || 0;
  if (+s.prev_total > 0) { const d = (tot - s.prev_total) / s.prev_total * 100;
    t.push(d > 0 ? `Geçen aya göre %${d.toFixed(0)} daha fazla harcadın (${money(s.prev_total)} → ${money(tot)}).` : `Geçen aya göre %${Math.abs(d).toFixed(0)} daha az harcadın, güzel gidiyor.`); }
  if (s.by_category?.[0]) t.push(`En çok "${s.by_category[0].name}" kategorisine harcadın: ${money(s.by_category[0].amount)} (${pct(s.by_category[0].amount, tot)}).`);
  if (sav[0]) t.push(`${sav[0].name} ürününü ${sav[0].chain}'den alsaydın bu ay yaklaşık ${money(sav[0].save)} tasarruf ederdin.`);
  const snack = s.by_category?.find(c => /Atıştırmalık|İçecek/.test(c.name));
  if (snack && tot && snack.amount / tot > 0.1) t.push(`${snack.name} harcaman toplamın ${pct(snack.amount, tot)}'i; burada kısmak en kolay tasarruf.`);
  return t;
}

async function buildReport(){
  const btn = $("#repBtn");
  const { data: cr } = await sb.rpc("my_credits");
  if (cr?.plan !== "pro") { toast("Aylık PDF özet ve kişisel tavsiyeler Pro'ya özel", 3500); window.openUpgrade?.(); return; }
  const pm = `${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,"0")}-01`;
  if (!__stats || __statsMonth !== pm) {
    const { data, error } = await sb.rpc("monthly_stats", { p_month: pm });
    if (error || !data) { toast("Özet alınamadı"); return; }
    __stats = data; __statsMonth = pm;
  }
  const s = __stats;
  btn.disabled = true; btn.textContent = "Özet hazırlanıyor…";
  try {
    const monthName = new Date(__statsMonth + "T12:00:00").toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
    const tot = +s.total || 0;
    const topChain = [...(s.by_chain || [])].sort((a, b) => b.amount - a.amount)[0];
    const sav = await savingsFor(s.top_products);
    const savTotal = sav.reduce((a, b) => a + b.save, 0);

    // AI tavsiyeleri (sadece toplu özet gönderilir)
    let tips = [];
    try {
      const summary = { ay: monthName, toplam: tot, onceki_ay: s.prev_total, fis_sayisi: s.receipt_count,
        kategoriler: s.by_category, marketler: s.by_chain, odeme: s.by_payment, en_cok_urunler: s.top_products?.slice(0, 10),
        daha_ucuz_yer: sav.slice(0, 5).map(x => ({ urun: x.name, odedigin_birim: +x.paid.toFixed(2), en_ucuz: x.best, market: x.chain, tasarruf: +x.save.toFixed(0) })) };
      const { data, error } = await sb.functions.invoke("monthly-advice", { body: { summary } });
      if (!error && data?.tips?.length) tips = data.tips;
    } catch {}
    if (!tips.length) tips = ruleTips(s, sav);

    const ct = topChain ? (CHAIN_TIPS[topChain.name] || { card: null, items: GENERIC_TIPS }) : null;
    const rowsT = (arr, cols) => arr.map(r => `<tr>${cols.map(c => `<td class="${c.r ? "r" : ""}">${c.f(r)}</td>`).join("")}</tr>`).join("");

    $("#report").innerHTML = `
<div class="noprint" style="display:flex;gap:8px;margin-bottom:12px;position:sticky;top:0;background:var(--bg);padding:8px 0">
  <button class="btn block" id="repPrint">⬇️ PDF olarak kaydet</button><button class="btn light" style="flex:0 0 90px" id="repClose">Kapat</button></div>
<h1>Aylık Harcama Özeti — ${esc(monthName)}</h1>
<div class="note">Fiş Takip · ${new Date().toLocaleDateString("tr-TR")} tarihinde oluşturuldu</div>
<h2>Genel durum</h2>
<div class="kpi">
  <div>Toplam harcama<b>${money(tot)}</b>${+s.prev_total > 0 ? `<span class="note">Geçen ay ${money(s.prev_total)}</span>` : ""}</div>
  <div>Fiş / harcama<b>${s.receipt_count}</b><span class="note">Ortalama ${s.receipt_count ? money(tot / s.receipt_count) : "—"}</span></div>
  <div>En çok harcanan yer<b>${esc(topChain?.name || "—")}</b>${topChain ? `<span class="note">${money(topChain.amount)} · ${pct(topChain.amount, tot)}</span>` : ""}</div>
</div>
<h2>Nelere harcadım?</h2>
<table><tr><th>Kategori</th><th class="r">Tutar</th><th class="r">Pay</th></tr>
${rowsT(s.by_category || [], [{ f: r => esc(r.name) }, { r: 1, f: r => money(r.amount) }, { r: 1, f: r => pct(r.amount, tot) }])}</table>
<h2>Nereden aldım?</h2>
<table><tr><th>Market / yer</th><th class="r">Ziyaret</th><th class="r">Tutar</th></tr>
${rowsT(s.by_chain || [], [{ f: r => esc(r.name) }, { r: 1, f: r => r.visits ?? "" }, { r: 1, f: r => money(r.amount) }])}</table>
${(s.by_payment || []).length ? `<h2>Ödeme yöntemi</h2><table>${rowsT(s.by_payment, [{ f: r => esc(r.name) }, { r: 1, f: r => money(r.amount) }])}</table>` : ""}
<h2>En çok aldıklarım</h2>
<table><tr><th>Ürün</th><th class="r">Miktar</th><th class="r">Tutar</th></tr>
${rowsT((s.top_products || []).slice(0, 10), [{ f: r => esc(r.name) }, { r: 1, f: r => (+r.qty).toLocaleString("tr-TR") }, { r: 1, f: r => money(r.amount) }])}</table>
${sav.length ? `<h2>Daha ucuza alabilirdin</h2>
<table><tr><th>Ürün</th><th class="r">Ödediğin</th><th class="r">En ucuz</th><th class="r">Fark</th></tr>
${rowsT(sav.slice(0, 6), [{ f: r => esc(r.name) }, { r: 1, f: r => money(r.paid) }, { r: 1, f: r => `${money(r.best)} <span class="note">${esc(r.chain)}</span>` }, { r: 1, f: r => money(r.save) }])}</table>
<p class="note">Bu ürünleri en ucuz yerden alsaydın yaklaşık <b>${money(savTotal)}</b> tasarruf ederdin. (Fiyatlar senin ve ortak havuzdaki en son fişlerden.)</p>` : ""}
<h2>Sana tavsiyeler</h2>
<ul>${tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
${ct ? `<h2>${esc(topChain.name)} için kart ve fırsatlar</h2>
<p>Bu ay en çok <b>${esc(topChain.name)}</b>'e harcadın (${money(topChain.amount)}).${ct.card ? ` İlgili program: <b>${esc(ct.card)}</b>.` : ""}</p>
<ul>${ct.items.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
<p class="note">Kart ve kampanya bilgileri Kasım 2026'da kontrol edildi; koşullar sık değişir, marketin uygulamasından teyit et.</p>` : ""}`;
    $("#report").style.cssText = "display:block;position:fixed;inset:0;z-index:60;overflow:auto;background:var(--bg);padding:12px 16px 40px";
    $("#repClose").onclick = () => { $("#report").style.cssText = ""; };
    $("#repPrint").onclick = () => { const t = document.title; document.title = `Fis-Takip-Ozet-${__statsMonth?.slice(0, 7)}`; window.print(); document.title = t; };
  } catch (e) {
    toast("Özet hazırlanamadı: " + (e.message || e));
  } finally { btn.disabled = false; btn.textContent = "📄 Aylık özet indir"; }
}
