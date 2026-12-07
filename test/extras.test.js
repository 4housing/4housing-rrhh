const test = require('node:test'), assert = require('node:assert');
const X = require('../js/rrhh-extras.js');
const F = (id, legajo, fecha, tipo, cantidad, estado, comentario) => ({ id, legajo, fecha, tipo, cantidad, estado: estado || 'autorizada', comentario });

test('validar: persona, fecha, tipo y cantidad (>0, hasta 24; coma decimal), comentario hasta 200', () => {
  assert.deepEqual(X.validar({ legajo: 901, fecha: '2026-11-07', tipo: 'sabado', cantidad: 1, comentario: '' }), []);
  assert.deepEqual(X.validar({ legajo: 901, fecha: '2026-11-07', tipo: 'extra50', cantidad: '2,5' }), []);
  assert.equal(X.validar({ legajo: 0, fecha: '', tipo: 'otro', cantidad: 0 }).length, 4);
  assert.equal(X.validar({ legajo: 901, fecha: '2026-11-07', tipo: 'extra50', cantidad: 25 }).length, 1);
  assert.equal(X.validar({ legajo: 901, fecha: '2026-13-45', tipo: 'extra50', cantidad: 1 }).length, 1);
  assert.equal(X.validar({ legajo: 901, fecha: '2026-11-07', tipo: 'extra50', cantidad: 1, comentario: 'x'.repeat(201) }).length, 1);
});

test('duplicada: mismo legajo, fecha y tipo; las anuladas no cuentan', () => {
  const fs = [F(1, 901, '2026-11-07', 'sabado', 1), F(2, 902, '2026-11-07', 'sabado', 1, 'anulada')];
  assert.equal(X.duplicada(fs, { legajo: 901, fecha: '2026-11-07', tipo: 'sabado' }), true);
  assert.equal(X.duplicada(fs, { legajo: 902, fecha: '2026-11-07', tipo: 'sabado' }), false);
  assert.equal(X.duplicada(fs, { legajo: 901, fecha: '2026-11-07', tipo: 'feriado' }), false);
});

test('paraDelta: solo autorizadas, por empresa, con el código de Delta, ordenadas; pendientes suma por código', () => {
  const fs = [F(1, 902, '2026-11-14', 'sabado', 1, 'autorizada', 'Cierre'), F(2, 901, '2026-11-07', 'sabado', 1), F(3, 901, '2026-11-02', 'extra50', 2.5), F(4, 901, '2026-11-20', 'feriado', 1, 'pasada'),
    F(5, 903, '2026-11-09', 'extra50oc', 1.5), F(6, 903, '2026-11-10', 'extra50', 1, 'anulada'), F(7, 901, '2026-11-21', 'feriado', 1)];
  const d = X.paraDelta(fs);
  assert.deepEqual(d['4H'], [{ fecha: '2026-11-02', legajo: 901, codigo: 'HRSEX1', cantidad: 2.5, valor: 0, observaciones: '' }]);
  assert.deepEqual(d['4H_OC'].map(f => [f.fecha, f.legajo, f.codigo, f.cantidad]), [['2026-11-07', 901, 'SABADO', 1], ['2026-11-09', 903, 'HRSEX1', 1.5], ['2026-11-14', 902, 'SABADO', 1], ['2026-11-21', 901, 'FERIADO', 1]]);
  assert.equal(d['4H_OC'][2].observaciones, 'Cierre');
  const p = X.pendientes(fs); assert.deepEqual(p['4H'], { cargas: 1, porCodigo: { HRSEX1: 2.5 } }); assert.deepEqual(p['4H_OC'], { cargas: 4, porCodigo: { SABADO: 2, HRSEX1: 1.5, FERIADO: 1 } });
});
