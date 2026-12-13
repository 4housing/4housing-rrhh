-- =====================================================================
-- RRHH · paso 34 · escala NQN: parámetros del recibo por mes (valor hora, mejora por hora y presentismo)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, DESPUÉS de rrhh_32_escala_nqn.sql y ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · rrhh_escala_nqn: agrega hora_recibo (valor hora UOM del recibo), mejora_hora («a cuenta de futuros aumentos», por hora) y presentismo_quincena.
--   · jornal_efectivo pasa a poder estar vacío (enero: hay recibo pero no se conoce el jornal de efectivo).
--   · No guarda datos por persona. Mismas políticas de acceso (authenticated, sección «costos»).
-- Reversible: alter table public.rrhh_escala_nqn drop column hora_recibo, drop column mejora_hora, drop column presentismo_quincena;
-- =====================================================================
begin;
alter table public.rrhh_escala_nqn add column if not exists hora_recibo numeric(14,2);
alter table public.rrhh_escala_nqn add column if not exists mejora_hora numeric(14,2);
alter table public.rrhh_escala_nqn add column if not exists presentismo_quincena numeric(14,2);
alter table public.rrhh_escala_nqn alter column jornal_efectivo drop not null;
alter table public.rrhh_escala_nqn drop constraint if exists rrhh_escala_nqn_algun_valor;
alter table public.rrhh_escala_nqn add constraint rrhh_escala_nqn_algun_valor check (jornal_efectivo is not null or hora_recibo is not null);
commit;

-- Verificación (solo lectura): 3 columnas
select count(*) as columnas_3_esperadas from information_schema.columns
 where table_schema='public' and table_name='rrhh_escala_nqn' and column_name in ('hora_recibo','mejora_hora','presentismo_quincena');
