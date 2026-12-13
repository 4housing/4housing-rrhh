-- RRHH · 48: horas por día propias de un legajo (media jornada).
-- Ausentismo pasa los días de licencia/vacaciones a horas con estas horas en vez de las 8 generales.
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
begin;
alter table public.rrhh_empleados add column if not exists horas_dia numeric check (horas_dia is null or (horas_dia > 0 and horas_dia <= 24));
comment on column public.rrhh_empleados.horas_dia is 'Horas por día si no cumple la jornada general (media jornada). Null = la general de Ausentismo (8).';
-- Legajo 102: jornada de 5 horas (dato informado por RRHH).
update public.rrhh_empleados set horas_dia = 5 where legajo = 102;
commit;

-- Verificación (solo lectura): esperado 102 | 5
select legajo, horas_dia from public.rrhh_empleados where horas_dia is not null order by legajo;
