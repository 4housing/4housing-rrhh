'use strict';
const test = require('node:test'), assert = require('node:assert');
const L = require('../js/rrhh-legajos-tango.js');
// datos 100 % sintéticos
const CAB = ['Número', 'Fecha de ingreso', 'Fecha de egreso de último tramo', 'Apellido', 'Apellido materno', 'Nombre', 'Departamento', 'Código de convenio', 'Código de categoría', 'Código de departamento', 'Código de lugar de trabajo'];
const mat = [['Legajos'], [], CAB,
  [901, 45000, '', 'Prueba', 'Materno', 'Ana María', 'B', '1', 'ofi1', '03', '1'],
  [902, '2020-03-01', 45500, 'Ejemplo', '', 'Luis', '', '1', 'oper', '1', '1'],
  [903, 44000, '', 'Sin', '', 'Depto', '', '1', '', '', '1'],
  [904, 44000, '', 'Raro', '', 'Cod', '', '1', 'x', '09', '1'],
  [901, 1, '', 'Dup', '', 'Licado', '', '1', 'x', '01', '1']];
test('esFormato distingue el export de Tango', () => { assert.ok(L.esFormato(mat)); assert.ok(!L.esFormato([['Legajo', 'Descripción de departamento']])); });
test('leer: nombre sin apellido materno, depto por código, fechas', () => {
  const r = L.leer(mat); assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 4);
  const a = r.filas[0]; assert.strictEqual(a.nombre, 'Prueba, Ana María'); assert.strictEqual(a.departamento, 'GERENCIA TECNICA'); assert.strictEqual(a.categoria_recibo, 'OFI1');
  assert.strictEqual(a.alta_tango, L.fechaDe(45000)); assert.strictEqual(r.filas[1].departamento, 'GERENCIA ADMIN Y FINANZAS'); assert.strictEqual(r.filas[1].fecha_egreso, L.fechaDe(45500));
  assert.strictEqual(r.filas[2].departamento, null); assert.strictEqual(r.filas[3].departamento, null);
  assert.ok(r.avisos.some(x => /repetido/.test(x)) && r.avisos.some(x => /09/.test(x)));
  assert.ok(!JSON.stringify(r).includes('Materno'));
});
test('leer: archivo equivocado da error', () => { assert.ok(L.leer([['a', 'b']]).errores.length); });
test('comparar: cambios, nuevos, vacío no borra', () => {
  const f = L.leer(mat).filas, act = [{ legajo: 901, nombre: 'Prueba Ana', departamento: 'GERENCIA TECNICA', categoria_recibo: 'OFI2', alta_tango: L.fechaDe(45000), fecha_egreso: null }, { legajo: 902, nombre: 'Ejemplo, Luis', departamento: 'GERENCIA ADMIN Y FINANZAS', categoria_recibo: 'OPER', alta_tango: '2020-03-01', fecha_egreso: L.fechaDe(45500) }, { legajo: 903, nombre: 'Sin, Depto', departamento: 'GERENCIA COMERCIAL', categoria_recibo: 'MENS', alta_tango: L.fechaDe(44000) }, { legajo: 777 }];
  const c = L.comparar(f, act);
  assert.deepStrictEqual(c.cambios.filter(x => x.legajo === 901).map(x => x.campo).sort(), ['categoria_recibo', 'nombre']);
  assert.ok(!c.cambios.some(x => x.legajo === 903 && x.campo !== 'x' && (x.campo === 'departamento' || x.campo === 'categoria_recibo')));
  assert.deepStrictEqual(c.nuevos.map(n => n.legajo), [904]); assert.deepStrictEqual(c.noEnArchivo, [777]); assert.strictEqual(c.iguales, 2);
});
test('cambiosEdicion', () => {
  assert.deepStrictEqual(L.cambiosEdicion({ a: 'x', b: null }, { a: 'y', b: '' }, ['a', 'b']), [{ campo: 'a', antes: 'x', despues: 'y' }]);
});
