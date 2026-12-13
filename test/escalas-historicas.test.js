'use strict';
const test = require('node:test'), assert = require('node:assert');
const H = require('../js/rrhh-escalas-historicas.js');
// Todo inventado (el repo es público).
test('aPeriodo acepta AAAAMM numérico o texto, AAAA-MM, fechas y series de Excel', () => {
  assert.strictEqual(H.aPeriodo(203003), '2030-03'); assert.strictEqual(H.aPeriodo('203003'), '2030-03'); assert.strictEqual(H.aPeriodo('2030-03-15'), '2030-03'); assert.strictEqual(H.aPeriodo(new Date(2030, 2, 1)), '2030-03');
  assert.strictEqual(H.aPeriodo(46082), '2026-03'); assert.strictEqual(H.aPeriodo(203013), null); assert.strictEqual(H.aPeriodo('x'), null);
});
const enc = [null, 'Código Cat. ', 'Categoria', 'Periodo', 'IPC', 'Sueldo Recibo', null, 'Copar'];
test('leerAdmin: filas por categoría y mes; futuros ignorados; cambios de pocos pesos sin IPC y categorías de un solo mes quedan como sospechosas', () => {
  const m = [[], enc,
    [null, 'AAA', 'Cat A', 203001, null, 100000, null, 20000], [null, 'BBB', 'Cat B', 203001, null, 200000, null, 30000],
    [null, 'AAA', 'Cat A', 203002, 0.05, 105000, null, 21000], [null, 'BBB', 'Cat B', 203002, 0, 200003, null, 30000],
    [null, 'ZZZ', 'Cat Z', 203002, null, 5000000, null, 1000000], [null, 'AAA', 'Cat A', 203012, 0, 105000, null, 21000], [null, 'AAA', 'Cat A', 203002, 0, 1, null, 1]];
  const r = H.leerAdmin(m, '2030-06');
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 5); assert.strictEqual(r.ignoradasFuturas, 1);
  assert.ok(r.avisos.some(a => /repetida/.test(a)));
  const sos = r.sospechosas.map(s => s.categoria + s.periodo).sort(); assert.deepStrictEqual(sos, ['BBB2030-02', 'ZZZ2030-02']);
  assert.strictEqual(r.filas.find(f => f.categoria === 'AAA' && f.periodo === '2030-02').copar, 21000);
  assert.ok(H.leerAdmin([['x']], '2030-06').errores[0].includes('Código Cat'));
});
test('leerUom: valor por hora por categoría y mes; la columna «Sueldo» es el mes anterior al primero; las columnas «%» y los meses futuros no cuentan', () => {
  const m = [['Descripción de categoría', 'Sueldo', null, new Date(2030, 0, 1), '%', new Date(2030, 1, 1), '%', new Date(2031, 0, 1), '%'],
    ['Operario', 3000, null, 3300, 0.1, 3400, 0.03, 9999, 0], ['Oficial', 4000, null, 4400, 0.1, 4500, 0.02, null, null], ['Limpieza', 5000, null, 5500, 0.1, 5500.5, 0, null, null]];
  const r = H.leerUom(m, '2030-06');
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 9); assert.strictEqual(r.ignoradasFuturas, 1);
  assert.strictEqual(r.filas.find(f => f.categoria === 'OPERARIO' && f.periodo === '2029-12').valor_hora, 3000); assert.ok(r.avisos.some(a => /2029-12/.test(a)));
  assert.strictEqual(r.sospechosas.length, 1); assert.strictEqual(r.sospechosas[0].categoria, 'LIMPIEZA');
});
test('vigente: el valor del mes o el último anterior, por grupo y categoría', () => {
  const f = [{ grupo: 'administrativo', categoria: 'INT I', periodo: '2030-01', sueldo_recibo: 1 }, { grupo: 'administrativo', categoria: 'INT I', periodo: '2030-04', sueldo_recibo: 2 }, { grupo: 'operario', categoria: 'OFICIAL', periodo: '2030-01', valor_hora: 9 }];
  assert.strictEqual(H.vigente(f, 'administrativo', 'INT I', '2030-03').sueldo_recibo, 1); assert.strictEqual(H.vigente(f, 'administrativo', 'INT I', '2030-04').sueldo_recibo, 2);
  assert.strictEqual(H.vigente(f, 'administrativo', 'INT I', '2029-12'), null); assert.strictEqual(H.vigente(f, 'operario', 'oficial', '2030-05').valor_hora, 9); assert.strictEqual(H.vigente(f, 'operario', 'INT I', '2030-05'), null);
});
test('categoriaEscalaDeTango: administrativos por descripción de Tango; las demás quedan sin deducir', () => {
  assert.strictEqual(H.categoriaEscalaDeTango('COORDINACION II'), 'COO II'); assert.strictEqual(H.categoriaEscalaDeTango('Intermedio III'), 'INT III'); assert.strictEqual(H.categoriaEscalaDeTango('AVANZADO I'), 'AVZ I');
  assert.strictEqual(H.categoriaEscalaDeTango('PRINCIPIANTE'), 'PPT'); assert.strictEqual(H.categoriaEscalaDeTango('Oficiales'), null); assert.strictEqual(H.categoriaEscalaDeTango(null), null);
});
const cabCat = ['Código de convenio', 'Código', 'Descripción', 'Código de categoría de referencia', 'Es referencia de si misma', 'Aplica tope', 'Unidad de expresión', 'Sueldo'];
test('leerCatalogoTango: código, descripción, unidad y valor de cada categoría', () => {
  const r = H.leerCatalogoTango([cabCat, ['FC', 'TRAINEE', 'TRAINEE', '', 'No', 'No', 'Valor mensual', 1000], ['UOMRA', 'OP', 'OPERARIO', '', 'No', 'Si', 'Valor horario', 50.5], ['', '', '', '', '', '', '', ''], ['FC', 'NU', 'NO USAR', 'NOUSAR', 'No', 'Si', 'Valor mensual', 0.01]]);
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 3);
  assert.deepStrictEqual(r.filas[1], { convenio: 'UOMRA', codigo: 'OP', descripcion: 'OPERARIO', unidad: 'horario', valor: 50.5, referencia: null }); assert.strictEqual(r.filas[2].referencia, 'NOUSAR');
  assert.ok(H.leerCatalogoTango([['x']]).errores[0].includes('Unidad'));
});
const cat = [{ empresa: '4H', codigo: 'TRAINEE', descripcion: 'TRAINEE', unidad: 'mensual' }, { empresa: '4H', codigo: 'INT I', descripcion: 'INTERMEDIO I', unidad: 'mensual' }, { empresa: '4H', codigo: 'OP', descripcion: 'OPERARIO', unidad: 'horario' }, { empresa: '4H', codigo: 'COO V', descripcion: 'COORDINACION V', unidad: 'mensual' }];
test('traducir: administrativos por código o descripción (plural), UOM por descripción; lo que no está en el catálogo queda aparte; una categoría nueva de un solo mes deja de ser sospechosa', () => {
  const res = { filas: [{ grupo: 'administrativo', categoria: 'TRA', descripcion: 'Trainee', periodo: '2030-01', sueldo_recibo: 1 }, { grupo: 'administrativo', categoria: 'INT I', descripcion: 'Intermedios I', periodo: '2030-01', sueldo_recibo: 2 },
    { grupo: 'administrativo', categoria: 'XXX', descripcion: 'Otra', periodo: '2030-01', sueldo_recibo: 3 }, { grupo: 'administrativo', categoria: 'COO V', descripcion: 'Coordinaciones V', periodo: '2030-01', sueldo_recibo: 4, sospechosa: 'La categoría COO V tiene un solo mes cargado' },
    { grupo: 'operario', categoria: 'OPERARIO', periodo: '2030-01', valor_hora: 5 }], sospechosas: [] };
  const t = H.traducir(res, [...cat, { empresa: '4H_OC', codigo: 'TRAINEE', descripcion: 'TRAINEE', unidad: 'mensual' }]);
  assert.deepStrictEqual(t.filas.map(f => f.categoria), ['TRAINEE', 'INT I', 'COO V', 'OP']); assert.deepStrictEqual(t.sinTraduccion, ['XXX']); assert.strictEqual(t.sospechosas.length, 0);
});
test('categoriaEscalaDeTango con catálogo: por descripción; ambiguas o inexistentes quedan sin deducir', () => {
  const c2 = [...cat, { codigo: 'MAES', descripcion: 'Maestranza' }, { codigo: 'MAEST', descripcion: 'Maestranza' }];
  assert.strictEqual(H.categoriaEscalaDeTango('Coordinacion V', c2), 'COO V'); assert.strictEqual(H.categoriaEscalaDeTango('Maestranza', c2), null); assert.strictEqual(H.categoriaEscalaDeTango('Oficiales', c2), null);
});
test('controlTango: administrativos 4H = bruto, 4H OC = copar, UOM = valor hora; detecta Tango atrasado y sin escala; valores de relleno no aplican', () => {
  const catT = [{ empresa: '4H', codigo: 'INT I', descripcion: 'I', unidad: 'mensual', valor: 1000 }, { empresa: '4H_OC', codigo: 'INT I', descripcion: 'I', unidad: 'mensual', valor: 500 }, { empresa: '4H_OC', codigo: 'OP', descripcion: 'O', unidad: 'horario', valor: 100 },
    { empresa: '4H', codigo: 'OP', descripcion: 'O', unidad: 'horario', valor: 110 }, { empresa: '4H', codigo: 'GER', descripcion: 'G', unidad: 'mensual', valor: 3000 }, { empresa: '4H_OC', codigo: 'NU', descripcion: 'N', unidad: 'mensual', valor: 0.01 }];
  const esc = [{ grupo: 'administrativo', categoria: 'INT I', periodo: '2030-01', sueldo_recibo: 830, copar: 500 }, { grupo: 'operario', categoria: 'OP', periodo: '2030-01', valor_hora: 110 }];
  const r = H.controlTango(catT, esc, '2030-02'), e = (emp, cod) => r.find(x => x.empresa === emp && x.codigo === cod).estado;
  assert.strictEqual(e('4H', 'INT I'), 'ok'); assert.strictEqual(e('4H_OC', 'INT I'), 'ok'); assert.strictEqual(e('4H_OC', 'OP'), 'tango_atrasado'); assert.strictEqual(e('4H', 'OP'), 'ok'); assert.strictEqual(e('4H', 'GER'), 'sin_escala'); assert.strictEqual(e('4H_OC', 'NU'), 'no_aplica');
  assert.strictEqual(r.find(x => x.empresa === '4H_OC' && x.codigo === 'OP').diferencia, -10);
});

