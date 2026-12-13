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
  const t = A.totales(c, c.personas.get(901), '2026-03', '2026-03', false);
  assert.deepEqual([t.trab, t.empresa, t.art, t.sinpago, t.programada, t.aus], [160, 8, 8, 8, 8, 16]);          // la injustificada (8) no es hora pagada: no entra en aus
  casi(t.pct, 16 / 176 * 100);
  const t2 = A.totales(c, c.personas.get(901), '2026-03', '2026-03', true);
  assert.equal(t2.aus, 24); casi(t2.pct, 24 / 184 * 100);
  const t3 = A.totales(c, c.personas.get(901), '2026-03', '2026-03', { prog: false, fer: false, art: false });
  assert.equal(t3.aus, 8); casi(t3.pct, 8 / 168 * 100);                  // sin ART: sale de arriba y de abajo
  assert.equal(t3.art, 8);                                               // pero se sigue mostrando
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
    mv('2026-01-06', 1, 'HSENF', 100), mv('2026-04-07', 1, 'HSENF', 25)];
  const c = A.calcular(movs, null), f = A.porPersona(c, '2026-01', '2026-04', true)[0];
  casi(f.pct, 125 / 525 * 100); casi(f.pct3, 25 / 325 * 100);
  assert.equal(A.mesesDe(c, 1, '2026-02', '2026-03', true).length, 2);
});

test('semáforo y glosario: umbrales por modo, normalización de lo guardado', () => {
  const cfg = A.porDefecto();
  assert.deepEqual([cfg.umbrales.sin, cfg.umbrales.con, cfg.horasDia, cfg.incluirProgramadas, cfg.incluirFeriados], [{ verde: 6, amarillo: 10 }, { verde: 18, amarillo: 24 }, 8, true, true]);
  assert.deepEqual([5.9, 6, 9.99, 10, 10.01].map(p => A.semaforo(p, null, false)), ['verde', 'verde', 'amarillo', 'amarillo', 'rojo']);
  assert.deepEqual([15, 18, 20, 24, 25].map(p => A.semaforo(p, null, true)), ['verde', 'verde', 'amarillo', 'amarillo', 'rojo']); assert.equal(A.semaforo(null, null, true), 'sin');
  const n = A.normalizar({ horasDia: 'x', incluirProgramadas: false, umbrales: { sin: { verde: 12, amarillo: 4 } }, novedades: { hsinj: { grupo: 'empresa', unidad: 'HS' }, MALO: { grupo: 'zzz', unidad: 'HS' }, HSTRA: { grupo: 'empresa', unidad: 'HS' } } });
  assert.equal(n.horasDia, 8); assert.equal(n.incluirProgramadas, false);
  assert.deepEqual(n.umbrales.sin, { verde: 4, amarillo: 12 });             // si vienen al revés, se ordenan
  assert.equal(n.novedades.HSINJ.grupo, 'empresa'); assert.equal(n.novedades.MALO, undefined); assert.equal(n.novedades.HSTRA.grupo, 'no');
  assert.equal(A.normalizar(null).novedades.MATERNIDAD.grupo, 'empresa');
});

const fl = (legajo, tipo, per, concepto, cantidad, importe) => ({ 'Legajo': legajo, 'Tipo de liquidación - Dato fijo': tipo, 'Período liquidado': per, 'Nro. de concepto': concepto, 'Cantidad liquidada': cantidad, 'Importe liquidado': importe, 'Apellidos': 'NO SE LEE' });

