-- RRHH · 61: beneficio «SAC» (aguinaldo en efectivo): RRHH tilda a quién le corresponde y el importe es el 50% de la coparticipación de esa persona en el mes que se liquida.
-- Agrega el modo 'sac' al check de rrhh_beneficio (hasta hoy: 'uniforme' o 'individual') y da de alta el beneficio. No toca datos existentes.
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: delete from public.rrhh_beneficio where nombre = 'SAC' (si no tiene usos); volver el check a ('uniforme','individual') solo si ninguna fila usa 'sac'.
begin;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.rrhh_beneficio'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%modo%' loop
    execute format('alter table public.rrhh_beneficio drop constraint %I', c.conname);
  end loop;
  alter table public.rrhh_beneficio add constraint rrhh_beneficio_modo_check check (modo in ('uniforme', 'individual', 'sac'));
end $$;
insert into public.rrhh_beneficio (nombre, signo, modo, orden)
select 'SAC', 1, 'sac', 8
 where not exists (select 1 from public.rrhh_beneficio b where lower(btrim(b.nombre)) = 'sac');
commit;
-- Verificación (solo lectura): el check nuevo y el beneficio
select conname, pg_get_constraintdef(oid) as definicion from pg_constraint where conrelid = 'public.rrhh_beneficio'::regclass and contype = 'c';
select id, nombre, signo, modo, activo, orden from public.rrhh_beneficio order by orden, id;
