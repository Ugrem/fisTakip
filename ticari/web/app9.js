/* ===== Ticari v2.2: izin isteyerek bildirim + reklam alanları ===== */

/* --- 1) Bildirim izni: önce kendi ekranımızla SORARIZ, kullanıcı "İzin ver" derse tarayıcı/telefon izni istenir --- */
const ASK_KEY = "fis-takip-push-ask";
function askState(){ try { return JSON.parse(localStorage.getItem(ASK_KEY)) || { n: 0, at: 0 }; } catch { return { n: 0, at: 0 }; } }
function saveAsk(st){ try { localStorage.setItem(ASK_KEY, JSON.stringify(st)); } catch {} }
async function pushAlreadyOn(){
  if (isNative) { const p = await window.Capacitor.Plugins.FirebaseMessaging?.checkPermissions().catch(() => null); return !p || !String(p.receive).startsWith("prompt"); }
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return true;          // desteklemiyorsa sorma
  if (Notification.permission !== "default") return true;                                   // izin verilmiş veya reddedilmiş: tekrar sorma
  return false;
}
async function maybeAskPush(reason){
  const st = askState();
  if (st.n >= 2 || Date.now() - st.at < 14 * 864e5) return;                               // en fazla 2 kez, 14 gün arayla
  if (await pushAlreadyOn()) return;
  saveAsk({ ...st, n: st.n + 1, at: Date.now() });
  openModal(`
    <div style="text-align:center;padding:6px 4px">
      <div style="font-size:42px">🔔</div>
      <h3 style="margin:6px 0">Hatırlatma ister misin?</h3>
      <p class="muted" style="margin:0 0 14px">${reason === "scan" ? "İlk fişin kaydedildi! " : ""}Fişlerini eklemeyi unuttuğunda, aylık özetin hazır olduğunda ve aldığın üründe fiyat düştüğünde haber verelim.</p>
      <p class="small muted" style="margin:0 0 16px">En fazla 2 günde 1 hatırlatma. İstediğin an Hesap → Bildirimler'den kapatırsın.</p>
      <button class="btn block" id="askYes">İzin ver</button>
      <button class="btn light block" id="askNo" style="margin-top:8px">Şimdi değil</button>
    </div>`);
  $("#askYes").onclick = async () => { closeModal(); const ok = await enablePush(); if (isNative && ok) saveAsk({ ...askState(), granted: true }); };
  $("#askNo").onclick = () => closeModal();
}
window.addEventListener("fis:scanned", () => setTimeout(() => maybeAskPush("scan"), 1500));
// İlk fişten sonra sorulmadıysa: 3. oturumda bir kez sor
(function sessionAsk(){
  if (!(info && me)) return setTimeout(sessionAsk, 1000);
  try { const k = "fis-takip-sessions", n = +(localStorage.getItem(k) || 0) + 1; localStorage.setItem(k, n); if (n === 3) setTimeout(() => maybeAskPush("session"), 4000); } catch {}
})();

/* --- 2) Reklam alanları (Pro kullanıcılara gösterilmez; sunucu karar verir) --- */
const AD_SLOTS = {
  home_top:    () => $("#repBtn") || $("#v-home .monthbar"),
  home_bottom: () => $("#v-home").lastElementChild,
  prices:      () => $("#pSearch p.small"),
  after_save:  () => $("#addPick"),
};
document.head.insertAdjacentHTML("beforeend", `<style>
.adbox{position:relative;display:flex;gap:12px;align-items:center;background:#fff;border:1px solid var(--line,#e5e7eb);border-radius:16px;padding:12px;margin:0 0 12px;text-decoration:none;color:inherit}
.adbox img{width:64px;height:64px;object-fit:cover;border-radius:12px;flex:0 0 64px;background:#f1f5f9}
.adbox .t{font-weight:700;line-height:1.25}.adbox .b{font-size:13px;color:var(--muted,#64748b);margin-top:2px}
.adbox .cta{margin-left:auto;flex:0 0 auto;font-size:13px;font-weight:700;color:var(--brand,#0f766e);white-space:nowrap}
.adbox .lbl{position:absolute;top:6px;right:10px;font-size:10px;color:#94a3b8;letter-spacing:.3px}
.adbox.wide{flex-direction:column;align-items:stretch}.adbox.wide img{width:100%;height:auto;max-height:180px;flex:none}
</style>`);
const adSeen = new Set();
const adObserver = "IntersectionObserver" in window ? new IntersectionObserver((ents) => ents.forEach(e => {
  if (e.isIntersecting && !adSeen.has(e.target.dataset.adKey)) { adSeen.add(e.target.dataset.adKey); sb.rpc("track_ad", { p_id: e.target.dataset.adId, p_event: "view" }); }
}), { threshold: 0.5 }) : null;

async function renderAd(slot){
  const anchor = AD_SLOTS[slot]?.();
  document.querySelectorAll(`.adbox[data-slot="${slot}"]`).forEach(el => el.remove());
  if (!anchor) return;
  const { data: ad } = await sb.rpc("active_ad", { p_slot: slot });
  if (!ad || !ad.id) return;
  const wide = ad.image_url && !ad.body;
  const el = document.createElement(ad.link_url ? "a" : "div");
  el.className = "adbox" + (wide ? " wide" : ""); el.dataset.slot = slot; el.dataset.adId = ad.id; el.dataset.adKey = ad.id + ":" + slot + ":" + Date.now();
  if (ad.link_url && /^https:\/\//.test(ad.link_url)) { el.href = ad.link_url; el.target = "_blank"; el.rel = "noopener noreferrer sponsored"; }
  el.innerHTML = `<span class="lbl">Reklam</span>
    ${ad.image_url ? `<img src="${esc(ad.image_url)}" alt="" loading="lazy">` : ""}
    <div style="min-width:0"><div class="t">${esc(ad.title)}</div>${ad.body ? `<div class="b">${esc(ad.body)}</div>` : ""}</div>
    ${ad.cta && ad.link_url ? `<span class="cta">${esc(ad.cta)} ›</span>` : ""}`;
  el.addEventListener("click", () => sb.rpc("track_ad", { p_id: ad.id, p_event: "click" }));
  if (slot === "home_bottom") anchor.after(el); else if (slot === "after_save") anchor.append(el); else anchor.after(el);
  adObserver ? adObserver.observe(el) : sb.rpc("track_ad", { p_id: ad.id, p_event: "view" });
}
const VIEW_ADS = { home: ["home_top", "home_bottom"], prices: ["prices"], add: ["after_save"] };
const _go = go;
go = function(v){ _go(v); (VIEW_ADS[v] || []).forEach(s => setTimeout(() => renderAd(s), 400)); };
(function firstAds(){ if (!(info && me)) return setTimeout(firstAds, 800); VIEW_ADS.home.forEach(s => setTimeout(() => renderAd(s), 900)); })();
