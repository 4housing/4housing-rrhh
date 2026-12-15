'use strict';
const test = require('node:test'), assert = require('node:assert');
const I = require('../js/rrhh-ingresos.js');
const inf = (leg, neto, bono, ocTotal) => ({ filas: [{ legajo: leg, neto4H: neto, bono, ocTotal }] });

test('recibo, bonos y efectivo salen del informe del mes', () => {
  const r = I.serie({ '2026-10': inf(1, 1000, 300, 800) }, 1, new Map());
  assert.deepEqual([r.filas[0].recibo, r.filas[0].bonos, r.filas[0].efectivo, r.filas[0].total], [1000, 300, 500, 1800]);
});
test('variación contra el mes anterior', () => {
  const r = I.serie({ '2026-09': inf(1, 1000, 0, 0), '2026-10': inf(1, 1100, 0, 0) }, 1, new Map());
  assert.equal(r.filas[1].dTotal, 100); assert.ok(Math.abs(r.filas[1].pTotal - 0.1) < 1e-9);
});
test('el histórico solo se suma en meses sin liquidación importada', () => {
  const h = I.bonosHistoricos([{ num_bono: 1, periodo_hasta: '2026-09' }, { num_bono: 2, periodo_hasta: '2026-05' }], [{ num_bono: 1, legajo: 1, importe: 500 }, { num_bono: 2, legajo: 1, importe: 200 }]);
  const r = I.serie({ '2026-09': inf(1, 1000, 300, 300) }, 1, h);
  assert.equal(r.filas.length, 2);
  assert.equal(r.filas[0].periodo, '2026-05'); assert.equal(r.filas[0].fuente, 'histórico'); assert.equal(r.filas[0].recibo, null); assert.equal(r.filas[0].total, 200);
  assert.equal(r.filas[1].bonos, 300);               // septiembre: lo de la liquidación, sin sumar los 500 del histórico
  assert.equal(r.totales.bonos, 500);
});
test('una persona sin datos devuelve lista vacía', () => { assert.equal(I.serie({ '2026-10': inf(2, 1, 0, 0) }, 1, new Map()).filas.length, 0); });
test('la variación no compara un mes de solo bonos del histórico con uno completo', () => {
  const h = I.bonosHistoricos([{ num_bono: 2, periodo_hasta: '2026-05' }], [{ num_bono: 2, legajo: 1, importe: 200 }]);
  const r = I.serie({ '2026-09': inf(1, 1000, 0, 0) }, 1, h);
  assert.equal(r.filas[1].dTotal, null);
});
test('un bono contabilizado en dos meses se reparte en proporción, y la suma cierra exacta', () => {
  const r = I.repartirPorMes([{ num_bono: 1, periodo_hasta: '2026-01' }], [{ num_bono: 1, legajo: 1, importe: 1000.01 }], [{ num_bono: 1, mes: '2026-02', monto: 300 }, { num_bono: 1, mes: '2026-01', monto: 700 }]);
  assert.deepEqual(r.map(x => x.mes), ['2026-01', '2026-02']);
  assert.equal(Math.round((r[0].importe + r[1].importe) * 100), 100001);
  assert.ok(Math.abs(r[0].importe - 700.01) <= 0.01);
});
test('sin filas en bonos_mes se usa el último mes del período', () => {
  const r = I.repartirPorMes([{ num_bono: 5, periodo_desde: '2026-03', periodo_hasta: '2026-04' }], [{ num_bono: 5, legajo: 9, importe: 50 }], []);
  assert.equal(r[0].mes, '2026-04');
});

