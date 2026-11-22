const { createClient } = window.supabase;

const SUPABASE_URL = "https://eproeigcvolrhjkevyhh.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVwcm9laWdjdm9scmhqa2V2eWhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NzYzMTEsImV4cCI6MjExMDM1MjMxMX0.KTb5TaCdCw5nU2q8rQ6Mxg0rnBcZ__7KYr2x30OX3iQ";
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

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

/* ================= AUTH ================= */
let mode = "login";
$("#segLogin").onclick = () => { mode="login"; $("#segLogin").classList.add("on"); $("#segSignup").classList.remove("on"); $("#authBtn").textContent="Giriş yap"; };
$("#segSignup").onclick = () => { mode="signup"; $("#segSignup").classList.add("on"); $("#segLogin").classList.remove("on"); $("#authBtn").textContent="Kayıt ol"; };
$("#authBtn").onclick = async () => {
const email = $("#email").value.trim(), password = $("#password").value;
const msg = $("#authMsg"); msg.textContent = "";
if (!email || password.length < 6) { msg.textContent = "E-posta ve en az 6 karakterlik şifre gir."; return; }
$("#authBtn").disabled = true;
try {
if (mode === "signup") {
const { error } = await sb.auth.signUp({ email, password });
if (error && !/rate limit|sending/i.test(error.message)) throw error;
}
const { error } = await sb.auth.signInWithPassword({ email, password });
if (error) throw error;
} catch (e) {
msg.textContent = /Invalid login/i.test(e.message) ? "E-posta veya şifre yanlış." : /already registered/i.test(e.message) ? "Bu e-posta zaten kayıtlı, giriş yap." : e.message;
} finally { $("#authBtn").disabled = false; }
};
$("#logoutBtn").onclick = () => sb.auth.signOut();

// defer: calling Supabase inside this callback can deadlock supabase-js
sb.auth.onAuthStateChange((_e, session) => { setTimeout(() => session ? enterApp(session.user) : showAuth(), 0); });

function showAuth(){ me=null; $("#appView").classList.add("hidden"); $("#authView").classList.remove("hidden"); }
async function enterApp(user){
if (me && me.id === user.id) return;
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
$("#hhName").textContent = info.members > 1 ? `👨‍👩‍👧 ${info.members} kişi` : "";
}
}

/* ================= NAV ================= */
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

