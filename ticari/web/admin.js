/* ===== Yönetim paneli ===== (yetki veritabanında kontrol edilir: admins tablosu + her RPC'de _admin_guard) */
const CFG = window.APP_CONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n) => Number(n || 0).toLocaleString("tr-TR");
const usd = (n) => "$" + Number(n || 0).toLocaleString("en-US");
const dt = (d) => d ? new Date(d).toLocaleString("tr-TR", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const day = (d) => d ? new Date(d).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "—";
function toast(m, ms = 2600) { const t = document.createElement("div"); t.className = "toast"; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms); }
async function rpc(fn, args) { const { data, error } = await sb.rpc(fn, args); if (error) { toast(error.message, 4000); throw error; } return data; }

/* --- giriş ve yetki --- */
(async function gate() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { $("#gateMsg").innerHTML = `Önce <a href="/">uygulamaya giriş yap</a>, sonra bu sayfaya dön.`; return; }
  const { data: ok } = await sb.rpc("is_admin");
  if (!ok) { $("#gateMsg").textContent = "Bu sayfaya erişim yetkin yok."; return; }
  $("#meMail").textContent = session.user.email;
  $("#gate").classList.add("hidden"); $("#app").classList.remove("hidden");
  show("dash");
})();

$$("header nav button").forEach(b => b.onclick = () => show(b.dataset.t));
function show(t) {
  $$("main section").forEach(s => s.classList.toggle("hidden", s.id !== "t-" + t));
  $$("header nav button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
  ({ dash: loadDash, users: loadUsers, ads: loadAds, settings: loadSettings, audit: loadAudit }[t] || (() => {}))();
}

/* --- genel bakış --- */
function chart(el, xel, series) {
  const max = Math.max(1, ...series.map(s => s.n));
  el.innerHTML = series.map(s => `<div style="height:${(s.n / max * 100).toFixed(1)}%" title="${esc(s.d)}: ${s.n}"><span>${s.n || ""}</span></div>`).join("");
  xel.innerHTML = series.map((s, i) => `<span>${i % 2 ? "" : new Date(s.d).getDate()}</span>`).join("");
}
async function loadDash() {
  const o = await rpc("admin_overview");
  const pro = o.pro_monthly + o.pro_yearly + o.pro_other;
  const conv = o.users ? (pro / o.users * 100).toFixed(1) : "0";
  const k = [
    ["Toplam kullanıcı", num(o.users), `${num(o.confirmed)} e-posta onaylı`],
    ["Son 7 gün", "+" + num(o.new_7d), `30 günde +${num(o.new_30d)}`],
    ["Aktif (30 gün)", num(o.active_30d), "en az 1 okuma yapan"],
    ["Pro abone", num(pro), `${o.pro_monthly} aylık · ${o.pro_yearly} yıllık · %${conv} dönüşüm`],
    ["MRR", usd(o.mrr_usd), `Yıllık tahmini ${usd(o.mrr_usd * 12)}`],
    ["Okuma (bugün)", num(o.scans_today), `Bu ay ${num(o.scans_month)}`],
    ["İade (bu ay)", num(o.refunds_month), o.scans_month ? `%${(o.refunds_month / (o.scans_month + o.refunds_month) * 100).toFixed(1)} başarısız` : ""],
    ["Hane / fiş", `${num(o.households)} / ${num(o.receipts)}`, `${num(o.push_subs)} bildirim aboneliği`],
  ];
  $("#kpis").innerHTML = k.map(([a, b, c]) => `<div class="kpi"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${c}</div></div>`).join("");
  chart($("#cSignups"), $("#xSignups"), o.signups_series);
  chart($("#cScans"), $("#xScans"), o.scans_series);
}

/* --- kullanıcılar --- */
let uPage = 0; const U_PAGE = 50; let uRowsCache = [];
$("#uSearch").onclick = () => { uPage = 0; loadUsers(); };
$("#uq").onkeydown = (e) => { if (e.key === "Enter") { uPage = 0; loadUsers(); } };
$("#uPrev").onclick = () => { if (uPage > 0) { uPage--; loadUsers(); } };
$("#uNext").onclick = () => { uPage++; loadUsers(); };
async function loadUsers() {
  const r = await rpc("admin_users", { p_search: $("#uq").value.trim(), p_limit: U_PAGE, p_offset: uPage * U_PAGE });
  if (!r.rows.length && uPage > 0) { uPage--; return; }
  uRowsCache = r.rows;
  $("#uInfo").textContent = `${num(r.total)} kullanıcı · sayfa ${uPage + 1}/${Math.max(1, Math.ceil(r.total / U_PAGE))}`;
  $("#uRows").innerHTML = r.rows.map((u, i) => {
    const plan = u.plan === "pro"
      ? `<span class="pill pro">Pro ${u.billing === "yearly" ? "yıllık" : u.billing === "monthly" ? "aylık" : ""}</span>${u.plan_status === "past_due" ? ' <span class="pill bad">ödeme yok</span>' : u.plan_status === "canceled" ? ' <span class="pill warn">iptal</span>' : ""}<div class="muted" style="font-size:11px">${u.current_period_end ? "→ " + day(u.current_period_end) : ""}</div>`
      : `<span class="pill">Ücretsiz</span>`;
    return `<tr><td>${esc(u.email)} ${u.is_admin ? '<span class="pill warn">admin</span>' : ""}${u.confirmed ? "" : ' <span class="pill bad">onaysız</span>'}</td>
      <td>${plan}</td><td>${num(u.used_month)}</td><td>${num(u.bonus_credits)}</td><td class="hide-m">${num(u.receipts)}</td>
      <td class="hide-m">${day(u.created_at)}</td><td class="hide-m">${dt(u.last_sign_in_at)}</td>
      <td><div class="row" style="flex-wrap:nowrap"><button class="btn light sm" data-plan="${i}">Paket</button><button class="btn light sm" data-cred="${i}">Kredi</button></div></td></tr>`;
  }).join("") || `<tr><td colspan="8" class="muted">Sonuç yok</td></tr>`;
  $$("[data-plan]").forEach(b => b.onclick = () => planDialog(uRowsCache[b.dataset.plan]));
  $$("[data-cred]").forEach(b => b.onclick = () => creditDialog(uRowsCache[b.dataset.cred]));
}
function dialog(html, onOk) {
  const f = $("#dlgForm");
  f.innerHTML = html + `<div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn light" value="cancel" formnovalidate>Vazgeç</button><button class="btn" value="ok" id="dlgOk">Kaydet</button></div>`;
  const d = $("#dlg"); d.showModal();
  d.onclose = async () => { if (d.returnValue === "ok") { try { await onOk(new FormData(f)); } catch {} } };
}
function planDialog(u) {
  const in1y = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
  dialog(`<h3 style="margin:0">Paket: ${esc(u.email)}</h3>
    <label>Paket</label><select name="plan"><option value="free">Ücretsiz</option><option value="pro_monthly">Pro aylık</option><option value="pro_yearly">Pro yıllık</option></select>
    <label>Bitiş tarihi (Pro için; boş = süresiz)</label><input type="date" name="until" value="${in1y}">
    <p class="muted small">Ödemeli abonelikleri buradan değiştirmek Paddle'daki aboneliği iptal etmez; sonraki webhook bu ayarı ezer.</p>`,
    async (fd) => {
      const p = fd.get("plan"), until = fd.get("until");
      await rpc("admin_set_plan", { p_user: u.id, p_plan: p === "free" ? "free" : "pro", p_billing: p === "free" ? null : p.replace("pro_", ""),
        p_until: p !== "free" && until ? new Date(until + "T23:59:59").toISOString() : null });
      toast("Paket güncellendi"); loadUsers();
    });
  $("#dlgForm select[name=plan]").value = u.plan === "pro" ? (u.billing === "monthly" ? "pro_monthly" : "pro_yearly") : "free";
}
function creditDialog(u) {
  dialog(`<h3 style="margin:0">Hediye kredi: ${esc(u.email)}</h3>
    <p class="muted small">Şu an ${num(u.bonus_credits)} hediye kredisi var. Hediye krediler süresizdir, aylık krediden sonra harcanır. Eksi değer düşer.</p>
    <label>Miktar</label><input type="number" name="amount" value="20" min="-10000" max="10000" required>
    <label>Not (kullanıcı görmez)</label><input name="note" maxlength="200" placeholder="ör. destek talebi #12">`,
    async (fd) => {
      const a = parseInt(fd.get("amount"), 10);
      if (!a) return toast("Geçerli bir miktar gir");
      await rpc("admin_grant_credits", { p_user: u.id, p_amount: a, p_note: fd.get("note") || null });
      toast("Kredi güncellendi"); loadUsers();
    });
}

/* --- bildirim --- */
$("#bSend").onclick = async () => {
  const title = $("#bTitle").value.trim(), body = $("#bBody").value.trim(), target = $("#bTarget").value;
  if (title.length < 2) return toast("Başlık yaz");
  if (!confirm(`"${title}" bildirimi ${$("#bTarget").selectedOptions[0].text.toLowerCase()} gönderilsin mi?`)) return;
  $("#bSend").disabled = true;
  try { const n = await rpc("admin_broadcast", { p_title: title, p_body: body, p_target: target, p_url: "/" });
    toast(`${n} kişiye sıraya alındı`); $("#bTitle").value = $("#bBody").value = ""; }
  finally { $("#bSend").disabled = false; }
};

/* --- ayarlar --- */
const SETTINGS = [["free_monthly_credits", "Ücretsiz aylık kredi"], ["pro_monthly_credits", "Pro aylık kredi"],
  ["price_monthly_usd", "Aylık fiyat ($)"], ["price_yearly_usd_per_month", "Yıllık fiyat ($/ay)"]];
async function loadSettings() {
  const { data } = await sb.from("app_settings").select("key, value");
  const v = Object.fromEntries((data || []).map(r => [r.key, r.value]));
  $("#sTable").innerHTML = SETTINGS.map(([k, l]) => `<tr><td>${l}</td><td><input type="number" min="0" max="100000" id="s_${k}" value="${esc(v[k] ?? "")}" style="width:110px"></td>
    <td><button class="btn sm" data-save="${k}">Kaydet</button></td></tr>`).join("");
  $$("[data-save]").forEach(b => b.onclick = async () => {
    const val = Number($("#s_" + b.dataset.save).value);
    if (!Number.isFinite(val) || val < 0) return toast("Geçerli sayı gir");
    await rpc("admin_set_setting", { p_key: b.dataset.save, p_value: val }); toast("Kaydedildi");
  });
}

/* --- kayıtlar --- */
async function loadAudit() {
  const rows = await rpc("admin_audit_log", { p_limit: 100 });
  $("#aRows").innerHTML = rows.map(r => `<tr><td>${dt(r.created_at)}</td><td>${esc(r.admin || "—")}</td><td>${esc(r.action)}</td><td>${esc(r.target || "")}</td>
    <td class="muted" style="font-size:12px">${esc(JSON.stringify(r.detail || {}))}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Kayıt yok</td></tr>`;
}

/* --- reklamlar --- */
const SLOT_TR = { home_top: "Panel üstü", home_bottom: "Panel altı", prices: "Fiyatlar", after_save: "Yükle ekranı" };
let adsCache = [];
$("#adNew").onclick = () => adDialog({});
async function loadAds() {
  adsCache = await rpc("admin_ads");
  const now = Date.now();
  $("#adRows").innerHTML = adsCache.map((a, i) => {
    const live = a.active && new Date(a.starts_at) <= now && (!a.ends_at || new Date(a.ends_at) > now);
    const ctr = a.views ? (a.clicks / a.views * 100).toFixed(1) + "%" : "—";
    return `<tr><td>${a.image_url ? `<img src="${esc(a.image_url)}" style="width:40px;height:40px;object-fit:cover;border-radius:8px">` : ""}</td>
      <td><b>${esc(a.title)}</b>${a.advertiser ? `<div class="muted" style="font-size:12px">${esc(a.advertiser)}</div>` : ""}</td>
      <td>${SLOT_TR[a.slot]}</td><td>${a.audience === "all" ? "Herkes" : "Sadece ücretsiz"}</td>
      <td style="font-size:12px">${day(a.starts_at)}${a.ends_at ? " → " + day(a.ends_at) : " → süresiz"}<br>${live ? '<span class="pill pro">yayında</span>' : a.active ? '<span class="pill warn">bekliyor/bitti</span>' : '<span class="pill">kapalı</span>'}</td>
      <td>${num(a.views)}<div class="muted" style="font-size:11px">7g: ${num(a.views_7d)}</div></td><td>${num(a.clicks)}<div class="muted" style="font-size:11px">7g: ${num(a.clicks_7d)}</div></td><td>${ctr}</td>
      <td><div class="row" style="flex-wrap:nowrap"><button class="btn light sm" data-ad-edit="${i}">Düzenle</button><button class="btn light sm" data-ad-toggle="${i}">${a.active ? "Durdur" : "Başlat"}</button><button class="btn danger sm" data-ad-del="${i}">Sil</button></div></td></tr>`;
  }).join("") || `<tr><td colspan="9" class="muted">Henüz reklam yok. "+ Yeni reklam" ile ekle.</td></tr>`;
  $$("[data-ad-edit]").forEach(b => b.onclick = () => adDialog(adsCache[b.dataset.adEdit]));
  $$("[data-ad-toggle]").forEach(b => b.onclick = async () => { const a = adsCache[b.dataset.adToggle]; await rpc("admin_ad_save", { p: { ...a, active: !a.active } }); loadAds(); });
  $$("[data-ad-del]").forEach(b => b.onclick = async () => { const a = adsCache[b.dataset.adDel];
    if (!confirm(`"${a.title}" reklamı ve istatistikleri silinsin mi?`)) return; await rpc("admin_ad_delete", { p_id: a.id }); toast("Silindi"); loadAds(); });
}
const toLocal = (d) => d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "";
function adDialog(a) {
  dialog(`<h3 style="margin:0">${a.id ? "Reklamı düzenle" : "Yeni reklam"}</h3>
    <label>Yer</label><select name="slot">${Object.entries(SLOT_TR).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    <label>Başlık (2-60)</label><input name="title" maxlength="60" required minlength="2" value="${esc(a.title || "")}">
    <label>Kısa açıklama (en fazla 140, boş bırakılırsa büyük görsel gösterilir)</label><input name="body" maxlength="140" value="${esc(a.body || "")}">
    <label>Görsel (kare veya yatay, en fazla 1 MB)</label><input type="file" name="img" accept="image/png,image/jpeg,image/webp">
    ${a.image_url ? `<div class="muted" style="font-size:12px;margin-top:4px">Mevcut görsel korunur, yenisini seçersen değişir.</div>` : ""}
    <label>Link (https:// ile başlamalı)</label><input name="link_url" type="url" pattern="https://.*" placeholder="https://..." value="${esc(a.link_url || "")}">
    <label>Buton yazısı (en fazla 24)</label><input name="cta" maxlength="24" placeholder="İncele" value="${esc(a.cta || "")}">
    <label>Reklamveren (sadece sen görürsün)</label><input name="advertiser" maxlength="80" value="${esc(a.advertiser || "")}">
    <label>Kime gösterilsin</label><select name="audience"><option value="free">Sadece ücretsiz kullanıcılar (Pro reklamsız)</option><option value="all">Herkes</option></select>
    <label>Ağırlık (1-100, yüksek = daha sık)</label><input name="weight" type="number" min="1" max="100" value="${a.weight || 1}">
    <label>Başlangıç</label><input name="starts_at" type="datetime-local" value="${toLocal(a.starts_at || new Date())}">
    <label>Bitiş (boş = süresiz)</label><input name="ends_at" type="datetime-local" value="${toLocal(a.ends_at)}">`,
    async (fd) => {
      let image_url = a.image_url || null;
      const f = fd.get("img");
      if (f && f.size) {
        if (f.size > 1024 * 1024) return toast("Görsel 1 MB'tan büyük olamaz", 4000);
        const path = `${crypto.randomUUID()}.${(f.type.split("/")[1] || "jpg").replace("jpeg", "jpg")}`;
        const { error } = await sb.storage.from("ads").upload(path, f, { contentType: f.type, cacheControl: "604800" });
        if (error) return toast("Görsel yüklenemedi: " + error.message, 4000);
        image_url = sb.storage.from("ads").getPublicUrl(path).data.publicUrl;
      }
      const link = (fd.get("link_url") || "").trim();
      if (link && !/^https:\/\//.test(link)) return toast("Link https:// ile başlamalı", 4000);
      const ends = fd.get("ends_at"), starts = fd.get("starts_at");
      if (ends && starts && new Date(ends) <= new Date(starts)) return toast("Bitiş, başlangıçtan sonra olmalı", 4000);
      await rpc("admin_ad_save", { p: {
        id: a.id || null, slot: fd.get("slot"), title: fd.get("title").trim(), body: fd.get("body").trim(), image_url, link_url: link,
        cta: fd.get("cta").trim(), advertiser: fd.get("advertiser").trim(), audience: fd.get("audience"), weight: +fd.get("weight") || 1,
        starts_at: starts ? new Date(starts).toISOString() : null, ends_at: ends ? new Date(ends).toISOString() : "",
        active: a.id ? a.active : true } });
      toast("Reklam kaydedildi"); loadAds();
    });
  if (a.slot) $("#dlgForm select[name=slot]").value = a.slot;
  if (a.audience) $("#dlgForm select[name=audience]").value = a.audience;
}
