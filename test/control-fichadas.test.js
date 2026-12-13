'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-control-fichadas.js');
const parte = (legajo, fecha, normal, extra50, extra) => ({ legajo, fecha, pagado: { 'NORMAL 1': normal, 'EXTRA 50%': extra50 || 0 }, marcas: [], horas: ['07:00', '16:00'], aprob50: extra ? extra.a50 : null, aprob100: null, codigos: [] });
const nv = (legajo, fecha, c, q, o) => ({ legajo, fecha, cod_novedad: c, cantidad: q, origen: o || 'Parte' });

test('coincide: no hay diferencias', () => {
  const r = C.comparar([parte(1, '2026-11-02', 480)], [nv(1, '2026-11-02', 'HSTRA', 8)]);
  assert.equal(r.filas.length, 0); assert.equal(r.resumen.coinciden, 1);
});
test('horas normales distintas', () => {
  const r = C.comparar([parte(1, '2026-11-02', 450)], [nv(1, '2026-11-02', 'HSTRA', 8)]);
  assert.equal(r.filas.length, 1); assert.equal(r.filas[0].tipo, 'normal'); assert.equal(r.filas[0].dif, 30);
});
test('un día sin novedades de RRHH no se compara', () => {
  assert.equal(C.comparar([parte(1, '2026-11-02', 450)], []).filas.length, 0);
});
test('extras: usa las aprobadas si ya hay decisión', () => {
  const p = parte(1, '2026-11-03', 480, 60, { a50: 30 });   // calculó 60, se aprobaron 30
  const r = C.comparar([p], [nv(1, '2026-11-03', 'HSTRA', 8), nv(1, '2026-11-03', 'HRSEX1', 0.5)]);
  assert.equal(r.filas.length, 0);
});
test('extra de sábado: la app lo paga en efectivo y se compara contra 0', () => {
  const r = C.comparar([parte(1, '2026-11-07', 0, 120)], [nv(1, '2026-11-07', 'HRSEX1', 2)]);
  assert.equal(r.filas.length, 1); assert.equal(r.filas[0].tipo, 'extra'); assert.equal(r.filas[0].fin, true); assert.equal(r.filas[0].app, 0);
});
test('RRHH declara enfermedad y la app tiene horas', () => {
  const r = C.comparar([parte(1, '2026-11-04', 480)], [nv(1, '2026-11-04', 'HSENF', 8)]);
  assert.ok(r.filas.some(f => f.tipo === 'ausencia' && f.codigos === 'HSENF'));
});
test('horas de RRHH sin parte en la app; adelantos se ignoran', () => {
  const r = C.comparar([], [nv(2, '2026-11-20', 'HSTRA', 8), nv(2, '2026-11-20', 'DESCADEL', 0, 'Manual')]);
  assert.equal(r.filas.length, 1); assert.equal(r.filas[0].tipo, 'sin_parte'); assert.equal(r.filas[0].rrhh, 480);
  assert.equal(r.hasta.rrhh, '2026-11-20');
});
test('origen Manual queda visible', () => {
  const r = C.comparar([parte(1, '2026-11-02', 450)], [nv(1, '2026-11-02', 'HSTRA', 8, 'Manual')]);
  assert.equal(r.filas[0].origen, 'Manual');
});
test('RRHH reconoce horas trabajadas y justifica el resto del día: no es una ausencia con horas en la app', () => {
  const r = C.comparar([parte(1, '2026-11-06', 210)], [nv(1, '2026-11-06', 'HSTRA', 3.5), nv(1, '2026-11-06', 'HSJUS', 4.5)]);   // 3,5 h trabajadas + 4,5 h justificadas
  assert.equal(r.filas.length, 0); assert.equal(r.resumen.coinciden, 1);
});
test('personas que no fichan: sus horas de RRHH sin parte no son una diferencia, pero se cuentan', () => {
  const novs = [nv(46, '2026-11-02', 'HRSEX1', 2), nv(46, '2026-11-03', 'HRSEX1', 1), nv(58, '2026-11-02', 'HRSEX1', 1.5), nv(7, '2026-11-02', 'HSTRA', 8)];
  const r = C.comparar([], novs, { noFichan: new Set([46, 58]) });
  assert.deepEqual(r.filas.map(f => f.legajo), [7]);                       // el 7 sí ficha: queda como diferencia
  assert.equal(r.resumen.sinParteNoFichan, 3); assert.equal(r.resumen.personasNoFichan, 2);
  const todas = C.comparar([], novs, { noFichan: new Set([46, 58]), verNoFichan: true });
  assert.equal(todas.filas.length, 4);
});
