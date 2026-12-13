const test = require('node:test'), assert = require('node:assert/strict');
const K = require('../js/rrhh-conciliacion.js');
// Datos SINTÉTICOS
const grupoDe = l => ({ 1: 'mens', 2: 'ope', 3: 'nqn' })[l] || '';
const informeFilas = [{ legajo: 1, costo4H: 1000, oc: 500, aguinaldo: 0, bajas: 0, bono: 0, cuestaTotal: 1500 }, { legajo: 2, costo4H: 800, oc: 300, aguinaldo: 10, bajas: 0, bono: 5, cuestaTotal: 1115 }, { legajo: 3, costo4H: 0, oc: 200, aguinaldo: 0, bajas: 0, bono: 0, cuestaTotal: 200 }];
const filas = [{ empresa: '4H_OC', legajo: 1, nro_concepto: 55000, importe: 500 }, { empresa: '4H_OC', legajo: 2, nro_concepto: 55010, importe: 300 }, { empresa: '4H_OC', legajo: 3, nro_concepto: 55011, importe: 200 }, { empresa: '4H', legajo: 1, nro_concepto: 6000, importe: 999 }, { empresa: '4H_OC', legajo: 1, nro_concepto: 91000, importe: 77 }, { empresa: '4H_OC', legajo: 1, nro_concepto: 99999, importe: 0 }];
test('agrupa el costo y el efectivo Tango por grupo y cierra contra el total', () => {
  const r = K.conciliar({ informeFilas, filas, grupoDe, efHist: null });
  assert.deepStrictEqual(r.grupos.map(g => g.clave), ['mens', 'ope', 'nqn']);          // sin grupo no aparece si está vacío
  assert.equal(r.total.efectivoTango, 1000); assert.equal(r.total.cuesta, 2815);
  assert.equal(r.controles.find(c => c.clave === 'cuesta').ok, true);
  assert.equal(r.ok, true);
});
test('persona sin grupo con efectivo: el control falla; histórico distinto de Tango: falla', () => {
  const r = K.conciliar({ informeFilas: informeFilas.concat([{ legajo: 9, costo4H: 0, oc: 50, cuestaTotal: 50 }]), filas: filas.concat([{ empresa: '4H_OC', legajo: 9, nro_concepto: 55000, importe: 50 }]), grupoDe, efHist: [{ legajo: 1, importe: 500 }] });
  assert.equal(r.controles.find(c => c.clave === 'sin_grupo').ok, false);
  assert.equal(r.controles.find(c => c.clave === 'ef_hist').ok, false);
  assert.equal(r.grupos.find(g => g.clave === '').efectivoTango, 50);
});
test('con fotos de las solapas de efectivo: compara lo calculado por la app contra el efectivo Tango del grupo', () => {
  const r = K.conciliar({ informeFilas, filas, grupoDe, efHist: null, fotos: [{ grupo: 'mens', totalApp: 500, totalTango: 500 }, { grupo: 'ope', totalApp: 290, totalTango: 300 }] });
  assert.equal(r.controles.find(c => c.clave === 'app_mens').ok, true);
  assert.equal(r.controles.find(c => c.clave === 'app_ope').ok, false);
  const nqn = r.controles.find(c => c.clave === 'app_nqn'); assert.equal(nqn.ok, false); assert.equal(nqn.pendiente, true); assert.equal(nqn.a, null);   // sin foto guardada: no se inventa
  assert.equal(r.grupos.find(g => g.clave === 'ope').efApp, 290);
});
test('excluir: los adelantos neutros (55041) no entran al efectivo Tango del grupo que los neutraliza', () => {
  const f2 = filas.concat([{ empresa: '4H_OC', legajo: 2, nro_concepto: 55041, importe: -100 }]);
  assert.equal(K.conciliar({ informeFilas, filas: f2, grupoDe, efHist: null }).grupos.find(g => g.clave === 'ope').efectivoTango, 200);
  assert.equal(K.conciliar({ informeFilas, filas: f2, grupoDe, efHist: null, excluir: { ope: [55041] } }).grupos.find(g => g.clave === 'ope').efectivoTango, 300);
});
