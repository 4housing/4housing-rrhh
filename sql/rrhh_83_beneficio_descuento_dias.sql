-- RRHH · 83: beneficio «Descuento por días no trabajados» (se resta de lo que cobra la persona y se trata como COSTO, no como adelanto).
-- Es un beneficio individual con signo -1: aparece como solapa en Beneficios (por grupo) y como columna en la Liquidación de efectivo.
-- A diferencia de «Adelanto de Coparticipación», lo que se descuenta acá baja el costo del mes (la persona cobró menos porque no trabajó esos días).
-- No toca datos. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: delete from public.rrhh_beneficio where nombre = 'Descuento por días no trabajados' (si no tiene usos).
begin;
insert into public.rrhh_beneficio (nombre, signo, modo, orden)
select 'Descuento por días no trabajados', -1, 'individual', 8
 where not exists (select 1 from public.rrhh_beneficio b where lower(btrim(b.nombre)) = 'descuento por días no trabajados');
commit;
-- Verificación (solo lectura)
select id, nombre, signo, modo, activo, orden from public.rrhh_beneficio order by orden, id;
