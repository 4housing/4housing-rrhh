-- =====================================================================
-- RRHH · paso 20 · Copar de operarios: total del contrato de cada renglón (para controlar contra los meses)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_19_copar_cierre_y_tc_promedio.sql y ANTES de publicar el HTML.
--
-- Qué hace (solo agrega; no borra ni cambia datos)
--   · rrhh_copar_linea: el TOTAL en dólares de cada renglón de la proyección (proyecto + concepto), la columna TOTAL del Excel. La pantalla compara este
--     total contra la suma de los meses del renglón, y permite cargar un mes como monto o como porcentaje del total.
--   · RLS solo para authenticated, nunca anon; ver/editar con la sección «costos».
-- Reversible: drop table public.rrhh_copar_linea;
-- =====================================================================
begin;

create table if not exists public.rrhh_copar_linea (
  proyecto        text not null,
  concepto        text not null,
  total_usd       numeric(16,2) not null,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (proyecto, concepto)
);

alter table public.rrhh_copar_linea enable row level security;
do $$
declare t text := 'rrhh_copar_linea';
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
revoke all on public.rrhh_copar_linea from anon;
grant select, insert, update, delete on public.rrhh_copar_linea to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla
select count(*) as tabla_1_esperada from information_schema.tables where table_schema='public' and table_name='rrhh_copar_linea';
