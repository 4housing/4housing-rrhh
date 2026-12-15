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

test('armarEmision: concepto de Tango por grupo y tipo, mes de pago y total', () => {
  const filas = [{ legajo: 5, grupo: 'administrativo', importe: 100.004 }, { legajo: 6, grupo: 'operario', importe: 50 }, { legajo: 7, grupo: 'operario', importe: 0 }];
  const e = B.armarEmision({ numBono: 9, nombre: 'Montaje X', proyecto: '', tipo: 'montaje', mes: '2026-12', conceptoAdm: '55015', fuera: false, filas });
  assert.deepEqual(e.personas, [{ num_bono: 9, legajo: 5, importe: 100, concepto: 55015 }, { num_bono: 9, legajo: 6, importe: 50, concepto: 55025 }]);
  assert.equal(e.bono.monto, 150); assert.equal(e.bono.periodo_hasta, '2026-12'); assert.equal(e.bono.proyecto, 'Montaje X'); assert.equal(e.bono.pagado_fuera_tango, false); assert.equal(e.bono.origen, 'app');
  const pv = B.armarEmision({ numBono: 9, nombre: 'X', tipo: 'posventa', mes: '2026-12', conceptoAdm: 55020, fuera: true, filas });
  assert.deepEqual(pv.personas.map(p => p.concepto), [55020, 55029]); assert.equal(pv.bono.pagado_fuera_tango, true);
  assert.ok(B.armarEmision({ numBono: 9, nombre: 'X', tipo: 'posventa', mes: '2026-12', conceptoAdm: 55015, filas }).error);
  assert.ok(B.armarEmision({ numBono: 9, nombre: 'X', tipo: 'montaje', mes: '2026-12', conceptoAdm: 55016, filas }).error);
  assert.ok(B.armarEmision({ numBono: 9, nombre: 'X', tipo: 'montaje', mes: '', conceptoAdm: 55015, filas }).error);
  assert.ok(B.armarEmision({ numBono: 9, nombre: 'X', tipo: 'montaje', mes: '2026-12', conceptoAdm: 55015, filas: [{ legajo: 7, grupo: 'operario', importe: 0 }] }).error);
});
