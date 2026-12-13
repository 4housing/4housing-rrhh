-- RRHH · 53: Préstamos en efectivo (pesos y dólares), a partir del informe «Detalle por auxiliar» de Tango (cuentas de Préstamos otorgados).
-- Un renglón por movimiento y moneda: moneda 'PES' (pesos) o 'DOL' (dólares, con la cotización del asiento). El deudor puede ser un empleado o un tercero
-- (p. ej. un proveedor): se identifica por el texto del auxiliar de Tango. No se guarda C.U.I.L., teléfono ni correo.
-- Cada carga reemplaza a la anterior (el informe de Tango trae todo el historial). Se guarda por lote; la app inserta el lote nuevo y recién después borra los viejos.
-- Sección «liquidacion» (igual que rrhh_prestamo_mov): Ver para mirar, Editar para guardar. RLS solo `authenticated`.
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_prestamo_ef_mov;
begin;

create table if not exists public.rrhh_prestamo_ef_mov (
  id            bigint generated always as identity primary key,
  lote          uuid not null,
  cargado_en    timestamptz not null default now(),
  cargado_por   uuid default auth.uid(),
  fecha         date not null,
  auxiliar      text not null check (length(btrim(auxiliar)) between 1 and 160),
  cuenta        text check (cuenta is null or length(cuenta) <= 120),
  moneda        text not null check (moneda in ('PES', 'DOL')),
  debe          numeric(16,2) not null default 0,
  haber         numeric(16,2) not null default 0,
  cotizacion    numeric(14,4) check (cotizacion is null or cotizacion > 0),
  asiento_int   text check (asiento_int is null or length(asiento_int) <= 30),
  asiento       text check (asiento is null or length(asiento) <= 30),
  leyenda       text check (leyenda is null or length(leyenda) <= 300),
  estado        text check (estado is null or length(estado) <= 30)
);
create index if not exists rrhh_prestamo_ef_mov_lote_idx on public.rrhh_prestamo_ef_mov (lote);

alter table public.rrhh_prestamo_ef_mov enable row level security;
drop policy if exists rrhh_prestamo_ef_mov_sel on public.rrhh_prestamo_ef_mov;
drop policy if exists rrhh_prestamo_ef_mov_ins on public.rrhh_prestamo_ef_mov;
drop policy if exists rrhh_prestamo_ef_mov_del on public.rrhh_prestamo_ef_mov;
create policy rrhh_prestamo_ef_mov_sel on public.rrhh_prestamo_ef_mov for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_prestamo_ef_mov_ins on public.rrhh_prestamo_ef_mov for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_prestamo_ef_mov_del on public.rrhh_prestamo_ef_mov for delete to authenticated using (public.rrhh_puede_editar('liquidacion'));
revoke all on public.rrhh_prestamo_ef_mov from anon;
grant select, insert, delete on public.rrhh_prestamo_ef_mov to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla, RLS activa y 3 políticas; sin acceso para anon
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas,
       has_table_privilege('anon', 'public.rrhh_prestamo_ef_mov', 'select') as anon_select
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = 'rrhh_prestamo_ef_mov';
