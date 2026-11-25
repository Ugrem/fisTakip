/* ================= PRICES ================= */
$("#segSearch").onclick = () => { $("#segSearch").classList.add("on"); $("#segList").classList.remove("on"); $("#pSearch").classList.remove("hidden"); $("#pList").classList.add("hidden"); };
$("#segList").onclick = () => { $("#segList").classList.add("on"); $("#segSearch").classList.remove("on"); $("#pList").classList.remove("hidden"); $("#pSearch").classList.add("hidden"); };

let qt;
$("#q").addEventListener("input", () => { clearTimeout(qt); qt = setTimeout(search, 250); });
async function search(){
const q = lowerTR($("#q").value);
if (q.length < 2) { $("#pResults").innerHTML = ""; return; }
const { data, error } = await sb.rpc("compare_prices", { q });
if (error) return toast(error.message);
if (!data.length) { $("#pResults").innerHTML = `<div class="empty">"${esc(q)}" için kayıtlı fiyat yok.</div>`; return; }
const g = {}; data.forEach(r => (g[r.product_name] ??= []).push(r));
$("#pResults").innerHTML = Object.entries(g).map(([name, rows]) => {
rows.sort((a,b) => a.price - b.price);
return `<div class="card prod"><h4>${esc(name)}</h4><div class="list">${rows.map((r,i) => `<div class="it"><div class="l"><b>${esc(r.chain)} ${i===0 && rows.length>1 ? `<span class="pill best">en ucuz</span>` : ""}</b>
<span class="small muted">${r.source === "flyer" ? `<span class="pill flyer">afiş${r.valid_to?` · ${fmtDate(r.valid_to)}'e kadar`:""}</span>` : `fiş · ${fmtDate(r.observed_at)} (${daysAgo(r.observed_at)})`}</span></div>
<b>${money(r.price)}<span class="small muted">/${r.unit}</span></b></div>`).join("")}</div></div>`;
}).join("");
}

$("#shopBtn").onclick = async () => {
const lines = $("#shopList").value.split("\n").map(lowerTR).filter(Boolean);
if (!lines.length) return toast("Listeye ürün yaz");
const results = await Promise.all(lines.map(l => sb.rpc("compare_prices", { q: l }).then(r => ({ q: l, rows: r.data || [] }))));
const chainTot = {}; let missing = [];
const html = results.map(({ q, rows }) => {
if (!rows.length) { missing.push(q); return ""; }
// pick the best-matching product name (exact match first, else the most-recorded one)
const names = [...new Set(rows.map(r => r.product_name))];
const pick = names.includes(q) ? q : names.sort((a,b) => a.length - b.length)[0];
const rr = rows.filter(r => r.product_name === pick).sort((a,b) => a.price - b.price);
rr.forEach(r => { (chainTot[r.chain] ??= { sum:0, n:0 }); chainTot[r.chain].sum += +r.price; chainTot[r.chain].n++; });
return `<div class="it"><div class="l"><b style="text-transform:capitalize">${esc(pick)}</b><span class="small muted">${rr.slice(1).map(r => `${esc(r.chain)} ${money(r.price)}`).join(" · ") || "tek mağazada kayıt var"}</span></div><div style="text-align:right"><b>${money(rr[0].price)}</b><div class="small">${esc(rr[0].chain)}</div></div></div>`;
}).join("");
const found = results.filter(r => r.rows.length).length;
const full = Object.entries(chainTot).filter(([,v]) => v.n === found).sort((a,b) => a[1].sum - b[1].sum);
$("#shopResult").innerHTML = `<div class="card"><h3>Ürün ürün en ucuz</h3><div class="list">${html || `<div class="empty small">Hiçbir ürün için kayıt yok</div>`}</div>
${missing.length ? `<p class="small muted">Kayıt yok: ${missing.map(esc).join(", ")}</p>` : ""}</div>
${full.length ? `<div class="card"><h3>Hepsini tek mağazadan alırsan (birim fiyatlarla)</h3><div class="list">${full.map(([c,v],i) => `<div class="it"><b>${esc(c)} ${i===0?`<span class="pill best">en uygun</span>`:""}</b><b>${money(v.sum)}</b></div>`).join("")}</div></div>` : ""}`;
};

/* ================= SETTINGS ================= */
$("#copyCode").onclick = () => { navigator.clipboard?.writeText(info?.invite_code || ""); toast("Kod kopyalandı"); };
$("#joinBtn").onclick = async () => {
const code = $("#joinCode").value.trim();
if (code.length < 6 || code.length > 8) return toast("Davet kodunu eksiksiz gir");
if (!confirm("Bu haneye katılınca kendi hanendeki kayıtları göremezsin. Devam?")) return;
const { data: joined, error } = await sb.rpc("join_household", { code });
if (error) return toast(error.message);
if (!joined) return toast("Davet kodu bulunamadı");
toast("Haneye katıldın ✓"); $("#joinCode").value = ""; await loadInfo(); loadDocs();
};
async function loadDocs(){
const [{ data: rs }, { data: fs }] = await Promise.all([
sb.from("receipts").select("id, chain, branch, purchased_at, total").order("purchased_at", { ascending:false }).limit(200),
sb.from("flyers").select("id, chain, valid_from, valid_to, created_at").order("created_at", { ascending:false }).limit(50),
]);
const a = (rs||[]).map(r => `<div class="it" data-rid="${r.id}" style="cursor:pointer"><div class="l"><b>🧾 ${esc(r.chain)}</b><span class="small muted">${fmtDT(r.purchased_at)}</span></div><b>${money(r.total)}</b></div>`);
const b = (fs||[]).map(f => `<div class="it"><div class="l"><b>🏷️ ${esc(f.chain)} afişi</b><span class="small muted">${fmtDate(f.valid_from)}${f.valid_to?` – ${fmtDate(f.valid_to)}`:""}</span></div><button class="btn danger sm" data-fid="${f.id}">Sil</button></div>`);
$("#allDocs").innerHTML = [...a, ...b].join("") || `<div class="empty small">Henüz kayıt yok</div>`;
$$("#allDocs [data-rid]").forEach(el => el.onclick = () => openReceipt(el.dataset.rid));
$$("#allDocs [data-fid]").forEach(el => el.onclick = async () => {
if (!confirm("Afiş ve fiyatları silinsin mi?")) return;
await sb.from("flyers").delete().eq("id", el.dataset.fid); toast("Silindi"); loadDocs();
});
}

/* ================= BOOT ================= */
(async () => { const { data: { session } } = await sb.auth.getSession(); session ? enterApp(session.user) : showAuth(); })();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
