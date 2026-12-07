const test = require('node:test'), assert = require('node:assert');
const B = require('../js/rrhh-beneficios.js');
const BEN = [{ id: 1, nombre: 'Combo Hogar', signo: -1, activo: true, orden: 1 }, { id: 2, nombre: 'Cochera', signo: 1, activo: true, orden: 2 }, { id: 3, nombre: 'Viejo', signo: 1, activo: false, orden: 3 }];
const EMP = [{ legajo: 901, nombre: 'Prueba, Uno', activo: true }, { legajo: 902, nombre: 'Prueba, Dos', activo: true }, { legajo: 903, nombre: 'Prueba, Tres', activo: false }, { legajo: 904, nombre: 'Prueba, Cuatro', activo: false }];
const VAL = [{ beneficio_id: 1, periodo: '2026-10', valor: '1000' }, { beneficio_id: 2, periodo: '2026-10', valor: 500 }, { beneficio_id: 1, periodo: '2026-11', valor: 1200 }];
const USO = [{ beneficio_id: 1, periodo: '2026-10', legajo: 901 }, { beneficio_id: 2, periodo: '2026-10', legajo: 902 }, { beneficio_id: 1, periodo: '2026-11', legajo: 902 }, { beneficio_id: 1, periodo: '2026-11', legajo: 903 }];

test('mesBase: último mes guardado no posterior', () => {
  assert.equal(B.mesBase(VAL, 1, '2026-12'), '2026-11'); assert.equal(B.mesBase(VAL, 1, '2026-10'), '2026-10'); assert.equal(B.mesBase(VAL, 2, '2026-12'), '2026-10'); assert.equal(B.mesBase(VAL, 1, '2026-09'), null);
});

test('armar de un mes guardado: signo, impacto, totales; egresado sin uso no figura, egresado con uso sí', () => {
  const r = B.armar({ periodo: '2026-11', beneficios: BEN, valores: VAL, usos: USO, emp: EMP });
  assert.deepEqual(r.beneficios.map(b => [b.nombre, b.valor, b.guardado]), [['Combo Hogar', 1200, true], ['Cochera', 500, false]]);   // inactivo fuera
  const por = Object.fromEntries(r.filas.map(f => [f.legajo, f]));
  assert.equal(por[902].impacto, -700); assert.equal(por[903].impacto, -1200); assert.equal(por[901].impacto, 0); assert.equal(por[904], undefined);
  assert.equal(r.totales.porBeneficio[1], -2400); assert.equal(r.totales.porBeneficio[2], 500); assert.equal(r.totales.impacto, -1900);
  assert.equal(r.avisos.length, 1); assert.match(r.avisos[0], /Cochera \(propuesta de 2026-10\)/);
});

test('armar de un mes sin guardar usa la propuesta del último guardado; sin ninguno queda en 0', () => {
  const r = B.armar({ periodo: '2026-12', beneficios: BEN, valores: VAL, usos: USO, emp: EMP });
  const por = Object.fromEntries(r.filas.map(f => [f.legajo, f]));
  assert.equal(por[902].marcas[1], true); assert.equal(por[902].marcas[2], true); assert.equal(por[902].impacto, -700);
  const v = B.armar({ periodo: '2026-01', beneficios: BEN, valores: VAL, usos: USO, emp: EMP });
  assert.equal(v.beneficios[0].valor, 0); assert.equal(v.totales.impacto, 0);
});

test('legajo con beneficio y fuera del padrón: se lista y avisa; impactoDe y paraGuardar', () => {
  const r = B.armar({ periodo: '2026-10', beneficios: BEN, valores: VAL, usos: USO.concat([{ beneficio_id: 2, periodo: '2026-10', legajo: 999 }]), emp: EMP });
  assert.ok(r.filas.find(f => f.legajo === 999 && f.impacto === 500)); assert.ok(r.avisos.some(a => /999/.test(a)));
  const f = r.filas.find(x => x.legajo === 901); f.marcas[2] = true; assert.equal(B.impactoDe(f.marcas, r.beneficios), -500);
  const g = B.paraGuardar(r, '2026-10'); assert.deepEqual(g.valores, [{ beneficio_id: 1, periodo: '2026-10', valor: 1000 }, { beneficio_id: 2, periodo: '2026-10', valor: 500 }]);
  assert.equal(g.usos.length, 4);   // 901 hogar, 901 cochera (recién tildada), 902 cochera, 999 cochera
});
