// Tests del panel «Del Cuesta total al Costo Excel». Datos SINTÉTICOS (inventados). node --test test/puente-costo.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const P = require('../js/rrhh-puente-costo.js');
const I = require('../js/rrhh-informe-costo.js');

test('la identidad: Costo Excel = Cuesta total + adelantos del recibo + beneficios + adelantos de copar + otros', () => {
  const filas = [
    { cuestaTotal: 1000, costoExcel: 880, adelantos4H: -50, cuentaRRHH: -20, excluidosOC: -50, aguinaldo: 10, bajas: 0, bono: 5 },
    { cuestaTotal: 500, costoExcel: 520, adelantos4H: 0, cuentaRRHH: 0, excluidosOC: 20, aguinaldo: 0, bajas: 3, bono: 0 },
  ];
  const c = P.calcular(filas);
  assert.equal(c.base, 1500); assert.equal(c.excel, 1400);
  assert.deepEqual(c.partidas.map(p => [p.clave, p.importe]), [['adel4H', -50], ['benef', -20], ['adelOC', -30], ['otros', 0]]);
  assert.equal(c.info.lineas, 13); assert.equal(c.info.bono, 5);
  assert.equal(P.resultado(c, new Set()).total, 1500);
  assert.equal(P.resultado(c, ['adel4H']).total, 1450);
  const todo = P.resultado(c, c.partidas.map(p => p.clave));
  assert.equal(todo.total, 1400); assert.equal(todo.dif, 0);
});

test('lo que no se explica queda en «otros» y no se pierde', () => {
  const c = P.calcular([{ cuestaTotal: 100, costoExcel: 70, adelantos4H: -10, cuentaRRHH: 0, excluidosOC: 0 }]);
  assert.equal(c.partidas.find(p => p.clave === 'otros').importe, -20);
  assert.equal(P.resultado(c, c.partidas.map(p => p.clave)).total, 70);
});

test('sin filas o con campos vacíos no rompe', () => {
  const c = P.calcular([]); assert.equal(c.base, 0); assert.equal(c.excel, 0);
  assert.equal(P.calcular([{}]).partidas.every(p => p.importe === 0), true);
});

test('con el informe real: las partidas cierran exacto contra el Costo Excel', () => {
  const cat = [
    { nro_concepto: '1', empresa: '4H', grupo_sistema: 'Haberes', trata: 'costo', es_hora: false, descripcion: 'Sueldo' },
    { nro_concepto: '10', empresa: '4H', grupo_sistema: 'Retenciones', trata: 'retencion', es_hora: false, descripcion: 'Aportes' },
    { nro_concepto: '20', empresa: '4H', grupo_sistema: 'No Remunerativo', trata: 'excluir', es_hora: false, descripcion: 'Adelanto' },
    { nro_concepto: '30', empresa: '4H', grupo_sistema: 'Contribuciones', trata: 'costo', es_hora: false, descripcion: 'Contribuciones' },
    { nro_concepto: '55010', empresa: '4H_OC', grupo_sistema: 'No Remunerativo', trata: 'costo', es_hora: false, descripcion: 'Copar' },
    { nro_concepto: '55041', empresa: '4H_OC', grupo_sistema: 'No Remunerativo', trata: 'excluir', es_hora: false, descripcion: 'Adelanto de copar' },
    { nro_concepto: '55035', empresa: '4H_OC', grupo_sistema: 'No Remunerativo', trata: 'cuenta_rrhh', es_hora: false, descripcion: 'Combo' },
    { nro_concepto: '55015', empresa: '4H_OC', grupo_sistema: 'No Remunerativo', trata: 'directo_proyecto', es_hora: false, descripcion: 'Bono Montaje' },
  ];
  const f = (empresa, nro, importe) => ({ empresa, legajo: 1, tipo_liquidacion: 'Mensual', nro_concepto: nro, importe, cantidad: 0 });
  const filas = [f('4H', '1', 1000), f('4H', '10', -170), f('4H', '20', -100), f('4H', '30', 300), f('4H_OC', '55010', 400), f('4H_OC', '55041', -150), f('4H_OC', '55035', -60), f('4H_OC', '55015', 80)];
  const inf = I.construir({ filas, catalogo: cat, empleados: [{ legajo: 1, nombre: 'Prueba, Ana', departamento: 'X' }] });
  const r = inf.filas[0], c = P.calcular(inf.filas);
  assert.equal(r.adelantos4H, -100); assert.equal(r.excluidosOC, -150);
  assert.equal(c.partidas.find(p => p.clave === 'otros').importe, 0);                  // todo clasificado
  assert.equal(P.resultado(c, c.partidas.map(p => p.clave)).total, r.costoExcel);
  assert.equal(c.base, r.cuestaTotal);
});
