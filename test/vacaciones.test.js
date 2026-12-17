'use strict';
const test = require('node:test'), assert = require('node:assert');
const V = require('../js/rrhh-vacaciones.js'), N = require('../js/rrhh-novedades.js');

const ped = (o) => ({ id: 'p1', empresa: '4H', legajo: 901, anio: 2030, desde: '2030-03-04', hasta: '2030-03-08', dias: 5, codigo: 'VACJOR', estado: 'aprobado', novedades_generadas_en: null, observaciones: null, ...o });

test('saldo: normalizar y validar', () => {
  const s = V.normalizarSaldo({ empresa: '4H', legajo: '901', anio: '2030', dias: '14,5', nota: ' ' });
  assert.deepStrictEqual(s, { empresa: '4H', legajo: 901, anio: 2030, dias: 14.5, nota: null });
  assert.deepStrictEqual(V.validarSaldo(s), []);
  assert.ok(V.validarSaldo({ ...s, empresa: '' }).length);
  assert.ok(V.validarSaldo({ ...s, dias: 14.3 }).length);          // de a medio día
  assert.ok(V.validarSaldo({ ...s, dias: -1 }).length);
  assert.ok(V.validarSaldo({ ...s, dias: NaN }).length);
  assert.ok(V.validarSaldo({ ...s, legajo: 0 }).length);
  assert.ok(V.validarSaldo({ ...s, anio: 1999 }).length);
});
test('pedido: normalizar toma el año de «desde» y valida', () => {
  const p = V.normalizarPedido({ empresa: '4H', legajo: '901', desde: '2030-03-04', hasta: '2030-03-08', dias: '5', codigo: ' vacjor ', observaciones: '' });
  assert.strictEqual(p.cantidad, 5); assert.strictEqual(p.anio, 2030); assert.strictEqual(p.codigo, 'VACJOR'); assert.strictEqual(p.observaciones, null);
  assert.deepStrictEqual(V.validarPedido(p), []);
  assert.ok(V.validarPedido({ ...p, empresa: '' }).length);
  assert.ok(V.validarPedido({ ...p, hasta: '2030-03-03' }).length);
  assert.ok(V.validarPedido({ ...p, desde: '2030-02-31' }).length);
  assert.ok(V.validarPedido({ ...p, dias: 0 }).length);
  assert.ok(V.validarPedido({ ...p, dias: NaN }).length);
  assert.ok(V.validarPedido({ ...p, codigo: '' }).length);
  assert.deepStrictEqual(V.validarPedido({ ...p, dias: 2.5 }), []);
});
test('circuito de estados', () => {
  assert.ok(V.puedePasar(ped({ estado: 'pedido' }), 'aprobado_jefe'));
  assert.ok(!V.puedePasar(ped({ estado: 'pedido' }), 'aprobado'));          // no se salta al jefe
  assert.ok(V.puedePasar(ped({ estado: 'aprobado_jefe' }), 'aprobado'));
  assert.ok(V.puedePasar(ped({ estado: 'aprobado' }), 'cancelado'));
  assert.ok(!V.puedePasar(ped({ estado: 'aprobado', novedades_generadas_en: '2030-03-01T00:00:00Z' }), 'cancelado'));
  assert.ok(!V.puedePasar(ped({ estado: 'rechazado' }), 'aprobado'));
  assert.ok(!V.puedePasar(ped({ estado: 'cancelado' }), 'pedido'));
});
test('rango y fechas sugeridas: lunes a viernes sin feriados, sin depender de la zona horaria', () => {
  assert.deepStrictEqual(V.rango('2030-03-09', '2030-03-11'), ['2030-03-09', '2030-03-10', '2030-03-11']);
  assert.strictEqual(V.rango('2030-03-01', '2030-03-31').length, 31);
  assert.deepStrictEqual(V.sugerirFechas('2030-03-04', '2030-03-10', new Set()), ['2030-03-04', '2030-03-05', '2030-03-06', '2030-03-07', '2030-03-08']);   // 2030-03-04 es lunes
  assert.deepStrictEqual(V.sugerirFechas('2030-03-04', '2030-03-08', ['2030-03-06']), ['2030-03-04', '2030-03-05', '2030-03-07', '2030-03-08']);
});
test('hastaDe y reincorporacion: días corridos, el feriado en el medio no se descuenta', () => {
  assert.strictEqual(V.hastaDe('2027-02-01', 7), '2027-02-07');
  assert.strictEqual(V.hastaDe('2030-10-13', 6), '2030-10-18');
  assert.strictEqual(V.hastaDe('2027-02-01', 2.5), '2027-02-03');
  assert.strictEqual(V.hastaDe('2027-02-01', 0), null); assert.strictEqual(V.hastaDe('', 5), null);
  assert.strictEqual(V.reincorporacion('2027-02-07', []), '2027-02-08');                       // domingo → lunes
  assert.strictEqual(V.reincorporacion('2027-02-07', ['2027-02-08']), '2027-02-09');           // lunes feriado → martes
  assert.strictEqual(V.reincorporacion('2027-02-05', []), '2027-02-08');                       // viernes → lunes
  assert.strictEqual(V.reincorporacion('2027-02-03', new Set()), '2027-02-04');
});
test('novedadesDePedido: UNA por pedido (inicio + días corridos), solo si está aprobado y sin generar', () => {
  const r = V.novedadesDePedido(ped());
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.novedades.length, 1);
  const n = r.novedades[0];
  assert.ok(n.codigo === 'VACJOR' && n.fecha === '2030-03-04' && n.cantidad === 5 && n.valor === 0 && n.origen === 'vacaciones' && n.empresa === '4H' && n.vac_pedido === 'p1' && N.validar(N.normalizar(n)).length === 0);
  assert.ok(V.novedadesDePedido(ped({ estado: 'pedido' })).errores.length);
  assert.ok(V.novedadesDePedido(ped({ novedades_generadas_en: 'x' })).errores.length);
  assert.ok(V.novedadesDePedido(ped({ dias: 0 })).errores.length);
});
test('resumen: saldo, pendientes y control de integridad', () => {
  const saldos = [{ empresa: '4H', legajo: 901, anio: 2030, dias: 14 }, { empresa: '4H', legajo: 902, anio: 2030, dias: 2 }, { empresa: '4H_OC', legajo: 901, anio: 2030, dias: 20 }];
  const pedidos = [ped({ id: 'a', novedades_generadas_en: 'x' }), ped({ id: 'b', estado: 'pedido', dias: 3 }), ped({ id: 'c', legajo: 902, dias: 3 }), ped({ id: 'd', legajo: 903, dias: 1, estado: 'rechazado' })];
  const nov = [{ vac_pedido: 'a', cantidad: 4 }];          // la novedad informa 4 días para un pedido de 5
  const r = V.resumen(saldos, pedidos, nov), por = l => r.find(x => x.legajo === l && x.empresa === '4H');
  assert.strictEqual(por(901).restante, 9); assert.strictEqual(por(901).conPendientes, 6);
  assert.ok(por(901).control.some(c => /novedades informan 4 días/i.test(c)));
  assert.strictEqual(por(902).restante, -1); assert.ok(por(902).control.includes('Saldo negativo')); assert.ok(por(902).control.some(c => /sin novedades generadas/i.test(c)));
  assert.ok(por(903).control.includes('Sin saldo cargado')); assert.strictEqual(por(903).restante, null);
  assert.strictEqual(r.length, 4);                                   // la misma persona en dos empresas = dos saldos
  assert.strictEqual(r.find(x => x.empresa === '4H_OC').restante, 20);
  assert.deepStrictEqual(V.resumen([{ empresa: '4H', legajo: 1, anio: 2030, dias: 10 }], [], []).map(x => x.control), [[]]);
});

