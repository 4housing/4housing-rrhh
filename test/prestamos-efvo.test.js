const test = require('node:test'), assert = require('node:assert');
const P = require('../js/rrhh-prestamos-efvo.js');
const fila = (aux, cuenta, fecha, imp, debe, haber, cot, ley, asi) => ({ 'Tipo de auxiliar': '30 - PRESTAMOS PERSONAL', 'Auxiliar': aux, 'Desc. cuenta': cuenta, 'Fecha asiento': fecha, 'Nro. asiento interno': asi || '1', 'Importe en moneda': imp,
  'Debe auxiliar': debe, 'Haber auxiliar': haber, 'Saldo auxiliar': debe - haber, 'Leyenda renglón': ley || '', 'Nro. asiento': '9', 'Estado': 'Ingresado', 'Cotización': cot });
const PES = 'PES - Corriente', DOL = 'DOL - Extranjera contable', CU = 'Prestamos Otorgados USD', CA = 'Prestamos Otorgados';
const FILAS = [
  fila('01 - 901 Prueba, Uno', CU, '2026-01-10', PES, 1500000, 0, null, 'Préstamo', '10'), fila('01 - 901 Prueba, Uno', CU, '2026-01-10', DOL, 1000, 0, 1500, 'Préstamo', '10'),
  fila('01 - 901 Prueba, Uno', CU, '2026-02-28', PES, 0, 777000, null, 'Cuota', '20'), fila('01 - 901 Prueba, Uno', CU, '2026-02-28', DOL, 0, 500, 1554, 'Cuota', '20'),
  fila('200 - TERCERO SA', CU, '2026-03-05', PES, 3000000, 0, null, '', '30'), fila('200 - TERCERO SA', CU, '2026-03-05', DOL, 2000, 0, 1500, '', '30'),
  fila('02 - 902 Prueba, Dos', CA, '2026-01-15', PES, 100000, 0, null, 'Adelanto', '11'), fila('02 - 902 Prueba, Dos', CA, '2026-02-15', PES, 0, 100000, null, 'Devolución', '21'),
  fila('03 - 903 Prueba, Tres', CA, new Date(Date.UTC(2026, 2, 31)), PES, 50000, 0, null, '', '31'), { 'Auxiliar': null, 'Fecha asiento': null }, fila('', CA, 'xx', PES, 1, 0, null)];
const PAD = [{ legajo: 901, nombre: 'Prueba, Uno' }, { legajo: 902, nombre: 'Prueba, Dos' }];

test('parseAuxiliar y tipoPrestamo', () => {
  assert.deepEqual(P.parseAuxiliar('04 - 105 Apellido, Nombre Uno'), { codigo: '04', legajo: 105, nombre: 'Apellido, Nombre Uno' });
  assert.deepEqual(P.parseAuxiliar('200 - PROVEEDOR SA'), { codigo: '200', legajo: null, nombre: 'PROVEEDOR SA' });
  assert.deepEqual(P.parseAuxiliar('30 - Perez, Ana'), { codigo: '30', legajo: null, nombre: 'Perez, Ana' });
  assert.equal(P.tipoPrestamo('Prestamos Otorgados USD'), 'USD'); assert.equal(P.tipoPrestamo('Prestamos Otorgados'), 'ARS');
});

test('leer: moneda por renglón, fechas Date/texto, cotización obligatoria en dólares, filas vacías ignoradas', () => {
  const r = P.leer(FILAS, 'Detalle por auxiliar');
  assert.equal(r.movs.length, 9); assert.equal(r.ignoradas, 1); assert.equal(r.errores.length, 1);
  assert.equal(r.movs[1].moneda, 'DOL'); assert.equal(r.movs[1].cotizacion, 1500); assert.equal(r.movs[8].fecha, '2026-03-31'); assert.equal(r.movs[0].moneda, 'PES');
  const sin = P.leer([fila('x - Y', CU, '2026-01-01', DOL, 10, 0, null)], 'USD'); assert.equal(sin.movs.length, 0); assert.match(sin.errores[0], /sin cotización/);
  assert.equal(P.leer([{ 'Auxiliar': 'a', 'Fecha asiento': '15/03/2026', 'Importe en moneda': '', 'Debe auxiliar': 5, 'Haber auxiliar': 0, 'Cotización': 1000 }], 'PRESTAMOS EN USD').movs[0].moneda, 'DOL');   // sin texto de moneda: por el nombre de la hoja
});

test('clasificar: empleado por legajo o por nombre; tercero si no figura', () => {
  assert.equal(P.clasificar('01 - 901 Otro Nombre', PAD), 'empleado'); assert.equal(P.clasificar('30 - prueba, DOS', PAD), 'empleado'); assert.equal(P.clasificar('200 - TERCERO SA', PAD), 'tercero');
});

test('resumen: saldo por deudor y tipo de préstamo, pesos de los dólares, valuación con tc de hoy, estados', () => {
  const movs = P.leer(FILAS, 'x').movs, r = P.resumen(movs, PAD, 1600), por = Object.fromEntries(r.map(x => [x.nombre + '|' + x.prestamo, x]));
  const u = por['Prueba, Uno|USD']; assert.deepEqual([u.dado, u.devuelto, u.saldo, u.saldoPesos, u.valorHoy, u.estado, u.tipo, u.ultimaCot, u.ultimaFecha], [1000, 500, 500, 723000, 800000, 'debe', 'empleado', 1554, '2026-02-28']);
  const t = por['TERCERO SA|USD']; assert.deepEqual([t.saldo, t.tipo, t.legajo], [2000, 'tercero', null]);
  assert.deepEqual([por['Prueba, Dos|ARS'].saldo, por['Prueba, Dos|ARS'].estado, por['Prueba, Dos|ARS'].valorHoy], [0, 'saldado', 0]);
  assert.deepEqual([por['Prueba, Tres|ARS'].saldo, por['Prueba, Tres|ARS'].estado], [50000, 'debe']);
  assert.equal(P.resumen(movs, PAD, null).find(x => x.nombre === 'Prueba, Uno').valorHoy, null);
  const demas = P.resumen([{ fecha: '2026-01-01', auxiliar: 'a - B', cuenta: CA, moneda: 'PES', debe: 10, haber: 500 }], [], null)[0]; assert.equal(demas.estado, 'afavor');
});

test('detalle: orden cronológico, saldo acumulado en la moneda del préstamo y pesos del asiento', () => {
  const movs = P.leer(FILAS, 'x').movs, d = P.detalle(movs, '01 - 901 Prueba, Uno', 'USD');
  assert.deepEqual(d.map(x => [x.fecha, x.debe, x.haber, x.saldo, x.cotizacion, x.pesos]), [['2026-01-10', 1000, 0, 1000, 1500, 1500000], ['2026-02-28', 0, 500, 500, 1554, -777000]]);
  assert.equal(P.detalle(movs, '02 - 902 Prueba, Dos', 'ARS').pop().saldo, 0); assert.equal(P.detalle(movs, '02 - 902 Prueba, Dos', 'USD').length, 0);
});
