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
  if hh is null then return null; end if;   -- hata yerine null: deneme kaydı geri alınmasın
  if (select count(*) from household_members where household_id = hh) >= 8 then raise exception 'Bu hane dolu (en fazla 8 kişi)'; end if;
  select household_id into old_hh from household_members where user_id = auth.uid();
  if old_hh = hh then return hh; end if;
  delete from household_members where user_id = auth.uid();
  insert into household_members(household_id, user_id) values (hh, auth.uid());
  delete from households h where h.id = old_hh and not exists(select 1 from household_members m where m.household_id = old_hh);
  return hh;
end $$;

-- 3) PAKETLER VE KREDİ SİSTEMİ
--    Her fiş / afiş / dekont okuması = 1 kredi. Elle giriş ücretsiz.
--    Ücretsiz: ayda 20 kredi · Pro (aylık 15 $ veya yıllık 11 $/ay): ayda 100 kredi.
--    Aylık krediler ay sonunda sıfırlanır (devretmez); admin/hediye kredileri (bonus) süresizdir ve aylıktan sonra harcanır.
--    Okuma başarısız olursa kredi otomatik iade edilir.

-- fiş/afiş sahibi silinince satır kalsın (hanede başka üye olabilir)
alter table public.receipts alter column user_id drop not null;
alter table public.flyers alter column user_id drop not null;

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists app_settings_read on public.app_settings;
create policy app_settings_read on public.app_settings for select using (true);   -- fiyatlar/limitler herkese açık bilgi
insert into public.app_settings(key, value) values
  ('free_monthly_credits', '20'),
  ('pro_monthly_credits', '100'),
  ('price_monthly_usd', '15'),
  ('price_yearly_usd_per_month', '11'),
  ('credit_cost', '{"receipt":1,"flyer":1,"dekont":1}')
on conflict (key) do nothing;

create or replace function public.setting_int(k text, dflt int) returns int language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::int from app_settings where key = k), dflt)
$$;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free','pro')),
  billing text check (billing in ('monthly','yearly')),
  plan_status text not null default 'active' check (plan_status in ('active','trialing','past_due','canceled','expired')),
  current_period_end timestamptz,               -- pro bitişi/yenileme tarihi
  bonus_credits int not null default 0 check (bonus_credits >= 0),
  provider text, provider_customer_id text, provider_subscription_id text,
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
-- eski sürümden gelen tabloya yeni sütunlar (idempotent)
alter table public.profiles add column if not exists billing text;
alter table public.profiles add column if not exists plan_status text not null default 'active';
alter table public.profiles add column if not exists current_period_end timestamptz;
alter table public.profiles add column if not exists bonus_credits int not null default 0;
alter table public.profiles add column if not exists provider text;
alter table public.profiles add column if not exists provider_customer_id text;
alter table public.profiles add column if not exists provider_subscription_id text;
alter table public.profiles enable row level security;
drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select using (user_id = auth.uid());

create table if not exists public.credit_ledger (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  delta int not null,                            -- -1 harcama, +1 iade, +N admin/hediye
  bucket text not null check (bucket in ('monthly','bonus')),
  reason text not null check (reason in ('scan','refund','admin','gift','topup')),
  kind text,                                     -- receipt | flyer | dekont
  period date not null default date_trunc('month', now() at time zone 'Europe/Istanbul')::date,
  refunded boolean not null default false,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user_period on public.credit_ledger(user_id, period);
alter table public.credit_ledger enable row level security;
drop policy if exists ledger_self on public.credit_ledger;
create policy ledger_self on public.credit_ledger for select using (user_id = auth.uid());

create or replace function public.handle_new_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin insert into profiles(user_id) values (new.id) on conflict do nothing; return new; end $$;
drop trigger if exists on_auth_user_profile on auth.users;
create trigger on_auth_user_profile after insert on auth.users for each row execute function public.handle_new_profile();
insert into public.profiles(user_id) select id from auth.users on conflict do nothing;

-- Pro mu? (iptal edilse bile dönem sonuna kadar Pro; ödeme gecikmesinde 3 gün tolerans)
create or replace function public.is_pro(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select plan = 'pro' and (current_period_end is null
            or current_period_end + case when plan_status = 'past_due' then interval '3 days' else interval '0' end > now())
          from profiles where user_id = uid), false)
