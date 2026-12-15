// Pedidos como renglones de la lista de bonos. Datos SINTÉTICOS (inventados). node --test test/bonos-lista.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const B = require('../js/rrhh-bonos.js');
const pedidos = [{ id: 'a', tipo: 'montaje', proyecto: 'PL0001 ALFA', desde: '2026-11-03', hasta: '2026-11-14', estado: 'autorizado', conformidad_nro: 7 }, { id: 'b', tipo: 'posventa', proyecto: 'PL0002 BETA', desde: '2026-12-01', hasta: '2027-01-09', estado: 'enviado' }];
const lineas = [{ id: 1, pedido_id: 'a' }, { id: 2, pedido_id: 'a' }, { id: 3, pedido_id: 'b' }];
test('un renglón por pedido, con personas, período y estado', () => {
  const r = B.filasPedidos(pedidos, lineas, [{ linea_id: 1, importe: 100.5 }, { linea_id: 2, importe: 200 }]);
  assert.equal(r.length, 2);
  assert.equal(r[0].personas, 2); assert.equal(r[0].total, 300.5); assert.equal(r[0].estadoTxt, 'Autorizado'); assert.equal(r[0].etiqueta_periodo, '202611'); assert.equal(r[0].num_bono, null);
  assert.equal(r[1].etiqueta_periodo, '202612/202701'); assert.equal(r[1].total, null);   // sin importes calculados: no se inventa un total
  assert.equal(r[0].origen, 'pedido'); assert.equal(r[0].pagado_fuera_tango, false);
});
test('sin permiso para ver importes (null) el total queda vacío; sin pedidos devuelve lista vacía', () => {
  assert.equal(B.filasPedidos(pedidos, lineas, null)[0].total, null);
  assert.deepEqual(B.filasPedidos([], [], null), []);
});
