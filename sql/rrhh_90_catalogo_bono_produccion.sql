-- RRHH · 90: conceptos de BONO DE PRODUCCIÓN, con el mismo formato que montaje y postventa (uno para administrativos y otro para operarios).
--   55021 «Bono Producción - ADM» y 55026 «Bono Producción - OPE», en el efectivo (4H_OC), tratados como bono de proyecto.
-- Son códigos PROPIOS de la app: Tango no los tiene (se eligieron números que no usa ni Tango ni el diccionario). Si algún día se crean en Tango, usar los mismos.
-- Sin importes ni datos personales. No pisa lo ya cargado. Se corre a mano en el SQL Editor de Supabase, antes de publicar el HTML.
-- Reversible: delete from public.rrhh_conceptos where empresa = '4H_OC' and nro_concepto in ('55021','55026');
insert into public.rrhh_conceptos (nro_concepto, empresa, descripcion, grupo_sistema, agrupador, trata, es_hora, tipo_hora, prorrateo)
values ('55021', '4H_OC', 'Bono Producción - ADM', 'No Remunerativo', 'BONOS', 'directo_proyecto', false, null, null),
       ('55026', '4H_OC', 'Bono Producción - OPE', 'No Remunerativo', 'BONOS', 'directo_proyecto', false, null, null)
on conflict do nothing;

-- Verificación (solo lectura): esperado 2 filas, las dos «Bono Producción», No Remunerativo | directo_proyecto.
-- Si alguna trae OTRO nombre, ese número ya estaba usado: avisar antes de publicar.
select nro_concepto, empresa, descripcion, grupo_sistema, agrupador, trata from public.rrhh_conceptos where empresa = '4H_OC' and nro_concepto in ('55021','55026') order by 1;
