const test = require('node:test'), assert = require('node:assert');
const B = require('../js/rrhh-beneficios.js');
const BEN = [{ id: 1, nombre: 'Combo Hogar', signo: -1, modo: 'uniforme', activo: true, orden: 1 }, { id: 2, nombre: 'Cochera', signo: 1, modo: 'individual', activo: true, orden: 2 }, { id: 3, nombre: 'Viejo', signo: 1, modo: 'uniforme', activo: false, orden: 3 }];
const EMP = [{ legajo: 901, nombre: 'Prueba, Uno', activo: true }, { legajo: 902, nombre: 'Prueba, Dos', activo: true }, { legajo: 903, nombre: 'Prueba, Tres', activo: false }, { legajo: 904, nombre: 'Prueba, Cuatro', activo: false }];
const VAL = [{ beneficio_id: 1, periodo: '2026-10', valor: '1000' }, { beneficio_id: 2, periodo: '2026-10', valor: 0 }, { beneficio_id: 1, periodo: '2026-11', valor: 1200 }];
const USO = [{ beneficio_id: 1, periodo: '2026-10', legajo: 901, bonificado: false }, { beneficio_id: 1, periodo: '2026-10', legajo: 902, bonificado: true },
  { beneficio_id: 2, periodo: '2026-10', legajo: 901, importe: '30000' }, { beneficio_id: 2, periodo: '2026-10', legajo: 902, importe: 45000.5 },
  { beneficio_id: 1, periodo: '2026-11', legajo: 902, bonificado: false }, { beneficio_id: 1, periodo: '2026-11', legajo: 903, bonificado: false }];

test('mesBase e importeSugerido: último mes guardado / último importe de esa persona', () => {
  assert.equal(B.mesBase(VAL, 1, '2026-12'), '2026-11'); assert.equal(B.mesBase(VAL, 1, '2026-09'), null); assert.equal(B.mesBase(VAL, 2, '2026-12'), '2026-10');
  assert.equal(B.importeSugerido(USO, 2, 901, '2026-12'), 30000); assert.equal(B.importeSugerido(USO, 2, 902, '2026-10'), 45000.5);
  assert.equal(B.importeSugerido(USO, 2, 902, '2026-09'), 0); assert.equal(B.importeSugerido(USO, 2, 999, '2026-12'), 0);
});

test('armar de un mes guardado: uniforme con bonificados, individual con importe por persona, egresados', () => {
  const r = B.armar({ periodo: '2026-10', beneficios: BEN, valores: VAL, usos: USO, emp: EMP });
  assert.deepEqual(r.beneficios.map(b => [b.nombre, b.modo, b.valor, b.guardado]), [['Combo Hogar', 'uniforme', 1000, true], ['Cochera', 'individual', 0, true]]);   // inactivo fuera
  const por = Object.fromEntries(r.filas.map(f => [f.legajo, f]));
  assert.equal(por[901].impacto, -1000 + 30000); assert.equal(por[902].impacto, 0 + 45000.5);   // 902 bonificada en Combo Hogar: no paga, pero lo usa
  assert.equal(por[902].marcas[1], true); assert.equal(por[902].bonif[1], true);
  assert.equal(por[903], undefined); assert.equal(por[904], undefined);
  assert.deepEqual(r.totales, { porBeneficio: { 1: -1000, 2: 75000.5 }, impacto: 74000.5 }); assert.deepEqual(r.avisos, []);
});

test('armar de un mes sin guardar usa la propuesta del último guardado; sin ninguno queda en 0; aviso de individual sin importe', () => {
  const r = B.armar({ periodo: '2026-12', beneficios: BEN, valores: VAL, usos: USO, emp: EMP });
  const por = Object.fromEntries(r.filas.map(f => [f.legajo, f]));
  assert.equal(por[902].marcas[1], true); assert.equal(por[902].impacto, -1200 + 45000.5);   // Combo Hogar propuesto de noviembre, cochera de octubre
  assert.ok(r.avisos.some(a => /Sin guardar para 2026-12/.test(a)));
  const v = B.armar({ periodo: '2026-01', beneficios: BEN, valores: VAL, usos: USO, emp: EMP }); assert.equal(v.totales.impacto, 0);
  const s = B.armar({ periodo: '2026-10', beneficios: BEN, valores: VAL, usos: USO.concat([{ beneficio_id: 2, periodo: '2026-10', legajo: 999, importe: 0 }]), emp: EMP });
  assert.ok(s.avisos.some(a => /1 persona\(s\) con Cochera sin importe/.test(a))); assert.ok(s.avisos.some(a => /999/.test(a)));
});

