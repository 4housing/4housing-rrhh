-- =====================================================================
-- RRHH · paso 41 · Ausentismo: parámetros editables (glosario de novedades y umbrales del semáforo)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · rrhh_ausentismo_param: una tabla clave/valor donde la pantalla «Ausentismo» guarda sus parámetros (clave 'config'):
--     horas por día, si se incluyen vacaciones y descanso por defecto, umbrales verde/amarillo/rojo, y el grupo y la unidad de cada novedad.
--   · NO guarda sueldos, horas de personas, C.U.I.L., teléfono ni correo. Los datos de novedades se leen del Excel en el navegador y no se guardan.
--   · Sin correr este paso la pantalla funciona igual con los valores sugeridos, pero no puede guardar cambios.
--
-- Acceso: solo usuarios autenticados, con la compuerta de la sección «liquidacion» de RRHH (ver / editar). anon no tiene acceso. Requiere el paso 00/01 (funciones rrhh_puede_ver/editar).
-- Reversible: drop table public.rrhh_ausentismo_param;
-- =====================================================================
begin;

create table if not exists public.rrhh_ausentismo_param (
  clave            text primary key check (length(clave) between 1 and 60),
  valor            jsonb not null check (jsonb_typeof(valor) = 'object' and pg_column_size(valor) < 20000),
  actualizado_por  uuid default auth.uid(),
  actualizado_en   timestamptz not null default now()
);

alter table public.rrhh_ausentismo_param enable row level security;
drop policy if exists rrhh_ausentismo_param_sel on public.rrhh_ausentismo_param;
drop policy if exists rrhh_ausentismo_param_ins on public.rrhh_ausentismo_param;
drop policy if exists rrhh_ausentismo_param_upd on public.rrhh_ausentismo_param;
create policy rrhh_ausentismo_param_sel on public.rrhh_ausentismo_param for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_ausentismo_param_ins on public.rrhh_ausentismo_param for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_ausentismo_param_upd on public.rrhh_ausentismo_param for update to authenticated using (public.rrhh_puede_editar('liquidacion')) with check (public.rrhh_puede_editar('liquidacion'));
revoke all on public.rrhh_ausentismo_param from anon;
grant select, insert, update on public.rrhh_ausentismo_param to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla, RLS activa y 3 políticas
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'rrhh_ausentismo_param') as tabla_1_esperada,
       (select relrowsecurity from pg_class where oid = 'public.rrhh_ausentismo_param'::regclass) as rls_true_esperado,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rrhh_ausentismo_param') as politicas_3_esperadas;
