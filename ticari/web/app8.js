/* ===== TİCARİ SÜRÜM: bildirimler, kullanım hakkı, hesap silme ===== */

/* --- Ayarlar kartları --- */
$("#v-settings .card").insertAdjacentHTML("afterend", `
<div class="card" id="planCard">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h3 style="margin:0">💳 Paketim</h3><span class="pill" id="planPill" style="flex:0 0 auto">—</span></div>
  <div style="margin:10px 0 4px"><span class="big" id="credAvail" style="font-size:28px">—</span> <span class="muted small">kredi kaldı</span></div>
  <div class="track"><div class="fill" id="credBar" style="width:0%"></div></div>
  <div class="small muted" id="credText" style="margin-top:6px"></div>
  <div id="planActions" style="margin-top:12px"></div>
  <p class="small muted" style="margin:10px 0 0">Her fiş, afiş veya dekont okuması 1 kredi. Elle giriş ücretsiz. Okuma başarısız olursa kredi iade edilir.</p>
</div>
<div class="card" id="pushCard">
  <h3>🔔 Bildirimler</h3>
  <p class="small muted" style="margin-top:0" id="pushHint">Fiyat düşünce, aylık özetin hazır olunca ve haftalık hatırlatmalar için bildirim al.</p>
  <button class="btn ghost sm" id="pushBtn">Bildirimleri aç</button>
  <div id="pushPrefs" class="hidden" style="margin-top:10px">
    ${[["reminders","Fiş ekleme hatırlatmaları (en fazla 2 günde 1)"],["price_drop","Aldığım üründe fiyat düşünce (Pro)"],["monthly","Aylık özetim hazır olunca"],["aktuel","Salı/Cuma aktüel günü hatırlatması"],["tips","Haftalık tasarruf ipucu"]]
      .map(([k,l]) => `<label class="row" style="cursor:pointer;margin:6px 0"><span>${l}</span><input type="checkbox" data-pref="${k}" checked style="flex:0;width:20px;height:20px"></label>`).join("")}
    <button class="btn light sm" id="pushTest" style="margin-top:6px">Test bildirimi gönder</button>
  </div>
</div>
<div class="card" id="dangerCard">
  <h3>Hesap ve veriler</h3>
  <div style="display:flex;flex-wrap:wrap;gap:8px">
    <button class="btn light sm" id="exportBtn" style="flex:0 0 auto;white-space:nowrap">Verilerimi indir</button>
    <button class="btn danger sm" id="deleteBtn" style="flex:0 0 auto;white-space:nowrap">Hesabımı sil</button>
  </div>
  <p class="small muted" style="margin:8px 0 0"><a href="/gizlilik.html" target="_blank">Gizlilik Politikası</a> · <a href="/kosullar.html" target="_blank">Kullanım Koşulları</a></p>
</div>`);

