const test = require('node:test'), assert = require('node:assert/strict');
const A = require('../js/rrhh-efectivo-app.js');
const Inf = require('../js/rrhh-informe-costo.js');
// Datos SINTÉTICOS (no son de nadie).
test('desde qué mes se emite desde la app', () => {
  assert.equal(A.desdeApp('2026-11'), false); assert.equal(A.desdeApp('2026-12'), true); assert.equal(A.desdeApp('2027-01'), true); assert.equal(A.desdeApp(''), false); assert.equal(A.desdeApp(null), false);
});
test('beneficios que van a la cuenta RRHH', () => {
  assert.equal(A.esRRHH('Combo Hogar'), true); assert.equal(A.esRRHH('Cochera'), true); assert.equal(A.esRRHH('Viáticos - Transporte Público'), true);
  assert.equal(A.esRRHH('OSDE'), false); assert.equal(A.esRRHH('Monotributo'), false);
});
test('mensualizados: se separa costo, cuenta RRHH y adelantos y el total no pierde nada', () => {
  const f = { legajo: 9001, copar: 1000000, extras: 100000, otros: 50000, benef: -50000 + 90000 + 30000, ben: { 1: -50000, 2: 90000, 3: 30000 }, bono: 20000, adelantos: -100000, redondeo: 500, total: 1140500 };
  const r = A.deFila('mens', f, new Map([[1, 'Combo Hogar'], [2, 'Cochera'], [3, 'OSDE']]));
  assert.equal(r.cuenta_rrhh, 40000);                                     // combo -50.000 + cochera 90.000
  assert.equal(r.costo, 1000000 + 100000 + 50000 + 30000 + 500);          // copar + extras + otros + OSDE (costo) + redondeo
  assert.equal(r.bono, 20000); assert.equal(r.adelantos, -100000);
  assert.equal(r.costo + r.cuenta_rrhh + r.bono + r.adelantos, r.total);
});
test('operarios y Neuquén', () => {
  const o = A.deFila('ope', { legajo: 9002, copar: 300000, sabado: 100000, feriado: 200000, extra: 0, benef: -50000, ben: { 1: -50000 }, bono: 0, adelantos: 0, redondeo: 0, total: 550000 }, { 1: 'Combo Hogar' });
  assert.equal(o.cuenta_rrhh, -50000); assert.equal(o.costo, 600000); assert.equal(o.costo + o.cuenta_rrhh + o.bono + o.adelantos, o.total);
  const n = A.deFila('nqn', { legajo: 9003, aPagar: 739000 }, null);
  assert.equal(n.costo, 739000); assert.equal(n.total, 739000); assert.equal(n.adelantos, 0);
});
test('aFilas y aplicar: antes del corte no se toca; desde el corte reemplaza el OC de Tango', () => {
  const regs = [{ legajo: 9001, grupo: 'mens', costo: 1180500, cuenta_rrhh: 40000, bono: 20000, adelantos: -100000, total: 1140500 }];
  const tango = [{ empresa: '4H', legajo: 9001, tipo_liquidacion: 'Mensual', nro_concepto: 1, importe: 1 }, { empresa: '4H_OC', legajo: 9001, tipo_liquidacion: 'Mensual', nro_concepto: 55000, importe: 999 }];
  assert.deepEqual(A.aplicar(tango, regs, '2026-11'), tango);
  const r = A.aplicar(tango, regs, '2026-12');
  assert.equal(r.filter(f => f.empresa === '4H').length, 1);               // el recibo se queda
  assert.equal(r.filter(f => f.empresa === '4H_OC' && f.nro_concepto === 55000).length, 0);   // el OC de Tango sale
  assert.equal(r.filter(f => f.empresa === '4H_OC').reduce((s, f) => s + f.importe, 0), 1140500);
});
test('el informe de costo lee el efectivo de la app: cuánto cobra y cuánto cuesta', () => {
  const catalogo = [
    { nro_concepto: '1', empresa: '4H', descripcion: 'Sueldo', grupo_sistema: 'Haberes', trata: 'costo', linea: null },
    { nro_concepto: '55010', empresa: '4H_OC', descripcion: 'Copar Ope', grupo_sistema: 'No Remunerativo', trata: 'costo' },
    { nro_concepto: '55300', empresa: '4H_OC', descripcion: 'Cochera', grupo_sistema: 'No Remunerativo', trata: 'cuenta_rrhh' },
    { nro_concepto: '55015', empresa: '4H_OC', descripcion: 'Bono Montaje', grupo_sistema: 'No Remunerativo', trata: 'directo_proyecto' },
    { nro_concepto: '55041', empresa: '4H_OC', descripcion: 'Adelanto', grupo_sistema: 'No Remunerativo', trata: 'excluir' }];
  const regs = [{ legajo: 9001, grupo: 'ope', costo: 500000, cuenta_rrhh: 40000, bono: 20000, adelantos: -100000, total: 460000 }];
  const filas = A.aplicar([{ empresa: '4H', legajo: 9001, tipo_liquidacion: 'Mensual', nro_concepto: 1, importe: 1000000, cantidad: 1 }], regs, '2026-12');
  const inf = Inf.construir({ filas, catalogo, empleados: [{ legajo: 9001, nombre: 'Prueba, Uno', departamento: 'X' }] });
  const f = inf.filas.find(x => x.legajo === 9001);
  assert.equal(f.oc, 500000); assert.equal(f.bono, 20000); assert.equal(f.cuentaRRHH, 40000);
  assert.equal(f.ocTotal, 460000);                                          // todo lo que cobra en efectivo (con el adelanto restando)
});
test('guardar nunca rompe: antes del corte o sin cliente no hace nada', async () => {
  assert.equal(await A.guardar(null, { periodo: '2026-12', grupo: 'mens', filas: [] }), false);
  assert.equal(await A.guardar({}, { periodo: '2026-11', grupo: 'mens', filas: [] }), false);
  assert.equal(await A.guardar({}, { periodo: '2026-12', grupo: 'xxx', filas: [] }), false);
});