const infTipos = filas => ({ filas: filas.map(f => Object.assign({ neto4H: 0, bono: 0, bonoMontaje: 0, bonoPosventa: 0, bonoOtro: 0, ocTotal: 0, cuestaTotal: 100, cobra: 0, costoExcel: 0, totalCobradoExcel: 0 }, f)) });
test('un mes cuya liquidación no trae bonos suma los del histórico, por tipo', () => {
  const b = [{ num_bono: 1, tipo: 'posventa', periodo_hasta: '2026-08' }], p = [{ num_bono: 1, legajo: 7, importe: 796 }];
  const m = I.bonosPorMesYTipo(b, p, []).get('2026-08');
  const r = I.conBonosHistoricos(infTipos([{ legajo: 7 }, { legajo: 8 }]), m);
  assert.equal(r.agregado, 796); assert.equal(r.informe.filas[0].bonoPosventa, 796); assert.equal(r.informe.filas[0].cuestaTotal, 896); assert.equal(r.informe.filas[0].ocTotal, 796); assert.equal(r.informe.filas[1].bono, 0);
});
test('si la liquidación del mes ya trae bonos, no se suma el histórico', () => {
  const m = new Map([[7, { bonoMontaje: 50000, bonoPosventa: 0, bonoOtro: 0 }]]);
  const inf = infTipos([{ legajo: 7, bono: 10, bonoMontaje: 10 }]);
  const r = I.conBonosHistoricos(inf, m); assert.equal(r.agregado, 0); assert.equal(r.informe, inf);
});
test('producción tiene su propio tipo y sin_discriminar cuenta como Montaje', () => {
  const b = [{ num_bono: 1, tipo: 'produccion', periodo_hasta: '2026-08' }, { num_bono: 2, tipo: 'sin_discriminar', periodo_hasta: '2026-08' }];
  const x = I.bonosPorMesYTipo(b, [{ num_bono: 1, legajo: 7, importe: 10 }, { num_bono: 2, legajo: 7, importe: 5 }], []).get('2026-08').get(7);
  assert.deepEqual([x.bonoProduccion, x.bonoMontaje, x.bonoOtro], [1000, 500, 0]);
  const r = I.conBonosHistoricos(infTipos([{ legajo: 7 }]), I.bonosPorMesYTipo(b, [{ num_bono: 1, legajo: 7, importe: 10 }], []).get('2026-08'));
  assert.equal(r.informe.filas[0].bonoProduccion, 10); assert.equal(r.informe.filas[0].bonoOtro, 0);
});
test('serie: un mes con liquidación sin bonos muestra los del histórico', () => {
  const h = I.bonosHistoricos([{ num_bono: 1, periodo_hasta: '2026-08' }], [{ num_bono: 1, legajo: 1, importe: 300 }], []);
  const r = I.serie({ '2026-08': inf(1, 1000, 0, 0) }, 1, h);
  assert.equal(r.filas[0].bonos, 300); assert.equal(r.filas[0].fuente, 'liquidación + histórico');
});
test('Costo por mes: se puede sacar solo la producción', () => {
  const M = require('../js/rrhh-mes-a-mes.js');
  const informes = { '2026-08': { filas: [{ legajo: 1, nombre: 'X', departamento: 'D', cuestaTotal: 1000, bonoProduccion: 300, bonoMontaje: 0, bonoPosventa: 0, bonoOtro: 0 }] } };
  assert.equal(M.matriz(informes, ['2026-08'], { medida: 'costo' }).totales.total, 1000);
  assert.equal(M.matriz(informes, ['2026-08'], { medida: 'costo', sinBonos: ['produccion'] }).totales.total, 700);
});

test('efectivo histórico: se suma como coparticipación de OC (costo y cobrado); sin fila no se agrega', () => {
  const ef = I.efectivoPorMes([{ periodo: '2026-06', legajo: 7, grupo: 'adm', importe: 1000 }, { periodo: '2026-06', legajo: 7, grupo: 'dir', importe: 500 }, { periodo: '2026-06', legajo: 99, grupo: 'adm', importe: 10 }]).get('2026-06');
  const r = I.conEfectivoHistorico(infTipos([{ legajo: 7 }, { legajo: 8 }]), ef);
  assert.equal(r.agregado, 1500); assert.equal(r.informe.filas[0].ocTotal, 1500); assert.equal(r.informe.filas[0].cobra, 1500); assert.equal(r.informe.filas[0].cuestaTotal, 1600);
  assert.equal(r.informe.filas[1].ocTotal, 0); assert.equal(r.sinFila, 1);
});
test('serie: el efectivo histórico aparece como efectivo del mes', () => {
  const ef = I.efectivoPorMes([{ periodo: '2026-06', legajo: 1, grupo: 'adm', importe: 700 }]).get('2026-06');
  const inf1 = I.conEfectivoHistorico({ filas: [{ legajo: 1, neto4H: 1000, bono: 0, bonoMontaje: 0, bonoPosventa: 0, bonoOtro: 0, ocTotal: 0, cuestaTotal: 0, cobra: 1000, costoExcel: 0, totalCobradoExcel: 1000, oc: 0, cuestaSinBono: 0 }] }, ef).informe;
  const r = I.serie({ '2026-06': inf1 }, 1, new Map());
  assert.equal(r.filas[0].efectivo, 700); assert.equal(r.filas[0].total, 1700);
});

