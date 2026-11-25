/* ===== v2: nakit harcama + dekont / online sipariş ===== */
const EXP_CATS = ["Market","Yemek-Restoran","Giyim","Elektronik","Ulaşım","Fatura-Abonelik","Sağlık","Eğitim","Eğlence","Kişisel Bakım","Ev-Diğer","Diğer"];
const PAY = [["","Belirtilmemiş"],["nakit","Nakit"],["kart","Kart"],["online","Online"],["diger","Diğer"]];
const SRC_ICON = { fis:"🧾", dekont:"💳", manuel:"💵" };
const PAY_LABEL = Object.fromEntries(PAY);
const MERCHANTS = [...CHAINS.filter(c => c !== "Diğer"), "Trendyol","Hepsiburada","Amazon","Getir","Yemeksepeti","Migros Sanal Market","Starbucks","Shell","Opet","Pazar","Manav","Kasap","Fırın","Eczane"];
const payOpt = (v) => PAY.map(([k,l]) => `<option value="${k}" ${k===(v||"")?"selected":""}>${l}</option>`).join("");

document.body.insertAdjacentHTML("beforeend", `<datalist id="merchants">${MERCHANTS.map(m => `<option value="${esc(m)}">`).join("")}</datalist>`);
$("#byChain").closest(".card").insertAdjacentHTML("afterend", `<div class="card"><h3>Ödeme yöntemine göre</h3><div class="bars" id="byPay"></div></div>`);

/* --- hook supabase rpc: add extra fields to save_receipt, extend dashboard --- */
const _rpc = sb.rpc.bind(sb);
window.__extra = null;
sb.rpc = (fn, args, opts) => {
  if (fn === "save_receipt" && window.__extra) { args = { p: { ...args.p, ...window.__extra } }; window.__extra = null; }
  const q = _rpc(fn, args, opts);
  if (fn !== "monthly_stats") return q;
  return Promise.resolve(q).then(res => { if (res.data) setTimeout(() => afterStats(res.data), 0); return res; });
};
function afterStats(s){
  bars($("#byPay"), s.by_payment || []);
  const byId = Object.fromEntries((s.receipts || []).map(r => [r.id, r]));
  $$("#recentReceipts [data-rid]").forEach(el => {
    const r = byId[el.dataset.rid]; if (!r) return;
    const b = $("b", el);
    if (b && !b.dataset.ic) { b.dataset.ic = 1; b.insertAdjacentText("afterbegin", `${SRC_ICON[r.source] || "🧾"} `); }
    if (r.payment_method) { const s2 = $("span.small", el); if (s2) s2.insertAdjacentText("beforeend", ` · ${PAY_LABEL[r.payment_method]}`); }
  });
}

/* --- receipt detail: show source / payment / note --- */
const _origOpen = window.openReceipt;
window.openReceipt = async (id) => {
  await _origOpen(id);
  const { data } = await sb.from("receipts").select("source,payment_method,category,note").eq("id", id).single();
  if (!data) return;
  const bits = [`${SRC_ICON[data.source] || "🧾"} ${data.source === "manuel" ? "Elle girildi" : data.source === "dekont" ? "Dekont" : "Fiş"}`,
    data.payment_method ? PAY_LABEL[data.payment_method] : null, data.category, data.note].filter(Boolean);
  $("#modalBody .muted.small")?.insertAdjacentHTML("afterend", `<div class="small" style="margin:-4px 0 10px">${bits.map(esc).join(" · ")}</div>`);
};

/* --- manual cash expense --- */
$("#manualBtn").onclick = () => {
  queue = [{ kind: "manuel", data: { items: [], payment_method: "nakit" }, preview: null, image_path: null }];
  $("#addPick").classList.add("hidden");
  renderReview(queue[0]);
};

/* --- review screen --- */
const _origRender = window.renderReview;
const _origSave = window.saveJob;
window.renderReview = function(job){
  if (job.kind === "receipt" || job.kind === "flyer") {
    _origRender(job);
    if (job.kind === "receipt") {
      $("#rChain").closest(".row").insertAdjacentHTML("afterend", `<label class="f">Ödeme yöntemi</label><select id="rPay">${payOpt(job.data?.payment_method)}</select>`);
    }
    return;
  }
  renderExpense(job);
};
window.saveJob = function(job){
  if (job.kind === "receipt") window.__extra = { source: "fis", payment_method: $("#rPay")?.value || null };
  return _origSave(job);
};