$$;

create or replace function public._credit_state(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with p as (select * from profiles where user_id = uid),
  per as (select date_trunc('month', now() at time zone 'Europe/Istanbul')::date m),
  used as (select coalesce(-sum(delta), 0)::int u from credit_ledger, per
           where user_id = uid and bucket = 'monthly' and period = per.m)
  select jsonb_build_object(
    'plan', case when is_pro(uid) then 'pro' else 'free' end,
    'billing', (select billing from p),
    'status', (select plan_status from p),
    'period_end', (select current_period_end from p),
    'monthly_allowance', case when is_pro(uid) then setting_int('pro_monthly_credits', 100) else setting_int('free_monthly_credits', 20) end,
    'monthly_used', (select u from used),
    'bonus', coalesce((select bonus_credits from p), 0),
    'resets_at', ((select m from per) + interval '1 month')::date)
  || jsonb_build_object('available',
       greatest(0, (case when is_pro(uid) then setting_int('pro_monthly_credits', 100) else setting_int('free_monthly_credits', 20) end) - (select u from used))
       + coalesce((select bonus_credits from p), 0))
$$;

create or replace function public.my_credits() returns jsonb language sql stable security definer set search_path = public as $$
  select _credit_state(auth.uid())
$$;

-- Okumadan ÖNCE çağrılır; düşülen kaydın id'sini döner (başarısızlıkta refund_credit ile iade)
create or replace function public.consume_credit(p_kind text) returns bigint
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m date := date_trunc('month', now() at time zone 'Europe/Istanbul')::date;
        allowance int; used int; cost int; lid bigint;
begin
  if uid is null then raise exception 'Giriş gerekli'; end if;
  if p_kind not in ('receipt','flyer','dekont') then raise exception 'Geçersiz tür'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));          -- aynı anda iki yüklemede çift harcamayı önler
  insert into profiles(user_id) values (uid) on conflict do nothing;
  cost := coalesce((select (value ->> p_kind)::int from app_settings where key = 'credit_cost'), 1);
  allowance := case when is_pro(uid) then setting_int('pro_monthly_credits', 100) else setting_int('free_monthly_credits', 20) end;
  select coalesce(-sum(delta), 0) into used from credit_ledger where user_id = uid and bucket = 'monthly' and period = m;
  if used + cost <= allowance then
    insert into credit_ledger(user_id, delta, bucket, reason, kind, period) values (uid, -cost, 'monthly', 'scan', p_kind, m) returning id into lid;
  elsif (select bonus_credits from profiles where user_id = uid) >= cost then
    update profiles set bonus_credits = bonus_credits - cost where user_id = uid;
    insert into credit_ledger(user_id, delta, bucket, reason, kind, period) values (uid, -cost, 'bonus', 'scan', p_kind, m) returning id into lid;
  else
    raise exception 'KREDI: Bu ayki kredin bitti (%/% kullanıldı). Pro ile ayda % kredi alabilirsin.', used, allowance, setting_int('pro_monthly_credits', 100);
  end if;
  return lid;
end $$;

