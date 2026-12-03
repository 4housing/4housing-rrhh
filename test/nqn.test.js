const test = require('node:test'), assert = require('node:assert');
const N = require('../js/rrhh-nqn.js');
// datos SINTÉTICOS (no son valores reales)
const resumen = [
  ['Resumen'], ['nota'], ['POR QUINCENA'],
  ['Quincena', 'Mes', 'Días háb.', 'Jornal Base ($)', 'Var % Jornal', 'Var acum.', 'Neto Recibo total ($)', 'Neto Efectivo total ($)', 'Total ($)'],
  ['2030-01 1Q', '2030-01', 10, 1000, '', 0, 300, 600, 900],
  ['2030-01 2Q', '2030-01', 11, 1000, 0, 0, 330, 660, 990],
  ['2030-02 1Q', '2030-02', 11, 1100, 0.1, 0.1, 340, 700, 1040],
  ['2030-03 1Q', '2030-03', 10, 1100, 0, 0.1, 350, 710, 1060],
  [], ['POR MES'],
  ['Mes', 'Jornal Base al cierre ($)', 'Var % Jornal'],
  ['2030-01', 1000, ''], ['2030-02', 1100, 0.1], ['2030-03', 1100, 0],
  [], ['DETALLE POR EMPLEADO'],
  ['Quincena', 'Mes', 'Legajo', 'Apellido Nombre', 'Días háb.'],
  ['2030-01 1Q', '2030-01', 1, 'X', 10], ['2030-01 1Q', '2030-01', 2, 'Y', 10], ['2030-01 2Q', '2030-01', 1, 'X', 11], ['2030-02 1Q', '2030-02', 1, 'X', 11], ['2030-03 1Q', '2030-03', 1, 'X', 10]];
const hoja1 = [[200, 'Base mensual'], [100, 'Base Quincenal'], [40, 'Recibo'], [60, 'Efectivo']];
test('leer: meses, quincenas, base y personas por quincena', () => {
  const L = N.leer(resumen, hoja1, '2030-12');
  assert.deepEqual(L.errores, []);
  assert.deepEqual(L.meses.map(m => [m.periodo, m.jornal_efectivo]), [['2030-01', 1000], ['2030-02', 1100], ['2030-03', 1100]]);
  assert.equal(L.quincenas.length, 4);
  assert.equal(L.quincenas[0].personas, 2); assert.equal(L.quincenas[1].personas, 1);
  assert.deepEqual(L.base, { recibo: 40, efectivo: 60, dias: 11 });
});
test('leer: no carga meses posteriores a hoy y avisa si falta Hoja1', () => {
  const L = N.leer(resumen, null, '2030-02');
  assert.deepEqual(L.meses.map(m => m.periodo), ['2030-01', '2030-02']); assert.equal(L.quincenas.length, 3);
  assert.ok(L.avisos.length === 1 && L.base === null);
});
test('leer: errores claros', () => {
  assert.ok(N.leer(null).errores.length); assert.ok(N.leer([['nada']]).errores.length);
});
test('derivar: valor hora, hora extra 50 % y quincenas', () => {
  const d = N.derivar(880); assert.equal(d.valor_hora, 110); assert.equal(d.hora_extra_50, 165); assert.equal(d.q10, 8800); assert.equal(d.q11, 9680); assert.equal(d.q12, 10560);
});
test('variaciones: % contra el mes anterior', () => {
  const v = N.variaciones([{ periodo: '2030-02', j: 1100 }, { periodo: '2030-01', j: 1000 }, { periodo: '2030-03', j: 1100 }], 'j');
  assert.equal(v[0].pct, null); assert.ok(Math.abs(v[1].pct - 0.1) < 1e-9); assert.equal(v[2].pct, 0);
});
test('comparar: nuevo / igual / cambia', () => {
  const L = N.leer(resumen, hoja1, '2030-12');
  const c = N.comparar(L, { meses: [{ periodo: '2030-01', jornal_efectivo: 1000, recibo_quincenal_ref: 40, efectivo_quincenal_ref: 60 }, { periodo: '2030-02', jornal_efectivo: 1090 }], quincenas: [{ periodo: '2030-01', quincena: 1, dias: 10, jornal_base: 1000, neto_recibo: 300, neto_efectivo: 600, personas: 2 }] });
  const f = (t, k, d) => c.find(x => x.tabla === t && x.clave === k && x.campo === d);
  assert.equal(f('mes', '2030-01', 'jornal_efectivo').estado, 'igual'); assert.equal(f('mes', '2030-02', 'jornal_efectivo').estado, 'cambia'); assert.equal(f('mes', '2030-03', 'jornal_efectivo').estado, 'nuevo');
  assert.equal(f('quincena', '2030-01 1Q', 'neto_recibo').estado, 'igual'); assert.equal(f('quincena', '2030-01 2Q', 'neto_recibo').estado, 'nuevo');
  assert.equal(f('mes', '2030-01', 'recibo_quincenal_ref').estado, 'igual'); assert.equal(f('mes', '2030-02', 'recibo_quincenal_ref'), undefined);
});

