CREATE OR REPLACE FUNCTION public.set_reservation_computed_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_price numeric(10,2);
begin
  if new.duration_days < 1 or new.duration_days > 24 then
    raise exception 'La duración debe estar entre 1 y 24 días';
  end if;

  if tg_op='UPDATE' and new.vehicle_type_id=old.vehicle_type_id and new.entry_at=old.entry_at and new.duration_days=old.duration_days then
    new.plate := upper(trim(new.plate));
    return new;
  end if;

  -- Moving the start can retain a previously booked end and unused paid days.
  if tg_op='UPDATE' and new.entry_at is distinct from old.entry_at
    and new.exit_at=old.exit_at and new.exit_at>new.entry_at
    and new.duration_days=greatest(old.duration_days,ceil(extract(epoch from (new.exit_at-new.entry_at))/86400)::integer) then
    null;
  -- Preserve an explicitly chosen end instead of rounding its clock time to full days.
  elsif (tg_op='INSERT' and new.exit_at is not null) or (tg_op='UPDATE' and (new.exit_at is distinct from old.exit_at or (new.entry_at=old.entry_at and new.duration_days=old.duration_days))) then
    if new.exit_at<=new.entry_at or ceil(extract(epoch from (new.exit_at-new.entry_at))/86400.0)::integer<>new.duration_days then
      raise exception 'La fecha de salida no coincide con los días de estancia';
    end if;
  else
    new.exit_at := new.entry_at + (new.duration_days::double precision * interval '24 hours');
  end if;
  new.plate := case when new.plate is null then null else upper(trim(new.plate)) end;

  if tg_op='UPDATE' and private.allow_staff_web_xl_assignment(old,new) then
    v_price:=private.stay_web_price('XL',new.duration_days);
  else
  v_price := private.stay_price(new.vehicle_type_id,new.duration_days,new.entry_at);
  end if;

  if v_price is null then
    raise exception 'No existe tarifa para este tipo de vehículo y duración';
  end if;

  new.tariff_amount_eur := v_price;

  if new.payment_method = 'hotel_voucher' and not new.manual_price_override then
    new.amount_eur := 0;
  elsif not new.manual_price_override then
    new.amount_eur := v_price;
  end if;

  if new.status = 'pending_payment' and new.expires_at is null then
    new.expires_at := now() + interval '20 minutes';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.parking_edit_pending_stay(p_reservation_id uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.reservations;changed public.reservations;tid uuid:=(p_data->>'vehicle_type_id')::uuid;
 v_plate text:=upper(btrim(coalesce(p_data->>'plate','')));v_model text:=upper(btrim(coalesce(p_data->>'model','')));price numeric;different_type boolean;new_entry timestamptz;new_days integer;period_changed boolean; keep_exit boolean:=coalesce((p_data->>'keep_exit_at')::boolean,false);
begin
 perform public.rotation_operator_context();
 select * into r from public.reservations where id=p_reservation_id for update;
 if not found or r.status not in('confirmed','pending_payment') or r.payment_status='paid' or r.finished_at is not null or exists(select 1 from public.parking_sessions where reservation_id=r.id) then raise exception 'La reserva ya no está pendiente. Actualiza el listado para editarla';end if;
 if r.updated_at is distinct from (p_data->>'expected_updated_at')::timestamptz then raise exception 'La reserva ha cambiado. Abre de nuevo la ficha antes de guardar';end if;
 if length(v_plate)<3 or length(v_plate)>30 or length(v_model)<1 or length(v_model)>200 then raise exception 'Completa matrícula y marca/modelo';end if;
 new_entry:=coalesce((p_data->>'entry_at')::timestamptz,r.entry_at);new_days:=coalesce((p_data->>'duration_days')::integer,r.duration_days);
 if new_entry is null or new_days not between 1 and 24 then raise exception 'Indica fecha de entrada y entre 1 y 24 días';end if;
 if keep_exit then
  if new_entry>=r.exit_at then raise exception 'La entrada debe ser anterior a la salida prevista';end if;
  new_days:=greatest(r.duration_days,ceil(extract(epoch from (r.exit_at-new_entry))/86400)::integer);
  if new_days>24 then raise exception 'La duración debe estar entre 1 y 24 días';end if;
 end if;
 period_changed:=new_days is distinct from r.duration_days or (not keep_exit and new_entry is distinct from r.entry_at);
 price:=case when r.source='web' then greatest(0,private.stay_contract_amount(r,new_days)) else private.stay_price(tid,new_days,new_entry) end;if price is null then raise exception 'No existe una tarifa para esta categoría y duración';end if;
 different_type:=tid is distinct from r.vehicle_type_id;
 update public.reservations set entry_at=new_entry,exit_at=case when keep_exit or not period_changed then r.exit_at else new_entry+new_days*interval '24 hours' end,duration_days=new_days,vehicle_type_id=tid,plate=v_plate,vehicle_make_model=v_model,
 customer_name=nullif(btrim(p_data->>'name'),''),customer_phone=nullif(btrim(p_data->>'phone'),''),customer_email=nullif(btrim(p_data->>'email'),''),notes=nullif(btrim(p_data->>'notes'),''),
 amount_eur=case when different_type or period_changed then price else r.amount_eur end,manual_price_override=case when different_type or period_changed then r.source='web' else r.manual_price_override or keep_exit end,
 assigned_spot_id=case when r.assigned_spot_id is not null and not private.spot_accepts_vehicle(r.assigned_spot_id,tid) then null else r.assigned_spot_id end,
 updated_at=clock_timestamp() where id=r.id returning * into changed;
 return to_jsonb(changed);
end $function$;

CREATE OR REPLACE FUNCTION public.parking_save_stay_changes(p_request_id uuid, p_reservation_id uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare ctx jsonb;r public.reservations;updated public.reservations;c public.parking_stay_changes;info jsonb;invoice jsonb;receipt jsonb;days integer:=(p_data->>'days')::integer;type_id uuid:=(p_data->>'vehicle_type_id')::uuid;method text:=p_data->>'payment_method';amount numeric:=round((p_data->>'amount_eur')::numeric,2);diff numeric;added integer;entry_time timestamptz:=(p_data->>'entry_at')::timestamptz;legacy_hotel uuid;legacy_code text;legacy_position integer;legacy_codes text[]; keep_exit boolean:=coalesce((p_data->>'keep_exit_at')::boolean,false); extra_price numeric;
begin
 ctx:=public.rotation_operator_context();if p_request_id is null then raise exception 'Falta el identificador de operación';end if;
 perform pg_advisory_xact_lock(hashtextextended('stay-change:'||p_request_id,0));
 select * into c from public.parking_stay_changes where id=p_request_id;
 if found then
  if c.created_by<>auth.uid() or c.reservation_id<>p_reservation_id then raise exception 'No autorizado';end if;
  select * into updated from public.reservations where id=c.reservation_id;
 else
  select * into r from public.reservations where id=p_reservation_id for update;
  if not found or r.status not in ('confirmed','checked_in','pending_payment') or r.rotation_pending or r.finished_at is not null then raise exception 'Esta estancia no se puede modificar';end if;
  if (p_data->>'expected_updated_at')::timestamptz is distinct from r.updated_at then raise exception 'La reserva ha cambiado. Actualiza la ficha antes de guardar';end if;
  if method is null or method not in ('cash','card','hotel_voucher','hotel_voucher_old') or days is null or days<1 or days>24 or entry_time is null or amount is null or amount<0 or amount>999999 then raise exception 'Revisa duración, precio, entrada y forma de pago';end if;
  if r.source='web' and r.status='confirmed' and not exists(select 1 from public.parking_sessions where reservation_id=r.id) and days=r.duration_days and entry_time=r.entry_at and type_id=r.vehicle_type_id and amount=r.amount_eur and btrim(coalesce(p_data->>'plate',''))=btrim(coalesce(r.plate,'')) and btrim(coalesce(p_data->>'model',''))=btrim(coalesce(r.vehicle_make_model,'')) then
update public.reservations set customer_name=nullif(btrim(p_data->>'name'),''),customer_phone=nullif(btrim(p_data->>'phone'),''),customer_email=nullif(btrim(p_data->>'email'),''),notes=nullif(btrim(p_data->>'notes'),''),updated_at=clock_timestamp() where id=r.id returning * into updated;
insert into public.parking_stay_changes(id,reservation_id,created_by,payment_method,amount_eur,before_data,after_data) values(p_request_id,r.id,auth.uid(),method,0,to_jsonb(r),to_jsonb(updated)) returning * into c;
return jsonb_build_object('reservation',to_jsonb(updated),'change',to_jsonb(c),'contact_only',true);
end if;
if length(btrim(coalesce(p_data->>'plate','')))<3 or length(btrim(coalesce(p_data->>'model','')))<1 then raise exception 'Completa matrícula y marca/modelo';end if;
  if exists(select 1 from public.parking_sessions where reservation_id=r.id) and entry_time<>r.entry_at then raise exception 'No se puede cambiar la entrada inicial de una estancia iniciada';end if;
  if r.assigned_spot_id is not null and not private.spot_accepts_vehicle(r.assigned_spot_id,type_id) then raise exception 'La plaza actual no admite este tamaño. Cambia primero a una plaza compatible';end if;
  if private.stay_price(type_id,days,entry_time) is null then raise exception 'No existe tarifa para esta categoría y duración';end if;
  if keep_exit then
   if entry_time>=r.exit_at then raise exception 'La entrada debe ser anterior a la salida prevista';end if;
   if days<>greatest(r.duration_days,ceil(extract(epoch from (r.exit_at-entry_time))/86400)::integer) then
    raise exception 'Los días no coinciden con la salida prevista';
   end if;
  end if;
  added:=days-r.duration_days;
  if method='hotel_voucher' then
   if not exists(select 1 from public.vehicle_types where id=type_id and code='TURISMO') then raise exception 'Los bonos hotel solo son válidos para turismos';end if;
   if added<0 then raise exception 'Los bonos canjeados no se pueden devolver desde esta ficha';end if;
   if added>0 then
    info:=private.resolve_hotel_voucher_codes(array(select jsonb_array_elements_text(p_data->'codes')),true);
    if (info->>'available_days')::integer<added then raise exception 'Bonos insuficientes';end if;
    if (info->>'days')::integer<>added then raise exception 'Aporta un bono por cada día adicional';end if;
    if r.hotel_id is not null and r.hotel_id<>(info->>'hotel_id')::uuid then raise exception 'Utiliza bonos del mismo hotel';end if;
    perform 1 from public.parking_hotels where id=(info->>'hotel_id')::uuid for update;
    insert into public.parking_hotel_redemptions(reservation_id,hotel_id,days) values(r.id,(info->>'hotel_id')::uuid,added)
    on conflict(reservation_id) do update set days=parking_hotel_redemptions.days+excluded.days;
    update public.parking_hotel_vouchers set redeemed_reservation_id=r.id,redeemed_at=clock_timestamp(),redeemed_by=auth.uid() where code in(select jsonb_array_elements_text(info->'codes'));
   end if;
   amount:=r.amount_eur;diff:=0;
  elsif method='hotel_voucher_old' then
   if not exists(select 1 from public.vehicle_types where id=type_id and code='TURISMO') then raise exception 'Los bonos hotel solo son válidos para turismos';end if;
   if added<0 then raise exception 'Los bonos canjeados no se pueden devolver desde esta ficha';end if;
   legacy_hotel:=private.legacy_stay_hotel(p_data->>'hotel_name');
   if r.payment_method='hotel_voucher' and r.hotel_id is not null and r.hotel_id<>legacy_hotel then raise exception 'Utiliza bonos del mismo hotel';end if;
   update public.reservations set hotel_id=legacy_hotel where id=r.id;
   legacy_codes:=array(select upper(btrim(x)) from jsonb_array_elements_text(coalesce(p_data->'codes','[]'::jsonb)) x);
   if coalesce(cardinality(legacy_codes),0)<>added or (select count(distinct x) from unnest(legacy_codes)x)<>added then raise exception 'Aporta un bono antiguo distinto por cada día adicional';end if;
   select coalesce(max(day_number),0) into legacy_position from public.parking_legacy_hotel_vouchers where reservation_id=r.id;
   foreach legacy_code in array legacy_codes loop
    if length(legacy_code)<1 or length(legacy_code)>80 then raise exception 'Número de bono antiguo incorrecto';end if;
    legacy_position:=legacy_position+1;
    insert into public.parking_legacy_hotel_vouchers(reservation_id,hotel_voucher_number,day_number,recorded_by)values(r.id,legacy_code,legacy_position,auth.uid());
   end loop;
   amount:=r.amount_eur;diff:=0;
  else
   if keep_exit and added=0 and type_id=r.vehicle_type_id then
    amount:=r.amount_eur;
   elsif r.source='web' then
    amount:=greatest(r.amount_eur,private.stay_contract_amount_for_type(r,days,type_id));
   elsif keep_exit and added>0 then
    extra_price:=private.stay_price(type_id,added,entry_time);
    if extra_price is null then raise exception 'No existe tarifa para los días pendientes';end if;
    amount:=r.amount_eur+extra_price;
   end if;
   diff:=round(amount-r.amount_eur,2);
   if diff<0 then raise exception 'El precio no puede ser inferior al ya abonado. La devolución requiere una rectificación';end if;
   if diff>0 and r.payment_status<>'paid' then raise exception 'El pago inicial no consta registrado. Verifica ese pago antes de cobrar una ampliación';end if;
  end if;
  update public.reservations set vehicle_type_id=type_id,entry_at=entry_time,exit_at=case when keep_exit or (entry_time=r.entry_at and days=r.duration_days) then r.exit_at else r.exit_at+(entry_time-r.entry_at)+(days-r.duration_days)*interval '24 hours' end,duration_days=days,amount_eur=amount,manual_price_override=true,plate=upper(btrim(p_data->>'plate')),vehicle_make_model=upper(btrim(p_data->>'model')),customer_name=nullif(btrim(p_data->>'name'),''),customer_phone=nullif(btrim(p_data->>'phone'),''),customer_email=nullif(btrim(p_data->>'email'),''),notes=nullif(btrim(p_data->>'notes'),''),hotel_id=coalesce(legacy_hotel,r.hotel_id,(info->>'hotel_id')::uuid),updated_at=clock_timestamp() where id=r.id returning * into updated;
  update public.parking_sessions set vehicle_type_id=updated.vehicle_type_id,plate=updated.plate,vehicle_make_model=updated.vehicle_make_model,customer_name=updated.customer_name,customer_phone=updated.customer_phone,planned_exit_at=updated.exit_at,updated_at=clock_timestamp() where reservation_id=r.id;
  insert into public.parking_stay_changes(id,reservation_id,created_by,payment_method,amount_eur,before_data,after_data) values(p_request_id,r.id,auth.uid(),method,coalesce(diff,0),to_jsonb(r),to_jsonb(updated)) returning * into c;
  if diff>0 then
   insert into public.parking_cash_movements(source_key,category,entity_type,entity_id,reference,plate,description,amount_eur,payment_method,user_id,shift_id,employee_name,details)
   values('stay_change:'||c.id,'stay','stay_change',c.id,r.reference,updated.plate,'Ampliación / modificación de estancia',diff,method,auth.uid(),nullif(ctx->>'shift_id','')::uuid,ctx->>'employee_name',jsonb_build_object('reservation_id',r.id,'entry_at',updated.entry_at,'exit_at',updated.exit_at,'old_exit_at',r.exit_at));
  end if;
 end if;
 if c.amount_eur>0 then
  if p_data->'invoice_customer' is not null and p_data->'invoice_customer'<>'null'::jsonb then
   invoice:=public.parking_issue_full_invoice('stay_change',c.id,null,p_data->'invoice_customer'->>'name',p_data->'invoice_customer'->>'tax_id',p_data->'invoice_customer'->>'address');
  elsif coalesce((p_data->>'print_ticket')::boolean,false) or c.payment_method='card' then receipt:=public.parking_issue_simplified('stay_change',c.id);end if;
 end if;
 if c.amount_eur>0 and c.payment_method='card' and receipt is null then receipt:=public.parking_issue_simplified('stay_change',c.id);end if;
 return jsonb_build_object('reservation',to_jsonb(updated),'change',to_jsonb(c),'receipt',receipt,'invoice',invoice);
end $function$;