/* --- Paket ve kredi --- */
let credits = null;
const fmtD = (d) => d ? new Date(d).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "";
async function loadCredits(){
  const { data, error } = await sb.rpc("my_credits");
  if (error || !data) return;
  credits = data;
  const pro = data.plan === "pro", allow = data.monthly_allowance, used = Math.min(data.monthly_used, allow);
  $("#planPill").textContent = pro ? (data.billing === "yearly" ? "Pro · Yıllık" : "Pro · Aylık") : "Ücretsiz";
  $("#planPill").style.cssText = pro ? "background:#0f766e;color:#fff" : "";
  $("#credAvail").textContent = data.available;
  $("#credBar").style.width = allow ? Math.max(0, (allow - used) / allow * 100) + "%" : "0%";
  $("#credText").innerHTML = `Bu ay ${used}/${allow} aylık kredi kullanıldı · ${fmtD(data.resets_at)}'de yenilenir`
    + (data.bonus ? ` · +${data.bonus} hediye kredi` : "")
    + (pro && data.status === "canceled" ? `<br>Abonelik iptal edildi; ${fmtD(data.period_end)} tarihine kadar Pro.` : "")
    + (pro && data.status === "past_due" ? `<br><b style="color:var(--danger)">Ödeme alınamadı.</b> Kartını güncelle.` : "");
  const acts = $("#planActions");
  if (isNative) { acts.innerHTML = ""; return; }                     // mağaza kuralları: uygulama içinde harici ödeme yok
  acts.innerHTML = pro
    ? `<button class="btn light sm" id="manageSub">Aboneliği yönet / iptal et</button>`
    : `<div class="small" style="margin-bottom:8px"><b>Pro:</b> ayda <b>100 kredi</b>, fiyat düşüş bildirimleri, aylık PDF özet</div>
       <button class="btn block" id="buyYearly" style="display:flex;justify-content:space-between;align-items:center">
         <span>Yıllık Pro · <b>${CFG.PRICE_YEARLY_USD_PER_MONTH} $/ay</b></span><span class="pill" style="background:#fef3c7;color:#92400e;flex:0 0 auto">%${Math.round((1 - CFG.PRICE_YEARLY_USD_PER_MONTH / CFG.PRICE_MONTHLY_USD) * 100)} indirim</span></button>
       <button class="btn ghost block" id="buyMonthly" style="margin-top:8px">Aylık Pro · ${CFG.PRICE_MONTHLY_USD} $/ay</button><div class="small muted" style="margin-top:6px">Yıllık: tek seferde ${CFG.PRICE_YEARLY_USD_PER_MONTH * 12} $. İstediğin an iptal, dönem sonuna kadar Pro kalırsın.</div>`;
  $("#buyYearly")?.addEventListener("click", () => checkout("yearly"));
  $("#buyMonthly")?.addEventListener("click", () => checkout("monthly"));
  $("#manageSub")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    const { data, error } = await sb.functions.invoke("billing-portal", { body: {} });
    e.target.disabled = false;
    if (error || !data?.url) return toast("Portal açılamadı, birazdan tekrar dene");
    location.href = data.url;
  });
}

let paddleReady = null;
function loadPaddle(){
  return paddleReady ??= new Promise((res, rej) => {
    const sc = document.createElement("script"); sc.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    sc.onload = () => {
      if (CFG.PADDLE_ENV === "sandbox") window.Paddle.Environment.set("sandbox");
      window.Paddle.Initialize({ token: CFG.PADDLE_CLIENT_TOKEN, eventCallback: (ev) => {
        if (ev.name === "checkout.completed") { window.Paddle.Checkout.close(); toast("Ödeme alındı, Pro açılıyor…", 4000); waitForPro(); }
      }});
      res(window.Paddle);
    };
    sc.onerror = () => { paddleReady = null; rej(new Error("Ödeme sayfası yüklenemedi")); };
    document.head.appendChild(sc);
  });
}
async function checkout(billing){
  try {
    const P = await loadPaddle();
    P.Checkout.open({
      items: [{ priceId: billing === "yearly" ? CFG.PADDLE_PRICE_YEARLY : CFG.PADDLE_PRICE_MONTHLY, quantity: 1 }],
      customer: { email: me.email },
      customData: { user_id: me.id },
      settings: { displayMode: "overlay", locale: "tr", theme: "light" },
    });
  } catch (e) { toast(e.message); }
}
async function waitForPro(){                                         // webhook gelene kadar (en fazla ~1 dk) bekle
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 3000));
    await loadCredits();
    if (credits?.plan === "pro") { toast("Pro aktif! 🎉 Ayda 100 kredi seni bekliyor."); return; }
  }
  toast("Ödeme alındı; Pro birkaç dakika içinde açılacak.");
}
window.openUpgrade = () => { go("settings"); setTimeout(() => $("#planCard").scrollIntoView({ behavior: "smooth" }), 200); };

/* --- Bildirimler: Capacitor (APK/iOS uygulaması) veya Web Push --- */
const isNative = !!window.Capacitor?.isNativePlatform?.();
const b64ToU8 = (b) => { const p = "=".repeat((4 - b.length % 4) % 4); const s = atob((b + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...s].map(c => c.charCodeAt(0))); };