function renderExpense(job){
  const d = job.data || {}; const isM = job.kind === "manuel";
  $("#addBusy").classList.add("hidden"); $("#addReview").classList.remove("hidden");
  const conf = d.confidence === "low" ? `<div class="warnbox">⚠️ Yapay zeka emin değil${d.notes?`: ${esc(d.notes)}`:""}. Kontrol et.</div>` : (d.notes ? `<div class="warnbox">${esc(d.notes)}</div>` : "");
  const items = d.items || [];
  $("#addReview").innerHTML = `
  <div class="card">
    <div class="row" style="margin-bottom:8px"><b>${isM ? "💵 Nakit / elle harcama" : "💳 Dekont / online sipariş"}</b>${queue.length>1?`<span class="pill" style="flex:0;white-space:nowrap">${queue.length-1} tane daha</span>`:""}</div>
    ${conf}
    ${job.preview ? `<details><summary class="small muted" style="cursor:pointer">Fotoğrafı göster</summary><img class="preview" src="${job.preview}" style="margin-top:8px"></details>` : ""}
    <label class="f">Nereye / kime</label><input id="eWhere" list="merchants" value="${esc(d.chain||"")}" placeholder="ör. Pazar, Trendyol, Kasap">
    <div class="row"><div><label class="f">Tutar (₺)</label><input id="eTotal" type="number" step="0.01" inputmode="decimal" value="${d.total ?? ""}" placeholder="0,00"></div>
      <div><label class="f">Tarih & saat</label><input id="eDate" type="datetime-local" value="${toLocalInput(d.purchased_at)}"></div></div>
    <div class="row"><div><label class="f">Ödeme</label><select id="ePay">${payOpt(d.payment_method || (isM ? "nakit" : "kart"))}</select></div>
      <div><label class="f">Kategori</label><select id="eCat">${opt(EXP_CATS, EXP_CATS.includes(d.category) ? d.category : (isM ? "Market" : "Diğer"))}</select></div></div>
    <label class="f">Not (isteğe bağlı)</label><input id="eNote" value="${esc(d.note||"")}" placeholder="ör. pazardan meyve-sebze">
  </div>
  <details class="card" ${items.length ? "open" : ""}><summary style="cursor:pointer"><b>Ürünler</b> <span class="small muted">(isteğe bağlı${items.length?`, ${items.length} ürün`:""})</span></summary>
    <div class="items" id="items" style="margin-top:10px">${items.map(it => itemRow(it, "receipt")).join("")}</div>
    <button class="btn ghost block sm" id="addItem">+ Ürün ekle</button>
  </details>
  <div class="row"><button class="btn light" id="rSkip">${queue.length>1?"Bunu geç":"Vazgeç"}</button><button class="btn" id="rSave">Kaydet</button></div>`;
  const box = $("#items");
  box.addEventListener("input", (e) => {
    const row = e.target.closest(".irow"); if (!row) return;
    const k = e.target.dataset.k, q = $("[data-k=quantity]", row), up = $("[data-k=unit_price]", row), lt = $("[data-k=line_total]", row);
    if (k === "quantity" || k === "unit_price") lt.value = ((+q.value||0) * (+up.value||0)).toFixed(2);
    if (k === "line_total" && +q.value) up.value = ((+lt.value||0) / +q.value).toFixed(2);
    if (isM) $("#eTotal").value = $$("[data-k=line_total]", box).reduce((a,i)=>a+(+i.value||0),0).toFixed(2);
  });
  box.addEventListener("click", (e) => { if (e.target.matches("[data-del]")) e.target.closest(".irow").remove(); });
  $("#addItem").onclick = (e) => { e.preventDefault(); box.insertAdjacentHTML("beforeend", itemRow({ quantity:1, unit:"adet", category:"Diğer" }, "receipt")); };
  $("#rSkip").onclick = () => { if (job.image_path) sb.storage.from("images").remove([job.image_path]); queue.shift(); nextInQueue(); };
  $("#rSave").onclick = () => saveExpense(job);
  if (isM) setTimeout(() => $("#eWhere").focus(), 50);
}

async function saveExpense(job){
  const chain = $("#eWhere").value.trim(), total = +$("#eTotal").value, date = $("#eDate").value;
  if (!chain) return toast("Nereye harcadığını yaz");
  if (!(total > 0)) return toast("Tutarı gir");
  if (!date) return toast("Tarihi gir");
  const rows = $$("#items .irow").map(r => Object.fromEntries($$("[data-k]", r).map(i => [i.dataset.k, i.type === "number" ? (i.value === "" ? null : +i.value) : i.value])));
  const items = rows.filter(r => (r.product_name||"").trim()).map(r => ({ ...r, product_name: lowerTR(r.product_name),
    unit_price: r.unit_price ?? (r.quantity ? (r.line_total||0)/r.quantity : r.line_total), line_total: r.line_total ?? (r.unit_price||0)*(r.quantity||1) }));
  $("#rSave").disabled = true;
  const { error } = await sb.rpc("save_receipt", { p: { chain, branch: null, purchased_at: `${date}:00+03:00`, total,
    image_path: job.image_path, raw: job.kind === "manuel" ? null : job.data,
    source: job.kind === "manuel" ? "manuel" : "dekont", payment_method: $("#ePay").value || null,
    category: $("#eCat").value, note: $("#eNote").value.trim() || null, items } });
  $("#rSave").disabled = false;
  if (error) return toast(error.message, 4000);
  toast("Harcama kaydedildi ✓");
  queue.shift(); nextInQueue();
}
