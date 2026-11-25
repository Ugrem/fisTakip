-- =====================================================================
-- TİCARİ SÜRÜM — mevcut şemanın ÜSTÜNE uygulanır (bkz. ticari/README.md)
-- Uygulama sırası: mevcut projedeki migrasyonlar (auto_confirm_email HARİÇ) → bu dosya
-- =====================================================================

-- 1) E-posta onayı zorunlu: otomatik onay tetikleyicisi kaldırılır (varsa)
drop trigger if exists before_auth_user_created on auth.users;
drop function if exists public.auto_confirm_user();

-- 2) Davet kodu: 6 hane md5 yerine 8 haneli, karıştırılması zor alfabe; deneme sınırı
create extension if not exists pgcrypto;
create or replace function public.new_invite_code() returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(gen_random_bytes(1), 0) % 31), 1), '')
  from generate_series(1, 8)
$$;
alter table public.households alter column invite_code set default public.new_invite_code();

create table if not exists public.join_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.join_attempts enable row level security; -- sadece security definer fonksiyon yazar

create or replace function public.join_household(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hh uuid; old_hh uuid;
begin
  if (select count(*) from join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'Çok fazla deneme. 1 saat sonra tekrar dene.';
  end if;
  insert into join_attempts(user_id) values (auth.uid());
  select id into hh from households where invite_code = upper(trim(code));
  if hh is null then raise exception 'Davet kodu bulunamadı'; end if;
  if (select count(*) from household_members where household_id = hh) >= 8 then raise exception 'Bu hane dolu (en fazla 8 kişi)'; end if;
  select household_id into old_hh from household_members where user_id = auth.uid();
  if old_hh = hh then return hh; end if;
  delete from household_members where user_id = auth.uid();
  insert into household_members(household_id, user_id) values (hh, auth.uid());
  delete from households h where h.id = old_hh and not exists(select 1 from household_members m where m.household_id = old_hh);
  return hh;
end $$;

-- 3) Paket ve kullanım hakkı (ücretsiz: aylık 30 okuma)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free','premium')),
  premium_until timestamptz,
  consent_at timestamptz not null default now(),   -- KVKK/gizlilik onayı (kayıtta zorunlu)
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy profiles_self on public.profiles for select using (user_id = auth.uid());

create table if not exists public.scan_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  month date not null,
  count int not null default 0,
  primary key (user_id, month)
);
alter table public.scan_usage enable row level security;
create policy scan_usage_self on public.scan_usage for select using (user_id = auth.uid());

-- yeni kullanıcıya profil
create or replace function public.handle_new_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin insert into profiles(user_id) values (new.id) on conflict do nothing; return new; end $$;
drop trigger if exists on_auth_user_profile on auth.users;
create trigger on_auth_user_profile after insert on auth.users for each row execute function public.handle_new_profile();
insert into public.profiles(user_id) select id from auth.users on conflict do nothing;

create or replace function public.is_premium() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select plan = 'premium' and (premium_until is null or premium_until > now()) from profiles where user_id = auth.uid()), false)
$$;

-- parse-image her okumadan ÖNCE çağırır; hak yoksa hata verir
create or replace function public.consume_scan(p_limit int default 30) returns int
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', now() at time zone 'Europe/Istanbul')::date; c int;
begin
  if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
  insert into scan_usage(user_id, month, count) values (auth.uid(), m, 1)
    on conflict (user_id, month) do update set count = scan_usage.count + 1 returning count into c;
  if not is_premium() and c > p_limit then
    update scan_usage set count = count - 1 where user_id = auth.uid() and month = m;
    raise exception 'LIMIT: Bu ayki % ücretsiz okuma hakkın doldu. Premium ile sınırsız okuyabilirsin.', p_limit;
  end if;
  return c;
end $$;

create or replace function public.my_usage() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'plan', case when is_premium() then 'premium' else 'free' end,
    'monthly_limit', 30,
    'used_this_month', coalesce((select count from scan_usage where user_id = auth.uid()
                                 and month = date_trunc('month', now() at time zone 'Europe/Istanbul')::date), 0))
$$;

-- 4) Bildirimler
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('web','android','ios')),
  endpoint text, keys jsonb,          -- web push
  token text,                         -- FCM / APNs (Capacitor)
  created_at timestamptz not null default now(),
  unique (user_id, endpoint), unique (user_id, token)
);
alter table public.push_subscriptions enable row level security;
create policy push_self on public.push_subscriptions for select using (user_id = auth.uid());