async function enablePush(){
  try {
    if (isNative) {                                   // Android + iOS: Firebase Cloud Messaging (tek token tipi, tek gönderim yolu)
      const FM = window.Capacitor.Plugins.FirebaseMessaging;
      if (!FM) return toast("Bildirim bu sürümde desteklenmiyor");
      const perm = await FM.requestPermissions();
      if (perm.receive !== "granted") { toast("Bildirim izni verilmedi"); return false; }
      const save = (token) => sb.rpc("save_push_subscription", { p_kind: window.Capacitor.getPlatform(), p_token: token, p_endpoint: null, p_keys: null });
      FM.addListener("tokenReceived", (e) => e?.token && save(e.token));                 // token yenilenirse
      FM.addListener("notificationActionPerformed", (e) => {                           // bildirime dokununca ilgili ekrana git
        const u = e?.notification?.data?.url; if (u && u.startsWith("/")) location.href = u;
      });
      const { token } = await FM.getToken();
      const { error } = await save(token);
      if (error) throw error;
      pushReady();
      return true;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return toast(/iPhone|iPad/.test(navigator.userAgent) ? "iPhone'da bildirim için önce Paylaş → Ana Ekrana Ekle" : "Bu tarayıcı bildirim desteklemiyor");
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { toast("Bildirim izni verilmedi"); return false; }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(CFG.VAPID_PUBLIC_KEY) });
    const j = sub.toJSON();
    const { error } = await sb.rpc("save_push_subscription", { p_kind: "web", p_token: null, p_endpoint: j.endpoint, p_keys: j.keys });
    if (error) throw error;
    pushReady();
    return true;
  } catch (e) { toast("Bildirim açılamadı: " + (e.message || e)); return false; }
}
async function pushReady(){
  $("#pushBtn").textContent = "Bildirimler açık ✓"; $("#pushBtn").disabled = true;
  $("#pushPrefs").classList.remove("hidden");
  const { data } = await sb.rpc("my_notify_prefs");
  if (data) $$("#pushPrefs [data-pref]").forEach(c => c.checked = data[c.dataset.pref] !== false);
}
$("#pushBtn").onclick = enablePush;
$$("#pushPrefs [data-pref]").forEach(c => c.onchange = () => sb.rpc("set_notify_pref", { p_key: c.dataset.pref, p_on: c.checked }));
$("#pushTest").onclick = async () => {
  const { error } = await sb.functions.invoke("send-push", { body: { test: true } });
  toast(error ? "Gönderilemedi" : "Test bildirimi gönderildi");
};

/* --- Verilerimi indir (KVKK: veri taşınabilirliği) --- */
$("#exportBtn").onclick = async () => {
  const { data, error } = await sb.rpc("export_my_data");
  if (error) return toast(error.message);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = `fis-takip-verilerim-${new Date().toISOString().slice(0,10)}.json`; a.click();
};

/* --- Hesabı sil (App Store / Google Play zorunlu) --- */
$("#deleteBtn").onclick = async () => {
  const ok = prompt('Hesabın, fişlerin, fotoğrafların ve tüm verilerin KALICI olarak silinecek. Onaylamak için "SİL" yaz:');
  if (ok?.trim().toLocaleUpperCase("tr") !== "SİL") return toast("Silme iptal edildi");
  const { error } = await sb.functions.invoke("delete-account", { body: { confirm: true } });
  if (error) return toast("Silinemedi: " + error.message);
  toast("Hesabın silindi"); await sb.auth.signOut();
};

(function init(){
  if (!(info && me)) return setTimeout(init, 800);
  // bildirimden gelen derin linkler: /?ara=domates · /?ozet=1
  const qs = new URLSearchParams(location.search);
  if (qs.get("ara")) { go("prices"); $("#q").value = qs.get("ara"); window.search?.(); }
  else if (qs.get("ozet")) { go("home"); setTimeout(() => $("#repBtn")?.click(), 800); }
  if (qs.has("ara") || qs.has("ozet") || qs.has("onay") || qs.has("kayit")) history.replaceState(null, "", location.pathname);
  loadCredits();
  sb.rpc("is_admin").then(({ data }) => { if (data) $("#dangerCard").insertAdjacentHTML("beforeend", `<p class="small" style="margin:8px 0 0"><a href="/admin.html">🛠 Yönetim paneli</a></p>`); });
  if (isNative) { window.Capacitor.Plugins.FirebaseMessaging?.checkPermissions().then(p => p.receive === "granted" && enablePush()); }   // token güncel kalsın
  else if (window.Notification?.permission === "granted") navigator.serviceWorker?.ready.then(r => r.pushManager?.getSubscription()).then(s => s && pushReady());
})();
window.addEventListener("fis:scanned", loadCredits);
