const test = require('node:test'), assert = require('node:assert/strict');
const B = require('../js/rrhh-bono-extra.js');
// Datos SINTÉTICOS (no son de nadie)
const bonos = [{ id: 1, nombre: 'Proyecto A', activo: true }, { id: 2, nombre: 'Proyecto B', activo: true }, { id: 3, nombre: 'Viejo', activo: false }];
const hitos = [{ bono_id: 1, nro: 1, descripcion: 'Montaje', referencia: '#4', periodo: '2030-01', porcentaje: 0.3 }, { bono_id: 1, nro: 2, descripcion: 'Fin', referencia: '#9', periodo: '2030-03', porcentaje: 0.3 },
  { bono_id: 2, nro: 1, descripcion: '', referencia: null, periodo: '2030-01', porcentaje: 0.1 }, { bono_id: 3, nro: 1, periodo: '2030-01', porcentaje: 1 }];
const personas = [{ bono_id: 1, legajo: 10, base: 1000000 }, { bono_id: 1, legajo: 11, base: 2000000.5 }, { bono_id: 2, legajo: 10, base: 1000000 }, { bono_id: 3, legajo: 10, base: 5 }];
const ajustes = [{ bono_id: 1, nro: 2, legajo: 11, importe: 0 }];

test('pagos: base × porcentaje por hito y persona; el ajuste reemplaza; los bonos inactivos no cuentan', () => {
  const p = B.pagos({ bonos, hitos, personas, ajustes });
  assert.equal(p.length, 5);
  const g = (b, n, l) => p.find(x => x.bono_id === b && x.nro === n && x.legajo === l);
  assert.equal(g(1, 1, 10).importe, 300000); assert.equal(g(1, 1, 11).importe, 600000.15);
  assert.equal(g(1, 2, 11).importe, 0); assert.equal(g(1, 2, 11).ajustado, true); assert.equal(g(1, 2, 11).auto, 600000.15);
  assert.equal(g(2, 1, 10).importe, 100000); assert.ok(!p.some(x => x.bono_id === 3));
});
test('mapaMes: suma de todos los bonos extra de un mes por legajo (no incluye ceros)', () => {
  const p = B.pagos({ bonos, hitos, personas, ajustes });
  const m = B.mapaMes(p, '2030-01'); assert.equal(m.get(10), 400000); assert.equal(m.get(11), 600000.15);
  const m3 = B.mapaMes(p, '2030-03'); assert.equal(m3.get(10), 300000); assert.equal(m3.has(11), false);
  assert.equal(B.mapaMes(p, '2030-02').size, 0);
});
test('proyeccion: meses, filas por persona, totales por mes y por bono', () => {
  const r = B.proyeccion(B.pagos({ bonos, hitos, personas, ajustes }), new Map([[10, 'Uno'], [11, 'Dos']]));
  assert.deepEqual(r.meses, ['2030-01', '2030-03']); assert.deepEqual(r.bonos.map(b => b.nombre), ['Proyecto A', 'Proyecto B']);
  assert.deepEqual(r.filas.map(f => [f.legajo, f.nombre, f.total]), [[10, 'Uno', 700000], [11, 'Dos', 600000.15]]);
  assert.deepEqual(r.totales.porMes, { '2030-01': 1000000.15, '2030-03': 300000 });
  assert.equal(r.totales.porBonoMes[2]['2030-01'], 100000); assert.equal(r.totales.total, 1300000.15);
  assert.equal(r.filas[0].porBonoMes[1]['2030-01'], 300000);
});
test('aFraccion: «30», «12,5», «30 %» → fracción; vacío o inválido → null', () => {
  assert.equal(B.aFraccion('30'), 0.3); assert.equal(B.aFraccion('12,5'), 0.125); assert.equal(B.aFraccion('30 %'), 0.3); assert.equal(B.aFraccion('0'), 0);
  assert.equal(B.aFraccion(''), null); assert.equal(B.aFraccion('abc'), null); assert.equal(B.aFraccion('101'), null); assert.equal(B.aFraccion('-1'), null);
});