test('leerLiquidado: quincenas, bajas, aguinaldo y extraordinarias sí; «mensual» no; solo las columnas necesarias', () => {
  const r = A.leerLiquidado([fl(901, 'Primera Quincena', new Date('2026-10-01T00:00:00Z'), 1010, 8, 1000), fl(901, 'Segunda Quincena', '2026-10-01', 1029, '16,5', '2.500,50'), fl(901, 'Mensual', '2026-10-01', 1010, 8, 5),
    fl(901, 'Bajas', '2026-10-01', 1010, 8, 7), fl(0, 'Primera Quincena', '2026-10-01', 1010, 8, 1), fl(901, 'Aguinaldo', '2026-06-01', 10000, 1, 1), fl(901, 'Contribuciones', '2026-01-01', 80000, 0, 3), fl(901, 'Extraordinaria No Remunerativa', '2026-11-01', 41015, 0, 4)]);
  assert.deepEqual(r.filas, [{ legajo: 901, ym: '2026-10', concepto: 1010, cantidad: 8, importe: 1000 }, { legajo: 901, ym: '2026-10', concepto: 1029, cantidad: 16.5, importe: 2500.5 }, { legajo: 901, ym: '2026-10', concepto: 1010, cantidad: 8, importe: 7 }, { legajo: 901, ym: '2026-06', concepto: 10000, cantidad: 1, importe: 1 }, { legajo: 901, ym: '2026-01', concepto: 80000, cantidad: 0, importe: 3 }, { legajo: 901, ym: '2026-11', concepto: 41015, cantidad: 0, importe: 4 }]);
  assert.equal(r.ignoradas, 1); assert.equal(r.errores.length, 1);
  assert.equal(JSON.stringify(r.filas).includes('NO SE LEE'), false);
});

test('aplicarLiquidado: feriados reales (solo liquidado), costo por novedad y tilde de feriados', () => {
  const movs = [mv('2026-10-05', 901, 'HSTRA', 160), mv('2026-10-06', 901, 'HSENF', 16), mv('2026-10-07', 901, 'LICART', 8), mv('2026-10-02', 901, 'HSFER', 99), mv('2026-10-05', 950, 'VACM', 3)];
  const c = A.calcular(movs, null), t0 = A.totales(c, c.personas.get(901), '2026-10', '2026-10', { prog: true, fer: false });
  assert.equal(t0.feriado, 0);                                                     // el HSFER de novedades no cuenta: los feriados vienen del liquidado
  const L = A.leerLiquidado([fl(901, 'Primera Quincena', '2026-10-01', 1010, 8, 1000), fl(901, 'Segunda Quincena', '2026-10-01', 1010, 8, 1100), fl(901, 'Primera Quincena', '2026-10-01', 1029, 16, 3200),
    fl(901, 'Primera Quincena', '2026-10-01', 1031, 8, 1700), fl(901, 'Primera Quincena', '2026-10-01', 1100, 160, 99999), fl(950, 'Primera Quincena', '2026-10-01', 1010, 8, 5), fl(901, 'Primera Quincena', '2026-11-01', 1010, 8, 900)]);
  A.aplicarLiquidado(c, L.filas);
  assert.equal(c.tieneLiq, true); assert.deepEqual(c.mesesLiq, ['2026-10', '2026-11']); assert.ok(c.meses.includes('2026-11'));
  const sin = A.totales(c, c.personas.get(901), '2026-10', '2026-10', { prog: true, fer: false }), con = A.totales(c, c.personas.get(901), '2026-10', '2026-10', { prog: true, fer: true });
  assert.deepEqual([sin.feriado, sin.imp, sin.impArt, sin.aus], [16, 1000 + 1100 + 3200 + 1700, 1700, 24]);
  assert.equal(con.aus, 40); casi(con.pct, 40 / 200 * 100); casi(sin.pct, 24 / 184 * 100);
  assert.equal(A.semaforo(20, null, { prog: false, fer: true }), 'amarillo');      // con feriados se usa el juego «con»
  assert.equal(A.semaforo(15, null, { prog: false, fer: false }), 'rojo');         // sin vacaciones ni feriados rige «sin» (6 / 10)
  const m = A.porMes(c, '2026-10', '2026-11', true); assert.deepEqual(m.map(x => [x.conCosto, x.personas]), [[true, 1], [true, 1]]);
});

