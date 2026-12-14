const test = require('node:test'), assert = require('node:assert/strict');
const N = require('../js/rrhh-efectivo-nqn.js');
// Datos sintéticos (no son los de nadie).
const personas = [{ legajo: 1, nombre: 'A' }, { legajo: 2, nombre: 'B' }, { legajo: 3, nombre: 'C' }, { legajo: 4, nombre: 'D' }];
test('días, horas extra y sábados con la escala, jornal propio e importe fijo; A pagar al millar siguiente', () => {
  const nov = [{ legajo: 1, cod_novedad: 'HSNQN', cantidad: 10 }, { legajo: 2, cod_novedad: 'HSNQN', cantidad: 10 }, { legajo: 2, cod_novedad: 'HRSEX1', cantidad: 2 }, { legajo: 2, cod_novedad: 'SABADO', cantidad: 1 },
    { legajo: 3, cod_novedad: 'HSNQN', cantidad: 5 }, { legajo: 3, cod_novedad: 'SABADO', cantidad: 1 }];
  const fijos = new Map([[2, { sabado_importe: 500, gratificacion: 3000 }], [3, { jornal_dia: 800 }]]);
  const filas = [
    { legajo: 1, nro_concepto: 55011, importe: 10000, cantidad: 10 }, { legajo: 1, nro_concepto: 99999, importe: 0 },
    { legajo: 2, nro_concepto: 55011, importe: 10000, cantidad: 10 }, { legajo: 2, nro_concepto: 55014, importe: 375 }, { legajo: 2, nro_concepto: 55017, importe: 500 }, { legajo: 2, nro_concepto: 55500, importe: 3000 },
    { legajo: 3, nro_concepto: 55011, importe: 4000, cantidad: 5 }];
  const r = N.armar({ personas, jornal: 1000, nov, fijos, filas }), [a, b, c, d] = r.filas;
  assert.equal(a.cDias, 10000); assert.equal(a.aPagar, 10000); assert.equal(a.estado, 'ok');
  assert.equal(b.cHe, 375);   // hora 125 × 1,5 × 2
  assert.equal(b.cSab, 500); assert.equal(b.sub, 13875); assert.equal(b.aPagar, 14000); assert.equal(b.tGrat, 3000); assert.equal(b.tOtros, 0); assert.equal(b.tTotal, 3000 + 10000 + 375 + 500); assert.equal(b.estado, 'ok');
  assert.equal(c.jornal, 800); assert.equal(c.cDias, 4000); assert.equal(c.estado, 'faltasab');   // hay sábado y no se cargó su importe
  assert.equal(d.estado, 'sinliq'); assert.equal(r.hayLiquidacion, true);
});
test('arribaMil: siempre hacia arriba al millar siguiente', () => {
  assert.equal(N.arribaMil(738192.07), 739000); assert.equal(N.arribaMil(1000), 1000); assert.equal(N.arribaMil(1000.01), 2000); assert.equal(N.arribaMil(0), 0);
});
test('sin jornal (ni escala ni propio) no calcula', () => {
  const r = N.armar({ personas: [{ legajo: 1 }], jornal: null, nov: [{ legajo: 1, cod_novedad: 'HSNQN', cantidad: 3 }], filas: [{ legajo: 1, nro_concepto: 55011, importe: 10, cantidad: 3 }] });
  assert.equal(r.filas[0].estado, 'sinescala'); assert.equal(r.filas[0].cDias, 0);
});
test('día con jornal que difiere de lo liquidado → «dif»', () => {
  const r = N.armar({ personas: [{ legajo: 1 }], jornal: 1000, nov: [{ legajo: 1, cod_novedad: 'HSNQN', cantidad: 10 }], filas: [{ legajo: 1, nro_concepto: 55011, importe: 6000, cantidad: 10 }] });
  assert.equal(r.filas[0].estado, 'dif'); assert.equal(r.filas[0].dif, 4000);
});

