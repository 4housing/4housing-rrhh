-- RRHH · 47: fecha desde la que un legajo pasó de jornalizado a mensualizado.
-- Ausentismo cuenta como jornalero a quien tiene «mensual_desde» solo en los meses anteriores a esa fecha.
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
begin;
alter table public.rrhh_empleados add column if not exists mensual_desde date;
comment on column public.rrhh_empleados.mensual_desde is 'Si fue jornalizado y pasó a mensualizado: primer día de la nueva condición. Null = siempre tuvo su tipo_pago actual.';
-- Legajo 110: fichaba hasta feb-2026; mensualizado desde mar-2026 (dato informado por RRHH).
update public.rrhh_empleados set tipo_pago = 'mensualizado', mensual_desde = date '2026-03-01' where legajo = 110;
commit;

-- Verificación (solo lectura): esperado 110 | mensualizado | 2026-03-01
select legajo, nombre, tipo_pago, mensual_desde from public.rrhh_empleados where legajo = 110;
-- y el reparto: jornalizado 36, mensualizado 55, sin definir 0
select tipo_pago, count(*) from public.rrhh_empleados group by tipo_pago order by 1;
