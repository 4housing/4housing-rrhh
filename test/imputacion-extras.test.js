const test = require('node:test'), assert = require('node:assert/strict');
const I = require('../js/rrhh-imputacion-extras.js');
// Datos SINTÉTICOS (no son de nadie)
const X = [
  { id: 'a', legajo: 1, tipo: 'sabado', cantidad: 2, estado: 'autorizada', proyecto: 'IF1', proyecto_nombre: 'Proyecto Uno' },
  { id: 'b', legajo: 2, tipo: 'extra50oc', cantidad: 1.5, estado: 'pasada', proyecto: 'IF1', proyecto_nombre: 'Proyecto Uno' },
  { id: 'c', legajo: 3, tipo: 'feriado', cantidad: 1, estado: 'autorizada', proyecto: 'GG', proyecto_nombre: 'Gasto general (sin proyecto)' },
  { id: 'd', legajo: 4, tipo: 'feriado', cantidad: 1, estado: 'autorizada', proyecto: null },
  { id: 'e', legajo: 5, tipo: 'sabado', cantidad: 1, estado: 'pendiente', proyecto: 'IF1' },
  { id: 'f', legajo: 6, tipo: 'sabado', cantidad: 1, estado: 'anulada', proyecto: 'IF1' },
  { id: 'g', legajo: 7, tipo: 'extra50', cantidad: 1, estado: 'autorizada', proyecto: 'IF1' }];            // tipo que no se maneja: se ignora
const imp = x => ({ a: 100, b: 50.5, c: 80, d: 80 }[x.id] || 0);

test('porProyecto: agrupa por proyecto, suma cantidades e importes, deja «sin clasificar» al final', () => {
  const r = I.porProyecto(X, imp);
  assert.deepEqual(r.filas.map(f => [f.clave, f.nombre, f.n, f.importe]), [['GG', 'Gasto general (sin proyecto)', 1, 80], ['IF1', 'Proyecto Uno', 2, 150.5], ['', 'Sin clasificar', 1, 80]]);
  assert.deepEqual(r.filas[1].cant, { extra50oc: 1.5, sabado: 2, feriado: 0, vacaciones: 0 });
  assert.deepEqual(r.sin, { n: 1, importe: 80 }); assert.equal(r.pendientes, 1); assert.deepEqual(r.total, { n: 4, importe: 310.5 });
});
test('porProyecto: sin novedades o sin función de importe no falla', () => {
  assert.deepEqual(I.porProyecto([], imp), { filas: [], sin: { n: 0, importe: 0 }, pendientes: 0, total: { n: 0, importe: 0 } });
  assert.equal(I.porProyecto(X.slice(0, 1)).filas[0].importe, 0);
});

test('listaHabilitada: gasto general primero, después los habilitados por nombre, sin repetidos ni vacíos', () => {
  const l = I.listaHabilitada([{ codigo: 'IF2', nombre: 'IF2 Beta' }, { codigo: 'IF1', nombre: 'IF1 Alfa' }, { codigo: 'IF1', nombre: 'repetido' }, { codigo: '', nombre: 'vacío' }, { codigo: 'GG', nombre: 'no pisa' }, { codigo: 'IF3' }]);
  assert.deepEqual(l.map(x => x.codigo), ['GG', 'IF1', 'IF2', 'IF3']); assert.equal(l[0].nombre, 'Gasto general (sin proyecto)'); assert.equal(l[3].nombre, 'IF3');
  assert.deepEqual(I.listaHabilitada(null).map(x => x.codigo), ['GG']);
});

test('proyectos habilitados: unir marca los habilitados y conserva los que Compras ya no trae', () => {
  const H = require('../js/rrhh-vista-proyectos-hab.js');
  const u = H.unir([{ codigo: 'IF2', nombre: 'Beta' }, { codigo: 'IF1', nombre: 'Alfa' }], [{ codigo: 'IF1', nombre: 'Alfa' }, { codigo: 'OLD', nombre: 'Viejo' }]);
  assert.deepEqual(u.map(x => [x.codigo, x.hab, x.enCompras]), [['IF1', true, true], ['IF2', false, true], ['OLD', true, false]]);
  assert.deepEqual(H.unir(null, null), []);
});
