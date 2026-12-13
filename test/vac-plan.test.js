'use strict';
const test = require('node:test'), assert = require('node:assert');
const P = require('../js/rrhh-vac-plan.js');

// datos SINTÉTICOS (legajos 9xx): ningún dato real
const emp = (legajo, o) => ({ legajo, nombre: 'Apellido' + legajo + ', Nombre' + legajo, fecha_egreso: null, alta_original: null, ultima_alta: '2022-03-01', alta_tango: null, ...o });
const an = (legajo, anio, o) => ({ legajo, anio, saldo_ant_conv: 0, disp_conv: 0, adel_conv: 0, saldo_ant_adic: 0, disp_adic: 0, adel_adic: 0, ...o });
const tr = (legajo, anio, desde, hasta, dias, tipo) => ({ legajo, anio, desde, hasta, dias, estado: 'Transferido', tipo: tipo || 'Convenio', periodo: 'Año actual' });
const calc = (o) => P.calcular({ corte: '2030-12-03', anio: 2030, planes: {}, anios: [], tramos: [], ...o });

test('nombreCorto: apellido y tres letras del nombre', () => {
  assert.strictEqual(P.nombreCorto('Gomez Perez, Maria Laura'), 'Gomez Perez, Mar.');
  assert.strictEqual(P.nombreCorto('Sosa'), 'Sosa');
});

test('fechaDe: Date, serie de Excel y textos con barras o guiones', () => {
  assert.strictEqual(P.fechaDe('5/1/2030'), '2030-01-05'); assert.strictEqual(P.fechaDe('05-01-2030'), '2030-01-05'); assert.strictEqual(P.fechaDe('2030-01-05'), '2030-01-05');
  assert.strictEqual(P.fechaDe(new Date(Date.UTC(2030, 0, 5))), '2030-01-05'); assert.strictEqual(P.fechaDe(''), null);
});

test('leerTango: lee las hojas Vacaciones y Tramos y descarta lo marcado para eliminar', () => {
  const vac = [['Año de cierre vacacional', 'Número de legajo', 'Saldo anterior de días por convenio', 'Días por convenio disponibles año actual', 'Días por convenio de adelanto', 'Saldo anterior de días adicionales', 'Días adicionales disponibles año actual', 'Días adicionales de adelanto', 'Observaciones', 'Eliminar'],
    [2030, 901, 7, 21, 0, 0, 0, 0, '', 'No'], [2030, 902, 0, 14, 0, 0, 0, 0, '', 'Sí']];
  const tra = [['Año de cierre vacacional', 'Número de legajo', 'Desde fecha', 'Hasta fecha', 'Fecha de novedad', 'Días planificados', 'Estado', 'Tipo de vacación', 'Período', 'Eliminar'],
    [2030, 901, new Date(Date.UTC(2030, 2, 4)), '8/3/2030', '', 5, 'Transferido', 'Convenio', 'Año actual', 'No']];
  assert.ok(P.esFormato([vac, tra])); assert.ok(!P.esFormato([vac]));
  const r = P.leerTango([vac, tra]);
  assert.deepStrictEqual(r.errores, []);
  assert.deepStrictEqual(r.anios, [{ legajo: 901, anio: 2030, saldo_ant_conv: 7, disp_conv: 21, adel_conv: 0, saldo_ant_adic: 0, disp_adic: 0, adel_adic: 0 }]);
  assert.deepStrictEqual(r.tramos, [{ legajo: 901, anio: 2030, desde: '2030-03-04', hasta: '2030-03-08', dias: 5, estado: 'Transferido', tipo: 'Convenio', periodo: 'Año actual' }]);
  assert.ok(P.leerTango([[['nada']]]).errores.length);
  const mala = [tra[0], [2030, 901, '8/3/2030', '4/3/2030', '', 5, '', '', '', 'No']];
  assert.ok(P.leerTango([vac, mala]).errores.length);                 // hasta anterior a desde
});

test('calcular: pendiente, tomados, planificados y disponible', () => {
  const anios = [an(901, 2029, { saldo_ant_conv: 0, disp_conv: 21 }), an(901, 2030, { disp_conv: 21 })];
  const tramos = [tr(901, 2029, '2030-01-10', '2030-01-16', 7), tr(901, 2030, '2030-06-03', '2030-06-09', 7), tr(901, 2030, '2031-01-07', '2031-01-13', 7)];
  const [r] = calc({ empleados: [emp(901)], anios, tramos });
  assert.strictEqual(r.ley, 21); assert.strictEqual(r.dias, 21); assert.strictEqual(r.ok, true);
  assert.strictEqual(r.pendiente, 14);              // 21 de 2029 − 7 tomados con cargo a 2029
  assert.strictEqual(r.tomados, 7); assert.strictEqual(r.planificados, 7);
  assert.strictEqual(r.disponible, 14 + 21 - 7 - 7);
});

