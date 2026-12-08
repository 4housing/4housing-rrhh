-- RRHH · 68: «Copar operarios» — lista de legajos para los que NO aplica la coparticipación de operarios (bajas, mensualizados, etc.).
-- La pantalla deja de avisarlos en «Revisar». Solo guarda legajo, motivo opcional y quién/cuándo (sin datos personales).
-- RLS authenticated con la sección «costos» (Ver = select · Editar = insert/update/delete). Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: drop table public.rrhh_copar_no_aplica;
begin;
create table if not exists public.rrhh_copar_no_aplica (
  legajo     integer primary key check (legajo > 0),
  motivo     text check (motivo is null or length(motivo) <= 100),
  creado_por uuid default auth.uid(),
  creado_en  timestamptz not null default now()
);
alter table public.rrhh_copar_no_aplica enable row level security;
drop policy if exists rrhh_copar_no_aplica_sel on public.rrhh_copar_no_aplica;
drop policy if exists rrhh_copar_no_aplica_ins on public.rrhh_copar_no_aplica;
drop policy if exists rrhh_copar_no_aplica_upd on public.rrhh_copar_no_aplica;
drop policy if exists rrhh_copar_no_aplica_del on public.rrhh_copar_no_aplica;
create policy rrhh_copar_no_aplica_sel on public.rrhh_copar_no_aplica for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_copar_no_aplica_ins on public.rrhh_copar_no_aplica for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_copar_no_aplica_upd on public.rrhh_copar_no_aplica for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_copar_no_aplica_del on public.rrhh_copar_no_aplica for delete to authenticated using (public.rrhh_puede_editar('costos'));
revoke all on public.rrhh_copar_no_aplica from anon;
grant select, insert, update, delete on public.rrhh_copar_no_aplica to authenticated;
commit;

-- Verificación (solo lectura): RLS activa, 4 políticas, anon sin acceso
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas,
       has_table_privilege('anon', c.oid, 'select') as anon_select
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = 'rrhh_copar_no_aplica';
