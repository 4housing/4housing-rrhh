-- RRHH · 78: conceptos 55017 («Sábado NQN») y 55031 («Feriado trabajado 1/2 J»), que Tango liquida en 4H_OC y no estaban en el catálogo.
-- Sin esto, «Costo por empleado» avisa «conceptos sin catalogar (4H_OC:55017, 4H_OC:55031)», sus importes no entran al costo y el cierre se frena.
-- Se catalogan igual que sus «hermanos»: 55017 como 55013 (Sábado Taller: COPAR, costo, directo) y 55031 como 55030 (Feriado Trabajado: SUELDO, costo, directo).
-- Es una decisión de tratamiento (costo) que confirma administración. No pisa lo ya cargado. Sin importes ni datos personales. Se corre a mano, antes del deploy.
-- Reversible: delete from public.rrhh_conceptos where empresa = '4H_OC' and nro_concepto in ('55017','55031');
insert into public.rrhh_conceptos (nro_concepto, empresa, descripcion, grupo_sistema, agrupador, trata, es_hora, tipo_hora, prorrateo)
values ('55017', '4H_OC', 'Sábado NQN', 'No Remunerativo', 'COPAR', 'costo', false, null, 'directo'),
       ('55031', '4H_OC', 'Feriado trabajado 1/2 J', 'No Remunerativo', 'SUELDO', 'costo', false, null, 'directo')
on conflict do nothing;

-- Verificación (solo lectura): esperado 2 filas, ambas No Remunerativo | costo
select nro_concepto, empresa, descripcion, grupo_sistema, agrupador, trata from public.rrhh_conceptos where empresa = '4H_OC' and nro_concepto in ('55017','55031') order by 1;
