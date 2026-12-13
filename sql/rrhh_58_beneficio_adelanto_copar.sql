-- RRHH · 58: beneficio «Adelanto de Coparticipación» (se descuenta de lo que se paga en efectivo; importe por persona, se carga a mano mes a mes).
-- Reutiliza las tablas de Beneficios (signo -1, modo individual): aparece como solapa en Beneficios y como columna en la Liquidación de efectivo mensualizados.
-- No toca datos. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: delete from public.rrhh_beneficio where nombre = 'Adelanto de Coparticipación' (si no tiene usos).
begin;
insert into public.rrhh_beneficio (nombre, signo, modo, orden)
select 'Adelanto de Coparticipación', -1, 'individual', 7
 where not exists (select 1 from public.rrhh_beneficio b where lower(btrim(b.nombre)) = 'adelanto de coparticipación');
commit;
-- Verificación (solo lectura)
select id, nombre, signo, modo, activo, orden from public.rrhh_beneficio order by orden, id;