// ---- liquidación de Tango (datos SINTÉTICOS) ----
const encab = ['Legajo', 'Apellidos', 'Nombre', 'C.U.I.L.', 'Período liquidado', 'Nro. de concepto', 'Desc. de concepto', 'Grupo de concepto', 'Importe del concepto', 'Afecta', 'Importe liquidado', 'Cantidad liquidada', 'Valor liquidado'];
const fila = (per, nro, imp, cant, val) => [1, 'X', 'Y', 'no se lee', per, nro, 'c', 'Haberes', 0, 'Si', imp, cant, val];
const rec = [encab, fila('2030-01-01', 1000, 100, 88, 100), fila('2030-01-01', 1100, 6.25, 88, 6.25), fila('2030-01-01', 1550, 50, 0, 50),
  fila('2030-02-01', 1000, 105, 88, 105), fila('2030-02-01', 1000, 110, 88, 110), fila('2030-02-01', 1600, 2, 88, 2), fila('2030-02-01', 1550, 300, 0, 300), fila('2030-02-01', 1100, 7.7, 88, 7.7)];
const oc = [encab, fila('2030-02-01', 55011, 1, 11, 2000), fila('2030-02-01', 55011, 1, 11, 800)];
test('leerLiquidacion: hora, mejora, presentismo y jornal de efectivo por mes (toma el mayor del mes)', () => {
  const L = N.leerLiquidacion(rec, oc, '2030-12');
  assert.deepEqual(L.meses.map(m => m.periodo), ['2030-01', '2030-02']);
  assert.equal(L.meses[0].hora_recibo, 100); assert.equal(L.meses[0].presentismo_quincena, 50); assert.equal(L.meses[0].mejora_hora, undefined); assert.equal(L.meses[0].jornal_efectivo, undefined);
  assert.equal(L.meses[1].hora_recibo, 110); assert.equal(L.meses[1].mejora_hora, 2); assert.equal(L.meses[1].jornal_efectivo, 2000);
  assert.equal(L.avisos.length, 1);        // febrero: el descanso (7,7) ya no es 6,25 % de la hora (110)
});
test('leerLiquidacion: sin las columnas esperadas avisa y no rompe', () => {
  assert.ok(N.leerLiquidacion([['nada']], null).avisos.length >= 1);
});
test('unir: el jornal del resumen manda y la liquidación completa lo que falta', () => {
  const R = N.leer(resumen, hoja1, '2030-12'), Q = N.leerLiquidacion(rec, oc, '2030-12'), U = N.unir(R, Q);
  const f = p => U.meses.find(m => m.periodo === p);
  assert.equal(f('2030-01').jornal_efectivo, 1000); assert.equal(f('2030-01').hora_recibo, 100);   // enero: jornal del resumen + hora de la liquidación
  assert.equal(f('2030-02').jornal_efectivo, 1100); assert.equal(f('2030-02').hora_recibo, 110);   // no pisa con el 2000 de la liquidación
  assert.equal(U.quincenas.length, 4);
  assert.equal(N.unir(null, N.leerLiquidacion(rec, null)).meses[1].hora_recibo, 110);
});
test('reciboQuincena: horas × (hora × 1,125 + mejora) + presentismo y neto −19 %', () => {
  const r = N.reciboQuincena({ hora_recibo: 100, mejora_hora: 8, presentismo_quincena: 50 }, 10);
  assert.equal(r.horas, 80); assert.equal(r.bruto, 80 * (112.5 + 8) + 50); assert.ok(Math.abs(r.neto - r.bruto * 0.81) < 1e-9);
  assert.equal(N.reciboQuincena({}, 11).neto, null);
  assert.deepEqual(N.derivar(null), {});
});
test('comparar: la base de partida va en el primer mes con jornal de efectivo', () => {
  const U = N.unir(N.leer(resumen, hoja1, '2030-12'), N.leerLiquidacion(rec, oc, '2030-12'));
  const c = N.comparar(U, { meses: [], quincenas: [] });
  assert.ok(c.find(x => x.clave === '2030-01' && x.campo === 'recibo_quincenal_ref'));   // 2030-01 ya tiene jornal (del resumen)
  assert.ok(c.find(x => x.clave === '2030-02' && x.campo === 'hora_recibo'));
});
