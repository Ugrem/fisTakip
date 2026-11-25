/* ===== TİCARİ SÜRÜM: çekirdek + e-posta onaylı giriş ===== */
const { createClient } = window.supabase;
const CFG = window.APP_CONFIG;
const sb = createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
const CHAINS = ["A101","BİM","ŞOK","File","Çağrı","Migros","CarrefourSA","Hakmar","Macrocenter","Metro","Bizim Toptan","Onur Market","Diğer"];
const CATS = ["Sebze-Meyve","Et-Tavuk-Balık","Süt-Kahvaltılık","Fırın-Ekmek","Temel Gıda","Atıştırmalık","İçecek","Dondurulmuş","Temizlik","Kişisel Bakım","Bebek","Ev-Diğer","Diğer"];
const UNITS = ["adet","kg","lt"];
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const tl = new Intl.NumberFormat("tr-TR", { style:"currency", currency:"TRY", maximumFractionDigits:2 });
const money = (n) => tl.format(Number(n||0));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const lowerTR = (s) => String(s||"").trim().toLocaleLowerCase("tr");
const fmtDate = (d) => new Date(d).toLocaleDateString("tr-TR", { day:"numeric", month:"short", year:"numeric" });
const fmtDT = (d) => new Date(d).toLocaleString("tr-TR", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" });
const daysAgo = (d) => { const n = Math.floor((Date.now() - new Date(d)) / 864e5); return n <= 0 ? "bugün" : n === 1 ? "dün" : `${n} gün önce`; };
let me = null, info = null, month = new Date(); month.setDate(1);
let queue = [];
function toast(msg, ms=2600){ const t=document.createElement("div"); t.className="toast"; t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(), ms); }

/* --- Giriş / kayıt (e-posta onayı ZORUNLU) --- */
let mode = "login";
const setMode = (m) => {
  mode = m;
  $("#segLogin").classList.toggle("on", m === "login"); $("#segSignup").classList.toggle("on", m === "signup");
  $("#authBtn").textContent = m === "login" ? "Giriş yap" : "Kayıt ol";
  $("#consentRow").classList.toggle("hidden", m !== "signup");
  $("#password").autocomplete = m === "login" ? "current-password" : "new-password";
};
$("#segLogin").onclick = () => setMode("login");
$("#segSignup").onclick = () => setMode("signup");
const authMsg = (t, ok) => { const m = $("#authMsg"); m.innerHTML = t; m.style.color = ok ? "var(--ok)" : ""; };
const strongPw = (p) => p.length >= 8 && /[a-zA-ZğüşöçıİĞÜŞÖÇ]/.test(p) && /\d/.test(p);

$("#authBtn").onclick = async () => {
  const email = $("#email").value.trim().toLowerCase(), password = $("#password").value;
  authMsg("");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return authMsg("Geçerli bir e-posta gir.");
  if (mode === "signup") {
    if (!strongPw(password)) return authMsg("Şifre en az 8 karakter olmalı, harf ve rakam içermeli.");
    if (!$("#consent").checked) return authMsg("Devam etmek için Gizlilik Politikası ve Kullanım Koşulları'nı onayla.");
  } else if (!password) return authMsg("Şifreni gir.");
  $("#authBtn").disabled = true;
  try {
    if (mode === "signup") {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: CFG.SITE_URL + "/?onay=1" } });
      if (error) throw error;
      // Kayıtlı e-posta tekrar denenirse Supabase kimlik listesini boş döner (e-posta sızdırmamak için aynı mesajı veriyoruz)
      authMsg(`📩 <b>${esc(email)}</b> adresine onay linki gönderdik. Linke tıkla, sonra buradan giriş yap.<br><a href="#" id="resend">Mail gelmedi mi? Tekrar gönder</a>`, true);
      $("#resend").onclick = async (e) => { e.preventDefault();
        const { error } = await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: CFG.SITE_URL + "/?onay=1" } });
        toast(error ? "Biraz bekleyip tekrar dene" : "Onay maili tekrar gönderildi"); };
      setMode("login");
      return;
    }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  } catch (e) {
    const m = e.message || "";
    authMsg(/Email not confirmed/i.test(m) ? `E-postanı henüz onaylamadın. Gelen kutunu (ve spam klasörünü) kontrol et. <a href="#" id="resend2">Tekrar gönder</a>`
      : /Invalid login/i.test(m) ? "E-posta veya şifre yanlış."
      : /rate limit/i.test(m) ? "Çok fazla deneme. Birkaç dakika sonra tekrar dene."
      : m);
    $("#resend2")?.addEventListener("click", async (ev) => { ev.preventDefault();
      await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: CFG.SITE_URL + "/?onay=1" } }); toast("Onay maili tekrar gönderildi"); });
  } finally { $("#authBtn").disabled = false; }
};