create table if not exists public.notify_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  price_drop boolean not null default true,
  monthly boolean not null default true,
  weekly boolean not null default true
);
alter table public.notify_prefs enable row level security;
create policy notify_self on public.notify_prefs for select using (user_id = auth.uid());

create table if not exists public.notification_queue (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,                 -- price_drop | monthly | weekly | test
  title text not null, body text not null, url text default '/',
  dedupe_key text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, dedupe_key)
);
alter table public.notification_queue enable row level security; -- sadece servis rolü okur

create or replace function public.save_push_subscription(p_kind text, p_token text, p_endpoint text, p_keys jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_endpoint is not null then
    insert into push_subscriptions(user_id, kind, endpoint, keys) values (auth.uid(), p_kind, p_endpoint, p_keys)
      on conflict (user_id, endpoint) do update set keys = excluded.keys;
  else
    insert into push_subscriptions(user_id, kind, token) values (auth.uid(), p_kind, p_token)
      on conflict (user_id, token) do nothing;
  end if;
  insert into notify_prefs(user_id) values (auth.uid()) on conflict do nothing;
end $$;

create or replace function public.my_notify_prefs() returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(n) - 'user_id' from notify_prefs n where user_id = auth.uid()
$$;
create or replace function public.set_notify_pref(p_key text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_key not in ('price_drop','monthly','weekly') then raise exception 'geçersiz'; end if;
  insert into notify_prefs(user_id) values (auth.uid()) on conflict do nothing;
  execute format('update notify_prefs set %I = $1 where user_id = $2', p_key) using p_on, auth.uid();
end $$;

-- Fiyat düşünce bildirim: aynı ürün adını son 60 günde almış kullanıcılara (ortak havuz açık olanlar)
create or replace function public.enqueue_price_drop() returns trigger
language plpgsql security definer set search_path = public as $$
declare pname text; prev numeric;
begin
  if new.source not in ('receipt','flyer') then return new; end if;
  select name into pname from products where id = new.product_id;
  select po.price into prev from price_observations po join products p on p.id = po.product_id
    where p.name = pname and po.chain = new.chain and po.id <> new.id and po.observed_at < new.observed_at
    order by po.observed_at desc limit 1;
  if prev is null or new.price > prev * 0.9 then return new; end if;     -- en az %10 düşüş
  insert into notification_queue(user_id, kind, title, body, url, dedupe_key)
  select distinct m.user_id, 'price_drop',
         format('%s %s''de ucuzladı', initcap(pname), new.chain),
         format('%s → %s ₺ (%%%s düşüş)', prev, new.price, round((1 - new.price / prev) * 100)),
         '/?ara=' || pname, format('drop:%s:%s:%s', pname, new.chain, current_date)
  from receipt_items ri
  join products p on p.id = ri.product_id and p.name = pname
  join receipts r on r.id = ri.receipt_id and r.purchased_at > now() - interval '60 days'
  join household_members m on m.household_id = ri.household_id
  join households h on h.id = m.household_id and (h.share_prices or h.id = new.household_id)
  join notify_prefs np on np.user_id = m.user_id and np.price_drop
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists price_drop_notify on public.price_observations;
create trigger price_drop_notify after insert on public.price_observations for each row execute function public.enqueue_price_drop();

-- 5) Ortak havuz: aykırı fiyat filtresi (medyanın %40 altı / 2.5 katı üstü gösterilmez)
create or replace function public.compare_prices(q text)
returns setof latest_prices
language sql stable security definer set search_path to 'public' as $$
  with me as (select my_household() hid, coalesce((select share_prices from households where id = my_household()), false) sh),
  own as (
    select lp.* from latest_prices lp, me
    where lp.household_id = me.hid and lp.product_name ilike '%' || lower(trim(q)) || '%'
  ),
  pool as (
    select p.name, po.*
    from price_observations po join products p on p.id = po.product_id
    join households h on h.id = po.household_id and h.share_prices
    where po.source in ('receipt','flyer') and (po.valid_to is null or po.valid_to >= current_date)
      and po.observed_at > now() - interval '60 days' and p.name ilike '%' || lower(trim(q)) || '%'
  ),
  med as (select name, unit, percentile_cont(0.5) within group (order by price) m, count(*) n from pool group by name, unit),
  shared as (
    select distinct on (pool.name, pool.chain)
      me.hid as household_id,
      (select o.id from products o where o.household_id = me.hid and o.name = pool.name limit 1) as product_id,
      pool.name as product_name, (select category from products where id = pool.product_id) as category,
      pool.chain, pool.price, pool.unit, pool.observed_at, 'shared'::text as source, pool.valid_to,
      null::text as matched_title, null::text as branch, pool.unit_price, pool.unit_label, pool.pack_size
    from pool cross join me join med on med.name = pool.name and med.unit = pool.unit
    where me.sh and pool.household_id <> me.hid
      and (med.n < 3 or pool.price between med.m * 0.4 and med.m * 2.5)
    order by pool.name, pool.chain, pool.observed_at desc
  ),
  allr as (select * from own union all select * from shared)
  select distinct on (product_name, chain) * from allr
  order by product_name, chain, observed_at desc;
$$;

-- 6) KVKK: verilerimi indir
create or replace function public.export_my_data() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'hesap', (select jsonb_build_object('email', email, 'kayit', created_at) from auth.users where id = auth.uid()),
    'paket', (select to_jsonb(p) - 'user_id' from profiles p where user_id = auth.uid()),
    'harcamalar', (select coalesce(jsonb_agg(to_jsonb(r) - 'raw' || jsonb_build_object('urunler',
        (select coalesce(jsonb_agg(to_jsonb(i) - 'household_id' - 'receipt_id'), '[]') from receipt_items i where i.receipt_id = r.id))), '[]')
      from receipts r where r.household_id = my_household()),
    'afisler', (select coalesce(jsonb_agg(to_jsonb(f) - 'raw'), '[]') from flyers f where f.household_id = my_household())
  )
