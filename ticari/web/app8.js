/* ===== TİCARİ SÜRÜM: bildirimler, kullanım hakkı, hesap silme ===== */

/* --- Ayarlar kartları --- */
$("#v-settings .card").insertAdjacentHTML("afterend", `
<div class="card" id="usageCard">
  <h3>📊 Kullanım</h3>
  <div id="usageText" class="small muted">Yükleniyor…</div>
  <div class="track" style="margin-top:8px"><div class="fill" id="usageBar" style="width:0%"></div></div>
</div>
<div class="card" id="pushCard">
  <h3>🔔 Bildirimler</h3>
  <p class="small muted" style="margin-top:0" id="pushHint">Fiyat düşünce, aylık özetin hazır olunca ve haftalık hatırlatmalar için bildirim al.</p>
  <button class="btn ghost sm" id="pushBtn">Bildirimleri aç</button>
  <div id="pushPrefs" class="hidden" style="margin-top:10px">
    ${[["price_drop","Takip ettiğim üründe fiyat düşünce"],["monthly","Aylık özetim hazır olunca"],["weekly","Haftalık fiş yükleme hatırlatması"]]
      .map(([k,l]) => `<label class="row" style="cursor:pointer;margin:6px 0"><span>${l}</span><input type="checkbox" data-pref="${k}" checked style="flex:0;width:20px;height:20px"></label>`).join("")}
    <button class="btn light sm" id="pushTest" style="margin-top:6px">Test bildirimi gönder</button>
  </div>
</div>
<div class="card" id="dangerCard">
  <h3>Hesap ve veriler</h3>
  <div class="row" style="flex-wrap:wrap;gap:8px">
    <button class="btn light sm" id="exportBtn" style="flex:0">Verilerimi indir (JSON)</button>
    <button class="btn danger sm" id="deleteBtn" style="flex:0">Hesabımı sil</button>
  </div>
  <p class="small muted" style="margin:8px 0 0"><a href="/gizlilik.html" target="_blank">Gizlilik Politikası</a> · <a href="/kosullar.html" target="_blank">Kullanım Koşulları</a></p>
</div>`);

/* --- Kullanım hakkı --- */
async function loadUsage(){
  const { data } = await sb.rpc("my_usage");
  if (!data) return;
  const lim = data.monthly_limit, used = data.used_this_month;
  $("#usageText").innerHTML = data.plan === "premium"
    ? `<b>Premium</b> · bu ay ${used} okuma (sınırsız)`
    : `Ücretsiz paket · bu ay <b>${used}/${lim}</b> fiş/afiş okuma hakkı kullandın.`;
  $("#usageBar").style.width = data.plan === "premium" ? "100%" : Math.min(100, used / lim * 100) + "%";
}

/* --- Bildirimler: Capacitor (APK/iOS uygulaması) veya Web Push --- */
const isNative = !!window.Capacitor?.isNativePlatform?.();
const b64ToU8 = (b) => { const p = "=".repeat((4 - b.length % 4) % 4); const s = atob((b + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...s].map(c => c.charCodeAt(0))); };

async function enablePush(){
  try {
    if (isNative) {
      const { PushNotifications } = window.Capacitor.Plugins;
      const perm = await PushNotifications.requestPermissions();
      if (perm.receive !== "granted") return toast("Bildirim izni verilmedi");
      PushNotifications.addListener("registration", async (t) => {
        await sb.rpc("save_push_subscription", { p_kind: window.Capacitor.getPlatform(), p_token: t.value, p_endpoint: null, p_keys: null });
        pushReady();
      });
      await PushNotifications.register();
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return toast(/iPhone|iPad/.test(navigator.userAgent) ? "iPhone'da bildirim için önce Paylaş → Ana Ekrana Ekle" : "Bu tarayıcı bildirim desteklemiyor");
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return toast("Bildirim izni verilmedi");
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(CFG.VAPID_PUBLIC_KEY) });
    const j = sub.toJSON();
    const { error } = await sb.rpc("save_push_subscription", { p_kind: "web", p_token: null, p_endpoint: j.endpoint, p_keys: j.keys });
    if (error) throw error;
    pushReady();
  } catch (e) { toast("Bildirim açılamadı: " + (e.message || e)); }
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
  loadUsage();
  if (window.Notification?.permission === "granted" || isNative) navigator.serviceWorker?.ready.then(r => r.pushManager?.getSubscription()).then(s => s && pushReady());
})();
window.addEventListener("fis:scanned", loadUsage);
