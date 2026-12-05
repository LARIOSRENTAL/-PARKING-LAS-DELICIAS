-- Operational downgrade only: keep the original web payment and documents.
create table private.parking_web_xl_reassignments (
 id uuid primary key default gen_random_uuid(),
 reservation_id uuid not null,
 operator_id uuid not null,
 old_spot_id uuid,
 new_spot_id uuid not null,
 paid_amount_eur numeric not null,
 xl_tariff_eur numeric not null,
 created_at timestamptz not null default now()
);
revoke all on private.parking_web_xl_reassignments from public,anon,authenticated;

create function private.allow_staff_web_xl_assignment(old_r public.reservations,new_r public.reservations)
returns boolean language sql stable set search_path='' as $f$
 select coalesce(
   current_setting('parking.staff_xl_reservation',true)=new_r.id::text
   and current_setting('parking.staff_xl_spot',true)=new_r.assigned_spot_id::text
   and old_r.source='web' and new_r.source=old_r.source
   and old_r.payment_status='paid' and new_r.payment_status=old_r.payment_status
   and old_r.status in ('confirmed','checked_in') and new_r.status=old_r.status
   and old_r.finished_at is null and not old_r.rotation_pending
   and new_r.entry_at=old_r.entry_at and new_r.exit_at=old_r.exit_at
   and new_r.duration_days=old_r.duration_days and new_r.amount_eur=old_r.amount_eur
   and exists(select 1 from public.vehicle_types where id=old_r.vehicle_type_id and code='XXL')
   and exists(select 1 from public.vehicle_types where id=new_r.vehicle_type_id and code='XL')
   and exists(select 1 from public.parking_spots p join public.vehicle_types v on v.id=p.vehicle_type_id
       where p.id=new_r.assigned_spot_id and v.code='XL')
   and private.can_keep_web_stay_spot(new_r.id,new_r.assigned_spot_id,new_r.vehicle_type_id,new_r.entry_at,new_r.exit_at)
 ,false)
$f$;

-- Give the validated manual assignment precedence over automatic web inventory.
-- All other changes follow the original trigger functions unchanged.
DO $guard$
DECLARE
 v_map record; v_def text;
 v_token text := ' perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(''parking_inventory'')::bigint);';
 v_new_lock text := v_token||chr(10)||' if tg_op=''UPDATE'' and private.allow_staff_web_xl_assignment(old,new) then return new; end if;';
 v_old_price text := '  v_price := private.stay_price(new.vehicle_type_id,new.duration_days,new.entry_at);';
 v_new_price text := '  if tg_op=''UPDATE'' and private.allow_staff_web_xl_assignment(old,new) then
    v_price:=private.stay_web_price(''XL'',new.duration_days);
  else
'||v_old_price||'
  end if;';
BEGIN
 FOR v_map in select * from (values
   ('public.prevent_overbooking()','1eb3f3e5ede6d433deda55fc6ae36f74',v_token,v_new_lock),
   ('public.assign_web_reservation_spot()','61cde3be298f81d7d42d8185e0d25c8f',v_token,v_new_lock),
   ('public.set_reservation_computed_fields()','a22272989849e1a89dcff79b29f4b3bd',v_old_price,v_new_price)
 ) as x(function_name,expected_hash,needle,replacement)
 LOOP
  v_def:=pg_get_functiondef(v_map.function_name::regprocedure);
  if md5(v_def)<>v_map.expected_hash OR
    (length(v_def)-length(replace(v_def,v_map.needle,'')))/length(v_map.needle)<>1 then
    raise exception 'Unexpected reservation trigger: %',v_map.function_name;
  end if;
  execute replace(v_def,v_map.needle,v_map.replacement);
 END LOOP;
END
$guard$;

create function public.parking_web_xxl_to_xl_options(p_reservation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare r public.reservations; xl uuid; quote numeric; spots jsonb;
begin
 perform public.rotation_operator_context();
 select * into r from public.reservations where id=p_reservation_id;
 if not found or r.status not in ('confirmed','checked_in') or r.source is distinct from 'web'
    or r.payment_status is distinct from 'paid' or r.finished_at is not null or r.rotation_pending or r.exit_at<=now()
    or not exists(select 1 from public.vehicle_types where id=r.vehicle_type_id and code='XXL') then
  raise exception 'Solo para reservas web XXL pagadas y vigentes';
 end if;
 select id into xl from public.vehicle_types where code='XL';
 quote:=private.stay_web_price('XL',r.duration_days);
 if xl is null or quote is null then raise exception 'No hay tarifa XL disponible';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'code',p.code) order by p.sort_order,p.code),'[]'::jsonb) into spots
 from public.parking_spots p where p.vehicle_type_id=xl
  and private.can_keep_web_stay_spot(r.id,p.id,xl,r.entry_at,r.exit_at);
 return jsonb_build_object('spots',spots,'xl_tariff_eur',quote,'paid_eur',r.amount_eur,'expected_updated_at',r.updated_at);
