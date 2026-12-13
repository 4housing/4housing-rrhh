-- RRHH · 76: concepto 91000 (Devolución Imp. Ganancias), que no estaba en el catálogo.
-- Es la devolución de lo retenido por Ganancias (90000): se le retuvo, se pagó, se le devolvió y se compensó contra lo que se paga a
-- AFIP/SUSS. No es un gasto de la empresa: se carga con tratamiento «excluir» (decisión de administración). Tango lo informa como
-- «No Remunerativo». Sin esto, Controles avisa «conceptos sin catalogar (91000)» y el costo del mes no se guarda.
-- No pisa lo ya cargado. Sin importes ni datos personales. Se corre a mano, antes del deploy.
-- Reversible: delete from public.rrhh_conceptos where nro_concepto = '91000' and empresa = '4H';
insert into public.rrhh_conceptos (nro_concepto, empresa, descripcion, grupo_sistema, agrupador, trata, es_hora, tipo_hora, prorrateo)
values ('91000', '4H', 'Devolución Imp. Ganancias', 'No Remunerativo', 'APORTES', 'excluir', false, null, null)
on conflict do nothing;

-- Verificación (solo lectura): esperado 1 fila 91000 | No Remunerativo | excluir
select nro_concepto, empresa, descripcion, grupo_sistema, trata from public.rrhh_conceptos where nro_concepto = '91000';
