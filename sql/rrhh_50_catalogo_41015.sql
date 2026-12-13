-- RRHH · 50: concepto 41015 (Gratificación extraordinaria no remunerativa de noviembre 2026), que no estaba en el catálogo.
-- Se carga como COSTO con reparto fijo mensual, igual que 41014 y los demás meses (a confirmar con administración).
-- Sin esto, Ausentismo lo deja en «Otros sin tratamiento». No pisa lo ya cargado.
insert into public.rrhh_conceptos (nro_concepto, empresa, descripcion, grupo_sistema, agrupador, trata, es_hora, tipo_hora, prorrateo)
values ('41015', '4H', 'Gratif Extraord No Remun Noviembre ´26', 'No Remunerativo', 'SUELDO', 'costo', false, null, 'fijo_mensual')
on conflict do nothing;

-- Verificación (solo lectura): esperado 1 fila 41015 | costo | fijo_mensual
select nro_concepto, empresa, descripcion, trata, prorrateo from public.rrhh_conceptos where nro_concepto = '41015';
