/* ================= ADD / UPLOAD ================= */
$$("#addPick input[type=file]").forEach(inp => inp.onchange = () => {
const files = [...inp.files]; inp.value = "";
if (!files.length) return;
queue = files.map(f => ({ file: f, kind: inp.dataset.kind }));
nextInQueue();
});
function resetAdd(){ $("#addPick").classList.remove("hidden"); $("#addBusy").classList.add("hidden"); $("#addReview").classList.add("hidden"); $("#addReview").innerHTML=""; }

async function compress(file, max=1800, q=0.82){
const bmp = await createImageBitmap(file).catch(() => null);
let w, h, src;
if (bmp) { w = bmp.width; h = bmp.height; src = bmp; }
else { const img = new Image(); img.src = URL.createObjectURL(file); await img.decode(); w = img.naturalWidth; h = img.naturalHeight; src = img; }
const s = Math.min(1, max / Math.max(w, h));
const c = document.createElement("canvas"); c.width = Math.round(w*s); c.height = Math.round(h*s);
c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
const blob = await new Promise(r => c.toBlob(r, "image/jpeg", q));
const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(",")[1]); fr.readAsDataURL(blob); });
return { blob, b64, url: URL.createObjectURL(blob) };
}

async function nextInQueue(){
if (!queue.length) { resetAdd(); go("home"); return; }
const job = queue[0];
$("#addPick").classList.add("hidden"); $("#addReview").classList.add("hidden"); $("#addBusy").classList.remove("hidden");
const left = queue.length > 1 ? ` (${queue.length} kaldı)` : "";
$("#busyText").textContent = (job.kind === "flyer" ? "Afiş okunuyor…" : "Fiş okunuyor…") + left;
try {
const img = await compress(job.file);
const path = `${info.household_id}/${job.kind}s/${crypto.randomUUID()}.jpg`;
const [up, fn] = await Promise.all([
sb.storage.from("images").upload(path, img.blob, { contentType: "image/jpeg" }),
sb.functions.invoke("parse-image", { body: { image: img.b64, mime: "image/jpeg", kind: job.kind } }),
]);
if (fn.error) {
let detail = fn.error.message;
try { const j = await fn.error.context.json(); detail = j.no_credit ? j.error : (j.error || j.detail || detail); if (j.no_credit) setTimeout(() => window.openUpgrade?.(), 1500); } catch {}
throw new Error(detail);
}
window.dispatchEvent(new Event("fis:scanned"));
job.image_path = up.error ? null : path;
job.preview = img.url;
job.data = fn.data.result;
renderReview(job);
} catch (e) {
$("#addBusy").classList.add("hidden");
$("#addReview").classList.remove("hidden");
$("#addReview").innerHTML = `<div class="card"><b>Okunamadı</b><p class="small muted">${esc(e.message)}</p><div class="row"><button class="btn light" id="skip">Geç</button><button class="btn" id="retry">Tekrar dene</button></div><button class="btn ghost block" id="manual" style="margin-top:10px">Elle gir</button></div>`;
$("#skip").onclick = () => { queue.shift(); nextInQueue(); };
$("#retry").onclick = () => nextInQueue();
$("#manual").onclick = () => { job.data = { items: [] }; job.preview = URL.createObjectURL(job.file); renderReview(job); };
}
}

function toLocalInput(iso){
if (!iso) { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,16); }
const m = String(iso).match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
return m ? `${m[1]}T${m[2]}` : (String(iso).match(/^\d{4}-\d{2}-\d{2}/) ? `${String(iso).slice(0,10)}T12:00` : toLocalInput(null));
}
const opt = (list, v) => list.map(x => `<option ${x===v?"selected":""}>${esc(x)}</option>`).join("");
const chainOpt = (v) => {
if (!v) return `<option value="" selected>Mağaza seç…</option>` + opt(CHAINS, null);
return (CHAINS.includes(v) ? "" : `<option selected>${esc(v)}</option>`) + opt(CHAINS, v);
};