test('la gratificación cargada a mano suma en A pagar y debe coincidir con la de Tango', () => {
  const filas = [{ legajo: 1, nro_concepto: 55011, importe: 9000, cantidad: 9 }, { legajo: 1, nro_concepto: 55500, importe: 5000 }];
  const nov = [{ legajo: 1, cod_novedad: 'HSNQN', cantidad: 9 }];
  const sin = N.armar({ personas: [{ legajo: 1 }], jornal: 1000, nov, filas }).filas[0];
  assert.equal(sin.aPagar, 9000); assert.equal(sin.tTotal, 14000); assert.equal(sin.estado, 'dif'); assert.equal(sin.dif, -5000);
  const con = N.armar({ personas: [{ legajo: 1 }], jornal: 1000, nov, filas, fijos: new Map([[1, { gratificacion: 5000 }]]) }).filas[0];
  assert.equal(con.cGrat, 5000); assert.equal(con.aPagar, 14000); assert.equal(con.dif, 0); assert.equal(con.estado, 'ok');
});
test('diferencias de centavos por el redondeo de cada quincena no cuentan como «dif» (hasta $ 100 por concepto)', () => {
  const r = N.armar({ personas: [{ legajo: 1 }], jornal: 1000, nov: [{ legajo: 1, cod_novedad: 'HSNQN', cantidad: 10 }], filas: [{ legajo: 1, nro_concepto: 55011, importe: 9950, cantidad: 10 }, { legajo: 1, nro_concepto: 99999, importe: 50 }] });
  assert.equal(r.filas[0].estado, 'ok'); assert.equal(r.filas[0].dif, 0);
});
test('si Tango trae solo la 2ª quincena, se calcula solo desde el día 16', () => {
  const N2 = require('../js/rrhh-efectivo-nqn.js');
  assert.equal(N2.soloSegundaQuincena([{ tipo_liquidacion: 'Segunda Quincena' }, { tipo_liquidacion: 'Mensual' }]), true);
  assert.equal(N2.soloSegundaQuincena([{ tipo_liquidacion: 'Primera Quincena' }, { tipo_liquidacion: 'Segunda Quincena' }]), false);
  assert.equal(N2.soloSegundaQuincena([{ tipo_liquidacion: 'Mensual' }]), false);
  const nov = [{ legajo: 9201, fecha: '2026-11-05', cod_novedad: 'HSNQN', cantidad: 1 }, { legajo: 9201, fecha: '2026-11-16', cod_novedad: 'HSNQN', cantidad: 1 }, { legajo: 9201, fecha: '2026-11-17', cod_novedad: 'HSNQN', cantidad: 1 }];
  const f = o => N2.armar(Object.assign({ personas: [{ legajo: 9201, nombre: 'Prueba, Uno' }], jornal: 10000, filas: [], nov }, o)).filas[0];
  assert.equal(f({}).dias, 3); assert.equal(f({ desdeDia: 16 }).dias, 2);
});
test('elegir: por persona se queda con el cálculo (mes entero o desde el día 16) que más se acerca a Tango', () => {
  const N2 = require('../js/rrhh-efectivo-nqn.js');
  const nov = [{ legajo: 9301, fecha: '2026-11-05', cod_novedad: 'HSNQN', cantidad: 1 }, { legajo: 9301, fecha: '2026-11-17', cod_novedad: 'HSNQN', cantidad: 1 }];
  const arm = (filas, d) => N2.armar({ personas: [{ legajo: 9301, nombre: 'Prueba, Uno' }], jornal: 1000000, filas, nov, desdeDia: d });
  const tangoMes = [{ legajo: 9301, nro_concepto: 55011, importe: 2000000 }], tangoMitad = [{ legajo: 9301, nro_concepto: 55011, importe: 1000000 }];
  const a = N2.elegir(arm(tangoMes, 0), arm(tangoMes, 16)); assert.equal(a.usaMitad, false); assert.equal(a.filas[0].aPagar, 2000000);   // Tango trae el mes entero
  const b = N2.elegir(arm(tangoMitad, 0), arm(tangoMitad, 16)); assert.equal(b.usaMitad, true); assert.equal(b.filas[0].aPagar, 1000000);   // Tango trae solo la 2ª mitad
  assert.equal(N2.elegir(arm(tangoMes, 0), null).usaMitad, false);
});