test('calcular: el saldo inicial de la primera fila cuenta en el pendiente', () => {
  const [r] = calc({ empleados: [emp(901)], anios: [an(901, 2029, { saldo_ant_conv: 4, saldo_ant_adic: 1, disp_conv: 14 })] });
  assert.strictEqual(r.pendiente, 19);
});

test('calcular: días reconocidos distintos de la ley se marcan con ✘ y mandan en el cálculo', () => {
  const [r] = calc({ empleados: [emp(901)], planes: { 901: { dias_reconocidos: 28 } }, anios: [an(901, 2029, { disp_conv: 21 })] });
  assert.strictEqual(r.ley, 21); assert.strictEqual(r.dias, 28); assert.strictEqual(r.ok, false); assert.strictEqual(r.disponible, 21 + 28);
  const [q] = calc({ empleados: [emp(901, { ultima_alta: '2015-05-05' })], planes: { 901: { dias_reconocidos: 28 } } });
  assert.strictEqual(q.ley, 28); assert.strictEqual(q.ok, true);       // si la fecha real da lo mismo, pasa a ✔
});

test('calcular: los días del año son los de Tango (no se fuerzan a la ley) y el tilde avisa si no coinciden', () => {
  const tango28 = [an(901, 2030, { disp_conv: 28 })];
  const [a] = calc({ empleados: [emp(901)], anios: tango28 });                       // la ley da 21, Tango cargó 28
  assert.strictEqual(a.ley, 21); assert.strictEqual(a.tango, 28); assert.strictEqual(a.dias, 28); assert.strictEqual(a.ok, false);
  const [b] = calc({ empleados: [emp(901)], anios: [an(901, 2030, { disp_conv: 21 })] }); assert.strictEqual(b.ok, true);
  const [c] = calc({ empleados: [emp(901)], anios: tango28, planes: { 901: { dias_reconocidos: 21 } } }); assert.strictEqual(c.dias, 21); assert.strictEqual(c.ok, true);   // lo reconocido manda sobre Tango
  const [d] = calc({ empleados: [emp(901)], anios: [an(901, 2029, { disp_conv: 21 })] }); assert.strictEqual(d.tango, null); assert.strictEqual(d.dias, 21);   // año sin cargar en Tango: se proyecta con la ley
  const [e] = calc({ empleados: [emp(901)], anios: [an(901, 2030, { disp_conv: 14, disp_adic: 7 })] }); assert.strictEqual(e.tango, 21);   // convenio + adicionales
});

test('calcular: fecha base = ajustada, o alta original, o última alta (en ese orden)', () => {
  const e = emp(901, { alta_original: '2008-02-02', ultima_alta: '2022-03-01' });
  assert.strictEqual(calc({ empleados: [e] })[0].fuente, 'Alta original'); assert.strictEqual(calc({ empleados: [e] })[0].base, '2008-02-02');
  const x = calc({ empleados: [e], planes: new Map([[901, { fecha_base: '2012-01-01' }]]) })[0]; assert.strictEqual(x.fuente, 'Ajustada'); assert.strictEqual(x.ley, 28);
  assert.strictEqual(calc({ empleados: [emp(901)] })[0].fuente, 'Tango');
  assert.strictEqual(calc({ empleados: [emp(901, { ultima_alta: null, alta_tango: '2018-01-01' })] })[0].base, '2018-01-01');
});

test('calcular: ingreso en el año: proporcional solo si trabajó menos de la mitad del año', () => {
  assert.strictEqual(calc({ empleados: [emp(901, { ultima_alta: '2030-01-16' })] })[0].ley, 14);
  assert.strictEqual(calc({ empleados: [emp(901, { ultima_alta: '2030-09-21' })] })[0].ley, 5);
  assert.strictEqual(calc({ empleados: [emp(901, { ultima_alta: '2031-02-01' })] })[0].ley, 0);   // todavía no ingresó
});

test('calcular: ajuste de adicionales que Tango trae y que no salen de lo que quedó sin tomar', () => {
  // 2029: 21 + 21 de 2030 de saldo anterior propio; Tango carga 14 adicionales «de más» en 2030 (antigüedad reconocida)
  const anios = [an(901, 2029, { disp_conv: 21 }), an(901, 2030, { saldo_ant_conv: 14, disp_conv: 21, saldo_ant_adic: 14 })];
  const tramos = [tr(901, 2029, '2030-01-02', '2030-01-08', 7)];
  const [r] = calc({ empleados: [emp(901)], anios, tramos });
  assert.strictEqual(r.ajuste, 14); assert.strictEqual(r.pendiente, 14 + 14);
  // adicionales que sí vienen de un año anterior (disp_adic) no son ajuste
  const [q] = calc({ empleados: [emp(902)], anios: [an(902, 2029, { disp_conv: 14, disp_adic: 7 }), an(902, 2030, { saldo_ant_conv: 14, saldo_ant_adic: 7, disp_conv: 14 })] });
  assert.strictEqual(q.ajuste, 0); assert.strictEqual(q.pendiente, 21);
});

