const test = require('node:test'), assert = require('node:assert');
const N = require('../js/rrhh-nqn.js');
// datos SINTÉTICOS (no son valores reales)
const resumen = [
  ['Resumen'], ['nota'], ['POR QUINCENA'],
  ['Quincena', 'Mes', 'Días háb.', 'Jornal Base ($)', 'Var % Jornal', 'Var acum.', 'Neto Recibo total ($)', 'Neto Efectivo total ($)', 'Total ($)'],
  ['2030-01 1Q', '2030-01', 10, 1000, '', 0, 300, 600, 900],
  ['2030-01 2Q', '2030-01', 11, 1000, 0, 0, 330, 660, 990],
  ['2030-02 1Q', '2030-02', 11, 1100, 0.1, 0.1, 340, 700, 1040],
  ['2030-03 1Q', '2030-03', 10, 1100, 0, 0.1, 350, 710, 1060],
  [], ['POR MES'],
  ['Mes', 'Jornal Base al cierre ($)', 'Var % Jornal'],
  ['2030-01', 1000, ''], ['2030-02', 1100, 0.1], ['2030-03', 1100, 0],
  [], ['DETALLE POR EMPLEADO'],
  ['Quincena', 'Mes', 'Legajo', 'Apellido Nombre', 'Días háb.'],
  ['2030-01 1Q', '2030-01', 1, 'X', 10], ['2030-01 1Q', '2030-01', 2, 'Y', 10], ['2030-01 2Q', '2030-01', 1, 'X', 11], ['2030-02 1Q', '2030-02', 1, 'X', 11], ['2030-03 1Q', '2030-03', 1, 'X', 10]];
const hoja1 = [[200, 'Base mensual'], [100, 'Base Quincenal'], [40, 'Recibo'], [60, 'Efectivo']];
test('leer: meses, quincenas, base y personas por quincena', () => {
  const L = N.leer(resumen, hoja1, '2030-12');
  assert.deepEqual(L.errores, []);
  assert.deepEqual(L.meses.map(m => [m.periodo, m.jornal_efectivo]), [['2030-01', 1000], ['2030-02', 1100], ['2030-03', 1100]]);
  assert.equal(L.quincenas.length, 4);
  assert.equal(L.quincenas[0].personas, 2); assert.equal(L.quincenas[1].personas, 1);
  assert.deepEqual(L.base, { recibo: 40, efectivo: 60, dias: 11 });
});
test('leer: no carga meses posteriores a hoy y avisa si falta Hoja1', () => {
  const L = N.leer(resumen, null, '2030-02');
  assert.deepEqual(L.meses.map(m => m.periodo), ['2030-01', '2030-02']); assert.equal(L.quincenas.length, 3);
  assert.ok(L.avisos.length === 1 && L.base === null);
});
test('leer: errores claros', () => {
  assert.ok(N.leer(null).errores.length); assert.ok(N.leer([['nada']]).errores.length);
});
test('derivar: valor hora, hora extra 50 % y quincenas', () => {
  const d = N.derivar(880); assert.equal(d.valor_hora, 110); assert.equal(d.hora_extra_50, 165); assert.equal(d.q10, 8800); assert.equal(d.q11, 9680); assert.equal(d.q12, 10560);
});
test('variaciones: % contra el mes anterior', () => {
  const v = N.variaciones([{ periodo: '2030-02', j: 1100 }, { periodo: '2030-01', j: 1000 }, { periodo: '2030-03', j: 1100 }], 'j');
  assert.equal(v[0].pct, null); assert.ok(Math.abs(v[1].pct - 0.1) < 1e-9); assert.equal(v[2].pct, 0);
});
test('comparar: nuevo / igual / cambia', () => {
  const L = N.leer(resumen, hoja1, '2030-12');
  const c = N.comparar(L, { meses: [{ periodo: '2030-01', jornal_efectivo: 1000, recibo_quincenal_ref: 40, efectivo_quincenal_ref: 60 }, { periodo: '2030-02', jornal_efectivo: 1090 }], quincenas: [{ periodo: '2030-01', quincena: 1, dias: 10, jornal_base: 1000, neto_recibo: 300, neto_efectivo: 600, personas: 2 }] });
  const f = (t, k, d) => c.find(x => x.tabla === t && x.clave === k && x.campo === d);
  assert.equal(f('mes', '2030-01', 'jornal_efectivo').estado, 'igual'); assert.equal(f('mes', '2030-02', 'jornal_efectivo').estado, 'cambia'); assert.equal(f('mes', '2030-03', 'jornal_efectivo').estado, 'nuevo');
  assert.equal(f('quincena', '2030-01 1Q', 'neto_recibo').estado, 'igual'); assert.equal(f('quincena', '2030-01 2Q', 'neto_recibo').estado, 'nuevo');
  assert.equal(f('mes', '2030-01', 'recibo_quincenal_ref').estado, 'igual'); assert.equal(f('mes', '2030-02', 'recibo_quincenal_ref'), undefined);
});
