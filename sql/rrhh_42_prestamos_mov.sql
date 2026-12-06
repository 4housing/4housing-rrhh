-- =====================================================================
-- RRHH · paso 42 · Préstamos: guardar los movimientos de ADELANTO y DESCADEL para no tener que volver a cargar el Excel
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · rrhh_prestamo_mov: un renglón por movimiento (fecha, legajo, nombre, tipo adelanto/descuento, importe) leído del Excel «Novedades registradas».
--     Cada carga lleva un lote; al guardar una carga nueva se reemplaza la anterior (primero se inserta la nueva y después se borra la vieja).
--   · NO guarda el Excel, ni C.U.I.L., teléfono, correo ni otras novedades. SON DATOS DE SUELDOS (adelantos): acceso restringido por permiso, nunca al repo.
--
-- Acceso: solo usuarios autenticados, con la compuerta de la sección «liquidacion» de RRHH (ver / editar). anon no tiene acceso.
--   Ver = select · Editar = insert y delete. No hay update (se reemplaza la carga entera). Requiere el paso 00/01 (funciones rrhh_puede_ver/editar).
-- Reversible: drop table public.rrhh_prestamo_mov;
-- =====================================================================
begin;

create table if not exists public.rrhh_prestamo_mov (
  id           bigint generated always as identity primary key,
  lote         uuid not null,
  cargado_en   timestamptz not null default now(),
  cargado_por  uuid default auth.uid(),
  fecha        date not null,
  legajo       integer not null check (legajo > 0),
  nombre       text check (nombre is null or length(nombre) <= 120),
  tipo         text not null check (tipo in ('adelanto', 'descuento')),
  importe      numeric(14,2) not null check (importe > 0)
);
create index if not exists rrhh_prestamo_mov_lote_idx on public.rrhh_prestamo_mov (lote);

alter table public.rrhh_prestamo_mov enable row level security;
drop policy if exists rrhh_prestamo_mov_sel on public.rrhh_prestamo_mov;
drop policy if exists rrhh_prestamo_mov_ins on public.rrhh_prestamo_mov;
drop policy if exists rrhh_prestamo_mov_del on public.rrhh_prestamo_mov;
create policy rrhh_prestamo_mov_sel on public.rrhh_prestamo_mov for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_prestamo_mov_ins on public.rrhh_prestamo_mov for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_prestamo_mov_del on public.rrhh_prestamo_mov for delete to authenticated using (public.rrhh_puede_editar('liquidacion'));
revoke all on public.rrhh_prestamo_mov from anon;
grant select, insert, delete on public.rrhh_prestamo_mov to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla, RLS activa y 3 políticas
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'rrhh_prestamo_mov') as tabla_1_esperada,
       (select relrowsecurity from pg_class where oid = 'public.rrhh_prestamo_mov'::regclass) as rls_true_esperado,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rrhh_prestamo_mov') as politicas_3_esperadas;
