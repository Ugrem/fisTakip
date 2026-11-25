import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* Paddle Billing webhook → abonelik durumunu profiles tablosuna yazar.
   JWT doğrulaması KAPALI deploy edilir (Paddle çağırır); güvenlik imza doğrulamasıyla sağlanır.
   Secret'lar: PADDLE_WEBHOOK_SECRET, PADDLE_PRICE_MONTHLY, PADDLE_PRICE_YEARLY */
const env = (k: string) => Deno.env.get(k) ?? "";
const enc = new TextEncoder();

async function verify(raw: string, header: string | null): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(";").map((p) => p.split("=") as [string, string]));
  const ts = parts["ts"], h1 = parts["h1"];
  if (!ts || !h1) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;              // 5 dk'dan eski imza: tekrar saldırısı
  const key = await crypto.subtle.importKey("raw", enc.encode(env("PADDLE_WEBHOOK_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}:${raw}`)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== h1.length) return false;
  let diff = 0; for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ h1.charCodeAt(i);   // sabit zamanlı karşılaştırma
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  const raw = await req.text();
  if (!(await verify(raw, req.headers.get("Paddle-Signature")))) return new Response("imza geçersiz", { status: 401 });

  const ev = JSON.parse(raw);
  const type: string = ev.event_type ?? "";
  if (!type.startsWith("subscription.")) return new Response("yok sayıldı", { status: 200 });

  const d = ev.data ?? {};
  const userId = d.custom_data?.user_id;
  if (!userId) { console.log("custom_data.user_id yok", d.id); return new Response("kullanıcı yok", { status: 200 }); }

  const priceId = d.items?.[0]?.price?.id;
  const billing = priceId === env("PADDLE_PRICE_YEARLY") ? "yearly" : priceId === env("PADDLE_PRICE_MONTHLY") ? "monthly" : null;
  const periodEnd = d.current_billing_period?.ends_at ?? d.scheduled_change?.effective_at ?? null;

  let status: string;
  switch (d.status) {
    case "active": status = d.scheduled_change?.action === "cancel" ? "canceled" : "active"; break; // iptal edildi ama dönem sonuna kadar Pro
    case "trialing": status = "trialing"; break;
    case "past_due": status = "past_due"; break;
    default: status = "expired";                                                     // canceled (dönem bitti) / paused
  }

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const { error } = await admin.rpc("billing_apply", {
    p_user: userId, p_status: status, p_billing: billing,
    p_period_end: status === "expired" ? new Date().toISOString() : periodEnd,
    p_provider: "paddle", p_customer: d.customer_id ?? null, p_subscription: d.id ?? null,
    p_event_at: ev.occurred_at ?? new Date().toISOString(),
  });
  if (error) { console.log("billing_apply hata", error.message); return new Response("hata", { status: 500 }); } // Paddle tekrar dener
  return new Response("ok", { status: 200 });
});