end $f$;

create function public.parking_web_xxl_to_xl_without_refund(p_reservation_id uuid,p_spot_id uuid,
  p_expected_updated_at timestamptz,p_fits_confirmed boolean) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare r public.reservations; changed public.reservations; inside_session public.parking_sessions;
  xl uuid; quote numeric; spot_code_out text; n int;
begin
 perform public.rotation_operator_context();
 if p_fits_confirmed is not true then raise exception 'Confirma que el vehículo cabe en la plaza XL elegida';end if;
 select * into r from public.reservations where id=p_reservation_id for update;
 if not found or r.status not in ('confirmed','checked_in') or r.source is distinct from 'web'
    or r.payment_status is distinct from 'paid' or r.finished_at is not null or r.rotation_pending or r.exit_at<=now()
    or not exists(select 1 from public.vehicle_types where id=r.vehicle_type_id and code='XXL') then
  raise exception 'Solo para reservas web XXL pagadas y vigentes';
 end if;
 if r.updated_at is distinct from p_expected_updated_at then raise exception 'La reserva ha cambiado. Abre otra vez el formulario';end if;
 select id into xl from public.vehicle_types where code='XL';
 quote:=private.stay_web_price('XL',r.duration_days);
 if xl is null or quote is null then raise exception 'No hay tarifa XL disponible';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('parking_inventory')::bigint);
 select p.code into spot_code_out from public.parking_spots p where p.id=p_spot_id and p.vehicle_type_id=xl for update;
 if spot_code_out is null or not private.can_keep_web_stay_spot(r.id,p_spot_id,xl,r.entry_at,r.exit_at)
 then raise exception 'La plaza XL no está libre para toda la estancia';end if;
 select count(*) into n from public.parking_sessions where reservation_id=r.id and status='inside';
 if n>1 then raise exception 'Hay más de una entrada activa para esta reserva';end if;
 select * into inside_session from public.parking_sessions where reservation_id=r.id and status='inside' for update;
 perform set_config('parking.staff_xl_reservation',r.id::text,true);
 perform set_config('parking.staff_xl_spot',p_spot_id::text,true);
 update public.reservations set vehicle_type_id=xl,assigned_spot_id=p_spot_id,
   tariff_amount_eur=quote,manual_price_override=true,updated_at=clock_timestamp()
 where id=r.id returning * into changed;
 perform set_config('parking.staff_xl_reservation','',true);
 perform set_config('parking.staff_xl_spot','',true);
 if changed.assigned_spot_id is distinct from p_spot_id or changed.vehicle_type_id is distinct from xl
    or changed.tariff_amount_eur is distinct from quote or changed.amount_eur is distinct from r.amount_eur
    or changed.payment_status is distinct from r.payment_status or changed.payment_method is distinct from r.payment_method
    or changed.stripe_payment_intent_id is distinct from r.stripe_payment_intent_id
    or changed.stripe_checkout_session_id is distinct from r.stripe_checkout_session_id
    or changed.entry_at is distinct from r.entry_at or changed.exit_at is distinct from r.exit_at
 then raise exception 'No se pudo conservar el cobro y la plaza elegida; no se guardaron cambios';end if;
 if inside_session.id is not null then
  update public.parking_sessions set vehicle_type_id=xl,spot_id=p_spot_id,updated_at=clock_timestamp()
   where id=inside_session.id;
  if inside_session.spot_id is distinct from p_spot_id then
   insert into public.parking_events(session_id,event_type,old_spot_id,new_spot_id,created_by)
     values(inside_session.id,'spot_changed',inside_session.spot_id,p_spot_id,auth.uid());
  end if;
 end if;
 insert into private.parking_web_xl_reassignments(reservation_id,operator_id,old_spot_id,new_spot_id,paid_amount_eur,xl_tariff_eur)
   values(r.id,auth.uid(),r.assigned_spot_id,p_spot_id,r.amount_eur,quote);
 return jsonb_build_object('reference',r.reference,'spot_code',spot_code_out,'xl_tariff_eur',quote,'paid_eur',r.amount_eur);
end $f$;
revoke all on function public.parking_web_xxl_to_xl_options(uuid) from public,anon;
revoke all on function public.parking_web_xxl_to_xl_without_refund(uuid,uuid,timestamptz,boolean) from public,anon;
grant execute on function public.parking_web_xxl_to_xl_options(uuid),public.parking_web_xxl_to_xl_without_refund(uuid,uuid,timestamptz,boolean) to authenticated;
