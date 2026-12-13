-- =====================================================================
-- RRHH · paso 9 · resolución de anomalías de fichadas (fichada única, llegada tarde, salida temprana)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, DESPUÉS de rrhh_06_fichadas.sql.
--
-- Qué hace
--   · Agrega cuatro columnas a rrhh_partes_dia (la revisión de cada persona y día): cómo se resolvió la anomalía
--     (completada / justificada / rechazada), el motivo, quién la autorizó (nombre del supervisor, lo registra RRHH
--     hasta que los supervisores entren a la app) y la fecha de la autorización, más quién y cuándo la resolvió en la app.
--   · No crea tablas nuevas. No guarda sueldos, C.U.I.L., teléfono ni correo. Las políticas de acceso (RLS) de la tabla no cambian.
-- Reversible: alter table public.rrhh_partes_dia drop column resolucion, drop column motivo, drop column autorizo, drop column autorizo_fecha, drop column resuelto_por, drop column resuelto_en;
-- =====================================================================
alter table public.rrhh_partes_dia add column if not exists resolucion text check (resolucion is null or resolucion in ('completada', 'justificada', 'no_justificada'));
alter table public.rrhh_partes_dia add column if not exists motivo text check (motivo is null or length(motivo) <= 200);
alter table public.rrhh_partes_dia add column if not exists autorizo text check (autorizo is null or length(autorizo) <= 100);
alter table public.rrhh_partes_dia add column if not exists autorizo_fecha date;
alter table public.rrhh_partes_dia add column if not exists resuelto_por uuid;
alter table public.rrhh_partes_dia add column if not exists resuelto_en timestamptz;
