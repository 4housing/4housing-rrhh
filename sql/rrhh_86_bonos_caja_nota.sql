-- =====================================================================
-- RRHH · Bonos: nota de caja por bono.
--   · rrhh_bonos.caja_nota: texto libre para explicar la diferencia entre el bono y lo que salió de la caja
--     (pagos en dos etapas, una parte liquidada por Tango, redondeos…). Se carga desde Bonos › «Por bono».
--   · La «Caja pagada» (columna caja, ya existente) y la marca «Pagado por» pasan a editarse desde la pantalla; no hace falta nada más.
-- No lleva datos. Idempotente. Correr ENTERO en el SQL Editor de Supabase, ANTES de publicar el HTML.
-- Reversible: alter table public.rrhh_bonos drop column caja_nota;
-- =====================================================================
alter table public.rrhh_bonos add column if not exists caja_nota text check (caja_nota is null or length(caja_nota) <= 300);

-- Comprobación (debería devolver 1):
select count(*) as columna from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_bonos' and column_name = 'caja_nota';
