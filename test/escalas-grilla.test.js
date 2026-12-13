// Tests de escalas con IPC y cierre mensual. Números INVENTADOS (los sueldos reales no van al repo). node --test test/escalas-grilla.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../js/rrhh-escalas-grilla.js');
const cerca = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, a + ' ≠ ' + b);

const IPC = G.indiceIpc([{ periodo: 202607, nacional: 100 }, { periodo: 202608, nacional: 102 }, { periodo: 202609, nacional: 104.04 }, { periodo: 202610, nacional: 106.1208 }, { periodo: 202611, nacional: 0 }, { periodo: 'x', nacional: 5 }]);

test('indiceIpc: lee los niveles y descarta lo inválido', () => {
  assert.equal(IPC.size, 4); assert.equal(IPC.get('2026-07'), 100); assert.ok(!IPC.has('2026-11'));
  assert.equal(G.periodoDeIpc(202613), null); assert.equal(G.ipcDePeriodo('2026-07'), 202607);
});
test('indiceIpc: acepta el período como entero (202610) o como texto del RPC («2026-10»)', () => {
  const i = G.indiceIpc([{ periodo: '2026-07', nacional: '100' }, { periodo: 202608, nacional: 102 }]);
  assert.equal(i.get('2026-07'), 100); assert.equal(i.get('2026-08'), 102); assert.equal(G.periodoDeIpc('2026-13'), null);
});
test('variacion y acumulado: se componen sobre el nivel del índice, no se suman', () => {
  cerca(G.variacion(IPC, '2026-08'), 0.02); cerca(G.variacion(IPC, '2026-10'), 0.02);
  assert.equal(G.variacion(IPC, '2026-07'), null);                                      // no hay mes anterior
  cerca(G.acumulado(IPC, '2026-07', '2026-10'), 1.02 ** 3 - 1);                         // 6,1208 %, no 6 %
  assert.equal(G.acumulado(IPC, '2026-07', '2026-12'), null);
});
test('ventanaIpc: desde el último IPC ya aplicado hasta el último publicado', () => {
  assert.deepEqual({ d: G.ventanaIpc(IPC, { ipc_hasta: 202608 }).desde, h: G.ventanaIpc(IPC, { ipc_hasta: 202608 }).hasta }, { d: '2026-08', h: '2026-10' });
  assert.equal(G.ventanaIpc(IPC, null).desde, '2026-07');                               // sin cierre previo: 3 meses antes del último
  const ya = G.ventanaIpc(IPC, { ipc_hasta: 202610 }); assert.equal(ya.alDia, true); assert.equal(ya.desde, '2026-10');   // ya al día: no hay IPC nuevo              // ya estaba al día: no deja un rango vacío
  assert.equal(G.ventanaIpc(G.indiceIpc([{ periodo: 202607, nacional: 1 }]), null).desde, null);
});
test('proponerMes (el existente) sirve para la grilla: operario y administrativo', () => {
  const H = require('../js/rrhh-escalas-historicas.js');
  const esc = [{ grupo: 'operario', categoria: 'A', periodo: '2026-10', valor_hora: 1000 }, { grupo: 'operario', categoria: 'B', periodo: '2026-10', valor_hora: 1234.56 }, { grupo: 'administrativo', categoria: 'X', periodo: '2026-10', sueldo_recibo: 1000000, copar: 200000 }];
  const op = H.proponerMes({ escCat: esc, adic: [], grupo: 'operario', mes: '2026-11', pct: 0.04, unidad: 0.01 });
  assert.deepEqual(op.filas.map(f => [f.categoria, f.valor_hora]), [['A', 1040], ['B', 1283.94]]);
  const ad = H.proponerMes({ escCat: esc, grupo: 'administrativo', mes: '2026-11', pct: 0.05, unidad: 1000 });
  assert.deepEqual(ad.filas.map(f => [f.categoria, f.sueldo_recibo, f.copar]), [['X', 1050000, 210000]]);
});
test('matriz: categorías de menor a mayor, meses en columnas y la variación de cada mes', () => {
  const filas = [{ grupo: 'operario', categoria: 'B', periodo: '2026-09', valor_hora: 200 }, { grupo: 'operario', categoria: 'B', periodo: '2026-10', valor_hora: 210 }, { grupo: 'operario', categoria: 'A', periodo: '2026-09', valor_hora: 100 }, { grupo: 'operario', categoria: 'A', periodo: '2026-10', valor_hora: 100 }, { grupo: 'administrativo', categoria: 'Z', periodo: '2026-10', sueldo_recibo: 1 }];
  const m = G.matriz(filas, 'operario', null, 'valor_hora');
  assert.deepEqual(m.categorias, ['A', 'B']); assert.deepEqual(m.periodos, ['2026-09', '2026-10']);
  assert.deepEqual(m.celda('B', '2026-09'), { valor: 200, pct: null }); cerca(m.celda('B', '2026-10').pct, 0.05); cerca(m.celda('A', '2026-10').pct, 0);
  assert.deepEqual(m.celda('A', '2026-12'), { valor: null, pct: null });
});

