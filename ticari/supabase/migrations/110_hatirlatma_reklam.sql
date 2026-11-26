-- =====================================================================
-- 110: İzinli hatırlatma bildirimleri + reklam alanları
-- 100_ticari.sql'den SONRA uygulanır. Tekrar çalıştırılabilir (idempotent).
-- =====================================================================

-- ---------- A) HATIRLATMA BİLDİRİMLERİ (sadece izin veren + tercihi açık olanlara) ----------
alter table public.notify_prefs add column if not exists reminders boolean not null default true;   -- "fişlerini eklemeyi unutma" vb.
alter table public.notify_prefs add column if not exists aktuel boolean not null default false;     -- Salı/Cuma aktüel hatırlatması (isteğe bağlı)
alter table public.notify_prefs add column if not exists tips boolean not null default false;       -- haftalık tasarruf ipucu (isteğe bağlı)

create or replace function public.set_notify_pref(p_key text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_key not in ('price_drop','monthly','weekly','reminders','aktuel','tips') then raise exception 'geçersiz'; end if;
  insert into notify_prefs(user_id) values (auth.uid()) on conflict do nothing;
  execute format('update notify_prefs set %I = $1 where user_id = $2', p_key) using p_on, auth.uid();
end $$;

-- Hatırlatma türleri: sıklık sınırı (aynı kişiye 48 saatte en fazla 1 hatırlatma), bildirim aboneliği şart.
-- cron her biri için kendi saatinde çağırır (gece 22:00–09:00 arası hiçbir zaman çağrılmaz).
create or replace function public.enqueue_engagement(p_kind text) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; pick int := 1 + floor(random() * 3)::int; t text; b text; tag text := to_char(now() at time zone 'Europe/Istanbul', 'YYYY-MM-DD');
begin
  if p_kind = 'inactive' then           -- 4+ gündür okuma yok
    t := (array['Fişlerin birikmesin 🧾','Bu haftanın alışverişleri nerede? 🛒','Harcaman güncel mi? 📊'])[pick];
    b := (array['Son alışverişlerinin fişini çek, paneli güncel tut.','Fişlerini ekle; ay sonunda nereye harcadığını net gör.','Birkaç fiş eklemek 1 dakika sürer, tasarruf fırsatlarını kaçırma.'])[pick];
  elsif p_kind = 'month_end' then       -- ayın 28'i
    t := 'Ay bitiyor 📅'; b := 'Eksik fişin kaldıysa şimdi ekle; aylık özetin tam çıksın.';
  elsif p_kind = 'aktuel' then          -- Salı / Cuma
    t := 'Aktüel günü 🏷️'; b := 'Marketteki indirim afişini çek; fiyatlar herkes için güncellensin.';
  elsif p_kind = 'tip' then             -- haftalık ipucu
    t := '💡 Tasarruf ipucu';
    b := (array['Sık aldığın 5 ürünü Fiyatlar''da ara; en ucuz marketi gör.','Alışveriş listeni yaz, "En ucuz nereden alırım?" butonuna bas.','Aile üyelerini davet et; tüm hane harcaması tek panelde.'])[pick];
  else raise exception 'bilinmeyen tür %', p_kind; end if;

  insert into notification_queue(user_id, kind, title, body, url, dedupe_key)
  select np.user_id, 'engage_' || p_kind, t, b, '/', 'eng:' || p_kind || ':' || tag
  from notify_prefs np
  join auth.users u on u.id = np.user_id and u.email_confirmed_at is not null
  where exists(select 1 from push_subscriptions s where s.user_id = np.user_id)
    and case p_kind when 'aktuel' then np.aktuel when 'tip' then np.tips else np.reminders end
    and not exists(select 1 from notification_queue q where q.user_id = np.user_id and q.kind like 'engage_%'
                   and q.created_at > now() - interval '48 hours')                               -- sıklık sınırı
    and (p_kind <> 'inactive' or (
          u.created_at < now() - interval '2 days'
          and not exists(select 1 from credit_ledger c where c.user_id = np.user_id and c.reason = 'scan' and c.created_at > now() - interval '4 days')))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.enqueue_engagement(text) from public, anon, authenticated;

-- ---------- B) REKLAM ALANLARI ----------
create table if not exists public.ads (
  id uuid primary key default gen_random_uuid(),
  slot text not null check (slot in ('home_top','home_bottom','prices','after_save')),
  title text not null check (length(title) between 2 and 60),
  body text check (length(body) <= 140),
  image_url text,                                  -- 'ads' bucket'ındaki herkese açık görsel
  link_url text check (link_url is null or link_url ~ '^https://'),
  cta text check (length(cta) <= 24),
  advertiser text,                                 -- sadece admin görür
  audience text not null default 'free' check (audience in ('free','all')),   -- 'free': Pro kullanıcılar reklam görmez
  weight int not null default 1 check (weight between 1 and 100),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.ads enable row level security;                 -- doğrudan okuma yok; active_ads() üzerinden

create table if not exists public.ad_stats (
  ad_id uuid not null references public.ads(id) on delete cascade,
  day date not null,
  views int not null default 0,
  clicks int not null default 0,
  primary key (ad_id, day)
);
alter table public.ad_stats enable row level security;

-- Kullanıcıya gösterilecek reklam (yuvaya göre, ağırlıklı rastgele 1 tane). Pro → audience='all' olmayanlar gösterilmez.
create or replace function public.active_ad(p_slot text) returns jsonb
language sql volatile security definer set search_path = public as $$
  select to_jsonb(x) from (
    select id, slot, title, body, image_url, link_url, cta from ads
    where slot = p_slot and active and starts_at <= now() and (ends_at is null or ends_at > now())
      and (audience = 'all' or not is_pro(auth.uid()))
    order by -ln(random()) / weight                                   -- ağırlıklı rastgele seçim
    limit 1) x
$$;

-- Görüntülenme / tıklama sayacı (kişisel veri tutulmaz, sadece günlük toplam)
create or replace function public.track_ad(p_id uuid, p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_event not in ('view','click') then return; end if;
  if not exists(select 1 from ads where id = p_id) then return; end if;
  insert into ad_stats(ad_id, day, views, clicks)
    values (p_id, (now() at time zone 'Europe/Istanbul')::date, (p_event = 'view')::int, (p_event = 'click')::int)
  on conflict (ad_id, day) do update set views = ad_stats.views + excluded.views, clicks = ad_stats.clicks + excluded.clicks;
end $$;

create or replace function public.admin_ads() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _admin_guard();
  return (select coalesce(jsonb_agg(x order by x.active desc, x.created_at desc), '[]') from (
    select a.*, coalesce(sum(s.views), 0) as views, coalesce(sum(s.clicks), 0) as clicks,
           coalesce(sum(s.views) filter (where s.day > current_date - 7), 0) as views_7d,
           coalesce(sum(s.clicks) filter (where s.day > current_date - 7), 0) as clicks_7d
    from ads a left join ad_stats s on s.ad_id = a.id group by a.id) x);
end $$;

create or replace function public.admin_ad_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid := nullif(p->>'id', '')::uuid;
begin
  perform _admin_guard();
  if rid is null then
    insert into ads(slot, title, body, image_url, link_url, cta, advertiser, audience, weight, starts_at, ends_at, active)
    values (p->>'slot', p->>'title', nullif(p->>'body',''), nullif(p->>'image_url',''), nullif(p->>'link_url',''), nullif(p->>'cta',''),
            nullif(p->>'advertiser',''), coalesce(p->>'audience','free'), coalesce((p->>'weight')::int, 1),
            coalesce((p->>'starts_at')::timestamptz, now()), nullif(p->>'ends_at','')::timestamptz, coalesce((p->>'active')::boolean, true))
    returning id into rid;
  else
    update ads set slot = p->>'slot', title = p->>'title', body = nullif(p->>'body',''), image_url = nullif(p->>'image_url',''),
      link_url = nullif(p->>'link_url',''), cta = nullif(p->>'cta',''), advertiser = nullif(p->>'advertiser',''),
      audience = coalesce(p->>'audience','free'), weight = coalesce((p->>'weight')::int, 1),
      starts_at = coalesce((p->>'starts_at')::timestamptz, starts_at), ends_at = nullif(p->>'ends_at','')::timestamptz,
      active = coalesce((p->>'active')::boolean, active)
    where id = rid;
    if not found then raise exception 'Reklam bulunamadı'; end if;
  end if;
  insert into admin_audit(admin_id, action, detail) values (auth.uid(), 'ad_save', jsonb_build_object('id', rid, 'title', p->>'title', 'slot', p->>'slot'));
  return rid;
end $$;

create or replace function public.admin_ad_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin_guard();
  delete from ads where id = p_id;
  insert into admin_audit(admin_id, action, detail) values (auth.uid(), 'ad_delete', jsonb_build_object('id', p_id));
end $$;

-- Reklam görselleri: herkese açık okunur, sadece admin yükler/siler
insert into storage.buckets (id, name, public) values ('ads', 'ads', true) on conflict (id) do nothing;
drop policy if exists ads_img_admin_write on storage.objects;
create policy ads_img_admin_write on storage.objects for insert with check (bucket_id = 'ads' and public.is_admin());
drop policy if exists ads_img_admin_delete on storage.objects;
create policy ads_img_admin_delete on storage.objects for delete using (bucket_id = 'ads' and public.is_admin());

revoke all on function public.active_ad(text), public.track_ad(uuid,text), public.admin_ads(), public.admin_ad_save(jsonb),
  public.admin_ad_delete(uuid) from public, anon;
grant execute on function public.active_ad(text), public.track_ad(uuid,text), public.admin_ads(), public.admin_ad_save(jsonb),
  public.admin_ad_delete(uuid), public.set_notify_pref(text,boolean) to authenticated;

-- ---------- C) ZAMANLAMA (pg_cron; saatler UTC — İstanbul = UTC+3) ----------
-- select cron.schedule('hat-inaktif',  '0 15 * * *',   $$ select public.enqueue_engagement('inactive') $$);       -- her gün 18:00
-- select cron.schedule('hat-ay-sonu',  '0 16 28 * *',  $$ select public.enqueue_engagement('month_end') $$);      -- ayın 28'i 19:00
-- select cron.schedule('hat-aktuel',   '30 6 * * 2,5', $$ select public.enqueue_engagement('aktuel') $$);         -- Salı/Cuma 09:30
-- select cron.schedule('hat-ipucu',    '0 9 * * 3',    $$ select public.enqueue_engagement('tip') $$);            -- Çarşamba 12:00