test('calcular: no incluye egresados ni excluidos', () => {
  const r = calc({ empleados: [emp(901), emp(902, { fecha_egreso: '2029-01-01' }), emp(903)], planes: { 903: { excluido: true } } });
  assert.deepStrictEqual(r.map(x => x.legajo), [901]);
});

test('gantt: marca las semanas con vacaciones ya tomadas (1) y planificadas (2)', () => {
  assert.strictEqual(P.lunes('2030-12-03'), '2030-12-02'); assert.strictEqual(P.lunes('2030-12-02'), '2030-12-02'); assert.strictEqual(P.lunes('2030-12-08'), '2030-12-02');
  const g = P.gantt({ filas: [{ legajo: 901 }, { legajo: 902 }], corte: '2030-12-03', desde: '2030-11-25', semanas: 4,
    tramos: [tr(901, 2030, '2030-11-27', '2030-11-27', 1), tr(901, 2030, '2030-12-04', '2030-12-10', 5), tr(901, 2030, '2030-12-16', '2030-12-16', 1)] });
  assert.deepStrictEqual(g.semanas, ['2030-11-25', '2030-12-02', '2030-12-09', '2030-12-16']);
  assert.deepStrictEqual(g.filas[0].celdas, [1, 2, 2, 2]);       // la semana del 02/12 tiene un tramo que termina después del corte → planificado
  assert.deepStrictEqual(g.filas[1].celdas, [0, 0, 0, 0]);
  assert.ok(/04\/12 al 10\/12 \(5 d\)/.test(g.filas[0].detalle[1]));
});

test('tramosDePedidos: cuentan los pedidos vigentes que Tango todavía no tiene', () => {
  const q = (o) => ({ legajo: 901, desde: '2030-12-14', hasta: '2030-12-20', dias: 5, estado: 'pedido', ...o });
  const t = P.tramosDePedidos([q({}), q({ id: 2, estado: 'aprobado', desde: '2031-02-01', hasta: '2031-02-07' }), q({ estado: 'rechazado' }), q({ estado: 'cancelado' }), q({ desde: '2029-03-01', hasta: '2029-03-05' })], [], 2030);
  assert.deepStrictEqual(t.map(x => [x.desde, x.hasta, x.dias, x.anio, x.origen]), [['2030-12-14', '2030-12-20', 5, 2030, 'pedido'], ['2031-02-01', '2031-02-07', 5, 2030, 'pedido']]);
  const dup = P.tramosDePedidos([q({})], [tr(901, 2030, '2030-12-16', '2030-12-22', 5)], 2030);        // Tango ya lo trae (se superpone): no se cuenta dos veces
  assert.deepStrictEqual(dup, []);
  assert.strictEqual(P.tramosDePedidos([q({})], [tr(902, 2030, '2030-12-14', '2030-12-20', 5)], 2030).length, 1);   // otro legajo no lo tapa
});

test('un pedido impacta en planificados, en disponible y en el Gantt', () => {
  const anios = [an(901, 2030, { disp_conv: 21 })];
  const base = calc({ empleados: [emp(901)], anios })[0];
  const ped = P.tramosDePedidos([{ legajo: 901, desde: '2030-12-14', hasta: '2030-12-20', dias: 5, estado: 'pedido' }, { legajo: 901, desde: '2030-11-10', hasta: '2030-11-14', dias: 3, estado: 'aprobado' }], [], 2030);
  const con = calc({ empleados: [emp(901)], anios, tramos: ped })[0];
  assert.strictEqual(con.planificados, base.planificados + 5); assert.strictEqual(con.tomados, base.tomados + 3);   // 14/12 es posterior al corte (03/12); 10/11 ya pasó
  assert.strictEqual(con.disponible, base.disponible - 8);
  const g = P.gantt({ filas: [{ legajo: 901 }], corte: '2030-12-03', desde: '2030-12-02', semanas: 3, tramos: ped });
  assert.deepStrictEqual(g.filas[0].celdas, [0, 3, 3]);   // el pedido del 14 al 20 toca dos semanas
});

test('Gantt: período por defecto (mes actual + 3) y semanas de un rango de meses', () => {
  assert.deepEqual(P.periodoPorDefecto('2026-12-05'), { desde: '2026-12', hasta: '2027-03' });
  assert.equal(P.sumarMeses('2026-11', 3), '2027-02'); assert.equal(P.sumarMeses('2026-01', -1), '2025-12');
  const r = P.rangoSemanas('2026-12', '2027-03');
  assert.deepEqual([r.desde, r.semanas], ['2026-11-30', 18]);                  // lunes 30/11/2026 … lunes 29/03/2027 (inclusive)
  assert.deepEqual([P.rangoSemanas('2025-04', '2025-04').desde, P.rangoSemanas('2025-04', '2025-04').semanas], ['2025-03-31', 5]);
  assert.equal(P.rangoSemanas('2027-03', '2026-12').ym1, '2026-12');           // al revés: se da vuelta
  assert.equal(P.rangoSemanas('2025-04', '2030-01').ym2, '2028-03');           // tope de 36 meses
});
