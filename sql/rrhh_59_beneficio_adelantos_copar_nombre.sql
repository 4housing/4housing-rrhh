-- RRHH · 59: el beneficio «Adelanto de Coparticipación» pasa a llamarse «Adelantos de Copar» (título más corto en la Liquidación).
-- Solo cambia el nombre. Idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: update public.rrhh_beneficio set nombre = 'Adelanto de Coparticipación' where nombre = 'Adelantos de Copar';
begin;
update public.rrhh_beneficio set nombre = 'Adelantos de Copar' where lower(btrim(nombre)) = 'adelanto de coparticipación'
   and not exists (select 1 from public.rrhh_beneficio x where lower(btrim(x.nombre)) = 'adelantos de copar');
commit;
select id, nombre, signo, modo, activo, orden from public.rrhh_beneficio order by orden, id;
