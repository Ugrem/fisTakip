import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* Aboneliği yönet: Paddle müşteri portalı linki üretir (kart değiştir, iptal et, faturalar).
   Secret'lar: PADDLE_API_KEY, PADDLE_ENV (sandbox | production) */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: who } = await user.auth.getUser();
    if (!who?.user) return json({ error: "Giriş gerekli" }, 401);
    const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
    const { data: p } = await admin.from("profiles").select("provider, provider_customer_id, provider_subscription_id").eq("user_id", who.user.id).single();
    if (p?.provider !== "paddle" || !p.provider_customer_id) return json({ error: "Aktif bir ödeme aboneliğin yok" }, 404);
    const base = env("PADDLE_ENV") === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
    const r = await fetch(`${base}/customers/${p.provider_customer_id}/portal-sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env("PADDLE_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify(p.provider_subscription_id ? { subscription_ids: [p.provider_subscription_id] } : {}),
    });
    const b = await r.json().catch(() => ({}));
    const url = b?.data?.urls?.general?.overview;
    if (!r.ok || !url) return json({ error: "Portal açılamadı" }, 502);
    return json({ url });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
