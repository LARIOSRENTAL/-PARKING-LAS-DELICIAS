-- Finalizar estancia creates a Rotation ticket only for a positive balance.
do $migration$
declare
  definition text := pg_get_functiondef('public.transition_reservation_to_rotation(uuid)'::regprocedure);
  anchor constant text := '  insert into public.rotation_sessions(';
begin
  if (length(definition)-length(replace(definition,anchor,'')))/length(anchor) <> 1 then
    raise exception 'Unexpected stay excess transfer function';
  end if;
  execute replace(definition,anchor,$guard$  if exists (
    select 1 from public.parking_authorized_plates ap
    where ap.plate=regexp_replace(upper(coalesce(v_res.plate,'')),'[^A-Z0-9]','','g') and ap.active
  ) or (public.calculate_rotation_amount(v_tariff.code,private.stay_paid_until(v_res),v_now)->>'amount_eur')::numeric <= 0 then
    perform public.record_parking_movement(v_res.id,'OUT');
    return null;
  end if;

$guard$||anchor);
end
$migration$;
