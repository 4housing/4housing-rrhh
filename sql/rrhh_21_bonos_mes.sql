-- =====================================================================
-- RRHH · paso 21 · Mes contable de cada bono del histórico (rrhh_bonos_mes)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML.
--
-- Qué hace
--   · rrhh_bonos_mes: en qué mes(es) se contabilizó cada bono (según la solapa «Resumen bonos» del libro). Un bono puede repartirse en dos meses.
--     La app lo usa para abrir los ingresos por persona mes a mes («Ingresos por persona») y la solapa «Por mes (histórico)» de Bonos.
--     Un bono sin filas acá se cuenta en el último mes de su período (periodo_hasta).
--   · Solo guarda bono, mes y monto (sin datos de personas). Los montos reales se cargan aparte, a mano (no van al repo).
--   · RLS solo para authenticated, nunca anon, con la compuerta de la sección «costos». Idempotente.
-- Reversible: drop table public.rrhh_bonos_mes;
-- =====================================================================
begin;
create table if not exists public.rrhh_bonos_mes (
  num_bono integer not null references public.rrhh_bonos(num_bono) on delete cascade,
  mes      text not null check (mes ~ '^\d{4}-\d{2}$'),
  monto    numeric(14,2) not null,
  primary key (num_bono, mes)
);
alter table public.rrhh_bonos_mes enable row level security;
drop policy if exists rrhh_bonos_mes_sel on public.rrhh_bonos_mes;
drop policy if exists rrhh_bonos_mes_ins on public.rrhh_bonos_mes;
drop policy if exists rrhh_bonos_mes_upd on public.rrhh_bonos_mes;
drop policy if exists rrhh_bonos_mes_del on public.rrhh_bonos_mes;
create policy rrhh_bonos_mes_sel on public.rrhh_bonos_mes for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_bonos_mes_ins on public.rrhh_bonos_mes for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_bonos_mes_upd on public.rrhh_bonos_mes for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_bonos_mes_del on public.rrhh_bonos_mes for delete to authenticated using (public.rrhh_puede_editar('costos'));
revoke all on public.rrhh_bonos_mes from anon;
grant select, insert, update, delete on public.rrhh_bonos_mes to authenticated;
commit;
select count(*) as tabla_1_esperada from information_schema.tables where table_schema='public' and table_name='rrhh_bonos_mes';
