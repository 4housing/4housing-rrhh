-- RRHH · 56: escala salarial para personas que cobran SOLO en efectivo (sin sueldo de recibo) + beneficios OSDE y Monotributo.
-- · rrhh_escala_categoria: hasta ahora un administrativo exigía sueldo_recibo. Ahora alcanza con el copar (un administrativo solo en efectivo tiene sueldo_recibo vacío).
--   Los operarios siguen exigiendo valor_hora. No toca datos.
-- · Beneficios nuevos (a favor de la persona, importe por persona, se cargan a mano mes a mes): OSDE, Monotributo y Adicional Formica.
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: volver a crear el check con «sueldo_recibo is not null» (solo si ninguna fila lo tiene vacío); delete from public.rrhh_beneficio where nombre in ('OSDE', 'Monotributo', 'Adicional Formica') (si no tienen usos).
begin;

do $$
declare r record;
begin
  for r in select conname from pg_constraint where conrelid = 'public.rrhh_escala_categoria'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%sueldo_recibo is not null%' and pg_get_constraintdef(oid) ilike '%valor_hora is not null%' loop
    execute format('alter table public.rrhh_escala_categoria drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.rrhh_escala_categoria drop constraint if exists rrhh_escala_categoria_admin_ok;
alter table public.rrhh_escala_categoria add constraint rrhh_escala_categoria_admin_ok
  check ((grupo = 'administrativo' and (sueldo_recibo is not null or copar is not null)) or (grupo = 'operario' and valor_hora is not null));

insert into public.rrhh_beneficio (nombre, signo, modo, orden)
select v.n, 1, 'individual', v.o from (values ('OSDE', 4), ('Monotributo', 5), ('Adicional Formica', 6)) v(n, o)
 where not exists (select 1 from public.rrhh_beneficio b where lower(btrim(b.nombre)) = lower(v.n));

commit;

-- Verificación (solo lectura)
select conname, pg_get_constraintdef(oid) as definicion from pg_constraint where conrelid = 'public.rrhh_escala_categoria'::regclass and contype = 'c';
select id, nombre, signo, modo, activo from public.rrhh_beneficio order by orden, id;
