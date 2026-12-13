-- RRHH · 79: foto del efectivo calculado por cada solapa (mensualizados, operarios, Neuquén) para la conciliación del mes.
-- Cada solapa guarda, al calcular un mes, el total «a pagar» de la app y lo que liquidó Tango (si hay); la solapa «Controles › Conciliación del mes» las compara con el costo.
-- Una fila por (mes, grupo): se pisa cada vez que se recalcula. NO guarda personas ni importes por persona, solo los totales del grupo.
-- RLS authenticated con la sección «costos» (Ver = select · Editar = insert/update/delete). Aditivo e idempotente.
-- Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_conciliacion_efectivo;
begin;
create table if not exists public.rrhh_conciliacion_efectivo (
  periodo         text    not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  grupo           text    not null check (grupo in ('mens','ope','nqn')),
  personas        integer not null default 0,
  total_app       numeric(16,2) not null default 0,
  total_tango     numeric(16,2),
  actualizado_por uuid    default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  primary key (periodo, grupo)
);
alter table public.rrhh_conciliacion_efectivo enable row level security;
drop policy if exists rrhh_conc_ef_sel on public.rrhh_conciliacion_efectivo;
drop policy if exists rrhh_conc_ef_ins on public.rrhh_conciliacion_efectivo;
drop policy if exists rrhh_conc_ef_upd on public.rrhh_conciliacion_efectivo;
drop policy if exists rrhh_conc_ef_del on public.rrhh_conciliacion_efectivo;
create policy rrhh_conc_ef_sel on public.rrhh_conciliacion_efectivo for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_conc_ef_ins on public.rrhh_conciliacion_efectivo for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_conc_ef_upd on public.rrhh_conciliacion_efectivo for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_conc_ef_del on public.rrhh_conciliacion_efectivo for delete to authenticated using (public.rrhh_puede_editar('costos'));
commit;

-- Verificación (solo lectura): esperado tabla_1 | politicas_4
select (select count(*) from information_schema.tables where table_schema='public' and table_name='rrhh_conciliacion_efectivo') as tabla_1_esperada,
       (select count(*) from pg_policies where tablename='rrhh_conciliacion_efectivo') as politicas_4_esperadas;