$$;

-- 7) Fotoğraf saklama: 30 günden eski fiş/afiş fotoğrafları cleanup-images fonksiyonu ile silinir (pg_cron ile günlük)
create or replace function public.images_to_cleanup(p_days int default 30) returns table(path text)
language sql stable security definer set search_path = public as $$
  select image_path from receipts where image_path is not null and created_at < now() - make_interval(days => p_days)
  union all
  select image_path from flyers where image_path is not null and created_at < now() - make_interval(days => p_days)
$$;
create or replace function public.mark_images_deleted(p_paths text[]) returns void
language sql security definer set search_path = public as $$
  update receipts set image_path = null where image_path = any(p_paths);
  update flyers set image_path = null where image_path = any(p_paths);
$$;

-- Yetkiler
revoke all on function public.consume_scan(int), public.my_usage(), public.is_premium(), public.save_push_subscription(text,text,text,jsonb),
  public.my_notify_prefs(), public.set_notify_pref(text,boolean), public.export_my_data(), public.join_household(text),
  public.compare_prices(text), public.new_invite_code() from public, anon;
grant execute on function public.consume_scan(int), public.my_usage(), public.is_premium(), public.save_push_subscription(text,text,text,jsonb),
  public.my_notify_prefs(), public.set_notify_pref(text,boolean), public.export_my_data(), public.join_household(text),
  public.compare_prices(text) to authenticated;
revoke all on function public.images_to_cleanup(int), public.mark_images_deleted(text[]), public.enqueue_price_drop(),
  public.handle_new_profile() from public, anon, authenticated;

-- 8) Zamanlanmış işler (pg_cron + pg_net). <PROJE> ve <SERVICE_ROLE_KEY> Vault'tan okunur — README'ye bak.
-- select cron.schedule('push-gonder', '*/10 * * * *', $$ select net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name='project_url') || '/functions/v1/send-push',
--   headers := jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='service_role_key'),'Content-Type','application/json'), body := '{"process":true}') $$);
-- select cron.schedule('foto-temizle', '30 3 * * *', $$ select net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name='project_url') || '/functions/v1/cleanup-images',
--   headers := jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='service_role_key'),'Content-Type','application/json'), body := '{}') $$);
-- select cron.schedule('aylik-ozet', '0 7 1 * *', $$ insert into notification_queue(user_id, kind, title, body, url, dedupe_key)
--   select user_id, 'monthly', 'Aylık özetin hazır 📄', 'Geçen ay nereye ne harcadığını ve nasıl tasarruf edeceğini gör.', '/?ozet=1', 'monthly:'||to_char(now(),'YYYY-MM')
--   from notify_prefs where monthly on conflict do nothing $$);
-- select cron.schedule('haftalik-hatirlatma', '0 15 * * 0', $$ insert into notification_queue(user_id, kind, title, body, url, dedupe_key)
--   select user_id, 'weekly', 'Bu haftanın fişleri 🧾', 'Fişlerini yükle, fiyatlar güncel kalsın.', '/', 'weekly:'||to_char(now(),'IYYY-IW')
--   from notify_prefs where weekly on conflict do nothing $$);
