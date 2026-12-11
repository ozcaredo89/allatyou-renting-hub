-- #131: el anticipo sigue al conductor (anticipos.md §1 y §3.1).
-- La regla pasa de "un anticipo activo por placa" a "un anticipo activo por conductor":
-- en un intercambio de carros, una placa puede tener dos anticipos activos de conductores distintos.

drop index if exists public.uidx_operational_advances_one_active_per_plate;

-- Un anticipo activo por conductor. Solo se crea si los datos actuales ya lo cumplen,
-- para no bloquear el despliegue; la API valida la regla de todos modos.
do $$
begin
  if not exists (
    select driver_id
    from public.operational_advances
    where status = 'active' and driver_id is not null
    group by driver_id
    having count(*) > 1
  ) then
    create unique index if not exists uidx_operational_advances_one_active_per_driver
      on public.operational_advances (driver_id)
      where status = 'active' and driver_id is not null;
  else
    raise notice 'Hay conductores con más de un anticipo activo; no se crea uidx_operational_advances_one_active_per_driver';
  end if;
end $$;