// ---- bonos pagados fuera de Tango: se suman siempre en su mes (datos SINTÉTICOS) ----
test('fuera de Tango: se suma aunque la liquidación del mes ya traiga bonos; lo «por Tango» no', () => {
  const b = [{ num_bono: 1, tipo: 'montaje', periodo_hasta: '2026-10', pagado_fuera_tango: true }, { num_bono: 2, tipo: 'montaje', periodo_hasta: '2026-10', pagado_fuera_tango: false }];
  const pb = [{ num_bono: 1, legajo: 7, importe: 300 }, { num_bono: 2, legajo: 7, importe: 100 }];
  const delMes = I.bonosPorMesYTipo(b, pb, []).get('2026-10');
  assert.equal(delMes.get(7).bonoMontaje, 40000); assert.equal(delMes.get(7).fuera.bonoMontaje, 30000);
  const base = { legajo: 7, bono: 10, bonoMontaje: 10, bonoPosventa: 0, bonoOtro: 0, bonoProduccion: 0, ocTotal: 10, cuestaTotal: 10, cobra: 10, costoExcel: 10, totalCobradoExcel: 10 };
  const con = I.conBonosHistoricos({ filas: [base] }, delMes);                           // la liquidación trae bonos: solo entra el de fuera de Tango
  assert.equal(con.agregado, 300); assert.equal(con.soloFuera, true); assert.equal(con.informe.filas[0].bono, 310); assert.equal(con.informe.filas[0].cuestaTotal, 310);
  const sin = I.conBonosHistoricos({ filas: [{ ...base, bono: 0, bonoMontaje: 0 }] }, delMes);   // la liquidación no trae bonos: entran los dos (como siempre)
  assert.equal(sin.agregado, 400);
});
test('sin la marca (columna ausente) todo se comporta como antes: con bonos en la liquidación no se suma nada', () => {
  const b = [{ num_bono: 1, tipo: 'montaje', periodo_hasta: '2026-10' }], pb = [{ num_bono: 1, legajo: 7, importe: 300 }];
  const inf = { filas: [{ legajo: 7, bono: 10, bonoMontaje: 10 }] };
  const r = I.conBonosHistoricos(inf, I.bonosPorMesYTipo(b, pb, []).get('2026-10')); assert.equal(r.agregado, 0); assert.equal(r.informe, inf);
});
test('serie de una persona: el bono fuera de Tango aparece en su mes aunque ese mes tenga bonos liquidados', () => {
  const b = [{ num_bono: 1, periodo_hasta: '2026-10', pagado_fuera_tango: true }, { num_bono: 2, periodo_hasta: '2026-10', pagado_fuera_tango: false }];
  const h = I.bonosHistoricos(b, [{ num_bono: 1, legajo: 7, importe: 300 }, { num_bono: 2, legajo: 7, importe: 100 }, { num_bono: 1, legajo: 8, importe: 50 }], []);
  const informes = { '2026-10': { filas: [{ legajo: 7, neto4H: 1000, bono: 10, bonoMontaje: 10, ocTotal: 10 }] } };
  const s7 = I.serie(informes, 7, h).filas[0]; assert.equal(s7.bonos, 310); assert.equal(s7.fuente, 'liquidación + histórico');
  const s8 = I.serie(informes, 8, h).filas; assert.equal(s8.length, 1); assert.equal(s8[0].bonos, 50); assert.equal(s8[0].fuente, 'histórico');   // sin fila ese mes: igual figura lo que cobró
});
