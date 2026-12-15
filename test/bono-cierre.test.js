// Aprobación y cierre del precálculo de bono. Datos SINTÉTICOS (inventados). node --test test/bono-cierre.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const B = require('../js/rrhh-bono-proyecto.js');
test('aprobar: dentro de presupuesto (o sin presupuesto cargado) pasa; fuera de presupuesto exige nota; sin personas no', () => {
  assert.deepEqual(B.validarAprobacion({ entra: true }, '', 3), { ok: true, fueraDePresupuesto: false });
  assert.deepEqual(B.validarAprobacion(null, '', 3), { ok: true, fueraDePresupuesto: false });
  assert.match(B.validarAprobacion({ entra: false }, '  ', 3).error, /nota/);
  assert.deepEqual(B.validarAprobacion({ entra: false }, 'lo autoriza dirección', 3), { ok: true, fueraDePresupuesto: true });
  assert.match(B.validarAprobacion({ entra: true }, '', 0).error, /personas/);
});
test('fechas: se usan las reales solo si se piden y están completas; si no, las previstas', () => {
  const p = { llegada: '2026-11-02', salida: '2026-11-08', horas_extra: 2, real_llegada: '2026-11-03', real_salida: '2026-11-10', real_horas_extra: 5 };
  assert.deepEqual(B.fechasDe(p, true), { llegada: '2026-11-03', salida: '2026-11-10', horasExtra: 5, real: true });
  assert.deepEqual(B.fechasDe(p, false), { llegada: '2026-11-02', salida: '2026-11-08', horasExtra: 2, real: false });
  assert.equal(B.fechasDe({ ...p, real_salida: null }, true).real, false);
});
test('cierre: lista a quién le falta confirmar; valida las fechas reales', () => {
  assert.deepEqual(B.pendientesCierre([{ legajo: 1, real_llegada: '2026-11-02', real_salida: '2026-11-03' }, { legajo: 2, real_llegada: null, real_salida: null }]), [2]);
  assert.deepEqual(B.validarReal({ llegada: '2026-11-02', salida: '2026-11-05', horasExtra: '1,5' }), { real_llegada: '2026-11-02', real_salida: '2026-11-05', real_horas_extra: 1.5 });
  assert.match(B.validarReal({ llegada: '2026-11-06', salida: '2026-11-05' }).error, /anterior/);
  assert.match(B.validarReal({ llegada: '', salida: '2026-11-05' }).error, /Faltan/);
});
