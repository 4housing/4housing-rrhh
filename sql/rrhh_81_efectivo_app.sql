-- RRHH · 81: efectivo emitido desde la app (desde diciembre 2026 el efectivo ya no se liquida en Tango).
-- Cada solapa de efectivo (mensualizados, operarios, Neuquén) guarda, al calcular el mes, una fila por persona con sus importes ya separados
-- (costo, cuenta RRHH, bono, adelantos, total). «Costo por empleado», «Guardar costo del mes» y la Conciliación leen de acá desde el corte.
-- Guarda solo legajo e importes (nada de C.U.I.L., teléfono ni correo). Sin datos cargados: este SQL solo crea la tabla.
-- RLS authenticated con la sección «costos» (Ver = select · Editar = insert/update/delete). Aditivo e idempotente.
-- Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_efectivo_app;
begin;
create table if not exists public.rrhh_efectivo_app (
  periodo         text    not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  legajo          integer not null,
  grupo           text    not null check (grupo in ('mens','ope','nqn')),
  costo           numeric(14,2) not null default 0,
  cuenta_rrhh     numeric(14,2) not null default 0,
  bono            numeric(14,2) not null default 0,
  adelantos       numeric(14,2) not null default 0,
  total           numeric(14,2) not null default 0,
  actualizado_por uuid    default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  primary key (periodo, legajo)
);
alter table public.rrhh_efectivo_app enable row level security;
revoke all on public.rrhh_efectivo_app from anon;
grant select, insert, update, delete on public.rrhh_efectivo_app to authenticated;
drop policy if exists rrhh_ef_app_sel on public.rrhh_efectivo_app;
drop policy if exists rrhh_ef_app_ins on public.rrhh_efectivo_app;
drop policy if exists rrhh_ef_app_upd on public.rrhh_efectivo_app;
drop policy if exists rrhh_ef_app_del on public.rrhh_efectivo_app;
create policy rrhh_ef_app_sel on public.rrhh_efectivo_app for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_ef_app_ins on public.rrhh_efectivo_app for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_ef_app_upd on public.rrhh_efectivo_app for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_ef_app_del on public.rrhh_efectivo_app for delete to authenticated using (public.rrhh_puede_editar('costos'));
commit;

-- Verificación (solo lectura): esperado tabla_1 | politicas_4
select (select count(*) from information_schema.tables where table_schema='public' and table_name='rrhh_efectivo_app') as tabla_1_esperada,
       (select count(*) from pg_policies where tablename='rrhh_efectivo_app') as politicas_4_esperadas;
