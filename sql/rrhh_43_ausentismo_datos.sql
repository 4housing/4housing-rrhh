-- =====================================================================
-- RRHH · paso 43 · Ausentismo: guardar las novedades y los conceptos liquidados de los operarios jornalizados, para no volver a subir los Excel
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · rrhh_aus_nov: novedades (fecha, legajo, código, cantidad) de los legajos con horas trabajadas (HSTRA) leídas del Excel «Novedades registradas».
--   · rrhh_aus_liq: renglones del «Resumen de conceptos liquidados» (legajo, mes, nº de concepto, cantidad, importe) de esos operarios y de los conceptos que usa el ausentismo.
--   · Cada tabla lleva un lote; al guardar una carga nueva se reemplaza la anterior (primero se inserta la nueva y después se borra la vieja). Novedades y liquidados se guardan por separado.
--   · NO guarda los Excel, ni nombres, C.U.I.L., teléfono, correo ni sueldos de base. SON DATOS DE SUELDOS: acceso restringido por permiso, nunca al repo.
--
-- Acceso: solo usuarios autenticados, con la compuerta de la sección «liquidacion» de RRHH (ver / editar). anon no tiene acceso.
--   Ver = select · Editar = insert y delete. No hay update. Requiere el paso 00/01 (funciones rrhh_puede_ver/editar).
-- Reversible: drop table public.rrhh_aus_nov; drop table public.rrhh_aus_liq;
-- =====================================================================
begin;

create table if not exists public.rrhh_aus_nov (
  id           bigint generated always as identity primary key,
  lote         uuid not null,
  cargado_en   timestamptz not null default now(),
  cargado_por  uuid default auth.uid(),
  fecha        date not null,
  legajo       integer not null check (legajo > 0),
  codigo       text not null check (length(codigo) between 1 and 40),
  cantidad     numeric(14,2) not null check (cantidad >= 0)
);
create index if not exists rrhh_aus_nov_lote_idx on public.rrhh_aus_nov (lote);

create table if not exists public.rrhh_aus_liq (
  id           bigint generated always as identity primary key,
  lote         uuid not null,
  cargado_en   timestamptz not null default now(),
  cargado_por  uuid default auth.uid(),
  legajo       integer not null check (legajo > 0),
  ym           text not null check (ym ~ '^[0-9]{4}-[0-9]{2}$'),
  concepto     integer not null check (concepto > 0),
  cantidad     numeric(14,2) not null,
  importe      numeric(16,2) not null
);
create index if not exists rrhh_aus_liq_lote_idx on public.rrhh_aus_liq (lote);

do $$
declare t text;
begin
  foreach t in array array['rrhh_aus_nov', 'rrhh_aus_liq'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_sel', t);
    execute format('drop policy if exists %I on public.%I', t || '_ins', t);
    execute format('drop policy if exists %I on public.%I', t || '_del', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(''liquidacion''))', t || '_sel', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.rrhh_puede_editar(''liquidacion''))', t || '_ins', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.rrhh_puede_editar(''liquidacion''))', t || '_del', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, delete on public.%I to authenticated', t);
  end loop;
end $$;

commit;

-- Verificación (solo lectura): 2 tablas, RLS activa en las dos y 6 políticas
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('rrhh_aus_nov', 'rrhh_aus_liq')) as tablas_2_esperadas,
       (select count(*) from pg_class where oid in ('public.rrhh_aus_nov'::regclass, 'public.rrhh_aus_liq'::regclass) and relrowsecurity) as rls_2_esperadas,
       (select count(*) from pg_policies where schemaname = 'public' and tablename in ('rrhh_aus_nov', 'rrhh_aus_liq')) as politicas_6_esperadas;
