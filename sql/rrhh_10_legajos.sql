-- =====================================================================
-- RRHH · paso 10 · altas y antigüedad de los legajos (base para las vacaciones)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, DESPUÉS de rrhh_01_tablas.sql.
--
-- Qué hace
--   · Agrega a rrhh_empleados (el padrón, que ya existe) las fechas que RRHH revisa y ajusta: alta original (la más antigua, con la antigüedad reconocida),
--     última alta, ingreso que informa Tango (para marcar diferencias), fecha de egreso, y quién y cuándo ajustó las altas.
--   · No crea tablas nuevas. Solo guarda fechas: NO guarda D.N.I., C.U.I.L., domicilio, teléfono, correo ni datos bancarios.
--   · Las políticas de acceso no cambian: ver = cualquier acceso a RRHH; editar = sección «config» (la misma de rrhh_empleados).
-- Reversible: alter table public.rrhh_empleados drop column alta_original, drop column ultima_alta, drop column alta_tango, drop column fecha_egreso, drop column alta_ajustada_por, drop column alta_ajustada_en;
-- =====================================================================
alter table public.rrhh_empleados add column if not exists alta_original date;
alter table public.rrhh_empleados add column if not exists ultima_alta date;
alter table public.rrhh_empleados add column if not exists alta_tango date;
alter table public.rrhh_empleados add column if not exists fecha_egreso date;
alter table public.rrhh_empleados add column if not exists alta_ajustada_por uuid;
alter table public.rrhh_empleados add column if not exists alta_ajustada_en timestamptz;
alter table public.rrhh_empleados drop constraint if exists rrhh_empleados_altas_check;
alter table public.rrhh_empleados add constraint rrhh_empleados_altas_check check (alta_original is null or ultima_alta is null or alta_original <= ultima_alta);
