-- RRHH · 75: vacaciones no gozadas (50000) y SAC s/vacaciones no gozadas (50010) pasan a «No Remunerativo».
-- Motivo: en el informe de Tango de noviembre 2026 ambos conceptos vienen como «No Remunerativo», pero el catálogo los tenía como
-- «Haberes». Eso inflaba «Remuneraciones» en Controles (control contra el F.931) por el importe de esos dos conceptos.
-- No cambia el tratamiento (trata sigue como esté: pendiente de definir), solo el grupo del sistema. Sin importes ni datos personales.
-- Solo toca filas que hoy estén en «Haberes»: si ya se corrigió a mano, no hace nada. Se corre a mano, antes del deploy.
-- Reversible: update public.rrhh_conceptos set grupo_sistema = 'Haberes' where nro_concepto in ('50000','50010') and empresa = '4H';

-- 1) Antes (solo lectura): esperado 2 filas, grupo_sistema = Haberes
select nro_concepto, empresa, descripcion, grupo_sistema, trata from public.rrhh_conceptos
 where nro_concepto in ('50000','50010') and empresa = '4H' order by 1;

-- 2) Cambio
update public.rrhh_conceptos set grupo_sistema = 'No Remunerativo'
 where nro_concepto in ('50000','50010') and empresa = '4H' and grupo_sistema = 'Haberes';

-- 3) Verificación (solo lectura): esperado 2 filas, grupo_sistema = No Remunerativo
select nro_concepto, empresa, descripcion, grupo_sistema, trata from public.rrhh_conceptos
 where nro_concepto in ('50000','50010') and empresa = '4H' order by 1;
