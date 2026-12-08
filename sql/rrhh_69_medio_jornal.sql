-- RRHH · 69: marca «medio jornal» en el padrón (rrhh_empleados.medio_jornal). La usa «Efectivo operarios › Liquidación»: el feriado trabajado de
-- quien tiene la marca se valúa con 5 horas en vez de 9 (concepto 55031 «Feriado trabajado 1/2 J»). Hoy es la marca de una sola persona (legajo 102, según RRHH).
-- Solo agrega una columna booleana (default false) y marca ese legajo. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: alter table public.rrhh_empleados drop column medio_jornal;
begin;
alter table public.rrhh_empleados add column if not exists medio_jornal boolean not null default false;
update public.rrhh_empleados set medio_jornal = true where legajo = 102 and not medio_jornal;
commit;

-- Verificación (solo lectura): quién tiene la marca
select legajo, medio_jornal from public.rrhh_empleados where medio_jornal order by legajo;
