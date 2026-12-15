// Tests con datos SINTÉTICOS. Ejecutar: node --test test/importar-libros.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert');
const L = require('../js/rrhh-importar-libros.js');

const ENC = ['Legajo', 'Tipo de liquidación', 'Período liquidado', 'Nro. de concepto', 'Desc. de concepto', 'Grupo de Concepto', 'Importe liquidado', 'Cantidad liquidada', 'Valor liquidado'];
const liq = (per, filas) => [ENC, ...filas.map(([leg, nro, imp, cant]) => [leg, 'Mensual', per, nro, 'x', 'Haberes', imp, cant, 10])];
const hoja = filas => [['Legajo', 'Empleado', 202604], ...filas];
const libro = (hojas, archivo) => ({ archivo, nombres: Object.keys(hojas), leer: n => hojas[n] });

test('libro con hoja OC: recibo + OC, sin efectivo de hojas', () => {
  const a = L.analizarLibro(libro({ 'Liquidacion Mensual': liq('07/2026', [[1, 1000, 100, 40]]), 'Liquidacion Mensual (2)': liq('07/2026', [[1, 55000, 50, 0]]) }, 'a.xlsx'));
  assert.deepEqual(a.errores, []);
  assert.equal(a.periodo, '2026-07');
  assert.equal(a.res4h.filas[0].cantidad, 40);       // la cantidad liquidada (horas/días) se conserva
  assert.equal(a.resoc.filas.length, 1);
  assert.equal(a.efectivo, null);
});
test('libro sin hoja OC: el efectivo sale de Admin, Ope y Gcia', () => {
  const a = L.analizarLibro(libro({ 'Liquidacion Mensual': liq('04/2025', [[1, 1000, 100, 40]]), Admin: hoja([[2, 'x', 500]]), Ope: hoja([[3, 'y', 300]]) }, 'b.xlsx'));
  assert.deepEqual(a.errores, []);
  assert.equal(a.periodo, '2025-04');
  assert.equal(a.resoc, null);
  assert.deepEqual(a.efectivo.filas.map(f => f.grupo + f.importe), ['adm500', 'ope300']);
  assert.match(L.resumenLinea(a), /efectivo de las hojas: 2 filas, \$800/);
});
test('sin hoja Liquidacion Mensual o sin hojas de efectivo: error, no se importa', () => {
  assert.ok(L.analizarLibro(libro({ Otra: [] }, 'c.xlsx')).errores.length);
  assert.ok(L.analizarLibro(libro({ 'Liquidacion Mensual': liq('04/2025', [[1, 1000, 100, 40]]) }, 'd.xlsx')).errores.length);
});
test('período de la hoja OC distinto al del recibo: error', () => {
  const a = L.analizarLibro(libro({ 'Liquidacion Mensual': liq('07/2026', [[1, 1000, 1, 1]]), 'Liquidacion Mensual (2)': liq('06/2026', [[1, 55000, 1, 0]]) }, 'e.xlsx'));
  assert.ok(a.errores[0].includes('no coincide'));
});
test('ordenar: por mes, repetidos como error y marca de reemplazo', () => {
  const mk = (per, f) => ({ archivo: f, periodo: per, errores: [], advertencias: [], res4h: {}, resoc: null, efectivo: null });
  const r = L.ordenar([mk('2025-06', 'c'), mk('2025-04', 'a'), mk('2025-06', 'c2')], new Set(['2025-04']));
  assert.deepEqual(r.map(x => x.archivo), ['a', 'c', 'c2']);
  assert.equal(r[0].reemplaza, true);
  assert.equal(r[1].reemplaza, false);
  assert.ok(r[2].errores[0].includes('ya viene'));
});
test('una fila de encabezado repetida dentro de la hoja se saltea', () => {
  const m = liq('05/2026', [[1, 1000, 100, 40]]);
  m.splice(1, 0, ['Legajo', 'Tipo', 'Período', 'Nro', 'x', 'Grupo', 'Importe', 'Cant', 'Valor']);
  const a = L.analizarLibro({ archivo: 'm.xlsx', nombres: ['Liquidacion Mensual', 'Admin'], leer: n => (n === 'Admin' ? [['Legajo', 'E', 1], [2, 'x', 5]] : m) });
  assert.deepEqual(a.errores, []);
  assert.equal(a.res4h.filas.length, 1);
});