test('apertura: rubros, licencias varias abiertas, horas liquidadas, costo y % sobre horas teóricas', () => {
  const movs = [mv('2026-10-05', 901, 'HSTRA', 160), mv('2026-10-06', 901, 'HSENF', 8), mv('2026-10-07', 901, 'MÉDICO', 4), mv('2026-10-08', 901, 'EXAMEN', 1), mv('2026-10-12', 901, 'VACJOR', 7), mv('2026-10-09', 902, 'HSTRA', 40), mv('2026-10-10', 902, 'HSINJ', 8)];
  const c = A.calcular(movs, null);
  A.aplicarLiquidado(c, A.leerLiquidado([fl(901, 'Primera Quincena', '2026-10-01', 1010, 8, 800), fl(901, 'Primera Quincena', '2026-10-01', 1493, 4, 400), fl(901, 'Primera Quincena', '2026-10-01', 1490, 56, 5600), fl(901, 'Primera Quincena', '2026-10-01', 1029, 8, 800)]).filas);
  const ap = A.apertura(c, '2026-10', '2026-10', null, { prog: false, fer: false }), g = k => ap.find(f => f.clave === k);
  // horas teóricas: trab 200 + vac 40 (7 días corridos desde el lun 12 = lun-vie 5 × 8) + fer 8 + enf 8 + lic (4 + 8) + inj 8 = 276
  casi(g('trab').pct, 200 / 276 * 100);
  assert.deepEqual([g('vac').hs, g('vac').hsLiq, g('vac').imp], [40, 56, 5600]);   // cuentan 40 hs (lun-vie) pero se liquidaron 56 (7 días × 8)
  assert.deepEqual([g('fer').hs, g('fer').imp, g('fer').cuenta], [8, 800, false]);
  assert.deepEqual([g('lic').hs, g('lic').imp], [12, 400]);
  assert.deepEqual(ap.filter(f => f.rubro === 'lic' && f.nivel === 1).map(f => f.cod), ['EXAMEN', 'MÉDICO']);   // abiertas por novedad (de más a menos horas)
  assert.equal(g('inj').hs, 8); assert.equal(g('enf').cuenta, true); assert.equal(g('vac').cuenta, false);
  casi(g('enf').pctImp, 800 / (5600 + 800 + 800 + 400) * 100);
  const una = A.apertura(c, '2026-10', '2026-10', 902, { prog: true, fer: true });
  assert.equal(una.find(f => f.clave === 'trab').hs, 40); assert.equal(una.find(f => f.clave === 'inj').hs, 8); assert.equal(una.find(f => f.clave === 'vac').cuenta, true);
});

test('glosario: rubro define el grupo; conceptos liquidados editables; lo guardado viejo (solo grupo) sigue valiendo', () => {
  const n = A.normalizar({ novedades: { HSINJ: { rubro: 'lic', unidad: 'HS' }, GREMIAL: { grupo: 'sinpago', unidad: 'HS' }, X1: { rubro: 'zzz', grupo: 'zzz', unidad: 'HS' } }, conceptos: { 1010: '', 1555: 'hsenf', 77: 'NOEXISTE', abc: 'HSENF' }, incluirFeriados: true });
  assert.deepEqual([n.novedades.HSINJ.rubro, n.novedades.HSINJ.grupo], ['lic', 'empresa']);
  assert.deepEqual([n.novedades.GREMIAL.rubro, n.novedades.GREMIAL.grupo], ['sinpago', 'sinpago']);
  assert.equal(n.novedades.X1, undefined); assert.equal(n.incluirFeriados, true);
  assert.deepEqual([n.conceptos[1010], n.conceptos[1555], n.conceptos[77], n.conceptos.abc], ['', 'HSENF', undefined, undefined]);
  assert.equal(A.normalizar(null).conceptos[1490], 'VACJOR'); assert.equal(A.normalizar(null).conceptos[1100], undefined);
});

test('licencias largas: racha de enfermedad/ART/maternidad de 30 días o más, uniendo fines de semana y feriados', () => {
  const mv2 = (fecha, legajo, codigo, cantidad) => ({ fecha, legajo, codigo, cantidad });
  const dias = []; for (let d = new Date('2026-03-02T12:00:00Z'); d <= new Date('2026-04-17T12:00:00Z'); d = new Date(d.getTime() + 86400000)) { const w = d.getUTCDay(); if (w >= 1 && w <= 5) dias.push(mv2(d.toISOString().slice(0, 10), 901, 'HSENF', 8)); }
  const movs = [...dias, mv2('2026-03-02', 902, 'HSENF', 8), mv2('2026-03-03', 902, 'HSENF', 8), mv2('2026-05-04', 902, 'HSENF', 8), mv2('2026-03-02', 903, 'LICART', 8), mv2('2026-03-02', 904, 'HSINJ', 8)];
  const L = A.licenciasLargas(movs, null, '2026-01', '2026-12');
  assert.deepEqual([...L.keys()], [901]);                                          // 902 tiene días sueltos (no es racha); 903 es un solo día; 904 es injustificada (no cuenta)
  assert.equal(L.get(901).dias, 47); assert.equal(L.get(901).desde, '2026-03-02'); assert.equal(L.get(901).hasta, '2026-04-17'); assert.equal(L.get(901).motivo, 'Enfermedad');
  assert.equal(A.licenciasLargas(movs, null, '2026-03', '2026-03').get(901).dias, 30);       // solo cuenta lo que cae en el período pedido (marzo: del 2 al 31)
  assert.equal(A.licenciasLargas(movs, null, '2026-05', '2026-12').size, 0);
  assert.equal(A.licenciasLargas(movs, { licLargaDias: 10 }, '2026-01', '2026-12').has(902), false);   // 902: 2 días y otro 2 meses después
  assert.equal(A.normalizar({ licLargaDias: 45 }).licLargaDias, 45); assert.equal(A.normalizar({ licLargaDias: 'x' }).licLargaDias, 30);
});

