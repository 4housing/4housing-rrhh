const test = require('node:test'), assert = require('node:assert/strict');
const A = require('../js/rrhh-adelantos-copar.js');
const a1 = { legajo: 10, importe: 300000, mes_pago: '2026-12', cuotas: 3, mes_desde: '2027-01' };

test('sumaMes cruza de año', () => { assert.equal(A.sumaMes('2026-12', 1), '2027-01'); assert.equal(A.sumaMes('2026-01', -1), '2025-12'); assert.equal(A.sumaMes('2026-05', 0), '2026-05'); });
test('movimientos: + en el mes de pago y − una cuota por mes', () => {
  assert.deepEqual(A.movimientos(a1), [{ mes: '2026-12', importe: 300000 }, { mes: '2027-01', importe: -100000 }, { mes: '2027-02', importe: -100000 }, { mes: '2027-03', importe: -100000 }]);
});
test('movimientos: las cuotas suman exactamente el importe (centavos a la última)', () => {
  const m = A.movimientos({ legajo: 1, importe: 100, mes_pago: '2026-12', cuotas: 3, mes_desde: '2027-01' });
  assert.deepEqual(m.slice(1).map(x => x.importe), [-33.33, -33.33, -33.34]); assert.equal(A.r2(m.reduce((s, x) => s + x.importe, 0)), 0);
});
test('mapaMes: signo por mes, neto si coinciden y sin ceros', () => {
  const ad = [a1, { legajo: 10, importe: 50000, mes_pago: '2027-01', cuotas: 1, mes_desde: '2027-02' }, { legajo: 11, importe: 1000, mes_pago: '2026-12', cuotas: 1, mes_desde: '2026-12' }];
  assert.equal(A.mapaMes(ad, '2026-12').get(10), 300000); assert.equal(A.mapaMes(ad, '2026-12').has(11), false);   // +1000 −1000 = 0
  assert.equal(A.mapaMes(ad, '2027-01').get(10), -100000 + 50000); assert.equal(A.mapaMes(ad, '2027-02').get(10), -150000);
  assert.equal(A.mapaMes(ad, '2030-01').size, 0); assert.equal(A.mapaMes(null, '2026-12').size, 0);
});
test('proyeccion: solo legajos con adelanto, todas las columnas de mes (aunque estén en cero) y pendiente', () => {
  const p = A.proyeccion([a1, { legajo: 12, importe: 10000, mes_pago: '2027-03', cuotas: 1, mes_desde: '2027-05' }], new Map([[10, 'Perez, Ana']]), '2027-01');
  assert.deepEqual(p.meses, ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05']);
  assert.deepEqual(p.filas.map(f => f.legajo), [10, 12]); assert.equal(p.filas[0].nombre, 'Perez, Ana');
  assert.equal(p.filas[0].pendiente, 300000); assert.equal(p.filas[1].porMes['2027-04'], undefined); assert.equal(p.filas[1].pendiente, 10000);
  assert.deepEqual(A.proyeccion([], null, '2027-01'), { meses: [], filas: [] });
});