-- Okuma başarısız olursa iade (sadece kendi, sadece 1 kez, sadece son 1 saat)
create or replace function public.refund_credit(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r credit_ledger;
begin
  select * into r from credit_ledger where id = p_id and user_id = auth.uid() and reason = 'scan' and not refunded
    and created_at > now() - interval '1 hour' for update;
  if not found then return; end if;
  update credit_ledger set refunded = true where id = p_id;
  if r.bucket = 'bonus' then update profiles set bonus_credits = bonus_credits - r.delta where user_id = r.user_id; end if;
  insert into credit_ledger(user_id, delta, bucket, reason, kind, period, note)
    values (r.user_id, -r.delta, r.bucket, 'refund', r.kind, r.period, 'okuma başarısız #' || p_id);
end $$;

-- Ödeme sağlayıcısı webhook'u (sadece service role) aboneliği buradan işler.
-- Sıra dışı gelen eski olaylar (p_event_at daha eski) yok sayılır.
alter table public.profiles add column if not exists billing_updated_at timestamptz;
drop function if exists public.billing_apply(uuid,text,text,timestamptz,text,text,text,timestamptz);
create or replace function public.billing_apply(p_user uuid, p_status text, p_billing text, p_period_end timestamptz,
  p_provider text, p_customer text, p_subscription text, p_event_at timestamptz default now()) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('active','trialing','past_due','canceled','expired') then raise exception 'geçersiz durum %', p_status; end if;
  if not exists(select 1 from auth.users where id = p_user) then raise exception 'kullanıcı yok'; end if;
  insert into profiles(user_id) values (p_user) on conflict do nothing;
  update profiles set
    plan = case when p_status = 'expired' then 'free' else 'pro' end,
    plan_status = p_status, billing = case when p_status = 'expired' then null else coalesce(p_billing, billing) end,
    current_period_end = p_period_end, provider = p_provider,
    provider_customer_id = coalesce(p_customer, provider_customer_id),
    provider_subscription_id = coalesce(p_subscription, provider_subscription_id),
    billing_updated_at = p_event_at
  where user_id = p_user and (billing_updated_at is null or billing_updated_at <= p_event_at);
  return found;
end $$;

-- ===== ADMIN =====
create table if not exists public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admins enable row level security;
create table if not exists public.admin_audit (
  id bigserial primary key, admin_id uuid, action text not null, target uuid, detail jsonb, created_at timestamptz not null default now());
alter table public.admin_audit enable row level security;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from admins where user_id = auth.uid())
$$;
create or replace function public._admin_guard() returns void language plpgsql stable security definer set search_path = public as $$
begin if not is_admin() then raise exception 'Yetkisiz'; end if; end $$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m date := date_trunc('month', now() at time zone 'Europe/Istanbul')::date; res jsonb;
begin
  perform _admin_guard();
  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'confirmed', (select count(*) from auth.users where email_confirmed_at is not null),
    'new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'new_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'active_30d', (select count(distinct user_id) from credit_ledger where created_at > now() - interval '30 days'),
    'pro_monthly', (select count(*) from profiles where is_pro(user_id) and billing = 'monthly'),
    'pro_yearly', (select count(*) from profiles where is_pro(user_id) and billing = 'yearly'),
    'pro_other', (select count(*) from profiles where is_pro(user_id) and billing is null),
    'mrr_usd', (select coalesce(sum(case billing when 'monthly' then setting_int('price_monthly_usd', 15)
                                              when 'yearly' then setting_int('price_yearly_usd_per_month', 11) else 0 end), 0)
                from profiles where is_pro(user_id) and plan_status <> 'canceled'),
    'scans_today', (select count(*) from credit_ledger where reason = 'scan' and not refunded and created_at >= date_trunc('day', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul'),
    'scans_month', (select count(*) from credit_ledger where reason = 'scan' and not refunded and period = m),
    'refunds_month', (select count(*) from credit_ledger where reason = 'refund' and period = m),
    'households', (select count(*) from households),
    'receipts', (select count(*) from receipts),
    'push_subs', (select count(*) from push_subscriptions),
    'signups_series', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d), '[]') from (
        select gs::date d, (select count(*) from auth.users u where (u.created_at at time zone 'Europe/Istanbul')::date = gs::date) n
        from generate_series(current_date - 13, current_date, interval '1 day') gs) s),
    'scans_series', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d), '[]') from (
        select gs::date d, (select count(*) from credit_ledger c where c.reason = 'scan' and not c.refunded
                            and (c.created_at at time zone 'Europe/Istanbul')::date = gs::date) n
        from generate_series(current_date - 13, current_date, interval '1 day') gs) s)
  ) into res;
  return res;