test('horas por día propias de un legajo (media jornada) al pasar días a horas', () => {
  const movs = [mv('2026-03-02', 901, 'HSTRA', 80), mv('2026-03-02', 902, 'HSTRA', 50), mv('2026-03-09', 901, 'EXAMEN', 2), mv('2026-03-09', 902, 'EXAMEN', 2)];
  const sin = A.calcular(movs, A.porDefecto()), cfg = A.porDefecto(); cfg.horasLegajo = { 902: 5 };
  const con = A.calcular(movs, A.normalizar(cfg));
  const hs = (c, l) => Object.values(c.personas.get(l).meses).reduce((a, m) => a + m.empresa + m.sinpago + m.programada, 0);
  assert.equal(hs(sin, 902), 16);   // general: 2 días × 8 h
  assert.equal(hs(con, 902), 10);   // media jornada: 2 días × 5 h
  assert.equal(hs(con, 901), 16);   // el resto no cambia
  assert.equal(A.normalizar({ horasLegajo: { 1: 0, 2: 30, 3: 'x', 4: 6 } }).horasLegajo[4], 6);
  assert.deepEqual(Object.keys(A.normalizar({ horasLegajo: { 1: 0, 2: 30, 3: 'x', 4: 6 } }).horasLegajo), ['4']);
});

test('tilde «injustificadas y no pagadas»: suma al numerador y al denominador del %; apagado no cambia nada', () => {
  const movs = [mv('2026-03-02', 901, 'HSTRA', 160), mv('2026-03-03', 901, 'HSENF', 8), mv('2026-03-04', 901, 'HSINJ', 8), mv('2026-03-05', 901, 'LICSSDO', 1)];
  const c = A.calcular(movs, A.porDefecto()), t = A.totales(c, c.personas.get(901), '2026-03', '2026-03', { prog: true, fer: false, art: true });
  const con = A.totales(c, c.personas.get(901), '2026-03', '2026-03', { prog: true, fer: false, art: true, inj: true });
  casi(t.pct, 8 / 168 * 100);                       // apagado: solo la enfermedad (8) sobre 160 + 8
  casi(con.pct, (8 + 8 + 8) / (160 + 24) * 100);    // encendido: + 8 injustificadas + 1 día sin goce (8 h)
  assert.equal(A.porDefecto().incluirInjustificadas, false);
  assert.equal(A.normalizar({ incluirInjustificadas: true }).incluirInjustificadas, true);
});

test('costo de las horas trabajadas: haberes que no son ausencia a «trabajadas», contribuciones a cargas, sin tratamiento aparte', () => {
  const movs = [mv('2026-03-02', 901, 'HSTRA', 160), mv('2026-03-03', 901, 'VACJOR', 1)];
  const c = A.calcular(movs, A.porDefecto()), cat = { 1000: { trata: 'costo', grupo: 'Haberes', tipoHora: 'trabajada' }, 1500: { trata: 'costo', grupo: 'Haberes', tipoHora: null }, 80000: { trata: 'costo', grupo: 'Contribuciones', tipoHora: null }, 10010: { trata: null, grupo: 'Haberes', tipoHora: null }, 20000: { trata: 'retencion', grupo: 'Retenciones', tipoHora: null } };
  const L = (concepto, cantidad, importe) => ({ legajo: 901, ym: '2026-03', concepto, cantidad, importe });
  A.aplicarLiquidado(c, [L(1000, 160, 1000), L(1500, 0, 100), L(1490, 8, 80), L(80000, 0, 300), L(10010, 0, 50), L(20000, 0, -90), L(7777, 0, 5)], undefined, cat);
  const ap = A.apertura(c, '2026-03', '2026-03', null, { prog: true, fer: false, art: true });
  assert.equal(ap.costos.trab, 1100); assert.equal(ap.costos.aus, 80); assert.equal(ap.costos.cargas, 300); assert.equal(ap.costos.sin, 55);   // 10010 sin tratamiento (50) + 7777 que no está en el catálogo (5); la retención no cuenta
  assert.equal(ap[0].hsLiq, 160); assert.equal(ap[0].imp, 1100);
});

