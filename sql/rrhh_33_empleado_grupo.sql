-- =====================================================================
-- RRHH · paso 33 · grupo de cada persona, definido a mano en la app (Legajos → Editar)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · Agrega rrhh_empleados.grupo: operario | operario_nqn | administrativo | direccion. Vacío = el grupo se deduce de la categoría (como hasta ahora).
--   · Sirve para lo que no depende de la categoría sino de dónde trabaja la persona (p. ej. Operario NQN, que no cobra copar).
--   · No cambia las políticas de acceso (ver = acceso a RRHH; editar = sección «config»). No guarda datos personales.
-- Reversible: alter table public.rrhh_empleados drop column grupo;
-- =====================================================================
alter table public.rrhh_empleados add column if not exists grupo text;
alter table public.rrhh_empleados drop constraint if exists rrhh_empleados_grupo_check;
alter table public.rrhh_empleados add constraint rrhh_empleados_grupo_check check (grupo is null or grupo in ('operario','operario_nqn','administrativo','direccion'));

-- Verificación (solo lectura): 1 columna
select count(*) as columna_1_esperada from information_schema.columns
 where table_schema='public' and table_name='rrhh_empleados' and column_name='grupo';
