// Tests de la carga de escalas desde el Excel de RRHH. Números INVENTADOS. node --test test/escalas-excel.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/rrhh-escalas-excel.js');
const S = (y, m) => Math.round((Date.UTC(y, m - 1, 1) - Date.UTC(1899, 11, 30)) / 86400000);   // serie de Excel del día 1

const OP = [
  ['Concepto', 'Código recibo', 'Categoría 4H (recibo)', S(2026, 10), '%', S(2026, 11), '%', S(2027, 3), '%'],
  ['Bruto UOM', 'OP', 'OPERARIO', 1000, 0.04, 1000, 0, 1100, 0.1],
  ['Bruto UOM', 'OFI', 'OFICIAL', 2000, 0.04, 2000, 0, 2200, 0.1],
  [], [],
  ['Concepto', 'Código recibo', 'Categoría 4H (recibo)', 'ACFA', 'PRES', '', '', 'COPAR EFECTIVO', 'COPOPE', 'SUPERV1', 0.00075],
  ['ACFA-PRES', 'OP', 'OPERARIO', 118, 30000, '', '', 'COPAR EFECTIVO', 'COPOPE', 'SUPERV2 ', 0.00065],
  ['ACFA-PRES', 'OFI', 'OFICIAL', 200, 40000]];
const AD = [
  ['CEO', 'Dirección', 202610, '', '', '', '', '', '', '', 202611],
  ['Código Cat. ', 'Categoria', 'Sueldo Recibo', '', 'Copar', '', 'Sue Total Neto', 'Buto Recibo', '', '', 'Sueldo Recibo', '', 'Copar', '', 'Sue Total Neto', 'Buto Recibo', '', ''],
  ['CEO', 'Dirección'],
  ['INT I', 'Intermedios I', 768000, 0.5, 660000, 0.5, 1428000, 925301, '', 0.0278, 800000, 0.5, 700000, 0.5, 1500000, 963855, '', 0.04],
  ['COO V', 'Coordinaciones V', '', '', '', '', '', '', '']];

test('leer: operarios por mes con su %, sin los meses futuros, y los bloques ACFA/PRES y copar', () => {
  const r = E.leer(OP, AD, '2026-12');
  assert.deepEqual(r.errores, []);
  assert.equal(r.operarios.length, 4); assert.equal(r.ignoradasFuturas >= 2, true);
  assert.deepEqual(r.operarios.find(x => x.categoria === 'OP' && x.periodo === '2026-10'), { categoria: 'OP', descripcion: 'OPERARIO', periodo: '2026-10', valor_hora: 1000, ipc: 0.04 });
  assert.ok(!r.operarios.some(x => x.periodo === '2027-03'));
  assert.deepEqual(r.acfa, [{ categoria: 'OP', acfa: 118, pres: 30000 }, { categoria: 'OFI', acfa: 200, pres: 40000 }]);
  assert.deepEqual(r.copar, [{ grupo: 'SUPERV1', coef: 0.00075 }, { grupo: 'SUPERV2', coef: 0.00065 }]);
});
test('leer: administrativos por bloque de mes; las categorías sin sueldo (CEO, COO V) no se cargan', () => {
  const r = E.leer(null, AD, '2026-12');
  assert.deepEqual(r.administrativos.map(x => [x.categoria, x.periodo, x.sueldo_recibo, x.copar, x.ipc]), [['INT I', '2026-10', 768000, 660000, 0.0278], ['INT I', '2026-11', 800000, 700000, 0.04]]);
  assert.ok(r.avisos.length === 1);
});
test('leer: errores claros si no es el archivo', () => {
  assert.ok(E.leer([['a', 'b']], [['x']], '2026-12').errores.length >= 1);
  assert.ok(E.leer(null, null, '2026-12').errores.length >= 1);
});
test('comparar: nuevo, cambia, igual y mes cerrado; la categoría de la base puede estar como código o como descripción', () => {
  const L = E.leer(OP, AD, '2026-12');
  const est = { escCat: [{ grupo: 'operario', categoria: 'OP', periodo: '2026-10', valor_hora: 1000 }, { grupo: 'operario', categoria: 'OFICIAL', periodo: '2026-10', valor_hora: 1990 }, { grupo: 'operario', categoria: 'OP', periodo: '2026-11', valor_hora: 900, presentismo: null }],
    adic: [{ categoria: 'OP', periodo: '2026-11', adicional_hora: 118 }], coefs: { SUPERV1: 0.0007 }, cierres: [{ grupo: 'operario', periodo: '2026-11' }], periodoAcfa: '2026-11' };
  const c = E.comparar(L, est), q = (cat, per, campo) => c.find(f => f.categoria === cat && f.periodo === per && f.campo === campo);
  assert.equal(q('OP', '2026-10', 'valor_hora').estado, 'igual');
  assert.equal(q('OFI', '2026-10', 'valor_hora').estado, 'cambia'); assert.equal(q('OFI', '2026-10', 'valor_hora').claveDb, 'OFICIAL');   // la base lo tiene como «OFICIAL»: se actualiza esa fila, no se duplica
  assert.equal(q('OP', '2026-11', 'valor_hora').estado, 'cerrado');                                                                         // 900 → 1000 pero el mes está cerrado
  assert.equal(q('OFI', '2026-11', 'valor_hora').estado, 'cerrado');                                                                       // agregar algo a un mes cerrado tampoco se puede
  assert.equal(q('OP', '2026-11', 'adicional_hora').estado, 'igual');
  assert.equal(q('OP', '2026-11', 'presentismo').estado, 'cerrado');
  const cp = c.filter(f => f.tipo === 'copar'); assert.equal(cp.find(f => f.categoria === 'SUPERV1').estado, 'cambia'); assert.equal(cp.find(f => f.categoria === 'SUPERV2').estado, 'nuevo');
  assert.ok(c.filter(f => f.grupo === 'administrativo').every(f => f.estado === 'nuevo'));
});
