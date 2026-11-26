# Testler
- **Veritabanı:** boş bir PostgreSQL 16'da `db-stub.sql` → `../supabase/migrations/100_ticari.sql` → `110_hatirlatma_reklam.sql` → `db-tests.sql` (çıktıdaki ERROR satırları beklenen yetki/limit hatalarıdır).
- **Arayüz:** `node run.cjs` (Playwright + Chrome). Supabase sahte istemci (`mock-supabase.js`) ile çalışır; ağ gerekmez.
