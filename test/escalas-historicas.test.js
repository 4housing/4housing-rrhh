'use strict';
const test = require('node:test'), assert = require('node:assert');
const H = require('../js/rrhh-escalas-historicas.js');
// Todo inventado (el repo es público).
test('aPeriodo acepta AAAAMM numérico o texto, AAAA-MM, fechas y series de Excel', () => {
  assert.strictEqual(H.aPeriodo(203003), '2030-03'); assert.strictEqual(H.aPeriodo('203003'), '2030-03'); assert.strictEqual(H.aPeriodo('2030-03-15'), '2030-03'); assert.strictEqual(H.aPeriodo(new Date(2030, 2, 1)), '2030-03');
  assert.strictEqual(H.aPeriodo(46082), '2026-03'); assert.strictEqual(H.aPeriodo(203013), null); assert.strictEqual(H.aPeriodo('x'), null);
});
const enc = [null, 'Código Cat. ', 'Categoria', 'Periodo', 'IPC', 'Sueldo Recibo', null, 'Copar'];
test('leerAdmin: filas por categoría y mes; futuros ignorados; cambios de pocos pesos sin IPC y categorías de un solo mes quedan como sospechosas', () => {
  const m = [[], enc,
    [null, 'AAA', 'Cat A', 203001, null, 100000, null, 20000], [null, 'BBB', 'Cat B', 203001, null, 200000, null, 30000],
    [null, 'AAA', 'Cat A', 203002, 0.05, 105000, null, 21000], [null, 'BBB', 'Cat B', 203002, 0, 200003, null, 30000],
    [null, 'ZZZ', 'Cat Z', 203002, null, 5000000, null, 1000000], [null, 'AAA', 'Cat A', 203012, 0, 105000, null, 21000], [null, 'AAA', 'Cat A', 203002, 0, 1, null, 1]];
  const r = H.leerAdmin(m, '2030-06');
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 5); assert.strictEqual(r.ignoradasFuturas, 1);
  assert.ok(r.avisos.some(a => /repetida/.test(a)));
  const sos = r.sospechosas.map(s => s.categoria + s.periodo).sort(); assert.deepStrictEqual(sos, ['BBB2030-02', 'ZZZ2030-02']);
  assert.strictEqual(r.filas.find(f => f.categoria === 'AAA' && f.periodo === '2030-02').copar, 21000);
  assert.ok(H.leerAdmin([['x']], '2030-06').errores[0].includes('Código Cat'));
});
test('leerUom: valor por hora por categoría y mes; la columna «Sueldo» es el mes anterior al primero; las columnas «%» y los meses futuros no cuentan', () => {
  const m = [['Descripción de categoría', 'Sueldo', null, new Date(2030, 0, 1), '%', new Date(2030, 1, 1), '%', new Date(2031, 0, 1), '%'],
    ['Operario', 3000, null, 3300, 0.1, 3400, 0.03, 9999, 0], ['Oficial', 4000, null, 4400, 0.1, 4500, 0.02, null, null], ['Limpieza', 5000, null, 5500, 0.1, 5500.5, 0, null, null]];
  const r = H.leerUom(m, '2030-06');
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 9); assert.strictEqual(r.ignoradasFuturas, 1);
  assert.strictEqual(r.filas.find(f => f.categoria === 'OPERARIO' && f.periodo === '2029-12').valor_hora, 3000); assert.ok(r.avisos.some(a => /2029-12/.test(a)));
  assert.strictEqual(r.sospechosas.length, 1); assert.strictEqual(r.sospechosas[0].categoria, 'LIMPIEZA');
});
test('vigente: el valor del mes o el último anterior, por grupo y categoría', () => {
  const f = [{ grupo: 'administrativo', categoria: 'INT I', periodo: '2030-01', sueldo_recibo: 1 }, { grupo: 'administrativo', categoria: 'INT I', periodo: '2030-04', sueldo_recibo: 2 }, { grupo: 'operario', categoria: 'OFICIAL', periodo: '2030-01', valor_hora: 9 }];
  assert.strictEqual(H.vigente(f, 'administrativo', 'INT I', '2030-03').sueldo_recibo, 1); assert.strictEqual(H.vigente(f, 'administrativo', 'INT I', '2030-04').sueldo_recibo, 2);
  assert.strictEqual(H.vigente(f, 'administrativo', 'INT I', '2029-12'), null); assert.strictEqual(H.vigente(f, 'operario', 'oficial', '2030-05').valor_hora, 9); assert.strictEqual(H.vigente(f, 'operario', 'INT I', '2030-05'), null);
});
test('categoriaEscalaDeTango: administrativos por descripción de Tango; las demás quedan sin deducir', () => {
  assert.strictEqual(H.categoriaEscalaDeTango('COORDINACION II'), 'COO II'); assert.strictEqual(H.categoriaEscalaDeTango('Intermedio III'), 'INT III'); assert.strictEqual(H.categoriaEscalaDeTango('AVANZADO I'), 'AVZ I');
  assert.strictEqual(H.categoriaEscalaDeTango('PRINCIPIANTE'), 'PPT'); assert.strictEqual(H.categoriaEscalaDeTango('Oficiales'), null); assert.strictEqual(H.categoriaEscalaDeTango(null), null);
});
