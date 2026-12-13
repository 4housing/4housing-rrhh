-- =====================================================================
-- RRHH · paso 14 · Catálogo de categorías de Tango (para unificar las escalas con la categoría de Tango)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_13_escalas_categoria.sql y ANTES de publicar el HTML.
--
-- Qué hace (solo agrega; no borra ni cambia datos)
--   · rrhh_categorias_tango: las categorías de cada empresa de Tango (4H = 4Commerce, 4H_OC = órdenes de compra) con código, descripción,
--     convenio, unidad (mensual u horaria), el valor que hoy tiene cargado Tango y la categoría de referencia.
--     Se carga desde la pantalla (Bonos de proyecto → Categorías) leyendo el Excel «Traducción de categorías»; los valores NO van en este archivo.
--   · La escala por categoría (rrhh_escala_categoria) pasa a usar el CÓDIGO DE TANGO como categoría: la pantalla traduce los Excel de sueldos.
--     Si ya habías cargado escalas con el paso 13 antes de este cambio, se pueden borrar y volver a cargar:
--       delete from public.rrhh_escala_categoria;
--   · Con esto la app controla que el valor de cada categoría en Tango coincida con la escala vigente.
--   · RLS solo para authenticated, nunca anon; ver/editar con la sección «costos».
-- Reversible: drop table public.rrhh_categorias_tango;
-- =====================================================================
begin;

create table if not exists public.rrhh_categorias_tango (
  empresa         text not null check (empresa in ('4H','4H_OC')),
  codigo          text not null,
  descripcion     text not null,
  convenio        text,
  unidad          text check (unidad in ('mensual','horario')),
  valor           numeric(16,4),
  referencia      text,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (empresa, codigo)
);

alter table public.rrhh_categorias_tango enable row level security;
do $$
declare t text := 'rrhh_categorias_tango';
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
revoke all on public.rrhh_categorias_tango from anon;
grant select, insert, update, delete on public.rrhh_categorias_tango to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla
select count(*) as tabla_1_esperada from information_schema.tables where table_schema='public' and table_name='rrhh_categorias_tango';
