const test = require('node:test'), assert = require('node:assert/strict');
const O = require('../js/rrhh-efectivo-ope.js');
// datos sintéticos (no son valores reales)
const esc = [{ grupo: 'operario', categoria: 'CAT A', periodo: '2026-10', valor_hora: 1000 }, { grupo: 'operario', categoria: 'CAT A', periodo: '2026-12', valor_hora: 1100 }, { grupo: 'administrativo', categoria: 'CAT A', periodo: '2026-10', sueldo_recibo: 1 }];

test('vigente: el valor del mes o el último anterior, solo grupo operario', () => {
  assert.equal(O.vigente(esc, 'CAT A', '2026-11').valor_hora, 1000); assert.equal(O.vigente(esc, 'CAT A', '2026-12').valor_hora, 1100);
  assert.equal(O.vigente(esc, 'CAT A', '2026-09'), null); assert.equal(O.vigente(esc, '', '2026-12'), null); assert.equal(O.vigente(esc, 'OTRA', '2026-12'), null);
});
test('importes: sábado ×9×1,5, feriado ×9×2, medio jornal ×5×2, hora extra ×1,5', () => {
  assert.deepEqual(O.importes(1000, { sabado: 2, feriado: 3, horas: 1.5 }, false), { sabado: 27000, feriado: 54000, extra: 2250 });
  assert.equal(O.importes(1000, { feriado: 2 }, true).feriado, 20000);
});
test('importes: redondea a centavos sobre el valor exacto × cantidad (no por unidad)', () => {
  const x = O.importes(8640.83, { sabado: 2, horas: 1.5 }, false);   // 8640,83 × 13,5 = 116651,205 → × 2 = 233302,41 · × 1,5 × 1,5 = 19441,8675
  assert.equal(x.sabado, 233302.41); assert.equal(x.extra, 19441.87);
});
test('redondear: hacia arriba al millar siguiente (un millar exacto no sube)', () => {
  assert.equal(O.redondear(1001), 2000); assert.equal(O.redondear(2000), 2000); assert.equal(O.redondear(1999.99), 2000); assert.equal(O.redondear(0), 0);
});
test('calcular: suma todo, redondea y compara con Tango', () => {
  const r = O.calcular({ periodo: '2026-12', emp: [{ legajo: 1, nombre: 'A', categoria: 'CAT A', activo: true }, { legajo: 2, nombre: 'B', categoria: 'CAT A', activo: true }],
    esc, copar: new Map([[1, 500.5]]), dias: new Map([[1, { sabado: 1, feriado: 1 }]]), horas: new Map([[1, 2]]), medio: new Set([2]),
    benef: new Map([[1, -100]]), bonos: new Map([[1, 50]]), adelantos: new Map([[1, 1000]]), tango: new Map([[1, 17000]]) });
  const f = r.filas[0];   // vh 1100: sáb 14850, fer 19800, he 3300
  assert.equal(f.sabado, 14850); assert.equal(f.feriado, 19800); assert.equal(f.extra, 3300);
  assert.equal(f.subtotal, 500.5 + 14850 + 19800 + 3300 - 100 + 50 + 1000); assert.equal(f.total, 40000); assert.equal(f.redondeo, 40000 - f.subtotal);
  assert.equal(f.estado, 'dif'); assert.equal(f.dif, 23000); assert.equal(r.filas[1].total, 0); assert.equal(r.filas[1].estado, 'ok');   // la 2 tiene escala y Tango no le liquidó nada: coincide en cero
});
test('calcular: medio jornal usa 5 horas; sin escala con movimientos avisa; sin Tango no compara', () => {
  const r = O.calcular({ periodo: '2026-12', emp: [{ legajo: 1, nombre: 'A', categoria: 'CAT A', activo: true }, { legajo: 3, nombre: 'C', categoria: '', activo: true }], esc,
    dias: new Map([[1, { feriado: 2 }], [3, { sabado: 1 }]]), medio: new Set([1]) });
  assert.equal(r.filas.find(f => f.legajo === 1).feriado, 22000); assert.equal(r.filas.find(f => f.legajo === 3).estado, 'sinescala');
  assert.ok(r.avisos.some(a => /sin valor hora/.test(a))); assert.ok(r.avisos.some(a => /No hay liquidación de Tango/.test(a))); assert.equal(r.filas[0].estado, 'sintango'); assert.equal(r.filas[0].tango, null);
});
test('calcular: inactivo sin movimientos no figura; con movimientos sí', () => {
  const emp = [{ legajo: 1, nombre: 'A', categoria: 'CAT A', activo: false }];
  assert.equal(O.calcular({ periodo: '2026-12', emp, esc }).filas.length, 0);
  assert.equal(O.calcular({ periodo: '2026-12', emp, esc, horas: new Map([[1, 1]]) }).filas.length, 1);
});
