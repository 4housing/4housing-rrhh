-- RRHH · 72: legajos SIN copar de operarios en UN MES (licencia larga, etc.), sin tocar los meses siguientes.
-- A diferencia de sql/rrhh_68 (marca permanente «no aplica» para bajas y mensualizados), esto vale solo para el mes indicado: al mes siguiente vuelve a cobrar.
-- RLS authenticated con la sección «costos» (Ver = select · Editar = insert/update/delete). Un mes de copar CERRADO no se modifica. Aditivo e idempotente.
-- Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_copar_sin_mes;
begin;
create table if not exists public.rrhh_copar_sin_mes (
  mes             text    not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  legajo          integer not null check (legajo > 0),
  motivo          text    check (motivo is null or length(motivo) <= 100),
  actualizado_por uuid    default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  primary key (mes, legajo)
);
alter table public.rrhh_copar_sin_mes enable row level security;
drop policy if exists rrhh_copar_sin_mes_sel on public.rrhh_copar_sin_mes;
drop policy if exists rrhh_copar_sin_mes_ins on public.rrhh_copar_sin_mes;
drop policy if exists rrhh_copar_sin_mes_upd on public.rrhh_copar_sin_mes;
drop policy if exists rrhh_copar_sin_mes_del on public.rrhh_copar_sin_mes;
create policy rrhh_copar_sin_mes_sel on public.rrhh_copar_sin_mes for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_copar_sin_mes_ins on public.rrhh_copar_sin_mes for insert to authenticated
  with check (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_sin_mes.mes and m.cerrado));
create policy rrhh_copar_sin_mes_upd on public.rrhh_copar_sin_mes for update to authenticated
  using (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_sin_mes.mes and m.cerrado))
  with check (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_sin_mes.mes and m.cerrado));
create policy rrhh_copar_sin_mes_del on public.rrhh_copar_sin_mes for delete to authenticated
  using (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_sin_mes.mes and m.cerrado));
commit;
-- Verificación (esperado: policies 4, filas 0 al inicio)
select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rrhh_copar_sin_mes') as policies_4_esperado,
       (select count(*) from public.rrhh_copar_sin_mes) as filas_0_al_inicio;
