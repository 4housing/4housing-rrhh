'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-costo-concepto.js');
const cat = [
  { nro_concepto: '1000', empresa: '4H', descripcion: 'Hora Jornalizados', grupo_sistema: 'Haberes', trata: 'costo', es_hora: true, tipo_hora: 'trabajada' },
  { nro_concepto: '1029', empresa: '4H', descripcion: 'Horas por enfermedad', grupo_sistema: 'Haberes', trata: 'costo', es_hora: true, tipo_hora: 'enfermedad' },
  { nro_concepto: '1500', empresa: '4H', descripcion: 'Antigüedad', grupo_sistema: 'Haberes', trata: 'costo', es_hora: false },
  { nro_concepto: '80000', empresa: '4H', descripcion: 'CONTRIBUCION JUBILACIÓN', grupo_sistema: 'Contribuciones', trata: 'costo' },
  { nro_concepto: '20000', empresa: '4H', descripcion: 'Jubilación', grupo_sistema: 'Retenciones', trata: 'retencion' },
  { nro_concepto: '10000', empresa: '4H', descripcion: 'SAC', grupo_sistema: 'Haberes', trata: 'costo', linea: 'aguinaldo' },
  { nro_concepto: '55000', empresa: '4H_OC', descripcion: 'Coparticipación Adm.', grupo_sistema: 'No Remunerativo', trata: 'costo' },
  { nro_concepto: '55025', empresa: '4H_OC', descripcion: 'Bono Montaje - OPE', grupo_sistema: 'No Remunerativo', trata: 'directo_proyecto' },
  { nro_concepto: '99998', empresa: '4H', descripcion: 'Nuevo', grupo_sistema: 'Haberes', trata: null },
];
const fila = (legajo, empresa, nro, importe, extra) => Object.assign({ legajo, empresa, nro_concepto: nro, importe }, extra || {});

test('cada concepto cae en su familia por defecto; las retenciones no son costo', () => {
  const r = C.construir({ '2026-10': [fila(1, '4H', '1000', 100), fila(1, '4H', '1029', 20), fila(1, '4H', '1500', 5), fila(1, '4H', '80000', 30), fila(1, '4H', '20000', -10),
    fila(1, '4H', '10000', 50), fila(1, '4H_OC', '55000', 70), fila(1, '4H_OC', '55025', 40), fila(1, '4H', '99998', 3), fila(1, '4H', '7777', 2)] }, cat);
  const g = Object.fromEntries(C.agrupar(r, 'familia').map(x => [x.clave, x.total]));
  assert.deepEqual(g, { 'Sueldos trabajados': 105, 'Licencias pagadas': 20, 'Contribuciones patronales': 30, 'SAC': 50, 'Efectivo (coparticipación y otros)': 70, 'Bonos de proyecto': 40, 'Sin clasificar': 5 });
  assert.equal(r.avisos.sinClasificar.size, 2);
});
test('el tipo de liquidación Aguinaldo o Bajas manda sobre el concepto', () => {
  const r = C.construir({ '2026-06': [fila(1, '4H', '1000', 100, { tipo_liquidacion: 'Aguinaldo' }), fila(1, '4H', '1000', 70, { tipo_liquidacion: 'Bajas' })] }, cat);
  const g = Object.fromEntries(C.agrupar(r, 'familia').map(x => [x.clave, x.total]));
  assert.deepEqual(g, { 'SAC': 100, 'Bajas e indemnizaciones': 70 });
});
test('un concepto reasignado cambia de familia en todos los meses', () => {
  const ov = new Map([['4H|1500', 'Adicionales']]);
  const r = C.construir({ '2026-09': [fila(1, '4H', '1500', 5)], '2026-10': [fila(1, '4H', '1500', 6)] }, cat, ov);
  assert.deepEqual(C.agrupar(r, 'familia').map(x => [x.clave, x.total]), [['Adicionales', 11]]);
  assert.ok(r.familias.includes('Adicionales'));
});
test('efectivo histórico y bonos del histórico: solo si el mes no los trae', () => {
  const extras = { efectivo: new Map([['2026-06', new Map([[1, 1000000]])]]), bonos: new Map([['2026-06', new Map([[1, 500000]])], ['2026-10', new Map([[1, 999900]])]]) };
  const r = C.construir({ '2026-06': [fila(1, '4H', '1000', 100)], '2026-10': [fila(1, '4H_OC', '55025', 40)] }, cat, null, extras);
  const g = Object.fromEntries(C.agrupar(r, 'familia').map(x => [x.clave, x.total]));
  assert.equal(g['Efectivo (coparticipación y otros)'], 10000); assert.equal(g['Bonos de proyecto'], 5040);    // 5000 de junio (histórico) + 40 de octubre (liquidado)
});
test('por persona y filtro de familias', () => {
  const r = C.construir({ '2026-10': [fila(1, '4H', '1000', 100), fila(2, '4H', '1029', 10), fila(1, '4H', '80000', 30)] }, cat);
  const p = C.agrupar(r, 'persona', new Set(['Sueldos trabajados', 'Licencias pagadas']));
  assert.deepEqual(p.map(x => [x.legajo, x.total]), [[1, 100], [2, 10]]);
});
test('las retenciones dentro de un aguinaldo o una baja tampoco son costo', () => {
  const r = C.construir({ '2026-06': [fila(1, '4H', '10000', 100, { tipo_liquidacion: 'Aguinaldo' }), fila(1, '4H', '20000', -17, { tipo_liquidacion: 'Aguinaldo' })] }, cat);
  assert.deepEqual(C.agrupar(r, 'familia').map(x => [x.clave, x.total]), [['SAC', 100]]);
});
test('las vacaciones tienen su propia familia por defecto y siguen las licencias en Licencias pagadas', () => {
  const c2 = cat.concat([{ nro_concepto: '1490', empresa: '4H', descripcion: 'Vacaciones jornalizado', grupo_sistema: 'Haberes', trata: 'costo', es_hora: true, tipo_hora: 'vacaciones' }]);
  const r = C.construir({ '2026-10': [fila(1, '4H', '1490', 80), fila(1, '4H', '1029', 20)] }, c2);
  assert.deepEqual(Object.fromEntries(C.agrupar(r, 'familia').map(x => [x.clave, x.total])), { 'Vacaciones': 80, 'Licencias pagadas': 20 });
});