end $$;

create or replace function public.admin_users(p_search text default '', p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m date := date_trunc('month', now() at time zone 'Europe/Istanbul')::date; res jsonb;
begin
  perform _admin_guard();
  select jsonb_build_object('total', (select count(*) from auth.users u where u.email ilike '%' || coalesce(p_search,'') || '%'),
    'rows', coalesce(jsonb_agg(x order by x.created_at desc), '[]')) into res from (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null as confirmed,
           case when is_pro(u.id) then 'pro' else 'free' end as plan, p.billing, p.plan_status, p.current_period_end, p.bonus_credits,
           (select coalesce(-sum(delta),0) from credit_ledger c where c.user_id = u.id and c.bucket = 'monthly' and c.period = m) as used_month,
           (select count(*) from receipts r where r.user_id = u.id) as receipts,
           exists(select 1 from admins a where a.user_id = u.id) as is_admin
    from auth.users u left join profiles p on p.user_id = u.id
    where u.email ilike '%' || coalesce(p_search,'') || '%'
    order by u.created_at desc limit least(greatest(p_limit,1),200) offset greatest(p_offset,0)) x;
  return res;
end $$;

create or replace function public.admin_set_plan(p_user uuid, p_plan text, p_billing text default null, p_until timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin_guard();
  if p_plan not in ('free','pro') then raise exception 'Geçersiz paket'; end if;
  insert into profiles(user_id) values (p_user) on conflict do nothing;
  update profiles set plan = p_plan, billing = case when p_plan = 'pro' then p_billing end,
    plan_status = 'active', current_period_end = case when p_plan = 'pro' then p_until end, provider = coalesce(provider, 'admin')
  where user_id = p_user;
  insert into admin_audit(admin_id, action, target, detail) values (auth.uid(), 'set_plan', p_user,
    jsonb_build_object('plan', p_plan, 'billing', p_billing, 'until', p_until));
end $$;

create or replace function public.admin_grant_credits(p_user uuid, p_amount int, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin_guard();
  if p_amount = 0 or abs(p_amount) > 10000 then raise exception 'Geçersiz miktar'; end if;
  insert into profiles(user_id) values (p_user) on conflict do nothing;
  update profiles set bonus_credits = greatest(0, bonus_credits + p_amount) where user_id = p_user;
  insert into credit_ledger(user_id, delta, bucket, reason, note) values (p_user, p_amount, 'bonus', 'admin', p_note);
  insert into admin_audit(admin_id, action, target, detail) values (auth.uid(), 'grant_credits', p_user, jsonb_build_object('amount', p_amount, 'note', p_note));
end $$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin_guard();
  if p_key not in ('free_monthly_credits','pro_monthly_credits','price_monthly_usd','price_yearly_usd_per_month','credit_cost') then raise exception 'Bilinmeyen ayar'; end if;
  insert into app_settings(key, value, updated_at) values (p_key, p_value, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  insert into admin_audit(admin_id, action, detail) values (auth.uid(), 'set_setting', jsonb_build_object('key', p_key, 'value', p_value));
end $$;

create or replace function public.admin_audit_log(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _admin_guard();
  return (select coalesce(jsonb_agg(x order by x.id desc), '[]') from (
    select a.id, a.action, a.detail, a.created_at, (select email from auth.users where id = a.admin_id) admin,
           (select email from auth.users where id = a.target) target
    from admin_audit a order by a.id desc limit least(p_limit, 500)) x);
end $$;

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
drop policy if exists push_self on public.push_subscriptions;
create policy push_self on public.push_subscriptions for select using (user_id = auth.uid());

create table if not exists public.notify_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  price_drop boolean not null default true,
  monthly boolean not null default true,
  weekly boolean not null default true
);
alter table public.notify_prefs enable row level security;
drop policy if exists notify_self on public.notify_prefs;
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
         format('%s fiyatı düştü · %s', initcap(pname), new.chain),
         format('%s → %s ₺ (%%%s düşüş)', prev, new.price, round((1 - new.price / prev) * 100)),
         '/?ara=' || pname, format('drop:%s:%s:%s', pname, new.chain, current_date)
  from receipt_items ri
  join products p on p.id = ri.product_id and p.name = pname
  join receipts r on r.id = ri.receipt_id and r.purchased_at > now() - interval '60 days'
  join household_members m on m.household_id = ri.household_id
  join households h on h.id = m.household_id and (h.share_prices or h.id = new.household_id)
  join notify_prefs np on np.user_id = m.user_id and np.price_drop
  where is_pro(m.user_id)                                              -- fiyat düşüş bildirimi Pro özelliği
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists price_drop_notify on public.price_observations;
create trigger price_drop_notify after insert on public.price_observations for each row execute function public.enqueue_price_drop();


create or replace function public.admin_broadcast(p_title text, p_body text, p_target text default 'all', p_url text default '/') returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _admin_guard();
  if p_target not in ('all','free','pro') then raise exception 'Geçersiz hedef'; end if;
  if length(coalesce(p_title,'')) < 2 or length(p_title) > 80 or length(coalesce(p_body,'')) > 240 then raise exception 'Başlık 2-80, metin en fazla 240 karakter'; end if;
  insert into notification_queue(user_id, kind, title, body, url, dedupe_key)
  select distinct s.user_id, 'broadcast', p_title, coalesce(p_body,''), coalesce(p_url,'/'), 'bc:' || md5(p_title || p_body || now()::text)
  from push_subscriptions s
  where p_target = 'all' or (p_target = 'pro' and is_pro(s.user_id)) or (p_target = 'free' and not is_pro(s.user_id))
  on conflict do nothing;
  get diagnostics n = row_count;
  insert into admin_audit(admin_id, action, detail) values (auth.uid(), 'broadcast', jsonb_build_object('title', p_title, 'target', p_target, 'count', n));
  return n;
end $$;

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

-- Yetkiler: önce tüm public fonksiyonları kapat, sonra sadece istemcinin çağıracaklarını aç
revoke all on all functions in schema public from public, anon;
grant execute on function public.my_household(), public.is_member(uuid), public.join_household(text), public.save_receipt(jsonb),
  public.save_flyer(jsonb), public.monthly_stats(date), public.compare_prices(text), public.my_info(), public._upsert_product(uuid,text,text,text,text),
  public.my_credits(), public.consume_credit(text), public.refund_credit(bigint),
  public.save_push_subscription(text,text,text,jsonb), public.my_notify_prefs(), public.set_notify_pref(text,boolean), public.export_my_data(),
  public.set_share_prices(boolean), public.my_share_prices(),
  public.is_admin(), public.admin_overview(), public.admin_users(text,int,int), public.admin_set_plan(uuid,text,text,timestamptz),
  public.admin_grant_credits(uuid,int,text), public.admin_set_setting(text,jsonb), public.admin_audit_log(int), public.admin_broadcast(text,text,text,text)
  to authenticated;
-- sadece servis rolü (webhook / cron)
revoke all on function public.billing_apply(uuid,text,text,timestamptz,text,text,text,timestamptz), public.images_to_cleanup(int),
  public.mark_images_deleted(text[]), public._credit_state(uuid), public.is_pro(uuid), public.enqueue_price_drop(),
  public.handle_new_profile(), public.new_invite_code() from authenticated;
grant execute on function public.billing_apply(uuid,text,text,timestamptz,text,text,text,timestamptz), public.images_to_cleanup(int),
  public.mark_images_deleted(text[]) to service_role;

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
