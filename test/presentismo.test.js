'use strict';
const test = require('node:test'), assert = require('node:assert');
const P = require('../js/rrhh-presentismo.js');
// Todo inventado.
test('quincena: 1 al 15 y 16 al último día del mes', () => {
  assert.deepStrictEqual(P.quincena('2030-02', 1), { desde: '2030-02-01', hasta: '2030-02-15' }); assert.deepStrictEqual(P.quincena('2030-02', 2), { desde: '2030-02-16', hasta: '2030-02-28' }); assert.strictEqual(P.quincena('2030-03', 2).hasta, '2030-03-31');
});
const aus = p => p.aus || { inj: 0, just: 0, vac: 0 };
const parte = (legajo, fecha, extra) => ({ legajo, fecha, marcas: [], clase: 'ok', ...extra });
test('evaluar: cobra quien no tiene faltas ni días sin resolver; una ausencia justificada o ya resuelta como no justificada hace perder el presentismo', () => {
  const r = P.evaluar([parte(1, '2030-05-02'), parte(1, '2030-05-03'), parte(2, '2030-05-02', { marcas: ['ausente'], aus: { inj: 480, just: 0, vac: 0 } }), parte(3, '2030-05-02', { marcas: ['ausente'], aus: { inj: 0, just: 480, vac: 0 } }), parte(3, '2030-05-03')], aus);
  assert.strictEqual(r.get(1).estado, 'cobra'); assert.strictEqual(r.get(2).estado, 'no_cobra'); assert.strictEqual(r.get(3).estado, 'no_cobra');
  assert.deepStrictEqual(r.get(2).faltas, [{ fecha: '2030-05-02', tipo: 'ausencia', min: 480, justificada: false }]); assert.strictEqual(r.get(3).faltas[0].justificada, true);
});
test('evaluar: una ausencia sin justificar ni resolver todavía no es falta confirmada: queda pendiente', () => {
  const r = P.evaluar([parte(1, '2030-05-02', { marcas: ['ausente'], clase: 'revisar', aus: { inj: 480, just: 0, vac: 0 } }), parte(1, '2030-05-03')], aus);
  assert.strictEqual(r.get(1).estado, 'pendiente'); assert.deepStrictEqual(r.get(1).pendientes, ['2030-05-02']); assert.strictEqual(r.get(1).cobra, false);
  const c = P.evaluar([parte(1, '2030-05-02', { marcas: ['ausente'], clase: 'revisar', aus: { inj: 480, just: 0, vac: 0 } }), parte(1, '2030-05-03', { marcas: ['ausente'], aus: { inj: 0, just: 480, vac: 0 } })], aus); assert.strictEqual(c.get(1).estado, 'no_cobra');   // con una falta confirmada ya no cobra
});
test('evaluar: las horas de menos ya resueltas cuentan como falta salvo que se indique lo contrario; las vacaciones no cuentan salvo que se indique', () => {
  const partes = [parte(1, '2030-05-02', { aus: { inj: 60, just: 0, vac: 0 } }), parte(2, '2030-05-02', { marcas: ['ausente'], aus: { inj: 0, just: 0, vac: 480 } })];
  const a = P.evaluar(partes, aus); assert.strictEqual(a.get(1).estado, 'no_cobra'); assert.strictEqual(a.get(1).faltas[0].tipo, 'menos'); assert.strictEqual(a.get(2).estado, 'cobra');
  const b = P.evaluar(partes, aus, { tardanzasCuentan: false, vacacionesCuentan: true }); assert.strictEqual(b.get(1).estado, 'cobra'); assert.strictEqual(b.get(2).estado, 'no_cobra'); assert.strictEqual(b.get(2).faltas[0].tipo, 'vacaciones');
});
test('evaluar: un feriado a revisar o un día ya revisado no dejan el resultado pendiente', () => {
  const r = P.evaluar([parte(1, '2030-05-02', { clase: 'revisar', marcas: ['feriado', 'revisar_feriado'] }), parte(1, '2030-05-03', { clase: 'revisar', marcas: ['tarde'], revisado: true })], aus); assert.strictEqual(r.get(1).estado, 'cobra');
});
test('evaluar: un día con una decisión sin resolver (llegada tarde) queda pendiente sin ser falta', () => {
  const r = P.evaluar([parte(1, '2030-05-02', { clase: 'revisar', marcas: ['tarde'] }), parte(1, '2030-05-03')], aus); assert.strictEqual(r.get(1).estado, 'pendiente'); assert.deepStrictEqual(r.get(1).pendientes, ['2030-05-02']);
});