test('un concepto excluido dentro de una baja (p. ej. devolución de Ganancias) no suma a «Bajas»: va a la familia de adelantos y descuentos', () => {
  const c2 = cat.concat([{ nro_concepto: '91000', empresa: '4H', descripcion: 'Devolución Imp. Ganancias', grupo_sistema: 'No Remunerativo', trata: 'excluir' }]);
  const r = C.construir({ '2026-11': [fila(1, '4H', '10000', 700, { tipo_liquidacion: 'Bajas' }), fila(1, '4H', '91000', 500, { tipo_liquidacion: 'Bajas' })] }, c2);
  assert.deepEqual(C.agrupar(r, 'familia').map(x => [x.clave, x.total]), [['Bajas e indemnizaciones', 700], ['Adelantos y descuentos (no son costo)', 500]]);
  assert.equal(C.agrupar(r, 'familia', new Set(C.FAMILIAS.filter(f => f !== C.F.ADEL))).reduce((s, x) => s + x.total, 0), 700);   // destildada: queda el costo de siempre
});

test('histórico con detalle: cada bono y cada efectivo va al renglón de su concepto de Tango', () => {
  const cat2 = cat.concat([['55015', 'Bono Montaje - ADM'], ['55025', 'Bono Montaje - OPE'], ['55029', 'Bono Posventa - OPE'], ['55000', 'Coparticipación Adm.'], ['55010', 'Coparticipación Ope.']]
    .filter(([n]) => !cat.some(c => c.empresa === '4H_OC' && String(c.nro_concepto) === n)).map(([n, d]) => ({ nro_concepto: n, empresa: '4H_OC', descripcion: d, trata: n < '55012' ? 'costo' : 'directo_proyecto' })));
  const extras = {
    efectivoDet: new Map([['2026-06', [{ legajo: 1, grupo: 'adm', centavos: 1000 }, { legajo: 2, grupo: 'ope', centavos: 2000 }, { legajo: 3, grupo: 'zzz', centavos: 300 }]]]),
    bonosDet: new Map([['2026-06', [{ legajo: 1, centavos: 500, tipo: 'montaje', grupo: 'administrativo', fuera: true }, { legajo: 2, centavos: 700, tipo: 'montaje', grupo: 'operario_nqn', fuera: false },
      { legajo: 2, centavos: 100, tipo: 'montaje', grupo: 'operario', concepto: 55029, fuera: true }, { legajo: 3, centavos: 40, tipo: 'produccion', grupo: 'operario', fuera: true }, { legajo: 4, centavos: 60, tipo: 'montaje', grupo: '', fuera: true }]]]) };
  const r = C.construir({ '2026-06': [fila(1, '4H', '1000', 100)] }, cat2, null, extras);
  const g = Object.fromEntries(C.agrupar(r, 'concepto').map(x => [x.nro + ' ' + x.descripcion, x.total]));
  assert.equal(g['55000 Coparticipación Adm.'], 10); assert.equal(g['55010 Coparticipación Ope.'], 20); assert.equal(g['— Efectivo sin detalle (hojas Admin, Ope y Gcia)'], 3);
  assert.equal(g['55015 Bono Montaje - ADM'], 5); assert.equal(g['55025 Bono Montaje - OPE'], 7); assert.equal(g['55029 Bono Posventa - OPE'], 1);
  assert.equal(g['— Bonos del histórico sin concepto de Tango'], 1); assert.equal(r.avisos.bonosSinConcepto, 1);
  // con bonos en la liquidación del mes, del histórico solo entran los pagados fuera de Tango
  const r2 = C.construir({ '2026-06': [fila(9, '4H_OC', '55025', 40)] }, cat2, null, extras), g2 = Object.fromEntries(C.agrupar(r2, 'concepto').map(x => [x.nro, x.total]));
  assert.equal(g2['55025'], 40); assert.equal(g2['55015'], 5);
});

test('bono de producción: concepto propio por grupo', () => {
  assert.equal(C.conceptoBono(null, 'produccion', 'administrativo'), '55021'); assert.equal(C.conceptoBono(null, 'produccion', 'operario_nqn'), '55026');
  assert.equal(C.conceptoBono(55025, 'produccion', 'administrativo'), '55025'); assert.equal(C.conceptoBono(null, 'sin_discriminar', 'operario'), null);
});
