import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { GoogleAuth } from "npm:google-auth-library@9";

/* Bildirim gönderici
   - {test:true}  (kullanıcı JWT'si ile) → kendine test bildirimi
   - {process:true} (service role, pg_cron her 10 dk) → notification_queue'daki gönderilmemişleri yollar
   Gerekli secret'lar: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:destek@alanadin.com)
   Native (APK/iOS) için: FCM_SERVICE_ACCOUNT (Firebase servis hesabı JSON'u), FCM_PROJECT_ID */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";

webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:destek@example.com", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

let fcmToken: { t: string; exp: number } | null = null;
async function fcmAccess() {
  if (fcmToken && fcmToken.exp > Date.now()) return fcmToken.t;
  const auth = new GoogleAuth({ credentials: JSON.parse(env("FCM_SERVICE_ACCOUNT")), scopes: ["https://www.googleapis.com/auth/firebase.messaging"] });
  const t = (await (await auth.getClient()).getAccessToken()).token!;
  fcmToken = { t, exp: Date.now() + 50 * 60e3 };
  return t;
}

async function sendTo(userId: string, msg: { title: string; body: string; url?: string; tag?: string }) {
  const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", userId);
  let ok = 0;
  for (const s of subs ?? []) {
    try {
      if (s.kind === "web") {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(msg), { TTL: 86400 });
      } else if (env("FCM_SERVICE_ACCOUNT")) {
        const r = await fetch(`https://fcm.googleapis.com/v1/projects/${env("FCM_PROJECT_ID")}/messages:send`, {
          method: "POST", headers: { Authorization: `Bearer ${await fcmAccess()}`, "Content-Type": "application/json" },
          body: JSON.stringify({ message: { token: s.token, notification: { title: msg.title, body: msg.body }, data: { url: msg.url ?? "/" } } }),
        });
        if (r.status === 404 || r.status === 400) throw { statusCode: 410 };
        if (!r.ok) continue;
      } else continue;
      ok++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("push_subscriptions").delete().eq("id", s.id); // geçersiz abonelik
    }
  }
  return ok;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const authz = req.headers.get("Authorization") ?? "";

    if (body.test) {
      const userClient = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: authz } } });
      const { data } = await userClient.auth.getUser();
      if (!data?.user) return json({ error: "Giriş gerekli" }, 401);
      const n = await sendTo(data.user.id, { title: "Fiş Takip 🔔", body: "Bildirimler çalışıyor!", url: "/" });
      return json({ sent: n });
    }

    if (body.process) {
      if (authz !== `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`) return json({ error: "yetkisiz" }, 403);
      const { data: q } = await admin.from("notification_queue").select("*").is("sent_at", null).order("id").limit(500);
      let sent = 0;
      for (const n of q ?? []) {
        sent += await sendTo(n.user_id, { title: n.title, body: n.body, url: n.url, tag: n.kind });
        await admin.from("notification_queue").update({ sent_at: new Date().toISOString() }).eq("id", n.id);
      }
      return json({ processed: q?.length ?? 0, sent });
    }
    return json({ error: "geçersiz istek" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