test('antigüedad: años, meses y días, y días que corresponden por la escala', () => {
  const a = V.antiguedad('2020-03-15', '2025-12-31'); assert.deepStrictEqual([a.anios, a.meses, a.dias], [5, 9, 16]);
  assert.strictEqual(V.antiguedad('2025-12-31', '2025-12-31').totalDias, 0); assert.strictEqual(V.antiguedad('2026-01-01', '2025-12-31'), null); assert.strictEqual(V.antiguedad('', '2025-12-31'), null);
  assert.deepStrictEqual([V.antiguedad('2025-01-31', '2025-03-01').meses, V.antiguedad('2025-01-31', '2025-03-01').dias], [0, 29]);   // pasa por febrero
  assert.strictEqual(V.antiguedad('2024-02-29', '2025-02-28').anios, 0);
  const dias = alta => V.diasDelAnio(alta, 2030).dias;
  assert.strictEqual(dias('2025-12-31'), 14);                       // 5 años justos al 31/12: todavía 14
  assert.strictEqual(dias('2025-12-30'), 21);                       // 5 años y un día
  assert.strictEqual(dias('2020-12-31'), 21); assert.strictEqual(dias('2020-12-30'), 28);   // 10 años justos / 10 y un día
  assert.strictEqual(dias('2010-12-31'), 28); assert.strictEqual(dias('2010-12-30'), 35);   // 20 años justos / 20 y un día
  assert.strictEqual(V.diasDelAnio('2031-01-01', 2030), null);      // todavía no había ingresado
});
test('diasDelAnio: el año de ingreso es proporcional (1 día cada 20 corridos)', () => {
  const r = V.diasDelAnio('2030-08-04', 2030); assert.strictEqual(r.proporcional, true); assert.strictEqual(r.dias, 7);          // 150 días
  assert.strictEqual(V.diasDelAnio('2030-12-31', 2030).dias, 0);
  assert.strictEqual(V.diasDelAnio('2030-01-01', 2030).dias, 14);                                                              // trabajó el año entero: escala completa, no 18
  assert.strictEqual(V.diasDelAnio('2030-01-16', 2030).proporcional, false);                                                   // 350 días: más de la mitad del año
  assert.strictEqual(V.diasDelAnio('2030-07-02', 2030).dias, 14); assert.strictEqual(V.diasDelAnio('2030-07-03', 2030).dias, 9);   // 183 días (mitad) / 182 (menos de la mitad)
});
test('resumen: las vacaciones se toman del año más viejo y queda el acumulado', () => {
  const saldos = [{ empresa: '4H', legajo: 901, anio: 2029, dias: 7 }, { empresa: '4H', legajo: 901, anio: 2030, dias: 14 }];
  const pedidos = [ped({ id: 'x1', desde: '2030-03-04', dias: 5, estado: 'aprobado', novedades_generadas_en: 't' }), ped({ id: 'x2', desde: '2030-06-03', dias: 5, estado: 'aprobado', novedades_generadas_en: 't' }),
    ped({ id: 'x3', desde: '2030-09-02', dias: 3, estado: 'pedido' })];
  const nov = [{ vac_pedido: 'x1', cantidad: 5 }, { vac_pedido: 'x2', cantidad: 5 }];
  const r = V.resumen(saldos, pedidos, nov), a29 = r.find(x => x.anio === 2029), a30 = r.find(x => x.anio === 2030);
  assert.deepStrictEqual([a29.aprobados, a29.restante], [7, 0]);              // 5 + 2 salen del 2029 hasta dejarlo en cero
  assert.deepStrictEqual([a30.aprobados, a30.restante], [3, 11]);            // los otros 3 salen del 2030
  assert.strictEqual(a30.acumulado, 11); assert.strictEqual(a29.acumulado, 11);
  assert.strictEqual(a30.pendientes, 3); assert.strictEqual(a30.conPendientes, 8);
  assert.deepStrictEqual(r.flatMap(x => x.control), []);
});