test('novedadesDeBase: mismo formato que leer(); solo los meses pedidos; descarta lo inválido', () => {
  const filas = [{ fecha: '2026-10-05', legajo: 901, cod_novedad: 'hstra', cantidad: '8.00' }, { fecha: '2026-11-02', legajo: 901, cod_novedad: 'HSENF', cantidad: 8 },
    { fecha: '2026-12-01', legajo: 901, cod_novedad: 'HSTRA', cantidad: 8 }, { fecha: '2026-10-06', legajo: 0, cod_novedad: 'HSTRA', cantidad: 8 }, { fecha: '2026-10-07', legajo: 901, cod_novedad: '', cantidad: 8 },
    { fecha: '2026-10-08', legajo: 902, cod_novedad: 'ADELANTO', cantidad: null }, { fecha: '2026-10-09', legajo: 902, cod_novedad: 'HSENF', cantidad: -1 }];
  assert.deepEqual(A.novedadesDeBase(filas, new Set(['2026-10', '2026-11'])), [mv('2026-10-05', 901, 'HSTRA', 8), mv('2026-11-02', 901, 'HSENF', 8), mv('2026-10-08', 902, 'ADELANTO', 0)]);
  assert.equal(A.novedadesDeBase(filas).length, 4);   // sin filtro de meses entra también diciembre
});

test('liquidadoDeBase: mismos tipos que leerLiquidado, el mes es el del lote', () => {
  const b = [{ legajo: 901, periodo: '2026-11', tipo_liquidacion: 'Primera Quincena', nro_concepto: 1010, cantidad: '8.00', importe: '1000.50' }, { legajo: 901, periodo: '2026-11', tipo_liquidacion: 'Mensual', nro_concepto: 1010, cantidad: 8, importe: 5 },
    { legajo: 901, periodo: '2026-11', tipo_liquidacion: 'Extraordinaria No Remunerativa', nro_concepto: 41015, cantidad: null, importe: 300 }, { legajo: 0, periodo: '2026-11', tipo_liquidacion: 'Bajas', nro_concepto: 1, cantidad: 1, importe: 1 }];
  assert.deepEqual(A.liquidadoDeBase(b), [{ legajo: 901, ym: '2026-11', concepto: 1010, cantidad: 8, importe: 1000.5 }, { legajo: 901, ym: '2026-11', concepto: 41015, cantidad: 0, importe: 300 }]);
});

test('combinarFuentes: la base manda en sus meses y el Excel pone el resto; rangosDeMeses', () => {
  const excel = [mv('2026-09-30', 901, 'HSTRA', 8), mv('2026-10-01', 901, 'HSTRA', 7), mv('2026-12-01', 901, 'HSTRA', 8)], base = [mv('2026-10-01', 901, 'HSTRA', 8), mv('2026-11-02', 901, 'HSTRA', 8)];
  const r = A.combinarFuentes(excel, base, new Set(['2026-10', '2026-11']), m => m.fecha.slice(0, 7));
  assert.deepEqual(r.map(m => m.fecha + ':' + m.cantidad), ['2026-09-30:8', '2026-12-01:8', '2026-10-01:8', '2026-11-02:8']);
  assert.deepEqual(A.combinarFuentes(excel, [], new Set(), m => m.fecha.slice(0, 7)), excel);
  assert.deepEqual(A.rangosDeMeses(['2026-11', '2026-10', '2026-12', '2025-12', '2026-01', '2026-10']), [['2025-12', '2026-01'], ['2026-10', '2026-12']]);
});
