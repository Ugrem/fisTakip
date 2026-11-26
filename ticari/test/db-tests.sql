\set ON_ERROR_STOP 0
insert into auth.users(id,email,email_confirmed_at) values
 ('11111111-1111-1111-1111-111111111111','a@x.com',now()),('22222222-2222-2222-2222-222222222222','b@x.com',now()),
 ('33333333-3333-3333-3333-333333333333','admin@x.com',now());
insert into public.admins values ('33333333-3333-3333-3333-333333333333');
-- kullanıcı A olarak
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'A initial', my_credits();
select 'consume x20', count(consume_credit('receipt')) from generate_series(1,20);
select 'after 20', my_credits()->>'available';
select 'consume 21st (beklenen KREDI hata)'; select consume_credit('flyer');
select 'refund last'; select refund_credit((select max(id) from credit_ledger where reason='scan'));
select 'after refund', my_credits()->>'available', my_credits()->>'monthly_used';
select 'double refund'; select refund_credit((select max(id) from credit_ledger where reason='scan' and refunded));
select 'after double', my_credits()->>'available';
select 'bad kind'; select consume_credit('xx');
select 'billing_apply as user (beklenen yetki hatası)'; select billing_apply(auth.uid(),'active','monthly',now()+interval '30 days','paddle','c','s');
select 'admin_overview as user (beklenen Yetkisiz)'; select admin_overview();
select 'credit_state other (beklenen yetki hatası)'; select _credit_state('22222222-2222-2222-2222-222222222222');
select 'ledger visible rows', count(*) from credit_ledger;   -- RLS: sadece kendi
reset role;
-- servis rolü pro yapar
set role service_role; select billing_apply('11111111-1111-1111-1111-111111111111','active','yearly',now()+interval '1 year','paddle','cus_1','sub_1'); reset role;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'A pro', my_credits();
select 'consume 80 more', count(consume_credit('dekont')) from generate_series(1,80);
select 'after 100', my_credits()->>'available';
select 'consume 101 (hata)'; select consume_credit('receipt');
reset role;
-- admin
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
select 'grant 5'; select admin_grant_credits('11111111-1111-1111-1111-111111111111',5,'hediye');
select 'overview', admin_overview() - 'signups_series' - 'scans_series';
select 'users', jsonb_pretty(admin_users('a@',10,0)->'rows'->0);
select 'set plan free'; select admin_set_plan('11111111-1111-1111-1111-111111111111','free');
select 'setting'; select admin_set_setting('free_monthly_credits','25');
select 'audit', jsonb_array_length(admin_audit_log(10));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'A after admin (free 25, used 100, bonus 5)', my_credits();
select 'consume from bonus', consume_credit('receipt') is not null; select my_credits()->>'bonus';
select 'refund bonus'; select refund_credit((select max(id) from credit_ledger where reason='scan')); select my_credits()->>'bonus';
reset role;
\set ON_ERROR_STOP 0
-- B, A'nın hanesine katılsın
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select 'invite', invite_code, length(invite_code) from households where id = (select household_id from household_members where user_id='11111111-1111-1111-1111-111111111111') ;
reset role;
select 'invite codes', invite_code from households;
-- bildirim aboneliği + tercih
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select save_push_subscription('web', null, 'https://push/ep1', '{"p256dh":"x","auth":"y"}');
select set_notify_pref('weekly', false); select my_notify_prefs();
select 'bad pref'; select set_notify_pref('x; drop table', true);
-- B'nin fişi: domates BİM 80 ₺ (geçmiş), sonra A101 vs.
insert into products(household_id,name,unit) values (my_household(),'domates','kg');
insert into receipts(household_id,chain,purchased_at,total) values (my_household(),'BİM',now()-interval '10 days',80);
insert into receipt_items(receipt_id,household_id,product_id,raw_name,quantity,unit_price,line_total)
  select r.id, r.household_id, p.id,'DOMATES',1,80,80 from receipts r, products p where p.name='domates' and r.household_id=my_household() and p.household_id=my_household();
insert into price_observations(household_id,product_id,chain,price,unit,observed_at,source,receipt_id)
  select household_id, product_id, 'BİM', 80,'kg', now()-interval '10 days','receipt', receipt_id from receipt_items where household_id=my_household();
reset role;
-- A: domates BİM 60 ₺ → %25 düşüş → B'ye bildirim
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
insert into products(household_id,name,unit) values (my_household(),'domates','kg');
insert into price_observations(household_id,product_id,chain,price,unit,observed_at,source)
  select my_household(), id,'BİM',60,'kg',now(),'receipt' from products where household_id=my_household() and name='domates';
-- aykırı: A101 domates 1 ₺
insert into price_observations(household_id,product_id,chain,price,unit,observed_at,source)
  select my_household(), id,'A101',1,'kg',now(),'receipt' from products where household_id=my_household() and name='domates';
