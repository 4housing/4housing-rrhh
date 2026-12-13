-- =====================================================================
-- RRHH · paso 37 · Vacaciones · «Plan anual» (días que corresponden, pendientes, tomados y proyección)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · rrhh_vac_plan: lo único que se escribe a mano por legajo → fecha base para calcular las vacaciones (si es distinta de la de Legajos),
--     días reconocidos del año (si difieren de los que da la ley, p. ej. antigüedad reconocida), nota, y «excluido» (el legajo no se muestra ni se carga).
--   · rrhh_vac_tango_anios / rrhh_vac_tango_tramos: copia del export mensual de Vacaciones de Tango (días por año de cierre y tramos). Se reemplaza entera en cada carga.
--   · rrhh_vac_tango_reemplazar(anios, tramos): borra y vuelve a cargar las dos tablas en una sola operación (todo o nada) y descarta los legajos excluidos.
--   · NO guarda sueldos, C.U.I.L., teléfono ni correo.
--
-- Acceso: solo usuarios autenticados, con la compuerta de la sección «liquidacion» de RRHH (ver / editar). anon no tiene acceso.
-- Reversible: drop function public.rrhh_vac_tango_reemplazar(jsonb, jsonb); drop table public.rrhh_vac_tango_tramos, public.rrhh_vac_tango_anios, public.rrhh_vac_plan;
-- =====================================================================
begin;

create table if not exists public.rrhh_vac_plan (
  legajo            integer primary key check (legajo > 0),
  fecha_base        date,
  dias_reconocidos  numeric check (dias_reconocidos is null or (dias_reconocidos >= 0 and dias_reconocidos <= 366)),
  nota              text check (nota is null or length(nota) <= 200),
  excluido          boolean not null default false,
  actualizado_por   uuid default auth.uid(),
  actualizado_en    timestamptz not null default now()
);

create table if not exists public.rrhh_vac_tango_anios (
  legajo          integer not null check (legajo > 0),
  anio            integer not null check (anio between 2000 and 2100),      -- año de cierre vacacional
  saldo_ant_conv  numeric not null default 0,
  disp_conv       numeric not null default 0,
  adel_conv       numeric not null default 0,
  saldo_ant_adic  numeric not null default 0,
  disp_adic       numeric not null default 0,
  adel_adic       numeric not null default 0,
  cargado_en      timestamptz not null default now(),
  cargado_por     uuid default auth.uid(),
  primary key (legajo, anio)
);

create table if not exists public.rrhh_vac_tango_tramos (
  id          bigint generated always as identity primary key,
  legajo      integer not null check (legajo > 0),
  anio        integer not null check (anio between 2000 and 2100),
  desde       date not null,
  hasta       date not null,
  dias        numeric not null check (dias >= 0 and dias <= 366),
  estado      text,
  tipo        text,
  periodo     text,
  cargado_en  timestamptz not null default now(),
  cargado_por uuid default auth.uid(),
  check (hasta >= desde)
);
create index if not exists rrhh_vac_tango_tramos_legajo_idx on public.rrhh_vac_tango_tramos (legajo, anio);

do $$
declare t text;
begin
  foreach t in array array['rrhh_vac_plan', 'rrhh_vac_tango_anios', 'rrhh_vac_tango_tramos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_sel', t);
    execute format('drop policy if exists %I on public.%I', t || '_ins', t);
    execute format('drop policy if exists %I on public.%I', t || '_upd', t);
    execute format('drop policy if exists %I on public.%I', t || '_del', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(%L))', t || '_sel', t, 'liquidacion');
    execute format('create policy %I on public.%I for insert to authenticated with check (public.rrhh_puede_editar(%L))', t || '_ins', t, 'liquidacion');
    execute format('create policy %I on public.%I for update to authenticated using (public.rrhh_puede_editar(%L)) with check (public.rrhh_puede_editar(%L))', t || '_upd', t, 'liquidacion', 'liquidacion');
    execute format('create policy %I on public.%I for delete to authenticated using (public.rrhh_puede_editar(%L))', t || '_del', t, 'liquidacion');
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant usage, select on sequence public.rrhh_vac_tango_tramos_id_seq to authenticated;

-- Reemplazo completo de la copia de Tango, todo o nada. Corre con los permisos de quien la llama (security invoker): las políticas de arriba siguen valiendo.
create or replace function public.rrhh_vac_tango_reemplazar(p_anios jsonb, p_tramos jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare n_a integer; n_t integer;
begin
  if not public.rrhh_puede_editar('liquidacion') then
    raise exception 'No tenés permiso de edición en la sección liquidación';
  end if;
  if jsonb_typeof(p_anios) <> 'array' or jsonb_typeof(p_tramos) <> 'array' or jsonb_array_length(p_anios) = 0 then
    raise exception 'El archivo no trae datos: no se reemplaza nada';
  end if;
  delete from public.rrhh_vac_tango_tramos where true;
  delete from public.rrhh_vac_tango_anios where true;
  insert into public.rrhh_vac_tango_anios (legajo, anio, saldo_ant_conv, disp_conv, adel_conv, saldo_ant_adic, disp_adic, adel_adic)
    select x.legajo, x.anio, coalesce(x.saldo_ant_conv, 0), coalesce(x.disp_conv, 0), coalesce(x.adel_conv, 0), coalesce(x.saldo_ant_adic, 0), coalesce(x.disp_adic, 0), coalesce(x.adel_adic, 0)
    from jsonb_to_recordset(p_anios) as x(legajo integer, anio integer, saldo_ant_conv numeric, disp_conv numeric, adel_conv numeric, saldo_ant_adic numeric, disp_adic numeric, adel_adic numeric)
    where not exists (select 1 from public.rrhh_vac_plan p where p.legajo = x.legajo and p.excluido);
  get diagnostics n_a = row_count;
  insert into public.rrhh_vac_tango_tramos (legajo, anio, desde, hasta, dias, estado, tipo, periodo)
    select x.legajo, x.anio, x.desde, x.hasta, x.dias, x.estado, x.tipo, x.periodo
    from jsonb_to_recordset(p_tramos) as x(legajo integer, anio integer, desde date, hasta date, dias numeric, estado text, tipo text, periodo text)
    where not exists (select 1 from public.rrhh_vac_plan p where p.legajo = x.legajo and p.excluido);
  get diagnostics n_t = row_count;
  return jsonb_build_object('anios', n_a, 'tramos', n_t);
end $$;
revoke all on function public.rrhh_vac_tango_reemplazar(jsonb, jsonb) from public, anon;
grant execute on function public.rrhh_vac_tango_reemplazar(jsonb, jsonb) to authenticated;

commit;

-- Verificación (solo lectura): 3 tablas y 1 función
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('rrhh_vac_plan', 'rrhh_vac_tango_anios', 'rrhh_vac_tango_tramos')) as tablas_3_esperadas,
       (select count(*) from pg_proc where proname = 'rrhh_vac_tango_reemplazar') as funcion_1_esperada;
