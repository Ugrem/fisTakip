/* Test için sahte supabase-js */
(function(){
  const S = window.__MOCK || {};
  const user = S.loggedIn ? { id: "u1", email: "test@x.com", email_confirmed_at: S.unconfirmed ? null : "2026-11-01T00:00:00Z" } : null;
  const session = user ? { user, access_token: "t" } : null;
  window.__calls = [];
  const q = (data) => { const p = Promise.resolve({ data, error: null }); const b = new Proxy(function(){}, {
    get(_, k){ if (k === "then") return p.then.bind(p); if (k === "single" || k === "maybeSingle") return () => Promise.resolve({ data: Array.isArray(data) ? data[0] ?? null : data, error: null }); return () => b; },
    apply(){ return b; } }); return b; };
  const RPC = Object.assign({
    my_info: { household_id: "h1", name: "Evim", invite_code: "ABCD2345", members: 2 },
    monthly_stats: { total: 6240, prev_total: 6800, receipt_count: 12, by_category: [{ name: "Süt-Kahvaltılık", amount: 1820 }, { name: "Sebze-Meyve", amount: 1240 }],
      by_chain: [{ name: "BİM", amount: 3100, visits: 7 }, { name: "A101", amount: 2000, visits: 4 }], by_payment: [{ name: "kart", amount: 5000 }],
      top_products: [{ name: "domates", amount: 400, qty: 5 }], top_by_chain: [{ chain: "BİM", name: "süt 1 lt", amount: 300, qty: 6 }], daily: [],
      receipts: [{ id: "r1", chain: "BİM", branch: null, purchased_at: "2026-11-20T10:00:00Z", total: 420, source: "fis", payment_method: "kart" }] },
    my_credits: { plan: "free", billing: null, status: "active", period_end: null, monthly_allowance: 20, monthly_used: 7, bonus: 0, available: 13, resets_at: "2026-12-01" },
    my_share_prices: true, is_admin: !!S.admin, my_notify_prefs: { price_drop: true, monthly: true, weekly: false },
    compare_prices: [{ product_name: "domates", chain: "BİM", price: 60, unit: "kg", observed_at: "2026-11-24T10:00:00Z", source: "shared" }],
    admin_overview: { users: 1234, confirmed: 1100, new_7d: 80, new_30d: 300, active_30d: 640, pro_monthly: 40, pro_yearly: 25, pro_other: 1, mrr_usd: 875,
      scans_today: 210, scans_month: 5400, refunds_month: 60, households: 1000, receipts: 30000, push_subs: 500,
      signups_series: Array.from({length:14},(_, i)=>({ d: `2026-11-${String(12+i).padStart(2,"0")}`, n: (i*7)%13 })),
      scans_series: Array.from({length:14},(_, i)=>({ d: `2026-11-${String(12+i).padStart(2,"0")}`, n: 100+i*9 })) },
    admin_users: { total: 2, rows: [
      { id: "u2", email: "ali@x.com", created_at: "2026-11-01T00:00:00Z", last_sign_in_at: "2026-11-25T00:00:00Z", confirmed: true, plan: "pro", billing: "yearly", plan_status: "active", current_period_end: "2027-11-01T00:00:00Z", bonus_credits: 5, used_month: 33, receipts: 120, is_admin: false },
      { id: "u3", email: "<b>xss</b>@x.com", created_at: "2026-11-20T00:00:00Z", last_sign_in_at: null, confirmed: false, plan: "free", billing: null, plan_status: "active", current_period_end: null, bonus_credits: 0, used_month: 2, receipts: 1, is_admin: false } ] },
    admin_audit_log: [{ id: 1, action: "grant_credits", detail: { amount: 5 }, created_at: "2026-11-25T00:00:00Z", admin: "admin@x.com", target: "ali@x.com" }],
    admin_broadcast: 42,
    active_ad: (a) => a.p_slot === "home_top" ? { id: "ad1", slot: "home_top", title: "Kırtasiye %20 indirim", body: "Okul alışverişinde", image_url: null, link_url: "https://ornek.com", cta: "İncele" }
                     : a.p_slot === "prices" ? { id: "ad2", slot: "prices", title: "Büyük görsel reklam", body: null, image_url: "https://cdn.ornek.com/a.png", link_url: "https://ornek.com/b", cta: null } : null,
    track_ad: null,
    admin_ads: [{ id: "ad1", slot: "home_top", title: "Kırtasiye %20 indirim", body: "Okul", image_url: null, link_url: "https://ornek.com", cta: "İncele", advertiser: "Kırtasiye X", audience: "free", weight: 3,
      starts_at: "2026-11-01T00:00:00Z", ends_at: null, active: true, created_at: "2026-11-01T00:00:00Z", views: 1200, clicks: 36, views_7d: 300, clicks_7d: 9 }],
    admin_ad_save: "ad-new", admin_ad_delete: null,
  }, S.rpc || {});
  window.supabase = { createClient(){
    return {
      auth: {
        getSession: async () => ({ data: { session } }), getUser: async () => ({ data: { user } }),
        onAuthStateChange(cb){ setTimeout(() => cb(session ? "SIGNED_IN" : "INITIAL_SESSION", session), 10); return { data: { subscription: { unsubscribe(){} } } }; },
        signUp: async (a) => { __calls.push(["signUp", a]); return { data: { user: { id: "n" } }, error: null }; },
        signInWithPassword: async (a) => { __calls.push(["signIn", a]); return { data: {}, error: S.loginError ? { message: S.loginError } : null }; },
        signOut: async () => ({}), resend: async (a) => { __calls.push(["resend", a]); return { error: null }; },
        resetPasswordForEmail: async (e, o) => { __calls.push(["reset", e, o]); return { error: null }; }, updateUser: async () => ({ error: null }),
      },
      rpc(fn, args){ __calls.push(["rpc", fn, args]); const d = RPC[fn]; return q(typeof d === "function" ? d(args) : d === undefined ? null : d); },
      from(t){ __calls.push(["from", t]); return q(t === "app_settings" ? [{ key: "free_monthly_credits", value: 20 }, { key: "pro_monthly_credits", value: 100 }, { key: "price_monthly_usd", value: 15 }, { key: "price_yearly_usd_per_month", value: 11 }] : []); },
      storage: { from(b){ return { upload: async (p) => { __calls.push(["upload", b, p]); return { error: null }; }, getPublicUrl: (p) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/${b}/${p}` } }), createSignedUrl: async () => ({ data: null }), remove: async () => ({}) }; } },
      functions: { invoke: async (fn, o) => { __calls.push(["fn", fn, o]); return S.fn?.[fn] ?? { data: { tips: ["t1"] }, error: null }; } },
    };
  }};
})();
