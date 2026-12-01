'use strict';
const test = require('node:test'), assert = require('node:assert');
const I = require('../js/rrhh-ingresos.js');
const inf = (leg, neto, bono, ocTotal) => ({ filas: [{ legajo: leg, neto4H: neto, bono, ocTotal }] });

test('recibo, bonos y efectivo salen del informe del mes', () => {
  const r = I.serie({ '2026-10': inf(1, 1000, 300, 800) }, 1, new Map());
  assert.deepEqual([r.filas[0].recibo, r.filas[0].bonos, r.filas[0].efectivo, r.filas[0].total], [1000, 300, 500, 1800]);
});
test('variación contra el mes anterior', () => {
  const r = I.serie({ '2026-09': inf(1, 1000, 0, 0), '2026-10': inf(1, 1100, 0, 0) }, 1, new Map());
  assert.equal(r.filas[1].dTotal, 100); assert.ok(Math.abs(r.filas[1].pTotal - 0.1) < 1e-9);
});
test('el histórico solo se suma en meses sin liquidación importada', () => {
  const h = I.bonosHistoricos([{ num_bono: 1, periodo_hasta: '2026-09' }, { num_bono: 2, periodo_hasta: '2026-05' }], [{ num_bono: 1, legajo: 1, importe: 500 }, { num_bono: 2, legajo: 1, importe: 200 }]);
  const r = I.serie({ '2026-09': inf(1, 1000, 300, 300) }, 1, h);
  assert.equal(r.filas.length, 2);
  assert.equal(r.filas[0].periodo, '2026-05'); assert.equal(r.filas[0].fuente, 'histórico'); assert.equal(r.filas[0].recibo, null); assert.equal(r.filas[0].total, 200);
  assert.equal(r.filas[1].bonos, 300);               // septiembre: lo de la liquidación, sin sumar los 500 del histórico
  assert.equal(r.totales.bonos, 500);
});
test('una persona sin datos devuelve lista vacía', () => { assert.equal(I.serie({ '2026-10': inf(2, 1, 0, 0) }, 1, new Map()).filas.length, 0); });
test('la variación no compara un mes de solo bonos del histórico con uno completo', () => {
  const h = I.bonosHistoricos([{ num_bono: 2, periodo_hasta: '2026-05' }], [{ num_bono: 2, legajo: 1, importe: 200 }]);
  const r = I.serie({ '2026-09': inf(1, 1000, 0, 0) }, 1, h);
  assert.equal(r.filas[1].dTotal, null);
});
test('un bono contabilizado en dos meses se reparte en proporción, y la suma cierra exacta', () => {
  const r = I.repartirPorMes([{ num_bono: 1, periodo_hasta: '2026-01' }], [{ num_bono: 1, legajo: 1, importe: 1000.01 }], [{ num_bono: 1, mes: '2026-02', monto: 300 }, { num_bono: 1, mes: '2026-01', monto: 700 }]);
  assert.deepEqual(r.map(x => x.mes), ['2026-01', '2026-02']);
  assert.equal(Math.round((r[0].importe + r[1].importe) * 100), 100001);
  assert.ok(Math.abs(r[0].importe - 700.01) <= 0.01);
});
test('sin filas en bonos_mes se usa el último mes del período', () => {
  const r = I.repartirPorMes([{ num_bono: 5, periodo_desde: '2026-03', periodo_hasta: '2026-04' }], [{ num_bono: 5, legajo: 9, importe: 50 }], []);
  assert.equal(r[0].mes, '2026-04');
});
