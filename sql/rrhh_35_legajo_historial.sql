-- =====================================================================
-- RRHH · paso 35 · historial de cambios de los legajos (categoría, departamento, nombre, altas, egreso, grupo)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · Crea rrhh_legajo_historial: una fila por cambio (legajo, campo, valor anterior, valor nuevo, origen, quién y cuándo).
--     La app la llena al actualizar los legajos desde el archivo de Tango y al editar a mano (Legajos, Categorías).
--   · El historial NO se puede modificar ni borrar desde la app (solo lectura e inserción).
--   · Solo guarda datos de legajo ya presentes en el padrón (nombre, departamento, categorías, fechas, grupo): ningún C.U.I.L., domicilio, teléfono ni sueldo.
--   · RLS solo para authenticated: ver = sección «liquidación»; insertar = sección «config».
-- Reversible: drop table public.rrhh_legajo_historial;
-- =====================================================================
begin;

create table if not exists public.rrhh_legajo_historial (
  id            bigint generated always as identity primary key,
  legajo        integer not null,
  campo         text not null,
  antes         text,
  despues       text,
  origen        text not null default 'Manual',
  cambiado_en   timestamptz not null default now(),
  cambiado_por  uuid default auth.uid()
);
create index if not exists rrhh_legajo_historial_legajo_idx on public.rrhh_legajo_historial (legajo, cambiado_en desc);
create index if not exists rrhh_legajo_historial_fecha_idx on public.rrhh_legajo_historial (cambiado_en desc);

alter table public.rrhh_legajo_historial enable row level security;
drop policy if exists rrhh_legajo_historial_sel on public.rrhh_legajo_historial;
drop policy if exists rrhh_legajo_historial_ins on public.rrhh_legajo_historial;
create policy rrhh_legajo_historial_sel on public.rrhh_legajo_historial for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_legajo_historial_ins on public.rrhh_legajo_historial for insert to authenticated with check (public.rrhh_puede_editar('config'));
revoke all on public.rrhh_legajo_historial from anon;
revoke update, delete on public.rrhh_legajo_historial from authenticated;
grant select, insert on public.rrhh_legajo_historial to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla
select count(*) as tabla_1_esperada from information_schema.tables where table_schema='public' and table_name='rrhh_legajo_historial';
