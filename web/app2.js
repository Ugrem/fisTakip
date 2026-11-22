/* ================= DASHBOARD ================= */
$("#mPrev").onclick = () => { month.setMonth(month.getMonth()-1); loadDashboard(); };
$("#mNext").onclick = () => { month.setMonth(month.getMonth()+1); loadDashboard(); };

function bars(el, rows, key="amount"){
if (!rows.length) { el.innerHTML = `<div class="empty small">Henüz veri yok</div>`; return; }
const max = Math.max(...rows.map(r => +r[key]));
el.innerHTML = rows.map(r => `<div class="b"><div class="lbl"><span>${esc(r.name)}${r.visits?` <span class="muted small">· ${r.visits} fiş</span>`:""}</span><b>${money(r[key])}</b></div><div class="track"><div class="fill" style="width:${(+r[key]/max*100).toFixed(1)}%"></div></div></div>`).join("");
}

async function loadDashboard(){
$("#mLabel").textContent = month.toLocaleDateString("tr-TR", { month:"long", year:"numeric" });
const p = `${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,"0")}-01`;
const { data: s, error } = await sb.rpc("monthly_stats", { p_month: p });
if (error) { toast(error.message); return; }
$("#kTotal").textContent = money(s.total);
if (+s.prev_total > 0) {
const d = (s.total - s.prev_total) / s.prev_total * 100;
$("#kDelta").innerHTML = `<span style="color:${d>0?'var(--danger)':'var(--ok)'}">${d>0?'▲':'▼'} %${Math.abs(d).toFixed(0)}</span> <span class="muted">geçen aya göre (${money(s.prev_total)})</span>`;
} else $("#kDelta").innerHTML = "";
$("#kCount").textContent = s.receipt_count;
$("#kAvg").textContent = s.receipt_count ? money(s.total / s.receipt_count) : "—";
$("#kTopCat").textContent = s.by_category[0]?.name || "—";
const topVisit = [...s.by_chain].sort((a,b)=>b.visits-a.visits)[0];
$("#kTopChain").textContent = topVisit ? topVisit.name : "—";
bars($("#byCat"), s.by_category);
bars($("#byChain"), s.by_chain);
$("#topProducts").innerHTML = s.top_products.length ? s.top_products.map((r,i) => `<div class="it"><div class="l"><b style="text-transform:capitalize">${i+1}. ${esc(r.name)}</b><span class="small muted">${(+r.qty).toLocaleString("tr-TR")} birim</span></div><b>${money(r.amount)}</b></div>`).join("") : `<div class="empty small">Henüz veri yok</div>`;
const g = {}; s.top_by_chain.forEach(r => (g[r.chain] ??= []).push(r));
$("#topByChain").innerHTML = Object.keys(g).length ? Object.entries(g).map(([c, rows]) => `<div style="margin-bottom:12px"><b>${esc(c)}</b><div class="small" style="margin-top:4px">${rows.map(r => `<span class="pill" style="margin:2px 4px 2px 0;text-transform:capitalize">${esc(r.name)} · ${money(r.amount)}</span>`).join("")}</div></div>`).join("") : `<div class="empty small">Henüz veri yok</div>`;
$("#recentReceipts").innerHTML = s.receipts.length ? s.receipts.map(r => `<div class="it" data-rid="${r.id}" style="cursor:pointer"><div class="l"><b>${esc(r.chain)}${r.branch?` <span class="muted small">${esc(r.branch)}</span>`:""}</b><span class="small muted">${fmtDT(r.purchased_at)}</span></div><b>${money(r.total)}</b></div>`).join("")
: `<div class="empty">Bu ay fiş yok.<br><button class="btn sm" style="margin-top:10px" onclick="document.querySelector('[data-v=add]').click()">İlk fişini yükle</button></div>`;
$$("#recentReceipts [data-rid]").forEach(el => el.onclick = () => openReceipt(el.dataset.rid));
}

/* ================= RECEIPT DETAIL ================= */
async function openReceipt(id){
const { data: r } = await sb.from("receipts").select("*, receipt_items(*)").eq("id", id).single();
if (!r) return;
let img = "";
if (r.image_path) { const { data } = await sb.storage.from("images").createSignedUrl(r.image_path, 600); if (data) img = `<img class="preview" src="${data.signedUrl}" style="margin-bottom:12px">`; }
openModal(`<div class="row" style="margin-bottom:10px"><h3 style="margin:0">${esc(r.chain)} ${r.branch?`<span class="muted small">${esc(r.branch)}</span>`:""}</h3><button class="btn light sm" style="flex:0" id="mClose">Kapat</button></div>
<div class="muted small" style="margin-bottom:10px">${fmtDT(r.purchased_at)} · Toplam <b>${money(r.total)}</b></div>${img}
<div class="card list">${r.receipt_items.map(i => `<div class="it"><div class="l"><b style="text-transform:capitalize">${esc(i.raw_name)}</b><span class="small muted">${(+i.quantity).toLocaleString("tr-TR")} ${i.unit} × ${money(i.unit_price)} · ${esc(i.category)}</span></div><b>${money(i.line_total)}</b></div>`).join("")}</div>
<button class="btn danger block" id="delR">Fişi sil</button>`);
$("#mClose").onclick = closeModal;
$("#delR").onclick = async () => {
if (!confirm("Bu fiş ve fiyat kayıtları silinsin mi?")) return;
const { error } = await sb.from("receipts").delete().eq("id", id);
if (error) return toast(error.message);
if (r.image_path) sb.storage.from("images").remove([r.image_path]);
closeModal(); toast("Fiş silindi"); loadDashboard(); loadDocs();
};
}
function openModal(html){ $("#modalBody").innerHTML = html; $("#modal").classList.remove("hidden"); }
function closeModal(){ $("#modal").classList.add("hidden"); }
$("#modal").onclick = (e) => { if (e.target.id === "modal") closeModal(); };

