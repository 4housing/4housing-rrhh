// Tests de categorías (catálogo unificado y dos categorías por persona). Datos SINTÉTICOS. node --test test/categorias.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/rrhh-categorias.js');

const CAT = [
  { codigo: 'SPROY2', descripcion: 'Supervisor de proyectos 2', familia: 'Supervisor', grupo: 'operario', activa: true },
  { codigo: 'SUPERV1', descripcion: 'Supervisores de proyecto', familia: 'Supervisor', grupo: 'operario', activa: true },
  { codigo: 'OFI', descripcion: 'Oficial', familia: 'Oficial', grupo: 'operario', activa: true },
  { codigo: 'INT I', descripcion: 'Intermedio I', familia: 'Administrativo', grupo: 'administrativo', activa: true },
  { codigo: 'NOUSAR', descripcion: 'NO USAR', familia: null, grupo: null, activa: false }];

test('codigo: normaliza espacios y mayúsculas', () => {
  assert.equal(C.codigo('SPROC2 '), 'SPROC2'); assert.equal(C.codigo(' coo  i '), 'COO I'); assert.equal(C.codigo(null), '');
});

test('etiqueta: una sola columna con las dos categorías', () => {
  assert.equal(C.etiqueta('SPROY2', 'SUPERV1'), 'SPROY2 · SUPERV1');
  assert.equal(C.etiqueta('OFI', 'ofi'), 'OFI');                       // iguales: una sola
  assert.equal(C.etiqueta('OFI', ''), 'OFI · —');
  assert.equal(C.etiqueta('', 'INTERMED1'), '— · INTERMED1');
  assert.equal(C.etiqueta('', ''), '—');
});

test('familiaDe y grupoDe: toman la de recibo y, si falta, la de efectivo', () => {
  assert.equal(C.familiaDe({ categoria_recibo: 'SPROY2', categoria_efectivo: 'SUPERV1' }, CAT), 'Supervisor');
  assert.equal(C.familiaDe({ categoria_recibo: '', categoria_efectivo: 'OFI' }, CAT), 'Oficial');
  assert.equal(C.familiaDe({ categoria_recibo: 'XX', categoria_efectivo: '' }, CAT), '');
  assert.equal(C.grupoDe({ categoria_recibo: 'INT I' }, CAT), 'administrativo');
  assert.equal(C.grupoDe({ categoria_recibo: 'NOUSAR', categoria_efectivo: 'OFI' }, CAT), 'operario');       // la categoría sin grupo no tapa a la otra
});

test('leerLegajos: toma número y código de categoría, sin ningún dato personal', () => {
  const m = [['Número', 'Fecha de ingreso', 'Fecha de egreso de último tramo', 'Apellido', 'Código de convenio', 'Código de categoría'],
    [7, 'x', '', 'Apellido de prueba', 'fc', 'sproy2 '], [8, 'x', 45169, 'Otro', 'FC', 'OFI'], ['', '', '', '', '', ''], ['texto', '', '', '', '', 'OFI']];
  const r = C.leerLegajos(m);
  assert.deepEqual(r.filas, [{ legajo: 7, categoria: 'SPROY2', convenio: 'FC', egreso: false }, { legajo: 8, categoria: 'OFI', convenio: 'FC', egreso: true }]);
  assert.ok(!JSON.stringify(r).includes('Apellido'));
  assert.ok(C.leerLegajos([['a', 'b']]).errores.length > 0);
  assert.ok(C.leerLegajos([]).errores.length > 0);
});

test('proponer: solo cambia lo distinto, marca los nuevos y avisa los que no están en el padrón', () => {
  const personas = [{ legajo: 7, categoria_recibo: 'OFI' }, { legajo: 8, categoria_recibo: '' }, { legajo: 9, categoria_recibo: 'OP' }];
  const leido = { filas: [{ legajo: 7, categoria: 'OFI' }, { legajo: 8, categoria: 'MOF' }, { legajo: 9, categoria: 'OPC' }, { legajo: 99, categoria: 'OP' }, { legajo: 7, categoria: '' }] };
  const r = C.proponer(personas, leido, 'categoria_recibo');
  assert.deepEqual(r.cambios, [{ legajo: 8, antes: '', despues: 'MOF', nuevo: true }, { legajo: 9, antes: 'OP', despues: 'OPC', nuevo: false }]);
  assert.deepEqual(r.sinPadron, [99]);
});

test('estadoDe: sin categoría, fuera del catálogo o NO USAR', () => {
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'OFI', categoria_efectivo: 'OFI' }, CAT), []);
  assert.deepEqual(C.estadoDe({}, CAT), ['Sin categoría']);
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'OFI', categoria_efectivo: '' }, CAT), ['Falta la de efectivo']);
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'ZZZ', categoria_efectivo: 'NOUSAR' }, CAT), ['ZZZ no está en el catálogo', 'NOUSAR está marcada «NO USAR»']);
});