test('leerAacfa y vigenteAdicional: adicional por hora por categoría de Tango y mes; vale el del mes o el último anterior', () => {
  const r = H.leerAacfa([['', '', '', '', '', 0.03], ['CODIGO', 'PERIODO', 'Código', 'Descripción', 'AACFA', 'PRES'], ['203001OP', '203001', 'OP', 'OPERARIO', 100, 5], ['203001OFM', '203001', 'OFM', 'OFICIAL MULTIPLE', 200, 6], ['203004OP', 203004, 'OP', 'OPERARIO', 120, 7], ['', '', '', '', null, null], ['x', 'y', 'ZZ', 'Z', 'abc', 0]]);
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 3); assert.strictEqual(r.avisos.length, 1);
  assert.strictEqual(H.vigenteAdicional(r.filas, 'OP', '2030-03').adicional_hora, 100); assert.strictEqual(H.vigenteAdicional(r.filas, 'op', '2030-04').adicional_hora, 120); assert.strictEqual(H.vigenteAdicional(r.filas, 'OFM', '2030-12').adicional_hora, 200);
  assert.strictEqual(H.vigenteAdicional(r.filas, 'OP', '2029-12'), null); assert.ok(H.leerAacfa([['x']]).errores[0].includes('AACFA'));
});

test('redondear y proponerMes: aumento sobre el mes anterior o sobre un mes base, redondeo configurable, presentismo y adicional heredados', () => {
  assert.strictEqual(H.redondear(997500, 1000), 998000); assert.strictEqual(H.redondear(1234.5678, 0.01), 1234.57); assert.strictEqual(H.redondear(5, 0), 5);
  const esc = [{ grupo: 'administrativo', categoria: 'A', periodo: '2030-01', sueldo_recibo: 100000, copar: 20000 }, { grupo: 'administrativo', categoria: 'A', periodo: '2030-02', sueldo_recibo: 110000, copar: 22000 },
    { grupo: 'operario', categoria: 'OP', periodo: '2030-01', valor_hora: 1000, presentismo: 30000 }, { grupo: 'operario', categoria: 'OP', periodo: '2030-02', valor_hora: 1100, presentismo: 31000 }, { grupo: 'operario', categoria: 'ZZ', periodo: '2030-06', valor_hora: 5 }];
  const a = H.proponerMes({ grupo: 'administrativo', escCat: esc, adic: [], mes: '2030-03', pct: 0.05, base: 'ant', unidad: 1000 });
  assert.deepStrictEqual(a.filas, [{ categoria: 'A', anteriorSueldo: 110000, anteriorCopar: 22000, sueldo_recibo: 116000, copar: 23000 }]); assert.strictEqual(a.fuente, '2030-02');
  const b = H.proponerMes({ grupo: 'administrativo', escCat: esc, adic: [], mes: '2030-03', pct: 0.05, base: 'mes', mesBase: '2030-01', unidad: 1000 }); assert.strictEqual(b.filas[0].sueldo_recibo, 105000); assert.strictEqual(b.fuente, '2030-01');
  const u = H.proponerMes({ grupo: 'operario', escCat: esc, adic: [{ categoria: 'OP', periodo: '2029-07', adicional_hora: 118 }], mes: '2030-03', pct: 0.1, base: 'ant', unidad: 0.01 });
  assert.deepStrictEqual(u.filas[0], { categoria: 'OP', anterior: 1100, valor_hora: 1210, adicional: 118, presentismo: 31000 }); assert.deepStrictEqual(u.sinFuente, ['ZZ']);
});

test('ipcTrimestral: acumulado de los 3 meses anteriores con los índices (compuesto); sin índices devuelve null', () => {
  const idx = [{ periodo: '2030-01', nacional: 100 }, { periodo: '2030-02', nacional: 102 }, { periodo: '2030-03', nacional: 104.04 }, { periodo: '2030-04', nacional: 106.1208 }];
  const r = H.ipcTrimestral(idx, '2030-05'); assert.ok(Math.abs(r.pct - 0.061208) < 1e-9); assert.strictEqual(r.desde, '2030-02'); assert.strictEqual(r.hasta, '2030-04');   // feb, mar y abr contra enero
  assert.strictEqual(H.ipcTrimestral(idx, '2030-06'), null); assert.strictEqual(H.ipcTrimestral([], '2030-05'), null);
});
