create function public.set_reservation_computed_fields() returns trigger language plpgsql set search_path=public,private,pg_temp as $fixture$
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

  -- Preserve an explicitly chosen end instead of rounding its clock time to full days.
  if (tg_op='INSERT' and new.exit_at is not null) or (tg_op='UPDATE' and (new.exit_at is distinct from old.exit_at or (new.entry_at=old.entry_at and new.duration_days=old.duration_days))) then
    if new.exit_at<=new.entry_at or ceil(extract(epoch from (new.exit_at-new.entry_at))/86400.0)::integer<>new.duration_days then
      raise exception 'La fecha de salida no coincide con los días de estancia';
    end if;
  else
    new.exit_at := new.entry_at + (new.duration_days::double precision * interval '24 hours');
  end if;
  new.plate := case when new.plate is null then null else upper(trim(new.plate)) end;

  v_price := private.stay_price(new.vehicle_type_id,new.duration_days,new.entry_at);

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
$fixture$;
create function public.prevent_overbooking() returns trigger language plpgsql set search_path=public,private,pg_temp as $fixture$
declare v_available integer;
begin
 if not(new.status in ('confirmed','checked_in') or (new.status='pending_payment' and coalesce(new.expires_at,now()+interval '1 second')>now())) then return new;end if;
 if tg_op='UPDATE' and new.vehicle_type_id=old.vehicle_type_id and new.entry_at=old.entry_at and new.exit_at=old.exit_at and old.status in ('confirmed','checked_in') then return new;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('parking_inventory')::bigint);
 if tg_op='UPDATE' and new.source='web' and old.status in ('confirmed','checked_in') and old.assigned_spot_id is not null and new.assigned_spot_id=old.assigned_spot_id and new.entry_at=old.entry_at and new.exit_at<=old.exit_at and private.can_keep_web_stay_spot(new.id,new.assigned_spot_id,new.vehicle_type_id,new.entry_at,new.exit_at) then return new; end if;
 if new.source='web' then v_available:=private.parking_web_available(new.vehicle_type_id,new.entry_at,new.exit_at,case when tg_op='UPDATE' then old.id else null end);
 else v_available:=least(private.get_available_spaces(new.vehicle_type_id,new.entry_at,new.exit_at,case when tg_op='UPDATE' then old.id else null end),private.get_available_spaces(null,new.entry_at,new.exit_at,case when tg_op='UPDATE' then old.id else null end));end if;
 if coalesce(v_available,0)<1 then raise exception 'No hay plazas disponibles para todo el intervalo solicitado';end if;return new;
end $fixture$;
create function public.assign_web_reservation_spot() returns trigger language plpgsql set search_path=public,private,pg_temp as $fixture$
declare v_spot uuid;
begin
 if new.source<>'web' or new.status not in ('pending_payment','confirmed','checked_in') then return new;end if;
 -- Preserve existing confirmed bookings when only recording a payment, email or presence.
 if tg_op='UPDATE' and old.assigned_spot_id is not null and new.assigned_spot_id=old.assigned_spot_id and new.vehicle_type_id=old.vehicle_type_id and new.entry_at=old.entry_at and new.exit_at=old.exit_at then return new;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('parking_inventory')::bigint);
 if tg_op='UPDATE' and new.source='web' and old.status in ('confirmed','checked_in') and old.assigned_spot_id is not null and new.assigned_spot_id=old.assigned_spot_id and new.entry_at=old.entry_at and new.exit_at<=old.exit_at and private.can_keep_web_stay_spot(new.id,new.assigned_spot_id,new.vehicle_type_id,new.entry_at,new.exit_at) then return new; end if;
 if private.parking_web_available(new.vehicle_type_id,new.entry_at,new.exit_at,new.id)<1 then raise exception 'No hay plazas disponibles para todo el intervalo solicitado';end if;
 select id into v_spot from private.parking_web_free_spots(new.vehicle_type_id,new.entry_at,new.exit_at,new.id) id limit 1;
 if v_spot is null then raise exception 'No hay plazas disponibles para todo el intervalo solicitado';end if;
 new.assigned_spot_id:=v_spot;return new;
end $fixture$;
