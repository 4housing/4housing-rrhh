-- =====================================================================
-- RRHH · paso 12 · Bonos de proyecto: evaluación al volver del montaje
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_11_bonos_proyecto.sql y ANTES de publicar el HTML.
--
-- Qué hace (solo agrega columnas; no borra ni cambia datos)
--   · rrhh_bonoproy: pesos de los 4 criterios (por defecto 40 / 40 / 10 / 10, como el documento de lineamientos). Deben sumar 100.
--   · rrhh_bonoproy_persona: nota de 0 a 100 de cada criterio (vacía = sin evaluar), observaciones y quién/cuándo evaluó.
--   · Las notas son SUPUESTO de diseño (escala 0–100, una nota por persona): a confirmar con RRHH. Ver docs/diseno-bonos.md.
--   · Mismas políticas (RLS authenticated, sección «costos») que las tablas existentes: no se tocan.
-- Reversible: alter table ... drop column (ver nombres abajo).
-- =====================================================================
begin;

alter table public.rrhh_bonoproy
  add column if not exists peso_plan numeric(5,2) not null default 40,
  add column if not exists peso_calidad numeric(5,2) not null default 40,
  add column if not exists peso_herramientas numeric(5,2) not null default 10,
  add column if not exists peso_compromiso numeric(5,2) not null default 10;
alter table public.rrhh_bonoproy drop constraint if exists rrhh_bonoproy_pesos_100;
alter table public.rrhh_bonoproy add constraint rrhh_bonoproy_pesos_100
  check (peso_plan >= 0 and peso_calidad >= 0 and peso_herramientas >= 0 and peso_compromiso >= 0
         and peso_plan + peso_calidad + peso_herramientas + peso_compromiso = 100);

alter table public.rrhh_bonoproy_persona
  add column if not exists eval_plan numeric(5,2) check (eval_plan between 0 and 100),
  add column if not exists eval_calidad numeric(5,2) check (eval_calidad between 0 and 100),
  add column if not exists eval_herramientas numeric(5,2) check (eval_herramientas between 0 and 100),
  add column if not exists eval_compromiso numeric(5,2) check (eval_compromiso between 0 and 100),
  add column if not exists eval_obs text,
  add column if not exists eval_por uuid,
  add column if not exists eval_en timestamptz;

commit;

-- Verificación (solo lectura): 4 columnas de peso + 7 de evaluación = 11
select count(*) as columnas_11_esperadas from information_schema.columns
 where table_schema='public' and ((table_name='rrhh_bonoproy' and column_name like 'peso\_%' escape '\')
    or (table_name='rrhh_bonoproy_persona' and column_name like 'eval\_%' escape '\'));
