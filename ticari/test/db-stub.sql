-- Supabase benzeri yerel test ortamı (stub)
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$; do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$; do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create schema storage; create schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, created_at timestamptz default now(),
  email_confirmed_at timestamptz, last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to public;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table public.households (id uuid primary key default gen_random_uuid(), name text not null default 'Evim',
  invite_code text not null unique default upper(substr(md5(random()::text),1,6)), created_at timestamptz not null default now(), share_prices boolean not null default true);
create table public.household_members (household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade, role text not null default 'member', joined_at timestamptz not null default now(), primary key (household_id,user_id));
create unique index on public.household_members(user_id);
create function public.my_household() returns uuid language sql stable security definer set search_path=public as $$ select household_id from public.household_members where user_id = auth.uid() limit 1 $$;
create function public.is_member(hh uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.household_members where household_id = hh and user_id = auth.uid()) $$;
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare hh uuid; begin insert into households(name) values ('Evim') returning id into hh; insert into household_members values (hh,new.id,'owner'); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
create table public.products (id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households(id) on delete cascade,
  name text not null, category text not null default 'Diğer', unit text not null default 'adet', created_at timestamptz not null default now(), unique(household_id,name));
create table public.receipts (id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete set null, chain text not null, branch text, purchased_at timestamptz not null,
  total numeric not null default 0, image_path text, raw jsonb, created_at timestamptz not null default now(), source text not null default 'fis', payment_method text, category text, note text);
create table public.receipt_items (id uuid primary key default gen_random_uuid(), receipt_id uuid not null references public.receipts(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade, product_id uuid references public.products(id) on delete set null,
  raw_name text not null, quantity numeric not null default 1, unit text not null default 'adet', unit_price numeric not null, line_total numeric not null, category text not null default 'Diğer');
create table public.flyers (id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete set null, chain text not null, valid_from date not null default current_date, valid_to date, image_path text, raw jsonb, created_at timestamptz not null default now());
create table public.price_observations (id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade, chain text not null, price numeric not null, unit text not null default 'adet',
  observed_at timestamptz not null, valid_to date, source text not null check (source in ('receipt','flyer','online')), receipt_id uuid references public.receipts(id) on delete cascade,
  flyer_id uuid references public.flyers(id) on delete cascade, matched_title text, branch text, unit_price numeric, unit_label text, pack_size text);
create view public.latest_prices with (security_invoker=true) as select distinct on (po.household_id, po.product_id, po.chain)
  po.household_id, po.product_id, p.name as product_name, p.category, po.chain, po.price, po.unit, po.observed_at, po.source, po.valid_to,
  po.matched_title, po.branch, po.unit_price, po.unit_label, po.pack_size
  from public.price_observations po join public.products p on p.id = po.product_id where po.valid_to is null or po.valid_to >= current_date
  order by po.household_id, po.product_id, po.chain, po.observed_at desc;
-- istemci fonksiyonlarının basit karşılıkları (grant listesinde geçenler)
create function public.join_household(code text) returns uuid language sql as $$ select null::uuid $$;
create function public.save_receipt(p jsonb) returns uuid language sql as $$ select null::uuid $$;
create function public.save_flyer(p jsonb) returns uuid language sql as $$ select null::uuid $$;
create function public.monthly_stats(p_month date) returns jsonb language sql as $$ select '{}'::jsonb $$;
create function public.my_info() returns jsonb language sql as $$ select '{}'::jsonb $$;
create function public._upsert_product(hh uuid, p_name text, p_cat text, p_unit text, p_raw text) returns uuid language sql as $$ select null::uuid $$;
create function public.set_share_prices(p_on boolean) returns boolean language sql as $$ select p_on $$;
create function public.my_share_prices() returns boolean language sql as $$ select true $$;
create function public.compare_prices(q text) returns setof public.latest_prices language sql as $$ select * from public.latest_prices limit 0 $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
