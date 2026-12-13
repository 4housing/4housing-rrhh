-- RRHH · 57: nombres de los beneficios (sin datos de personas).
-- · «Combustible» pasa a llamarse «Viáticos - Transporte Público» (concepto 55302 de Tango).
-- · «Adicional Formica» pasa a llamarse «Adicionales» (por ahora solo Formica; el adicional de los socios se liquida en Copar).
-- Solo renombra (conservan su id, sus meses y sus usos). Idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: volver a renombrar.
begin;
update public.rrhh_beneficio set nombre = 'Viáticos - Transporte Público'
 where lower(btrim(nombre)) = 'combustible' and not exists (select 1 from public.rrhh_beneficio x where lower(btrim(x.nombre)) = 'viáticos - transporte público');
update public.rrhh_beneficio set nombre = 'Adicionales'
 where lower(btrim(nombre)) = 'adicional formica' and not exists (select 1 from public.rrhh_beneficio x where lower(btrim(x.nombre)) = 'adicionales');
commit;

-- verificación
select id, nombre, signo, modo, activo from public.rrhh_beneficio order by orden, id;