function itemRow(it, kind){
const name = esc(it.product_name || "");
if (kind === "flyer") return `<div class="irow"><div class="raw"><span>${esc(it.raw_name||"")}${it.old_price?` · eski ${money(it.old_price)}`:""}</span><button class="x" data-del>×</button></div>
<div class="grid"><input data-k="product_name" value="${name}" placeholder="ürün"><input data-k="price" type="number" step="0.01" inputmode="decimal" value="${it.price ?? ""}" placeholder="fiyat"><select data-k="unit">${opt(UNITS, it.unit||"adet")}</select></div>
<div class="grid2" style="grid-template-columns:1fr"><select data-k="category">${opt(CATS, CATS.includes(it.category)?it.category:"Diğer")}</select></div></div>`;
return `<div class="irow"><div class="raw"><span>${esc(it.raw_name||"")}</span><button class="x" data-del>×</button></div>
<input type="hidden" data-k="raw_name" value="${esc(it.raw_name||"")}">
<div class="grid"><input data-k="product_name" value="${name}" placeholder="ürün"><input data-k="quantity" type="number" step="0.001" inputmode="decimal" value="${it.quantity ?? 1}" placeholder="miktar"><select data-k="unit">${opt(UNITS, it.unit||"adet")}</select></div>
<div class="grid2"><input data-k="unit_price" type="number" step="0.01" inputmode="decimal" value="${it.unit_price ?? ""}" placeholder="birim fiyat"><input data-k="line_total" type="number" step="0.01" inputmode="decimal" value="${it.line_total ?? ""}" placeholder="tutar"><select data-k="category">${opt(CATS, CATS.includes(it.category)?it.category:"Diğer")}</select></div></div>`;
}

function renderReview(job){
const d = job.data || {}; const isF = job.kind === "flyer";
$("#addBusy").classList.add("hidden"); $("#addReview").classList.remove("hidden");
const conf = d.confidence === "low" ? `<div class="warnbox">⚠️ Yapay zeka bu fotoğraftan emin değil${d.notes?`: ${esc(d.notes)}`:""}. Lütfen kontrol et.</div>` : (d.notes ? `<div class="warnbox">${esc(d.notes)}</div>` : "");
$("#addReview").innerHTML = `
<div class="card">
<div class="row" style="margin-bottom:8px"><b>${isF ? "🏷️ Afiş" : "🧾 Fiş"} kontrolü</b>${queue.length>1?`<span class="pill" style="flex:0;white-space:nowrap">${queue.length-1} tane daha</span>`:""}</div>
${conf}
<details><summary class="small muted" style="cursor:pointer">Fotoğrafı göster</summary><img class="preview" src="${job.preview}" style="margin-top:8px"></details>
<div class="row"><div><label class="f">Mağaza</label><select id="rChain">${chainOpt(d.chain)}</select></div>
${isF ? `` : `<div><label class="f">Şube</label><input id="rBranch" value="${esc(d.branch||"")}"></div>`}</div>
${isF ? `<div class="row"><div><label class="f">Başlangıç</label><input id="rFrom" type="date" value="${esc(d.valid_from||new Date().toISOString().slice(0,10))}"></div><div><label class="f">Bitiş (kampanya)</label><input id="rTo" type="date" value="${esc(d.valid_to||"")}"></div></div>`
: `<div class="row"><div><label class="f">Tarih & saat</label><input id="rDate" type="datetime-local" value="${toLocalInput(d.purchased_at)}"></div><div><label class="f">Toplam (₺)</label><input id="rTotal" type="number" step="0.01" inputmode="decimal" value="${d.total ?? ""}"></div></div>`}
</div>
<div class="card">
<div class="row" style="margin-bottom:10px"><b>Ürünler</b><span class="small muted" id="sumInfo" style="text-align:right"></span></div>
<div class="items" id="items">${(d.items||[]).map(it => itemRow(it, job.kind)).join("")}</div>
<button class="btn ghost block sm" id="addItem">+ Ürün ekle</button>
</div>
<div class="row"><button class="btn light" id="rSkip">${queue.length>1?"Bu fotoğrafı geç":"Vazgeç"}</button><button class="btn" id="rSave">Kaydet</button></div>`;
const items = $("#items");
const updSum = () => {
if (isF) { $("#sumInfo").textContent = `${$$(".irow", items).length} ürün`; return; }
const sum = $$("[data-k=line_total]", items).reduce((a, i) => a + (+i.value||0), 0);
const tot = +$("#rTotal").value || 0;
const diff = Math.abs(sum - tot);
$("#sumInfo").innerHTML = `Ürünler: <b>${money(sum)}</b> ${tot && diff > 0.05 ? `<span class="pill warn">fark ${money(sum-tot)}</span>` : tot ? `<span class="pill best">tutuyor</span>` : ""}`;
};
items.addEventListener("input", (e) => {
const row = e.target.closest(".irow"); if (!row || isF) { updSum(); return; }
const k = e.target.dataset.k, q = $("[data-k=quantity]", row), up = $("[data-k=unit_price]", row), lt = $("[data-k=line_total]", row);
if (k === "quantity" || k === "unit_price") lt.value = ((+q.value||0) * (+up.value||0)).toFixed(2);
if (k === "line_total" && +q.value) up.value = ((+lt.value||0) / +q.value).toFixed(2);
updSum();
});
items.addEventListener("click", (e) => { if (e.target.matches("[data-del]")) { e.target.closest(".irow").remove(); updSum(); } });
$("#addItem").onclick = () => { items.insertAdjacentHTML("beforeend", itemRow({ quantity:1, unit:"adet" }, job.kind)); updSum(); };
if (!isF) $("#rTotal").oninput = updSum;
updSum();
$("#rSkip").onclick = () => { if (job.image_path) sb.storage.from("images").remove([job.image_path]); queue.shift(); nextInQueue(); };
$("#rSave").onclick = () => saveJob(job);
}