/* Şifremi unuttum */
$("#forgot").onclick = async (e) => {
  e.preventDefault();
  const email = $("#email").value.trim().toLowerCase();
  if (!email) return authMsg("Önce e-posta adresini yaz.");
  await sb.auth.resetPasswordForEmail(email, { redirectTo: CFG.SITE_URL + "/?sifre=1" });
  authMsg("Bu e-posta kayıtlıysa şifre sıfırlama linki gönderdik.", true);
};
sb.auth.onAuthStateChange((ev, session) => {
  if (ev === "PASSWORD_RECOVERY") {
    setTimeout(async () => {
      const p = prompt("Yeni şifreni yaz (en az 8 karakter, harf + rakam):");
      if (!p || !strongPw(p)) return toast("Şifre değiştirilmedi");
      const { error } = await sb.auth.updateUser({ password: p });
      toast(error ? error.message : "Şifren güncellendi ✓");
    }, 0);
  }
  setTimeout(() => session ? enterApp(session.user) : showAuth(), 0);
});
if (/onay=1/.test(location.search)) setTimeout(() => toast("E-postan onaylandı ✓ Şimdi giriş yapabilirsin.", 3500), 800);
if (/kayit=1/.test(location.search)) setMode("signup");
if (/[?&]e=/.test(location.search)) $("#email").value = new URLSearchParams(location.search).get("e") || "";

$("#logoutBtn").onclick = () => sb.auth.signOut();
function showAuth(){ me=null; $("#appView").classList.add("hidden"); $("#authView").classList.remove("hidden"); }
async function enterApp(user){
  if (me && me.id === user.id) return;
  if (!user.email_confirmed_at) { await sb.auth.signOut(); return authMsg("E-postanı onaylaman gerekiyor."); }
  me = user;
  $("#authView").classList.add("hidden"); $("#appView").classList.remove("hidden");
  $("#meEmail").textContent = user.email;
  await loadInfo();
  go("home");
}
async function loadInfo(){
  const { data } = await sb.rpc("my_info");
  info = data;
  if (info) {
    $("#inviteCode").textContent = info.invite_code;
    $("#memberCount").textContent = `Bu hanede ${info.members} kişi var.`;
    $("#hhName").textContent = info.members > 1 ? `${info.members} kişi` : "";
  }
}
const TITLES = { home:"Panel", add:"Yükle", prices:"Fiyatlar", settings:"Hesap" };
$$("nav.tabs button").forEach(b => b.onclick = () => go(b.dataset.v));
function go(v){
  $$("main section").forEach(s => s.classList.add("hidden"));
  $(`#v-${v}`).classList.remove("hidden");
  $$("nav.tabs button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  $("#title").textContent = TITLES[v];
  window.scrollTo(0,0);
  if (v === "home") loadDashboard();
  if (v === "settings") loadDocs();
  if (v === "add" && !queue.length && $("#addReview").classList.contains("hidden")) resetAdd();
}