test('ordenar: el orden de la lista de RRHH; lo desconocido, al final y sin moverse', () => {
  assert.deepEqual(G.ordenar(['OFI', 'LIM', 'OP', 'ZZ', 'OPC', 'YY'], 'operario'), ['OP', 'OPC', 'OFI', 'LIM', 'ZZ', 'YY']);
  assert.deepEqual(G.ordenar(['COO I', 'int ii', 'PPT'], 'administrativo'), ['PPT', 'int ii', 'COO I']);
  assert.deepEqual(G.ordenar(['B', 'A'], 'otro'), ['B', 'A']);
});

test('unificar: administrativos con código de recibo y de efectivo son una sola categoría; operarios no', () => {
  const cats = [{ codigo: 'TRA', descripcion: 'Trainee', en_recibo: true, en_efectivo: false, grupo: 'administrativo' }, { codigo: 'TRAINEE', descripcion: 'Trainee', en_recibo: false, en_efectivo: true, grupo: 'administrativo' },
    { codigo: 'OFI', descripcion: 'Oficial', en_recibo: true, en_efectivo: false, grupo: 'operario' }, { codigo: 'OFIE', descripcion: 'Oficial', en_recibo: false, en_efectivo: true, grupo: 'operario' }];
  const f = (grupo, categoria, periodo, v) => ({ grupo, categoria, periodo, sueldo_recibo: v });
  const r = G.unificar([f('administrativo', 'TRAINEE', '2025-04', 1), f('administrativo', 'TRAINEE', '2025-05', 2), f('administrativo', 'TRA', '2025-05', 3), f('operario', 'OFIE', '2025-05', 9)], cats);
  assert.deepEqual(r.filter(x => x.grupo === 'administrativo').map(x => [x.categoria, x.periodo, x.sueldo_recibo]).sort(), [['TRA', '2025-04', 1], ['TRA', '2025-05', 3]]);
  assert.equal(r.find(x => x.grupo === 'operario').categoria, 'OFIE');
  assert.equal(G.unificar([f('administrativo', 'X', '2025-04', 1)], []).length, 1);
});

const H = require('../js/rrhh-escalas-historicas.js');
test('presentismoVigente: el del mes o el último anterior con valor; un mes sin presentismo no corta la cadena', () => {
  const f = [{ grupo: 'operario', categoria: 'OP', periodo: '2026-07', presentismo: 5 }, { grupo: 'operario', categoria: 'OP', periodo: '2026-08', presentismo: 30 },
    { grupo: 'operario', categoria: 'OP', periodo: '2026-12', presentismo: null }, { grupo: 'administrativo', categoria: 'OP', periodo: '2026-12', presentismo: 99 }];
  assert.deepEqual(H.presentismoVigente(f, 'OP', '2026-07'), { valor: 5, periodo: '2026-07' });
  assert.deepEqual(H.presentismoVigente(f, 'op', '2026-12'), { valor: 30, periodo: '2026-08' });
  assert.equal(H.presentismoVigente(f, 'OP', '2026-06'), null);
  assert.equal(H.presentismoVigente(f, 'XX', '2026-12'), null);
});
test('proponerMes: el presentismo arrastra el último cargado aunque el mes anterior esté vacío, sin aplicarle el %', () => {
  const esc = [{ grupo: 'operario', categoria: 'OP', periodo: '2026-10', valor_hora: 100, presentismo: 30 }, { grupo: 'operario', categoria: 'OP', periodo: '2026-11', valor_hora: 100, presentismo: null }, { grupo: 'operario', categoria: 'OP', periodo: '2026-12', valor_hora: 100, presentismo: null }];
  const r = H.proponerMes({ escCat: esc, adic: [], grupo: 'operario', mes: '2027-01', pct: 0.02, unidad: 0.01 });
  assert.equal(r.filas[0].presentismo, 30); assert.equal(r.filas[0].valor_hora, 102);
});
