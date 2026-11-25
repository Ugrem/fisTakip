/* ===== v1.3: Ortak fiyat havuzu =====
   Kullanıcıların fiş/afişlerindeki ÜRÜN FİYATLARI (sadece ürün adı + market + fiyat + tarih) herkesle paylaşılır.
   Fiş toplamı, şube, kim aldığı paylaşılmaz. Hesap'tan kapatılabilir. (marketfiyati.org.tr dış erişimi kapattığı için kaldırıldı) */
try { localStorage.removeItem("fis-takip-autoprice-v2"); } catch {}
$("#v-settings .card").insertAdjacentHTML("afterend", `
<div class="card" id="shCard">
  <h3>👥 Ortak fiyat havuzu</h3>
  <label class="row" style="cursor:pointer;margin-bottom:6px"><span>Diğer kullanıcıların fiş/afiş fiyatlarını gör, benimkiler de katkı sağlasın</span>
    <input type="checkbox" id="shToggle" style="flex:0;width:22px;height:22px;accent-color:var(--brand)"></label>
  <p class="small muted" style="margin:0">Sadece ürün fiyatı paylaşılır (ör. "domates · BİM · 69 ₺/kg · 2 gün önce"). Fiş toplamın, harcamaların, şube ve kimin aldığı paylaşılmaz. Kapatırsan sadece kendi fiyatlarını görürsün.</p>
</div>`);
(async function shInit(){
  if (!(info && me)) return setTimeout(shInit, 1000);
  const { data } = await sb.rpc("my_share_prices");
  $("#shToggle").checked = data !== false;
})();
$("#shToggle").onchange = async (e) => {
  const { error } = await sb.rpc("set_share_prices", { p_on: e.target.checked });
  if (error) { e.target.checked = !e.target.checked; return toast(error.message); }
  toast(e.target.checked ? "Ortak fiyatlar açık ✓" : "Ortak fiyatlar kapalı");
};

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
        : r.source === "shared" ? `<span class="pill" style="background:#ede9fe;color:#5b21b6">👥 ortak</span> fiş · ${fmtDate(r.observed_at)} (${daysAgo(r.observed_at)})`
        : r.source === "online" ? `<span class="pill" style="background:#e0f2fe;color:#075985">🌐 güncel · ${daysAgo(r.observed_at)}</span> ${esc(r.matched_title || "")}${r.branch?` · ${esc(r.branch)}`:""}`
        : `fiş · ${fmtDate(r.observed_at)} (${daysAgo(r.observed_at)})`;
      return `<div class="it"><div class="l"><b>${esc(r.chain)} ${i===0 && rs.length>1 ? `<span class="pill best">en ucuz</span>` : ""}</b>
        <span class="small muted" style="white-space:normal">${src}</span></div>
        <div style="text-align:right;white-space:nowrap"><b>${money(r.price)}<span class="small muted">/${r.unit === "kg" ? "kg" : (r.pack_size || "adet")}</span></b>${r.unit_price && r.unit_label && r.unit_label !== "adet" && r.unit !== "kg" ? `<div class="small muted">${money(r.unit_price)}/${r.unit_label}</div>` : ""}</div></div>`;
    }).join("")}</div></div>`;
  }).join("");
};

/* v1.4: aylık özet modülünü yükle */
(function(){ const sc = document.createElement("script"); sc.src = "/app7.js?v=1.4"; document.body.appendChild(sc); })();
