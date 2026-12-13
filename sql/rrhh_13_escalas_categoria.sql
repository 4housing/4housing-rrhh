-- =====================================================================
-- RRHH · paso 13 · Escalas por categoría y mes (histórico de sueldos de administrativos y UOM)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_11_bonos_proyecto.sql y ANTES de publicar el HTML.
--
-- Qué hace (solo agrega; no borra ni cambia datos)
--   · rrhh_escala_categoria: una fila por grupo, categoría y mes.
--       administrativo: sueldo_recibo (neto del recibo) + copar (coparticipación) + ipc aplicado ese mes.
--       operario (UOM): valor_hora (el de la paritaria).
--     Los valores se cargan desde la pantalla (Bonos de proyecto → Categorías) leyendo los Excel de sueldos; NO van en este archivo
--     (son datos de sueldos y el repo es público).
--   · rrhh_empleados.categoria_escala: la categoría de la escala que corresponde a cada persona (la completa la pantalla desde la categoría de Tango
--     o RRHH a mano). Una escala individual cargada en rrhh_escalas (paso 11) tiene prioridad sobre la de categoría.
--   · RLS solo para authenticated, nunca anon; ver/editar con la sección «costos».
-- Reversible: drop table public.rrhh_escala_categoria; alter table public.rrhh_empleados drop column categoria_escala;
-- =====================================================================
begin;

create table if not exists public.rrhh_escala_categoria (
  grupo           text not null check (grupo in ('administrativo','operario')),
  categoria       text not null,                                   -- administrativo: código de Tango (TRA, PPT, INT I…); operario: descripción de la escala UOM (OPERARIO, OFICIAL MULTIPLE…)
  periodo         text not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  sueldo_recibo   numeric(14,2),
  copar           numeric(14,2),
  valor_hora      numeric(14,4),
  ipc             numeric(8,5),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (grupo, categoria, periodo),
  check ((grupo = 'administrativo' and sueldo_recibo is not null) or (grupo = 'operario' and valor_hora is not null))
);

alter table public.rrhh_empleados add column if not exists categoria_escala text;

alter table public.rrhh_escala_categoria enable row level security;
do $$
declare t text := 'rrhh_escala_categoria';
begin
  execute format('drop policy if exists %I on public.%I', t||'_sel', t);
  execute format('drop policy if exists %I on public.%I', t||'_ins', t);
  execute format('drop policy if exists %I on public.%I', t||'_upd', t);
  execute format('drop policy if exists %I on public.%I', t||'_del', t);
  execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(%L))', t||'_sel', t, 'costos');
  execute format('create policy %I on public.%I for insert to authenticated with check (public.rrhh_puede_editar(%L))', t||'_ins', t, 'costos');
  execute format('create policy %I on public.%I for update to authenticated using (public.rrhh_puede_editar(%L)) with check (public.rrhh_puede_editar(%L))', t||'_upd', t, 'costos', 'costos');
  execute format('create policy %I on public.%I for delete to authenticated using (public.rrhh_puede_editar(%L))', t||'_del', t, 'costos');
end $$;
revoke all on public.rrhh_escala_categoria from anon;
grant select, insert, update, delete on public.rrhh_escala_categoria to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla y 1 columna
select (select count(*) from information_schema.tables where table_schema='public' and table_name='rrhh_escala_categoria') as tabla_1_esperada,
       (select count(*) from information_schema.columns where table_schema='public' and table_name='rrhh_empleados' and column_name='categoria_escala') as columna_1_esperada;
