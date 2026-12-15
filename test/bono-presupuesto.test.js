// Presupuesto de bono y porcentaje de ajuste. Datos SINTÉTICOS (inventados). node --test test/bono-presupuesto.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const B = require('../js/rrhh-bono-proyecto.js');
test('si el bono entra en el presupuesto, el máximo es 100 % y sobra la diferencia', () => {
  const r = B.ajustePresupuesto(800000, 1000, 1000, 100);
  assert.equal(r.entra, true); assert.equal(r.pctMaximo, 100); assert.equal(r.diferencia, 200000); assert.equal(r.diferenciaUsd, 200);
});
test('si se pasa, propone el mayor porcentaje que entra (hacia abajo, un decimal) y con ese ajuste ya entra', () => {
  const r = B.ajustePresupuesto(1200000, 1000, 1000, 100);
  assert.equal(r.entra, false); assert.equal(r.pctMaximo, 83.3); assert.equal(r.diferencia, -200000);
  const r2 = B.ajustePresupuesto(1200000, 1000, 1000, r.pctMaximo);
  assert.equal(r2.entra, true); assert.ok(r2.bonoAjustado <= 1000000); assert.ok(r2.diferencia < 1000);
});
test('sin presupuesto o sin tipo de cambio no se inventa nada; el ajuste se acota entre 0 y 100', () => {
  assert.equal(B.ajustePresupuesto(1000, null, 1000, 100), null); assert.equal(B.ajustePresupuesto(1000, 10, null, 100), null);
  assert.equal(B.ajustePresupuesto(1000, 10, 100, 150).bonoAjustado, 1000); assert.equal(B.ajustePresupuesto(1000, 10, 100, -5).bonoAjustado, 0);
  assert.equal(B.ajustePresupuesto(0, 10, 100, 100).pctMaximo, 100); assert.equal(B.ajustePresupuesto(1000, 0, 100, 100).pctMaximo, 0);
});
