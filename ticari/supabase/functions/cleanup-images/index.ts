import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* 30 günden eski fiş/afiş fotoğraflarını siler (veriler/fiyatlar kalır). pg_cron günde 1 kez çağırır. */
Deno.serve(async (req) => {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (req.headers.get("Authorization") !== `Bearer ${key}`) return new Response("yetkisiz", { status: 403 });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, key);
  const days = Number(Deno.env.get("IMAGE_RETENTION_DAYS") ?? 30);
  const { data } = await admin.rpc("images_to_cleanup", { p_days: days });
  const paths = (data ?? []).map((r: { path: string }) => r.path).filter(Boolean);
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    await admin.storage.from("images").remove(chunk);
    await admin.rpc("mark_images_deleted", { p_paths: chunk });
    removed += chunk.length;
  }
  return new Response(JSON.stringify({ removed }), { headers: { "Content-Type": "application/json" } });
});
