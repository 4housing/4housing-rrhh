-- =====================================================================
-- RRHH · Bonos de proyecto: emisión del montaje cerrado hacia el histórico de bonos.
--   · rrhh_bonoproy.emitido_num_bono: número del bono del histórico (rrhh_bonos) que se generó al emitir; emitido_en / emitido_por: cuándo y quién.
--     Sirve para no emitir dos veces el mismo montaje. Si el bono se borra del histórico, la marca se limpia sola (on delete set null).
-- No lleva datos. Idempotente. Correr ENTERO en el SQL Editor de Supabase, ANTES de publicar el HTML.
-- Reversible: alter table public.rrhh_bonoproy drop column emitido_num_bono, drop column emitido_en, drop column emitido_por;
-- =====================================================================
alter table public.rrhh_bonoproy add column if not exists emitido_num_bono integer references public.rrhh_bonos(num_bono) on delete set null;
alter table public.rrhh_bonoproy add column if not exists emitido_en timestamptz;
alter table public.rrhh_bonoproy add column if not exists emitido_por uuid;

-- Comprobación (debería devolver 3):
select count(*) as columnas from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_bonoproy' and column_name in ('emitido_num_bono', 'emitido_en', 'emitido_por');
