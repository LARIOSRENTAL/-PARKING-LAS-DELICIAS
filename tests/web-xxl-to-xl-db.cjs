const assert=require('node:assert/strict');
const fs=require('node:fs');
const { PGlite } = require(process.env.PGLITE_PATH||'@electric-sql/pglite');
const uuid=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sql=fs.readFileSync('supabase/migrations/20261205200000_web_xxl_to_xl_without_refund.sql','utf8');
(async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;
 create schema private;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select '11111111-2222-4333-8444-555555555555'::uuid$$;
 create function public.rotation_operator_context() returns jsonb language plpgsql as $$begin
  if current_setting('fixture.role',true) not in ('employee','admin','manager') then raise exception 'not staff';end if;
  return '{}'::jsonb;
 end$$;
 create table public.vehicle_types(id uuid primary key,code text unique);
 create table public.parking_spots(id uuid primary key,code text unique,vehicle_type_id uuid,sort_order int,active boolean default true);
 create table public.reservations(id uuid primary key,reference text,vehicle_type_id uuid,entry_at timestamptz,exit_at timestamptz,
 duration_days int,plate text,status text,payment_status text,payment_method text,source text,amount_eur numeric,
 tariff_amount_eur numeric,manual_price_override boolean,updated_at timestamptz,assigned_spot_id uuid,finished_at timestamptz,rotation_pending boolean,
 expires_at timestamptz,stripe_payment_intent_id text,stripe_checkout_session_id text);
 create table public.parking_sessions(id uuid primary key,reservation_id uuid,vehicle_type_id uuid,spot_id uuid,status text,updated_at timestamptz);
 create table public.parking_events(session_id uuid,event_type text,old_spot_id uuid,new_spot_id uuid,created_by uuid);
 create table public.parking_cash_movements(reservation_id uuid,amount_eur numeric);
 create table private.fixture_block(spot uuid primary key);
 create function private.stay_price(uuid,int,timestamptz) returns numeric language sql as $$select 99::numeric$$;
 create function private.stay_web_price(text,int) returns numeric language sql as $$select case when $1='XL' then 20 else 23 end::numeric$$;
 create function private.get_available_spaces(uuid,timestamptz,timestamptz,uuid) returns integer language sql as $$select 10$$;
 create function private.parking_web_available(uuid,timestamptz,timestamptz,uuid) returns int language sql as $$select 0$$;
 create function private.parking_web_free_spots(uuid,timestamptz,timestamptz,uuid) returns setof uuid language sql as $$select null::uuid where false$$;
 create function private.can_keep_web_stay_spot(p_id uuid,p_spot uuid,p_type uuid,p_start timestamptz,p_end timestamptz) returns boolean language sql as $$
 select exists (select 1 from public.parking_spots p where p.id=p_spot and p.active and p.vehicle_type_id=p_type)
 and not exists(select 1 from private.fixture_block b where b.spot=p_spot)
 and not exists(select 1 from public.reservations r where r.id<>p_id and r.assigned_spot_id=p_spot and r.entry_at<p_end and r.exit_at>p_start)
 $$;
 `);
 await db.exec(fs.readFileSync('tests/fixtures/web-xxl-reservation-triggers.sql','utf8'));
 const compiled=(await db.query("select md5(pg_get_functiondef('public.prevent_overbooking()'::regprocedure)) overbook,md5(pg_get_functiondef('public.assign_web_reservation_spot()'::regprocedure)) assign,md5(pg_get_functiondef('public.set_reservation_computed_fields()'::regprocedure)) calc")).rows[0];
 for(const [a,b,c] of [[1,'XXL','XXL'],[2,'XL','XL']])await db.query('insert into public.vehicle_types values($1,$2)',[uuid(a),b]);
 for(const [i,t] of [[11,1],[12,2],[13,2],[14,2]])await db.query('insert into public.parking_spots values($1,$2,$3,$4,true)',[uuid(i),'P-'+i,uuid(t),i]);
 for(const [n,type,spot] of [[50,1,11],[51,1,null],[52,2,14],[53,1,null]]){
  await db.query("insert into public.reservations values($1,'TEST',$2,now()+interval '1 day',now()+interval '2 days',1,'FIXTURE','confirmed','paid','online','web',23,23,false,now(),$3,null,false,null,'fixture-intent','fixture-checkout')",[uuid(n),uuid(type),spot?uuid(spot):null]);
 }
 await db.query('insert into private.fixture_block values($1)',[uuid(13)]);
 await db.query("insert into public.parking_sessions values($1,$2,$3,$4,'inside',now())",[uuid(100),uuid(51),uuid(1),uuid(11)]);
 const checked=sql.replace('1eb3f3e5ede6d433deda55fc6ae36f74',compiled.overbook).replace('61cde3be298f81d7d42d8185e0d25c8f',compiled.assign).replace('a22272989849e1a89dcff79b29f4b3bd',compiled.calc);
 await db.exec(checked);
 await db.exec('create trigger t1 before update on public.reservations for each row execute function public.set_reservation_computed_fields();create trigger t2 before update on public.reservations for each row execute function public.prevent_overbooking();create trigger t3 before update on public.reservations for each row execute function public.assign_web_reservation_spot();');
 await db.exec("set role authenticated;set fixture.role='employee';");
 const list=async id=>(await db.query("select public.parking_web_xxl_to_xl_options($1) data",[uuid(id)])).rows[0].data;
 const move=async(id,p,t,ok=true)=>(await db.query("select public.parking_web_xxl_to_xl_without_refund($1,$2,$3,$4) data",[uuid(id),uuid(p),t,ok])).rows[0].data;
 const q=await list(50);
 assert.deepEqual(q.spots.map(x=>x.code),['P-12']);
 await assert.rejects(()=>move(50,12,q.expected_updated_at,false),/Confirma/);
 await assert.rejects(()=>move(50,12,'2026-01-01T10:00:00Z'),/ha cambiado/);
 await assert.rejects(()=>move(50,13,q.expected_updated_at),/no está libre/);
 await assert.rejects(()=>move(50,14,q.expected_updated_at),/no está libre/);
 assert.equal((await move(50,12,q.expected_updated_at)).spot_code,'P-12');
 await db.exec("reset role");
 const r=(await db.query('select * from public.reservations where id=$1',[uuid(50)])).rows[0];
 assert.equal(r.vehicle_type_id,uuid(2));assert.equal(r.assigned_spot_id,uuid(12));
 assert.equal(Number(r.tariff_amount_eur),20);assert.equal(Number(r.amount_eur),23);
 assert.equal(r.stripe_payment_intent_id,'fixture-intent');assert.equal(r.stripe_checkout_session_id,'fixture-checkout');
 assert.equal(r.payment_method,'online');assert.equal(r.payment_status,'paid');
 assert.equal((await db.query('select count(*)::int n from public.parking_cash_movements')).rows[0].n,0);
 assert.equal((await db.query('select count(*)::int n from private.parking_web_xl_reassignments')).rows[0].n,1);
 await db.query('insert into public.parking_spots values($1,$2,$3,$4,true)',[uuid(15),'P-15',uuid(2),15]);
 await db.exec("set role authenticated;set fixture.role='employee';");
 const q2=await list(51);await move(51,15,q2.expected_updated_at);
 await db.exec('reset role');
 const active=(await db.query('select spot_id,vehicle_type_id from public.parking_sessions')).rows[0];
 assert.equal(active.spot_id,uuid(15));assert.equal(active.vehicle_type_id,uuid(2));
 assert.equal((await db.query('select count(*)::int n from public.parking_events')).rows[0].n,1);
 await db.exec("set role anon");
 await assert.rejects(()=>list(53),e=>e.code==='42501');
 console.log('PASS production triggers, office employee, XL quoted separately, original amount/Stripe untouched, no cash/refund, exact chosen spot, occupancy/fits/stale guards');
 }finally{await db.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
