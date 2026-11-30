'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-control-novedades.js');
// Todo inventado (el repo es público).
const app = [
  { empresa: '4H', legajo: 901, fecha: '2030-05-06', codigo: 'HSENF', cantidad: 8, valor: 0 },
  { empresa: '4H', legajo: 902, fecha: '2030-05-07', codigo: 'hsinj', cantidad: 4, valor: 0 },
  { empresa: '4H', legajo: 903, fecha: '2030-05-08', codigo: 'ADELANTO', cantidad: 0, valor: 1500 },
  { empresa: '4H_OC', legajo: 901, fecha: '2030-05-06', codigo: 'SABADO', cantidad: 8, valor: 0 }];
const tango = [
  { empresa: '4H', legajo: 901, fecha: '2030-05-06', cod_novedad: 'HSENF', cantidad: 8, valor: 0 },
  { empresa: '4H', legajo: 902, fecha: '2030-05-07', cod_novedad: 'HSINJ', cantidad: 6, valor: 0 },
  { empresa: '4H', legajo: 904, fecha: '2030-05-09', cod_novedad: 'EXTRA50', cantidad: 2, valor: 0 }];
test('comparar: coincide, distinta cantidad, falta en Tango y solo en Tango (el código no distingue mayúsculas)', () => {
  const r = C.comparar(app, tango);
  assert.deepStrictEqual(r.resumen, { ok: 1, cantidad: 1, falta: 2, solo_tango: 1 });
  const por = e => r.filas.filter(f => f.estado === e);
  assert.strictEqual(por('cantidad')[0].legajo, 902); assert.strictEqual(por('cantidad')[0].appCantidad, 4); assert.strictEqual(por('cantidad')[0].tangoCantidad, 6);
  assert.deepStrictEqual(por('falta').map(f => f.legajo + f.empresa).sort(), ['9014H_OC', '9034H']);
  assert.strictEqual(por('solo_tango')[0].codigo, 'EXTRA50');
});
test('comparar: el mismo código varias veces el mismo día se suma; el valor también cuenta', () => {
  const r = C.comparar([{ empresa: '4H', legajo: 1, fecha: '2030-01-02', codigo: 'X', cantidad: 2, valor: 0 }, { empresa: '4H', legajo: 1, fecha: '2030-01-02', codigo: 'X', cantidad: 3, valor: 0 }],
    [{ empresa: '4H', legajo: 1, fecha: '2030-01-02', cod_novedad: 'X', cantidad: 5, valor: 0 }]);
  assert.strictEqual(r.resumen.cantidad, 1);                       // misma suma pero distinta cantidad de renglones (2 en la app, 1 en Tango)
  assert.strictEqual(C.comparar([{ empresa: '4H', legajo: 1, fecha: '2030-01-02', codigo: 'A', cantidad: 0, valor: 10 }], [{ empresa: '4H', legajo: 1, fecha: '2030-01-02', cod_novedad: 'A', cantidad: 0, valor: 11 }]).resumen.cantidad, 1);
  assert.deepStrictEqual(C.comparar([], []).filas, []);
});