test('validarCategoria: código, descripción, grupo y sistema', () => {
  assert.deepEqual(C.validarCategoria({ codigo: 'dir', descripcion: 'Dirección', grupo: 'direccion', en_recibo: true }), []);
  assert.ok(C.validarCategoria({ codigo: '', descripcion: 'x', en_recibo: true }).length >= 2);
  assert.ok(C.validarCategoria({ codigo: 'A'.repeat(21), descripcion: 'Algo', en_recibo: true }).some(e => /20/.test(e)));
  assert.ok(C.validarCategoria({ codigo: 'A', descripcion: 'Algo', grupo: 'otro', en_recibo: true }).some(e => /grupo/.test(e)));
  assert.ok(C.validarCategoria({ codigo: 'A', descripcion: 'Algo' }).some(e => /sistema/.test(e)));
});

const MIX = [{ recibo: 'OFI', efectivo: 'INTERMED1', grupo: 'operario', familia: 'Oficial', activa: true }, { recibo: 'INT I', efectivo: 'INT I', grupo: 'administrativo', familia: 'Administrativo', activa: true },
  { recibo: 'MOF', efectivo: '', grupo: 'operario', familia: 'Operario', activa: true }, { recibo: 'SPROY2', efectivo: 'SUPERV1', grupo: 'operario', familia: 'Supervisor', activa: false }];
test('mix: la persona toma grupo y familia de su combinación', () => {
  const p = { categoria_recibo: 'ofi', categoria_efectivo: 'INTERMED1' };
  assert.equal(C.mixDe(p, MIX).familia, 'Oficial'); assert.equal(C.mixDe({ categoria_recibo: 'OFI', categoria_efectivo: 'X' }, MIX), null); assert.equal(C.mixDe({}, MIX), null);
  assert.equal(C.grupoDe({ categoria_recibo: 'INT I', categoria_efectivo: 'INT I' }, CAT, MIX), 'administrativo');
  assert.equal(C.familiaDe({ categoria_recibo: 'XX', categoria_efectivo: 'OFI' }, CAT, MIX), 'Oficial');      // sin combinación en el mix: cae al catálogo, como antes
});
test('estadoDe con mix: «No aplica» no avisa; combinación fuera del mix o inactiva, sí', () => {
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'OFI', categoria_efectivo: 'INTERMED1' }, [{ codigo: 'OFI', activa: true }, { codigo: 'INTERMED1', activa: true }], MIX), []);
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'MOF', categoria_efectivo: '' }, [{ codigo: 'MOF', activa: true }], MIX), []);
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'OFI', categoria_efectivo: 'SUPERV1' }, [{ codigo: 'OFI', activa: true }, { codigo: 'SUPERV1', activa: true }], MIX), ['La combinación OFI · SUPERV1 no está en el mix']);
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'SPROY2', categoria_efectivo: 'SUPERV1' }, [{ codigo: 'SPROY2', activa: true }, { codigo: 'SUPERV1', activa: true }], MIX), ['La combinación SPROY2 · SUPERV1 está inactiva']);
  assert.deepEqual(C.estadoDe({ categoria_recibo: 'MOF', categoria_efectivo: '' }, [{ codigo: 'MOF', activa: true }]), ['Falta la de efectivo']);     // sin mix: igual que antes
});

test('grupo Operario NQN: es un grupo válido y la persona lo toma de su combinación', () => {
  assert.equal(C.GRUPOS.operario_nqn, 'Operario NQN');
  assert.deepEqual(C.validarCategoria({ codigo: 'X', descripcion: 'Categoria de prueba', en_recibo: true, en_efectivo: true, grupo: 'operario_nqn' }), []);
  assert.equal(C.grupoDe({ categoria_recibo: 'MOF', categoria_efectivo: 'MOFN' }, [], [{ recibo: 'MOF', efectivo: 'MOFN', grupo: 'operario_nqn', activa: true }]), 'operario_nqn');
});

test('grupoDe: el grupo asignado a mano a la persona manda sobre el de su categoría', () => {
  const CAT = [{ codigo: 'MOF', descripcion: 'Medio oficial', grupo: 'operario' }];
  assert.equal(C.grupoDe({ categoria_recibo: 'MOF' }, CAT), 'operario');
  assert.equal(C.grupoDe({ categoria_recibo: 'MOF', grupo: 'operario_nqn' }, CAT), 'operario_nqn');
  assert.equal(C.grupoDe({ categoria_recibo: 'MOF', grupo: '' }, CAT), 'operario');           // vacío = según categoría
  assert.equal(C.grupoDe({ categoria_recibo: 'MOF', grupo: 'inventado' }, CAT), 'operario');   // un valor que no existe se ignora
});