reset role;
select 'queue', user_id, kind, title, body from notification_queue;
-- compare_prices B açısından (A101 1₺ kendi verisi değil → n<3 olduğu için gösterilir; 3+ gözlemle filtre devreye girer)
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select 'cmp', product_name, chain, price, source from compare_prices('domat');
reset role;
-- 3 gözlem daha ekleyip filtreyi test et
insert into price_observations(household_id,product_id,chain,price,unit,observed_at,source)
  select household_id, id,'ŞOK',70,'kg',now(),'receipt' from products where name='domates';
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select 'cmp2', product_name, chain, price, source from compare_prices('domat');
select 'export keys', jsonb_object_keys(export_my_data());
-- join rate limit
select 'join wrong x11'; select count(*) from generate_series(1,11) g, lateral (select 1) x;
reset role;
-- admin broadcast
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
select 'broadcast', admin_broadcast('Yeni özellik','Aylık özet geldi','all');
select 'broadcast bad'; select admin_broadcast('x','y','evil');
reset role;
-- B hesabını sil (hanesinde fişleri var) → auth.users delete
delete from auth.users where id='22222222-2222-2222-2222-222222222222';
select 'B deleted, receipts left', count(*) from receipts;
\set ON_ERROR_STOP 0
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
do $$ begin for i in 1..10 loop begin perform join_household('YANLIS'||i); exception when others then null; end; end loop; end $$;
select join_household('YANLIS99');
set role service_role;
select billing_apply('11111111-1111-1111-1111-111111111111','active','monthly',now()+interval '30 days','paddle','ctm_1','sub_1', now());
select billing_apply('11111111-1111-1111-1111-111111111111','expired',null,now(),'paddle',null,null, now()-interval '1 day');  -- eski olay: yok sayılmalı (false)
reset role;
select plan, plan_status, billing from profiles where user_id='11111111-1111-1111-1111-111111111111';
set role service_role;
select billing_apply('11111111-1111-1111-1111-111111111111','canceled','monthly',now()+interval '5 days','paddle',null,null, now()+interval '1 second');
reset role; select 'canceled still pro', is_pro('11111111-1111-1111-1111-111111111111');
set role service_role;
select billing_apply('11111111-1111-1111-1111-111111111111','expired',null,now(),'paddle',null,null, now()+interval '2 second');
reset role; select 'expired', is_pro('11111111-1111-1111-1111-111111111111'), plan from profiles where user_id='11111111-1111-1111-1111-111111111111';
-- A pro → B'nin domatesi ucuzlasın, A almış olsun
set role service_role; select billing_apply('11111111-1111-1111-1111-111111111111','active','monthly',now()+interval '30 days','paddle','c','s',now()+interval '1 hour'); reset role;
insert into receipts(household_id,chain,purchased_at,total,user_id) select household_id,'ŞOK',now()-interval '3 days',70,'11111111-1111-1111-1111-111111111111' from household_members where user_id='11111111-1111-1111-1111-111111111111';
insert into receipt_items(receipt_id,household_id,product_id,raw_name,unit_price,line_total) select r.id,r.household_id,p.id,'DOMATES',70,70 from receipts r join products p on p.household_id=r.household_id and p.name='domates' where r.chain='ŞOK';
insert into price_observations(household_id,product_id,chain,price,unit,observed_at,source) select household_id,id,'ŞOK',55,'kg',now()+interval '1 minute','receipt' from products where name='domates' limit 1;
select 'queue pro', (select email from auth.users where id=user_id), kind, body from notification_queue where kind='price_drop';
\set ON_ERROR_STOP 0
insert into auth.users(id,email,email_confirmed_at,created_at) values
 ('11111111-1111-1111-1111-111111111111','a@x.com',now(),now()-interval '10 days'),
 ('22222222-2222-2222-2222-222222222222','b@x.com',now(),now()-interval '10 days'),
 ('44444444-4444-4444-4444-444444444444','c@x.com',now(),now()-interval '10 days'),
 ('33333333-3333-3333-3333-333333333333','admin@x.com',now(),now());
insert into admins values ('33333333-3333-3333-3333-333333333333');
-- A: abone, aktif değil → hatırlatma alır. B: abone, dün okuma yaptı → almaz. C: abone değil → almaz.
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false); select save_push_subscription('web',null,'https://p/a','{}');
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false); select save_push_subscription('web',null,'https://p/b','{}'); select consume_credit('receipt');
select 'bad pref'; select set_notify_pref('evil', true);
select set_notify_pref('aktuel', true);
reset role;
select 'inactive', enqueue_engagement('inactive');
select 'inactive again (cap)', enqueue_engagement('inactive');
select 'aktuel (B opt-in, ama A 48s cap; B aktif)', enqueue_engagement('aktuel');
select 'queue', (select email from auth.users where id=user_id), kind, title from notification_queue order by id;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'user call (yetki hatası)'; select enqueue_engagement('inactive');
reset role;
-- REKLAM
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
select 'save ad', admin_ad_save('{"slot":"home_top","title":"Kırtasiye %20","body":"Okul indirimi","link_url":"https://ornek.com","cta":"İncele","audience":"free","weight":3}') is not null;
select 'save ad all', admin_ad_save('{"slot":"home_top","title":"Herkese","link_url":"https://x.com","audience":"all"}') is not null;
select 'bad link'; select admin_ad_save('{"slot":"home_top","title":"Kötü","link_url":"javascript:alert(1)"}');
select 'bad slot'; select admin_ad_save('{"slot":"popup","title":"Kötü"}');
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'free sees', count(distinct active_ad('home_top')->>'title') from generate_series(1,40);
select 'non-admin save'; select admin_ad_save('{"slot":"home_top","title":"hack"}');
select 'direct ads read', count(*) from ads;
select track_ad((select (active_ad('home_top')->>'id')::uuid), 'view'), track_ad((select (active_ad('home_top')->>'id')::uuid), 'click');
reset role;
set role service_role; select billing_apply('11111111-1111-1111-1111-111111111111','active','monthly',now()+interval '30 days','paddle','c','s',now()); reset role;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'pro sees only all', string_agg(distinct active_ad('home_top')->>'title', ',') from generate_series(1,30);
select 'empty slot', active_ad('prices');
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
select 'admin list', jsonb_array_length(admin_ads()), (select sum((x->>'views')::int + (x->>'clicks')::int) from jsonb_array_elements(admin_ads()) x);
select admin_ad_delete((select (x->>'id')::uuid from jsonb_array_elements(admin_ads()) x limit 1)); select 'after delete', jsonb_array_length(admin_ads());
reset role;
