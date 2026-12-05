const test = require('node:test'), assert = require('node:assert');
const A = require('../js/rrhh-ausentismo.js');
const mv = (fecha, legajo, codigo, cantidad) => ({ fecha, legajo, codigo, cantidad });
const casi = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b);

test('leer: encabezados, fechas y errores', () => {
  const r = A.leer([{ Fecha: new Date('2026-03-02T00:00:00Z'), 'Número de legajo': 901, 'Código de novedad': 'hstra', Cantidad: 8 },
    { Fecha: '05/03/2026', 'Número de legajo': 901, 'Código de novedad': 'HSENF', Cantidad: '8,5' },
    { Fecha: 'xx', 'Número de legajo': 901, 'Código de novedad': 'HSENF', Cantidad: 1 }, { Fecha: '2026-03-06', 'Número de legajo': 0, 'Código de novedad': 'HSENF', Cantidad: 1 }, { Fecha: '2026-03-06' }]);
  assert.deepEqual(r.movs, [mv('2026-03-02', 901, 'HSTRA', 8), mv('2026-03-05', 901, 'HSENF', 8.5)]);
  assert.equal(r.errores.length, 2); assert.equal(r.ignoradas, 1);
});

test('repartir: horas al mes de su fecha; días corridos cuentan lunes a viernes y cruzan de mes', () => {
  assert.deepEqual(A.repartir(mv('2026-03-05', 1, 'HSENF', 8), 'HS', 8), [{ ym: '2026-03', fecha: '2026-03-05', horas: 8 }]);
  // jue 29/01/2026, 5 días corridos: jue 29, vie 30, sáb 31, dom 01/02, lun 02/02 → 3 laborables
  const r = A.repartir(mv('2026-01-29', 1, 'VACJOR', 5), 'DIAS_CORRIDOS', 8);
  assert.deepEqual(r.map(x => [x.ym, x.horas]), [['2026-01', 8], ['2026-01', 8], ['2026-02', 8]]);
  // 3 días hábiles desde un sábado: lun, mar, mié siguientes
  assert.deepEqual(A.repartir(mv('2026-01-31', 1, 'EXAMEN', 3), 'DIAS_HABILES', 8).map(x => x.fecha), ['2026-02-02', '2026-02-03', '2026-02-04']);
  assert.deepEqual(A.repartir(mv('2026-01-31', 1, 'X', 0), 'HS', 8), []);
});

test('calcular: grupos, % con y sin vacaciones/descanso, y quién es operario', () => {
  const movs = [mv('2026-03-02', 901, 'HSTRA', 160), mv('2026-03-03', 901, 'HSENF', 8), mv('2026-03-04', 901, 'LICART', 8), mv('2026-03-05', 901, 'HSINJ', 8), mv('2026-03-06', 901, 'HSDESC', 8),
    mv('2026-03-09', 901, 'HRSEX1', 4), mv('2026-03-10', 901, 'ADELANTO', 1), mv('2026-03-02', 950, 'VACM', 14), mv('2026-03-02', 901, 'RARO', 3)];
  const c = A.calcular(movs, null);
  assert.deepEqual([...c.personas.keys()], [901]);                       // 950 no tiene HSTRA: no es jornalizado
  assert.deepEqual(c.sinClasificar, { RARO: 1 });
  const t = A.totales(c.personas.get(901), '2026-03', '2026-03', false);
  assert.deepEqual([t.trab, t.empresa, t.art, t.sinpago, t.programada, t.aus], [160, 8, 8, 8, 8, 24]);
  casi(t.pct, 24 / 184 * 100);
  const t2 = A.totales(c.personas.get(901), '2026-03', '2026-03', true);
  assert.equal(t2.aus, 32); casi(t2.pct, 32 / 192 * 100);
  const m = A.porMes(c, '2026-03', '2026-03', false); assert.equal(m.length, 1); assert.equal(m[0].personas, 1);
  assert.deepEqual(A.detalle(movs, 901, null, '2026-03', '2026-03').map(x => x.codigo), ['HSENF', 'LICART', 'HSINJ', 'HSDESC']);
});

test('calcular: esOperario externo, vacaciones en días y mes parcial', () => {
  const movs = [mv('2026-11-02', 7, 'HSTRA', 8), mv('2026-11-27', 7, 'HSTRA', 8), mv('2026-11-02', 7, 'VACJOR', 7), mv('2026-11-02', 8, 'HSTRA', 8)];
  const c = A.calcular(movs, null, { esOperario: leg => leg === 7 });
  assert.deepEqual([...c.personas.keys()], [7]);
  assert.equal(c.personas.get(7).meses['2026-11'].programada, 40);          // lun 2 al dom 8 = 5 laborables × 8
  assert.equal(c.mesParcial, '2026-11'); assert.equal(c.ultimaFecha, '2026-11-27');
  assert.equal(A.calcular([mv('2026-11-30', 7, 'HSTRA', 8)], null).mesParcial, null);
});

test('porPersona: % del período y de los últimos 3 meses', () => {
  const movs = [mv('2026-01-05', 1, 'HSTRA', 100), mv('2026-02-05', 1, 'HSTRA', 100), mv('2026-03-05', 1, 'HSTRA', 100), mv('2026-04-06', 1, 'HSTRA', 100),
    mv('2026-01-06', 1, 'HSINJ', 100), mv('2026-04-07', 1, 'HSINJ', 25)];
  const c = A.calcular(movs, null), f = A.porPersona(c, '2026-01', '2026-04', true)[0];
  casi(f.pct, 125 / 525 * 100); casi(f.pct3, 25 / 325 * 100);
  assert.equal(A.mesesDe(c, 1, '2026-02', '2026-03', true).length, 2);
});

test('semáforo y glosario: umbrales por modo, normalización de lo guardado', () => {
  const cfg = A.porDefecto();
  assert.deepEqual([cfg.umbrales.sin, cfg.umbrales.con, cfg.horasDia, cfg.incluirProgramadas], [{ verde: 6, amarillo: 10 }, { verde: 10, amarillo: 18 }, 8, true]);
  assert.deepEqual([5.9, 6, 9.99, 10, 10.01].map(p => A.semaforo(p, null, false)), ['verde', 'verde', 'amarillo', 'amarillo', 'rojo']);
  assert.equal(A.semaforo(15, null, true), 'amarillo'); assert.equal(A.semaforo(null, null, true), 'sin');
  const n = A.normalizar({ horasDia: 'x', incluirProgramadas: false, umbrales: { sin: { verde: 12, amarillo: 4 } }, novedades: { hsinj: { grupo: 'empresa', unidad: 'HS' }, MALO: { grupo: 'zzz', unidad: 'HS' }, HSTRA: { grupo: 'empresa', unidad: 'HS' } } });
  assert.equal(n.horasDia, 8); assert.equal(n.incluirProgramadas, false);
  assert.deepEqual(n.umbrales.sin, { verde: 4, amarillo: 12 });             // si vienen al revés, se ordenan
  assert.equal(n.novedades.HSINJ.grupo, 'empresa'); assert.equal(n.novedades.MALO, undefined); assert.equal(n.novedades.HSTRA.grupo, 'no');
  assert.equal(A.normalizar(null).novedades.MATERNIDAD.grupo, 'empresa');
});
