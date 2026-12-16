// Tests con datos SINTÉTICOS. Ejecutar: node --test test/beneficios-copart.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-beneficios-copart.js'), B = require('../js/rrhh-beneficios.js');
// fila del Detalle: [Codigo, Fila, Tipo, Periodo, Legajo, Empleado, Depto, Cat4H, CatCop, Importe, comentario]
const fila = (tipo, per, leg, imp, com) => ['x', null, tipo, per, leg, 'N', 'D', null, null, imp, com || null];

test('clasificarOtros: cada comentario va a su beneficio; lo que no es costo queda afuera', () => {
  assert.equal(C.clasificarOtros('Cochera mensual').ben, 'Cochera');
  assert.equal(C.clasificarOtros('Viáticos fijos').ben, 'Viáticos');
  assert.equal(C.clasificarOtros('Rendición de Combustible').ben, 'Viáticos');
  assert.equal(C.clasificarOtros('SAC').ben, 'SAC');
  assert.deepEqual(C.clasificarOtros('Curso Ingles 3 de 6'), { ben: 'Adicionales', nota: 'Capacitación' });
  assert.deepEqual(C.clasificarOtros('Liquida 5 días de vacaciones'), { ben: 'Adicionales', nota: 'Vacaciones trabajadas' });
  for (const t of ['Compra de Heladera 2 de 6', 'Descuento por Prestamo', 'Hurto de rotomartillo', 'Ajuste por error de pago', 'Descuento por gasto personal en la tarjeta', '', 'Abonado el viernes Liq. Final']) assert.equal(C.clasificarOtros(t).ben, null, t);
});
test('leerDetalle ignora encabezado, importes en cero y filas sin legajo; junta los comentarios', () => {
  const m = [['Codigo', 'Fila', 'Tipo', 'Periodo', 'Legajo'], fila('6- Otros', 202504, 9, 1000, 'SAC'), fila('6- Otros', 202504, 10, 0), fila('6- Otros', 202504, null, 5)];
  const r = C.leerDetalle(m); assert.equal(r.length, 1); assert.deepEqual([r[0].periodo, r[0].legajo, r[0].importe, r[0].comentario], ['2025-04', 9, 1000, 'SAC']);
});
test('armar: Hogar y Justino (signo negativo → importe positivo), Otros por comentario, rango de meses, SAC sin importe', () => {
  const adm = C.leerDetalle([
    fila('4- Hogar', 202504, 1, -50000), fila('4- Hogar', 202504, 2, -50000), fila('4- Hogar', 202504, 3, -40000),
    fila('5- Justino', 202504, 1, -137000), fila('6- Otros', 202504, 2, 100000, 'Cochera mensual'), fila('6- Otros', 202504, 2, 30000, 'Viáticos fijos'),
    fila('6- Otros', 202504, 4, 817000, 'SAC'), fila('6- Otros', 202504, 5, -200000, 'Compra de Heladera'), fila('6- Otros', 202504, 6, 50000, 'Curso Ingles'),
    fila('6- Otros', 202504, 6, 70000, 'Liquida días de vacaciones'), fila('4- Hogar', 202401, 1, -9)]);
  const r = C.armar([{ grupo: 'mens', filas: adm }], { desde: '2025-04', hasta: '2026-06' });
  const u = (ben, leg) => r.usos.find(x => x.ben === ben && x.legajo === leg);
  assert.equal(u('Combo Hogar', 1).importe, null); assert.equal(u('Combo Justino', 1).importe, 137000);
  assert.equal(u('Cochera', 2).importe, 100000); assert.equal(u('Viáticos', 2).importe, 30000);
  assert.deepEqual([u('SAC', 4).importe, u('SAC', 4).nota], [null, '']);
  assert.deepEqual([u('Adicionales', 6).importe, u('Adicionales', 6).nota], [120000, 'Capacitación · Vacaciones trabajadas']);   // dos adicionales el mismo mes: se suman y se juntan las notas
  assert.equal(r.usos.some(x => x.legajo === 5), false);                                   // la heladera queda afuera
  assert.equal(r.usos.some(x => x.periodo === '2024-01'), false);                          // fuera del rango
  assert.equal(r.valores.find(v => v.ben === 'Combo Hogar').valor, 50000);                // valor del mes = el más repetido
  assert.ok(r.avisos[0].includes('1 persona'));                                            // la que paga 40.000 se avisa
  assert.ok(r.valores.some(v => v.ben === 'Cochera' && v.valor === 0));                    // los individuales también dejan «guardado» el mes
});
test('la nota viaja con el uso al guardar un mes en Beneficios', () => {
  const res = B.armar({ periodo: '2025-04', beneficios: [{ id: 7, nombre: 'Adicionales', signo: 1, modo: 'individual', orden: 1 }], valores: [{ beneficio_id: 7, periodo: '2025-04', valor: 0 }],
    usos: [{ beneficio_id: 7, periodo: '2025-04', legajo: 6, importe: 120000, bonificado: false, nota: 'Capacitación' }], emp: [{ legajo: 6, nombre: 'X', activo: true }] });
  assert.equal(res.filas[0].notas[7], 'Capacitación');
  assert.equal(B.paraGuardar(res, '2025-04').usos[0].nota, 'Capacitación');
  res.filas[0].notas[7] = ''; assert.equal('nota' in B.paraGuardar(res, '2025-04').usos[0], false);   // sin nota no se manda la columna
});

test('armar: Comisión Alq y DTM de Copar → beneficios a favor por persona y mes (sin duplicar el total «Comisiones ARS»)', () => {
  const C = require('../js/rrhh-beneficios-copart.js');
  const f = (tipo, imp) => ({ tipo, periodo: '2025-06', legajo: 901, importe: imp, comentario: '' });
  const r = C.armar([{ grupo: 'mens', filas: [f('1- Comision Alq', 500), f('1- Comision DTM', 300), f('2- Comisiones ARS', 800), f('2- Copart. ARS', 1000)] }], {});
  const u = Object.fromEntries(r.usos.map(x => [x.ben, x.importe]));
  assert.equal(u['Comisión Rental - Alquiler'], 500);
  assert.equal(u['Comisión Rental - Servicios (DTM)'], 300);
  assert.equal(r.usos.length, 2);
});
