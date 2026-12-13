-- =====================================================================
-- RRHH · paso 22 · Efectivo histórico (meses en que el efectivo no se llevaba en Tango)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML.
--
-- Qué hace
--   · rrhh_efectivo_hist: lo que cada persona cobró en efectivo en un mes (hojas Admin, Ope y Gcia del Excel de control), por grupo:
--     adm = coparticipación administrativa · ope = coparticipación de operarios · nqn = Neuquén · dir = adicional de dirección/socios.
--     Solo período, legajo, grupo e importe (ningún nombre ni dato personal). Es información de sueldos: sección «costos» de RRHH (ver / editar).
--   · rrhh_importar_efectivo(periodo, archivo, filas): REEMPLAZA el efectivo de ese mes en una sola transacción (exige «Editar» en «costos»).
--   · Se usa solo para meses SIN hoja «Liquidacion Mensual (2)»: «Costo por mes» e «Ingresos por persona» lo toman como efectivo (OC) de ese mes.
--   · RLS solo para authenticated, nunca anon. Idempotente.
-- Reversible: drop function public.rrhh_importar_efectivo(text,text,jsonb); drop table public.rrhh_efectivo_hist;
-- =====================================================================
begin;

create table if not exists public.rrhh_efectivo_hist (
  periodo  text not null check (periodo ~ '^\d{4}-\d{2}$'),
  legajo   integer not null,
  grupo    text not null check (grupo in ('adm','ope','nqn','dir')),
  importe  numeric(14,2) not null,
  archivo  text,
  cargado_en timestamptz not null default now(),
  primary key (periodo, legajo, grupo)
);

alter table public.rrhh_efectivo_hist enable row level security;
drop policy if exists rrhh_efectivo_hist_sel on public.rrhh_efectivo_hist;
drop policy if exists rrhh_efectivo_hist_ins on public.rrhh_efectivo_hist;
drop policy if exists rrhh_efectivo_hist_upd on public.rrhh_efectivo_hist;
drop policy if exists rrhh_efectivo_hist_del on public.rrhh_efectivo_hist;
create policy rrhh_efectivo_hist_sel on public.rrhh_efectivo_hist for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_efectivo_hist_ins on public.rrhh_efectivo_hist for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_efectivo_hist_upd on public.rrhh_efectivo_hist for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_efectivo_hist_del on public.rrhh_efectivo_hist for delete to authenticated using (public.rrhh_puede_editar('costos'));
revoke all on public.rrhh_efectivo_hist from anon;
grant select, insert, update, delete on public.rrhh_efectivo_hist to authenticated;

-- Reemplaza el efectivo de un mes completo (borra y vuelve a cargar en la misma transacción).
create or replace function public.rrhh_importar_efectivo(p_periodo text, p_archivo text, p_filas jsonb)
returns integer
language plpgsql security definer set search_path = public as $$
begin
  if not public.rrhh_puede_editar('costos') then raise exception 'Sin permiso para cargar el efectivo'; end if;
  if p_periodo !~ '^\d{4}-\d{2}$' then raise exception 'Período inválido'; end if;
  if jsonb_typeof(p_filas) <> 'array' then raise exception 'Los datos tienen que venir como lista'; end if;
  delete from public.rrhh_efectivo_hist where periodo = p_periodo;
  insert into public.rrhh_efectivo_hist (periodo, legajo, grupo, importe, archivo)
    select p_periodo, (x->>'legajo')::integer, x->>'grupo', (x->>'importe')::numeric, p_archivo
      from jsonb_array_elements(p_filas) x;
  return jsonb_array_length(p_filas);
end $$;
revoke all on function public.rrhh_importar_efectivo(text, text, jsonb) from public, anon;
grant execute on function public.rrhh_importar_efectivo(text, text, jsonb) to authenticated;

commit;

-- Verificación (solo lectura): la tabla y la función.
select (select count(*) from information_schema.tables where table_schema='public' and table_name='rrhh_efectivo_hist') as tabla_1_esperada,
       (select count(*) from pg_proc where proname='rrhh_importar_efectivo') as funcion_1_esperada;
