-- =====================================================================
-- RRHH · Bonos de proyecto: aprobación y cierre con los días reales.
--   · rrhh_bonoproy.estado admite además 'cerrado' (precalculo → aprobado → cerrado).
--   · rrhh_bonoproy: aprobado_por / aprobado_en / aprobado_nota (la nota es obligatoria en pantalla si se aprueba por encima del
--     presupuesto de bono) y cerrado_por / cerrado_en.
--   · rrhh_bonoproy_persona: real_llegada / real_salida / real_horas_extra = los días que la persona estuvo de verdad, confirmados
--     por el supervisor al volver (no dependen de las fichadas). Con ellos se recalculan el bono y el costo.
-- No lleva datos. Idempotente. Correr ENTERO en el SQL Editor de Supabase, ANTES de publicar el HTML.
-- Reversible: volver el check a ('precalculo','aprobado') y hacer drop de las columnas agregadas.
-- =====================================================================
-- El check de «estado» se creó junto con la columna (sql/rrhh_11): se busca por definición, sin depender de su nombre.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.rrhh_bonoproy'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%estado%'
  loop execute format('alter table public.rrhh_bonoproy drop constraint %I', c.conname); end loop;
end $$;
alter table public.rrhh_bonoproy add constraint rrhh_bonoproy_estado_check check (estado in ('precalculo','aprobado','cerrado'));

alter table public.rrhh_bonoproy add column if not exists aprobado_por uuid;
alter table public.rrhh_bonoproy add column if not exists aprobado_en timestamptz;
alter table public.rrhh_bonoproy add column if not exists aprobado_nota text;
alter table public.rrhh_bonoproy add column if not exists cerrado_por uuid;
alter table public.rrhh_bonoproy add column if not exists cerrado_en timestamptz;

alter table public.rrhh_bonoproy_persona add column if not exists real_llegada date;
alter table public.rrhh_bonoproy_persona add column if not exists real_salida date;
alter table public.rrhh_bonoproy_persona add column if not exists real_horas_extra numeric(6,2) check (real_horas_extra is null or real_horas_extra >= 0);
alter table public.rrhh_bonoproy_persona drop constraint if exists rrhh_bonoproy_persona_real_fechas_check;
alter table public.rrhh_bonoproy_persona add constraint rrhh_bonoproy_persona_real_fechas_check check (real_llegada is null or real_salida is null or real_salida >= real_llegada);

-- Comprobación (debería devolver 8):
select count(*) as columnas from information_schema.columns where table_schema = 'public'
  and ((table_name = 'rrhh_bonoproy' and column_name in ('aprobado_por','aprobado_en','aprobado_nota','cerrado_por','cerrado_en'))
    or (table_name = 'rrhh_bonoproy_persona' and column_name in ('real_llegada','real_salida','real_horas_extra')));
