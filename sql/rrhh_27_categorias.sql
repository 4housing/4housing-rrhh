-- =====================================================================
-- RRHH · paso 27 · Categorías: catálogo unificado y dos categorías por persona (recibo y efectivo) + familia
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML.
--
-- Qué hace (solo agrega; no borra ni cambia datos)
--   · rrhh_categorias: el catálogo de categorías de las dos bases de Tango (4Commerce = recibo y 4Commerce Orden de Compra = efectivo) en una sola lista:
--       código, descripción, en qué sistema existe, grupo (operario / administrativo / dirección), familia (opcional, para agrupar en reportes) y si está activa.
--       Semilla: solo códigos y nombres de categorías (sin sueldos, sin nombres de personas).
--   · rrhh_empleados.categoria_recibo y categoria_efectivo: la categoría de cada persona en cada sistema (pueden ser distintas).
--       En efectivo, INTERMED1 / INTERMED2 / SUPERV1 / SUPERV2 / MAES son los grupos de coparticipación de operarios.
--   · RLS solo authenticated, nunca anon. Ver: sección «liquidación». Editar: sección «config». Sin borrado: una categoría se desactiva.
-- Reversible: drop table public.rrhh_categorias; alter table public.rrhh_empleados drop column categoria_recibo, drop column categoria_efectivo;
-- =====================================================================
begin;

create table if not exists public.rrhh_categorias (
  codigo          text primary key check (codigo = upper(trim(codigo)) and length(codigo) between 1 and 20),
  descripcion     text not null check (length(trim(descripcion)) between 2 and 80),
  en_recibo       boolean not null default false,
  en_efectivo     boolean not null default false,
  grupo           text check (grupo is null or grupo in ('operario', 'administrativo', 'direccion')),
  familia         text check (familia is null or length(trim(familia)) between 1 and 40),
  activa          boolean not null default true,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);

alter table public.rrhh_empleados add column if not exists categoria_recibo text;
alter table public.rrhh_empleados add column if not exists categoria_efectivo text;

alter table public.rrhh_categorias enable row level security;
drop policy if exists rrhh_categorias_sel on public.rrhh_categorias;
drop policy if exists rrhh_categorias_ins on public.rrhh_categorias;
drop policy if exists rrhh_categorias_upd on public.rrhh_categorias;
create policy rrhh_categorias_sel on public.rrhh_categorias for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_categorias_ins on public.rrhh_categorias for insert to authenticated with check (public.rrhh_puede_editar('config'));
create policy rrhh_categorias_upd on public.rrhh_categorias for update to authenticated using (public.rrhh_puede_editar('config')) with check (public.rrhh_puede_editar('config'));
revoke all on public.rrhh_categorias from anon;
grant select, insert, update on public.rrhh_categorias to authenticated;