test('impactoDe, aporte y paraGuardar tras editar', () => {
  const r = B.armar({ periodo: '2026-10', beneficios: BEN, valores: VAL, usos: USO, emp: EMP });
  const f = r.filas.find(x => x.legajo === 901);
  f.bonif[1] = true; f.importes[2] = 28000; assert.equal(B.impactoDe(f, r.beneficios), 28000);
  f.marcas[2] = false; assert.equal(B.impactoDe(f, r.beneficios), 0);
  const g = B.paraGuardar(r, '2026-10');
  assert.deepEqual(g.valores, [{ beneficio_id: 1, periodo: '2026-10', valor: 1000 }, { beneficio_id: 2, periodo: '2026-10', valor: 0 }]);
  assert.deepEqual(g.usos.filter(u => u.beneficio_id === 1).map(u => [u.legajo, u.bonificado, u.importe]), [[901, true, null], [902, true, null]]);
  assert.deepEqual(g.usos.filter(u => u.beneficio_id === 2).map(u => [u.legajo, u.importe, u.bonificado]), [[902, 45000.5, false]]);
});

test('SAC (modo sac): 50% del copar del mes de quien está tildado; sin importe cargado; no se guarda importe', () => {
  const B2 = require('../js/rrhh-beneficios.js');
  const ben = [{ id: 9, nombre: 'SAC', signo: 1, modo: 'sac', activo: true, orden: 1 }];
  const r = B2.armar({ periodo: '2026-12', beneficios: ben, valores: [{ beneficio_id: 9, periodo: '2026-12', valor: 0 }],
    usos: [{ beneficio_id: 9, periodo: '2026-12', legajo: 1, importe: null, bonificado: false }, { beneficio_id: 9, periodo: '2026-12', legajo: 3, importe: null, bonificado: false }],
    emp: [{ legajo: 1, nombre: 'Uno', activo: true }, { legajo: 2, nombre: 'Dos', activo: true }, { legajo: 3, nombre: 'Tres', activo: true }], copar: new Map([[1, 500001], [2, 400000]]) });
  assert.equal(r.beneficios[0].modo, 'sac');
  assert.deepEqual(r.filas.map(f => [f.legajo, f.impacto]), [[1, 250000.5], [2, 0], [3, 0]]);   // 2 no está tildado; 3 sin copar → 0
  assert.equal(r.totales.porBeneficio[9], 250000.5);
  assert.deepEqual(r.avisos, []);
  const g = B2.paraGuardar(r, '2026-12');
  assert.deepEqual(g.valores, [{ beneficio_id: 9, periodo: '2026-12', valor: 0 }]);
  assert.deepEqual(g.usos.map(u => [u.legajo, u.importe, u.bonificado]), [[1, null, false], [3, null, false]]);
  assert.equal(B2.SAC_PCT, 0.5);
});

// Beneficios por grupo (datos sintéticos)
test('porGrupo: cada grupo ve y guarda lo suyo; a operarios no les aparece el adelanto de copar', () => {
  const B = require('../js/rrhh-beneficios.js');
  const gr = new Map([[1, 'Mensualizado'], [2, 'Operario'], [3, 'Operario']]);
  const beneficios = [{ id: 1, nombre: 'Combo Hogar' }, { id: 2, nombre: 'Adelanto de Coparticipación' }];
  const valores = [{ beneficio_id: 1, periodo: '2026-11', valor: 50000, grupo: 'mens' }, { beneficio_id: 1, periodo: '2026-11', valor: 50000, grupo: 'ope' }, { beneficio_id: 1, periodo: '2026-10', valor: 1 }];
  const usos = [{ beneficio_id: 1, periodo: '2026-11', legajo: 1 }, { beneficio_id: 1, periodo: '2026-11', legajo: 2 }];
  const m = B.porGrupo({ grupo: 'mens', valores, usos, beneficios, gr }), o = B.porGrupo({ grupo: 'ope', valores, usos, beneficios, gr });
  assert.equal(m.valores.length, 2); assert.equal(o.valores.length, 1);                 // sin grupo = mensualizados
  assert.deepEqual(m.usos.map(u => u.legajo), [1]); assert.deepEqual(o.usos.map(u => u.legajo), [2]);
  assert.equal(m.beneficios.length, 2); assert.deepEqual(o.beneficios.map(b => b.id), [1]);
  assert.deepEqual(o.legajos.sort(), [2, 3]);
});
