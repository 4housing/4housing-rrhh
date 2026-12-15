-- RRHH · 82: Beneficios separados por grupo (mensualizados / operarios).
-- Hasta ahora el valor guardado de cada beneficio en un mes (rrhh_beneficio_mes) era uno solo para todos: guardar el mes de un grupo dejaba «guardado» al otro.
-- Con la columna «grupo» cada grupo guarda y confirma su propio mes. Las personas (rrhh_beneficio_uso) ya son por legajo: no cambian.
-- Migración: cada fila existente se copia a los DOS grupos (nada cambia hasta que se edite uno). No guarda importes por persona.
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS (el JS viejo sigue funcionando con esta tabla).
-- Reversible: borrar las filas grupo='ope', recrear la clave primaria (beneficio_id, periodo) y quitar la columna.
begin;
alter table public.rrhh_beneficio_mes add column if not exists grupo text not null default 'mens';
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.rrhh_beneficio_mes'::regclass and conname = 'rrhh_beneficio_mes_grupo_chk') then
    alter table public.rrhh_beneficio_mes add constraint rrhh_beneficio_mes_grupo_chk check (grupo in ('mens','ope'));
  end if;
  if exists (select 1 from pg_constraint c where c.conrelid = 'public.rrhh_beneficio_mes'::regclass and c.contype = 'p' and array_length(c.conkey, 1) = 2) then
    alter table public.rrhh_beneficio_mes drop constraint rrhh_beneficio_mes_pkey;
    alter table public.rrhh_beneficio_mes add primary key (beneficio_id, periodo, grupo);
  end if;
end $$;
insert into public.rrhh_beneficio_mes (beneficio_id, periodo, valor, grupo)
select beneficio_id, periodo, valor, 'ope' from public.rrhh_beneficio_mes where grupo = 'mens'
on conflict (beneficio_id, periodo, grupo) do nothing;
commit;

-- Verificación (solo lectura): esperado grupos_2 | pk_3_columnas | sin_ope_faltantes_0
select (select count(distinct grupo) from public.rrhh_beneficio_mes) as grupos_2_esperado,
       (select array_length(conkey,1) from pg_constraint where conrelid='public.rrhh_beneficio_mes'::regclass and contype='p') as pk_3_columnas,
       (select count(*) from public.rrhh_beneficio_mes m where m.grupo='mens' and not exists (select 1 from public.rrhh_beneficio_mes o where o.beneficio_id=m.beneficio_id and o.periodo=m.periodo and o.grupo='ope')) as sin_ope_faltantes_0;