-- Semilla (códigos y nombres de los catálogos de Tango; la familia y el grupo son una propuesta que se edita en la pantalla)
insert into public.rrhh_categorias (codigo, descripcion, en_recibo, en_efectivo, grupo, familia, activa) values
  ('DIR',       'Dirección',                          true,  true,  'direccion',      'Dirección',      true),
  ('CEO',       'Dirección (código viejo)',           true,  false, 'direccion',      'Dirección',      true),
  ('GER',       'Gerencia',                           true,  false, 'direccion',      'Dirección',      true),
  ('TRA',       'Trainee',                            true,  false, 'administrativo', 'Administrativo', true),
  ('TRAINEE',   'Trainee',                            false, true,  'administrativo', 'Administrativo', true),
  ('PPT',       'Principiante',                       true,  true,  'administrativo', 'Administrativo', true),
  ('INT I',     'Intermedio I',                       true,  true,  'administrativo', 'Administrativo', true),
  ('INT II',    'Intermedio II',                      true,  true,  'administrativo', 'Administrativo', true),
  ('INT III',   'Intermedio III',                     true,  true,  'administrativo', 'Administrativo', true),
  ('AVZ I',     'Avanzado I',                         true,  true,  'administrativo', 'Administrativo', true),
  ('AVZ II',    'Avanzado II',                        true,  true,  'administrativo', 'Administrativo', true),
  ('COO I',     'Coordinación I',                     true,  true,  'administrativo', 'Administrativo', true),
  ('COO II',    'Coordinación II',                    true,  true,  'administrativo', 'Administrativo', true),
  ('COO III',   'Coordinación III',                   true,  true,  'administrativo', 'Administrativo', true),
  ('COO IV',    'Coordinación IV',                    true,  true,  'administrativo', 'Administrativo', true),
  ('COO V',     'Coordinación V',                     true,  true,  'administrativo', 'Administrativo', true),
  ('OP',        'Operario',                           true,  true,  'operario',       'Operario',       true),
  ('OPC',       'Operario calificado',                true,  true,  'operario',       'Operario',       true),
  ('MOF',       'Medio oficial',                      true,  true,  'operario',       'Operario',       true),
  ('OPE',       'Operario especializado',             true,  true,  'operario',       'Operario',       true),
  ('OEM',       'Operario especializado múltiple',    true,  true,  'operario',       'Operario',       true),
  ('OFI',       'Oficial',                            true,  true,  'operario',       'Oficial',        true),
  ('OFM',       'Oficial múltiple',                   true,  true,  'operario',       'Oficial',        true),
  ('OMS',       'Oficial múltiple superior',          true,  true,  'operario',       'Oficial',        true),
  ('SPROC1',    'Supervisor de procesos 1',           true,  true,  'operario',       'Supervisor',     true),
  ('SPROC2',    'Supervisor de procesos 2',           true,  true,  'operario',       'Supervisor',     true),
  ('SPROC3',    'Supervisor de procesos 3',           true,  true,  'operario',       'Supervisor',     true),
  ('SPROY1',    'Supervisor de proyectos 1',          true,  true,  'operario',       'Supervisor',     true),
  ('SPROY2',    'Supervisor de proyectos 2',          true,  true,  'operario',       'Supervisor',     true),
  ('SPROY3',    'Supervisor de proyectos 3',          true,  true,  'operario',       'Supervisor',     true),
  ('LIM',       'Limpieza',                           true,  true,  'operario',       'Maestranza y limpieza', true),
  ('INTERMED1', 'Oficiales (grupo de copar)',         false, true,  'operario',       'Oficial',        true),
  ('INTERMED2', 'Operarios (grupo de copar)',         false, true,  'operario',       'Operario',       true),
  ('SUPERV1',   'Supervisores de proyecto (grupo de copar)', false, true, 'operario', 'Supervisor',     true),
  ('SUPERV2',   'Supervisores de área (grupo de copar)',     false, true, 'operario', 'Supervisor',     true),
  ('MAES',      'Maestranza (grupo de copar)',        false, true,  'operario',       'Maestranza y limpieza', true),
  ('MAEST',     'Maestranza',                         false, true,  'operario',       'Maestranza y limpieza', true),
  -- códigos «NO USAR» que figuran en Tango: se dejan inactivos para que las personas que los tienen se vean y se reasignen
  ('COO',       'NO USAR (recibo)',                   true,  false, null, null, false),
  ('INT',       'NO USAR (recibo)',                   true,  false, null, null, false),
  ('NOUSAR',    'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NUSAR',     'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NUSA',      'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NUS',       'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NU',        'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NUI',       'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NUII',      'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NUIII',     'NO USAR (efectivo)',                 false, true,  null, null, false),
  ('NUIV',      'NO USAR (efectivo)',                 false, true,  null, null, false)
on conflict (codigo) do nothing;

commit;

-- Verificación (solo lectura): tabla, 2 columnas nuevas y cantidad de categorías sembradas
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'rrhh_categorias') as tabla_1_esperada,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_empleados' and column_name in ('categoria_recibo', 'categoria_efectivo')) as columnas_2_esperadas,
       (select count(*) from public.rrhh_categorias) as categorias_sembradas;