test('solapes: vacaciones ya cargadas en Tango, Delta o la app (inicio + días corridos)', () => {
  const f = { tramos: [{ desde: '2030-03-10', hasta: '2030-03-14' }], novedades: [{ fecha: '2030-04-01', cantidad: 6, fuente: 'Novedades de Delta' }, { fecha: '2030-05-06', cantidad: 3 }] };
  assert.deepStrictEqual(V.solapes('2030-03-14', '2030-03-20', f).map(r => r.fuente), ['Tango']);           // toca el último día
  assert.deepStrictEqual(V.solapes('2030-03-15', '2030-03-20', f), []);                                   // justo después
  assert.deepStrictEqual(V.solapes('2030-04-06', '2030-04-09', f).map(r => [r.fuente, r.desde, r.hasta]), [['Novedades de Delta', '2030-04-01', '2030-04-06']]);   // 1/4 + 6 días corridos = hasta el 6/4
  assert.deepStrictEqual(V.solapes('2030-04-07', '2030-04-09', f), []);
  assert.deepStrictEqual(V.solapes('2030-05-08', '2030-05-08', f).map(r => r.hasta), ['2030-05-08']);      // sin fuente → «Novedades»
  assert.deepStrictEqual(V.solapes('2030-01-01', '2030-12-31', f).length, 3);
  assert.deepStrictEqual(V.solapes('2030-03-10', '2030-03-12', {}), []);
});

test('novedadesDeTramos: una novedad por tramo que empieza en el mes, VACM/VACJOR, sin duplicar las existentes', () => {
  const V = require('../js/rrhh-vacaciones.js');
  const emp = [{ legajo: 1, tipo_pago: 'jornalizado' }, { legajo: 2, tipo_pago: 'mensualizado' }, { legajo: 3, tipo_pago: 'jornalizado' }];
  const tr = [{ legajo: 1, desde: '2030-12-14', hasta: '2030-12-20' }, { legajo: 2, desde: '2030-12-02', hasta: '2030-12-06' }, { legajo: 3, desde: '2030-12-10', hasta: '2030-12-12' },
    { legajo: 1, desde: '2030-11-25', hasta: '2030-12-03' }, { legajo: 1, desde: '2031-01-04', hasta: '2031-01-09' }];
  const r = V.novedadesDeTramos(tr, emp, [{ legajo: 3, fecha: '2030-12-10', cantidad: 3, fuente: 'novedad de la app' }], '2030-12-01', '2030-12-31', '4H');
  assert.deepEqual(r.nuevas.map(n => [n.legajo, n.fecha, n.codigo, n.cantidad, n.origen, n.empresa]), [[1, '2030-12-14', 'VACJOR', 7, 'vacaciones', '4H'], [2, '2030-12-02', 'VACM', 5, 'vacaciones', '4H']]);
  assert.equal(r.omitidas.length, 1); assert.equal(r.omitidas[0].legajo, 3);
});
