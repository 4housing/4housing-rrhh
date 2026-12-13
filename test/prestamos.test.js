const test = require('node:test'), assert = require('node:assert/strict');
const P = require('../js/rrhh-prestamos.js');
// Datos SINTÉTICOS (no son de personas reales)
const fila = (fecha, leg, cod, valor, nombre) => ({ 'Fecha': fecha, 'Número de legajo': leg, 'Apellido y nombre': nombre || 'Prueba, Uno', 'Código de novedad': cod, 'Valor': valor });
const HOY = '2026-12-05';

test('aIso: Date, serie de Excel y texto', () => {
  assert.equal(P.aIso(new Date(2026, 11, 3)), '2026-12-03');
  assert.equal(P.aIso(new Date('2026-12-03T00:00:00Z')), '2026-12-03');
  assert.equal(P.aIso(46359), '2026-12-03');
  assert.equal(P.aIso('03/12/2026'), '2026-12-03');
  assert.equal(P.aIso('2026-12-03'), '2026-12-03');
  assert.equal(P.aIso('x'), null);
});
test('leer: solo ADELANTO y DESCADEL, con errores informados', () => {
  const r = P.leer([fila('2026-12-03', 1, 'ADELANTO', 500), fila('2026-12-16', 1, 'DESCADEL', '66666.66'), fila('2026-12-01', 1, 'HSTRA', 0), fila('mal', 2, 'ADELANTO', 10), fila('2026-12-01', 'x', 'DESCADEL', 10), fila('2026-12-01', 3, 'DESCADEL', 0)]);
  assert.equal(r.movs.length, 2); assert.equal(r.ignoradas, 1); assert.equal(r.errores.length, 3);
  assert.equal(r.movs[1].importe, 66666.66); assert.equal(r.movs[1].tipo, 'descuento');
  assert.equal(P.leer([fila('2026-01-01', 1, 'ADELANTO', '1.250,50')]).movs[0].importe, 1250.5);
});
test('porPersona: saldo hoy, proyectado y estado', () => {
  const m = P.leer([
    fila('2026-12-03', 1, 'ADELANTO', 300), fila('2026-12-16', 1, 'DESCADEL', 100), fila('2027-01-04', 1, 'DESCADEL', 100), fila('2027-02-01', 1, 'DESCADEL', 100),   // se cancela con lo cargado
    fila('2026-11-01', 2, 'ADELANTO', 100), fila('2026-12-01', 2, 'DESCADEL', 100),                                                                                  // saldado
    fila('2026-11-01', 3, 'ADELANTO', 200), fila('2026-12-01', 3, 'DESCADEL', 50),                                                                                   // sin plan
    fila('2026-11-01', 4, 'ADELANTO', 100), fila('2026-12-01', 4, 'DESCADEL', 150),                                                                                  // de más
    fila('2026-10-01', 5, 'ADELANTO', 200), fila('2026-12-01', 5, 'DESCADEL', 66.66), fila('2027-01-01', 5, 'DESCADEL', 66.66), fila('2027-02-01', 5, 'DESCADEL', 66.67)]).movs;   // redondeo de cuotas
  const p = Object.fromEntries(P.porPersona(m, HOY).map(x => [x.legajo, x]));
  assert.equal(p[1].saldoHoy, 300); assert.equal(p[1].saldoProy, 0); assert.equal(p[1].estado, 'plan'); assert.equal(p[1].nFut, 3); assert.equal(p[1].cancelaEl, '2027-02-01');
  assert.equal(p[1].descHoy, 0);   // el descuento del 16/12 es posterior a «hoy» (5/12): cuenta como proyectado
  assert.equal(p[2].estado, 'saldado'); assert.equal(p[3].estado, 'sinplan'); assert.equal(p[3].saldoProy, 150); assert.equal(p[4].estado, 'demas'); assert.equal(p[4].saldoProy, -50);
  assert.equal(p[5].estado, 'plan');
});
test('porRecibo: saldo acumulado por mes y marca de proyectado', () => {
  const m = P.leer([fila('2026-11-10', 1, 'ADELANTO', 300), fila('2026-12-01', 1, 'DESCADEL', 100), fila('2026-12-20', 1, 'ADELANTO', 50), fila('2027-01-04', 1, 'DESCADEL', 250), fila('2026-12-01', 2, 'DESCADEL', 10)]).movs;
  const r = P.porRecibo(m, HOY).filter(x => x.legajo === 1);
  assert.deepEqual(r.map(x => [x.mes, x.adelanto, x.descuento, x.saldo, x.proyectado]), [['2026-11', 300, 0, 300, false], ['2026-12', 50, 100, 250, false], ['2027-01', 0, 250, 0, true]]);
  assert.equal(P.porRecibo(m, HOY).find(x => x.legajo === 2).saldo, -10);
});
