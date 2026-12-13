-- =====================================================================
-- RRHH · paso 29 · Mix de categorías: las combinaciones posibles (categoría de recibo + categoría de efectivo)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML. Requiere rrhh_27.
--
-- Qué hace (solo agrega; no borra ni cambia datos)
--   · rrhh_categoria_mix: cada fila es una combinación válida «categoría de recibo + categoría de efectivo» con su grupo, su familia
--     (opcional) y si está activa. Una persona toma su grupo y su familia de la combinación que le corresponde.
--     Recibo o efectivo vacío ('') = «No aplica» (esa persona no tiene categoría en ese sistema).
--   · Semilla: las combinaciones del análisis de RRHH, solo códigos de categoría (sin sueldos ni personas). Grupo y familia son una propuesta editable.
--   · RLS solo authenticated, nunca anon. Ver: «liquidación». Editar: «config». Sin borrado: una combinación se desactiva.
-- Reversible: drop table public.rrhh_categoria_mix;
-- =====================================================================
begin;

create table if not exists public.rrhh_categoria_mix (
  id              bigint generated always as identity primary key,
  recibo          text not null default '' check (recibo = upper(trim(recibo)) and length(recibo) <= 20),
  efectivo        text not null default '' check (efectivo = upper(trim(efectivo)) and length(efectivo) <= 20),
  grupo           text check (grupo is null or grupo in ('operario', 'administrativo', 'direccion')),
  familia         text check (familia is null or length(trim(familia)) between 1 and 40),
  activa          boolean not null default true,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  unique (recibo, efectivo),
  check (recibo <> '' or efectivo <> '')
);

alter table public.rrhh_categoria_mix enable row level security;
drop policy if exists rrhh_categoria_mix_sel on public.rrhh_categoria_mix;
drop policy if exists rrhh_categoria_mix_ins on public.rrhh_categoria_mix;
drop policy if exists rrhh_categoria_mix_upd on public.rrhh_categoria_mix;
create policy rrhh_categoria_mix_sel on public.rrhh_categoria_mix for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_categoria_mix_ins on public.rrhh_categoria_mix for insert to authenticated with check (public.rrhh_puede_editar('config'));
create policy rrhh_categoria_mix_upd on public.rrhh_categoria_mix for update to authenticated using (public.rrhh_puede_editar('config')) with check (public.rrhh_puede_editar('config'));
revoke all on public.rrhh_categoria_mix from anon;
grant select, insert, update on public.rrhh_categoria_mix to authenticated;

insert into public.rrhh_categoria_mix (recibo, efectivo, grupo, familia, activa) values
  ('CEO',    'NOUSAR',    'direccion',      'Dirección',             true),
  ('COO I',  'COO I',     'administrativo', 'Administrativo',        true),
  ('COO II', 'COO II',    'administrativo', 'Administrativo',        true),
  ('COO V',  'COO V',     'administrativo', 'Administrativo',        true),
  ('INT I',  'INT I',     'administrativo', 'Administrativo',        true),
  ('INT II', 'INT II',    'administrativo', 'Administrativo',        true),
  ('INT III','INT III',   'administrativo', 'Administrativo',        true),
  ('AVZ I',  'AVZ I',     'administrativo', 'Administrativo',        true),
  ('PPT',    'PPT',       'administrativo', 'Administrativo',        true),
  ('LIM',    'MAES',      'operario',       'Maestranza y limpieza', true),
  ('SPROC1', 'SUPERV2',   'operario',       'Supervisor',            true),
  ('SPROC2', 'SUPERV2',   'operario',       'Supervisor',            true),
  ('SPROC3', 'SUPERV2',   'operario',       'Supervisor',            true),
  ('SPROY2', 'SUPERV1',   'operario',       'Supervisor',            true),
  ('OFI',    'INTERMED1', 'operario',       'Oficial',               true),
  ('OFM',    'INTERMED1', 'operario',       'Oficial',               true),
  ('OMS',    'INTERMED1', 'operario',       'Oficial',               true),
  ('OEM',    'INTERMED2', 'operario',       'Operario',              true),
  ('MOF',    'MOF',       'operario',       'Operario',              true),
  ('MOF',    '',          'operario',       'Operario',              true)
on conflict (recibo, efectivo) do nothing;

commit;

-- Verificación (solo lectura): 20 combinaciones
select count(*) as combinaciones_20_esperadas from public.rrhh_categoria_mix;