async function saveJob(job){
const isF = job.kind === "flyer";
const rows = $$("#items .irow").map(r => Object.fromEntries($$("[data-k]", r).map(i => [i.dataset.k, i.type === "number" ? (i.value === "" ? null : +i.value) : i.value])));
const items = rows.filter(r => (r.product_name||"").trim()).map(r => ({ ...r, product_name: lowerTR(r.product_name) }));
const chain = $("#rChain").value;
if (!chain) return toast("Mağazayı seç");
if (!items.length) return toast("En az bir ürün olmalı");
$("#rSave").disabled = true;
let res;
if (isF) {
const bad = items.find(i => !(i.price > 0)); if (bad) { $("#rSave").disabled = false; return toast(`"${bad.product_name}" için fiyat gir`); }
res = await sb.rpc("save_flyer", { p: { chain, valid_from: $("#rFrom").value || null, valid_to: $("#rTo").value || null, image_path: job.image_path, raw: job.data, items } });
} else {
const date = $("#rDate").value; if (!date) { $("#rSave").disabled = false; return toast("Tarihi gir"); }
const total = +$("#rTotal").value || items.reduce((a,i)=>a+(+i.line_total||0),0);
res = await sb.rpc("save_receipt", { p: { chain, branch: $("#rBranch").value || null, purchased_at: `${date}:00+03:00`, total, image_path: job.image_path, raw: job.data,
items: items.map(i => ({ ...i, unit_price: i.unit_price ?? (i.quantity ? (i.line_total||0)/i.quantity : i.line_total), line_total: i.line_total ?? (i.unit_price||0)*(i.quantity||1) })) } });
}
$("#rSave").disabled = false;
if (res.error) return toast(res.error.message, 4000);
toast(isF ? "Afiş fiyatları kaydedildi ✓" : "Fiş kaydedildi ✓");
queue.shift(); nextInQueue();
}

