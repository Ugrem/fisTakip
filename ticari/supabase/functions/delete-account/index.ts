import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* Hesabı kalıcı sil (App Store / Google Play zorunluluğu, KVKK silme hakkı)
   Hanede başka üye yoksa hanenin tüm verileri + fotoğraflar silinir; varsa sadece kullanıcı çıkarılır. */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { confirm } = await req.json().catch(() => ({}));
    if (confirm !== true) return json({ error: "onay yok" }, 400);
    const url = Deno.env.get("SUPABASE_URL")!;
    const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: who } = await user.auth.getUser();
    if (!who?.user) return json({ error: "Giriş gerekli" }, 401);
    const uid = who.user.id;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: mem } = await admin.from("household_members").select("household_id").eq("user_id", uid).maybeSingle();
    const hh = mem?.household_id;
    if (hh) {
      const { count } = await admin.from("household_members").select("*", { count: "exact", head: true }).eq("household_id", hh);
      if ((count ?? 0) <= 1) {
        // fotoğrafları sil (klasör: {hh}/receipts, {hh}/flyers, {hh}/dekonts …)
        for (const dir of ["receipts", "flyers", "dekonts", "manuels"]) {
          for (;;) {
            const { data: files } = await admin.storage.from("images").list(`${hh}/${dir}`, { limit: 100 });
            if (!files?.length) break;
            await admin.storage.from("images").remove(files.map((f) => `${hh}/${dir}/${f.name}`));
          }
        }
        await admin.from("households").delete().eq("id", hh); // cascade: fiş, ürün, fiyat…
      }
    }
    const { error } = await admin.auth.admin.deleteUser(uid); // cascade: üyelik, profil, bildirim, kullanım
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
