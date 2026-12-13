-- =====================================================================
-- RRHH · paso 26 · Feriado que NO rige en Neuquén (HOR_NQN): 11/11/2026 (feriado de CABA y Buenos Aires)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML.
--
-- Qué hace: agrega la fecha '2026-11-11' a la lista `noFeriados` de la definición del horario HOR_NQN (rrhh_horarios.definicion, jsonb).
-- La app trata esa fecha como día común para quien tenga ese horario (el recibo la liquidó como día normal trabajado) y como feriado para el resto.
-- No toca ninguna otra tabla ni ningún dato personal. Se puede volver a correr: no duplica la fecha.
-- Reversible: update public.rrhh_horarios set definicion = definicion - 'noFeriados' where codigo = 'HOR_NQN';
-- =====================================================================
begin;
update public.rrhh_horarios
   set definicion = jsonb_set(definicion, '{noFeriados}', coalesce(definicion->'noFeriados', '[]'::jsonb) || '["2026-11-11"]'::jsonb)
 where codigo = 'HOR_NQN'
   and not (coalesce(definicion->'noFeriados', '[]'::jsonb) @> '["2026-11-11"]'::jsonb);
commit;
select codigo, definicion->'noFeriados' as no_feriados from public.rrhh_horarios where codigo = 'HOR_NQN';
