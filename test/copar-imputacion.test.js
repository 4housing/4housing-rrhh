const test = require('node:test'), assert = require('node:assert/strict');
const I = require('../js/rrhh-copar-imputacion.js');
const base = [
  { mes: '2026-11', proyecto: 'IF1000 ALFA', concepto: 'Contrato', usd: 600 },
  { mes: '2026-11', proyecto: 'IF2000 BETA', concepto: 'Contrato', usd: 300 },
  { mes: '2026-11', proyecto: 'IF2000 BETA', concepto: 'Adicional', usd: 100 },
  { mes: '2026-12', proyecto: 'IF1000 ALFA', concepto: 'Contrato', usd: 999 },
];
test('lineasMes: solo el mes pedido, ordenadas, con el ajuste como renglón propio', () => {
  const l = I.lineasMes(base, '2026-11', 0);
  assert.equal(l.length, 3); assert.equal(l[0].proyecto, 'IF1000 ALFA');
  const a = I.lineasMes(base, '2026-11', -50); assert.equal(a.length, 4); assert.equal(a[3].ajuste, true); assert.equal(a[3].usd, -50);
});
test('imputar: reparto proporcional a los USD, suma exacta y sin clasificar', () => {
  const l = I.lineasMes(base, '2026-11', 0), d = new Map([[l[0].key, { codigo: 'P1', nombre: 'Proyecto uno' }], [l[1].key, { codigo: 'P2', nombre: 'Proyecto dos' }], [l[2].key, { codigo: 'P2', nombre: 'Proyecto dos' }]]);
  const r = I.imputar({ lineas: l, destinos: d, copar: 1000.01 });
  assert.equal(r.total.usd, 1000); assert.equal(r.total.copar, 1000.01);
  const p1 = r.filas.find(x => x.clave === 'P1'), p2 = r.filas.find(x => x.clave === 'P2');
  assert.equal(p1.pct, 0.6); assert.equal(p2.usd, 400); assert.equal(Math.round((p1.copar + p2.copar) * 100) / 100, 1000.01);
  assert.equal(r.sin.n, 0);
  const r2 = I.imputar({ lineas: l, destinos: new Map([[l[0].key, { codigo: 'P1', nombre: 'Uno' }]]), copar: 1000 });
  assert.equal(r2.sin.n, 2); assert.equal(r2.sin.copar, 400); assert.equal(r2.filas[r2.filas.length - 1].nombre, 'Sin clasificar');
});
test('imputar: con un ajuste negativo y base no positiva no reparte', () => {
  const r = I.imputar({ lineas: [{ proyecto: 'X', concepto: 'Y', usd: -10, key: 'k' }], destinos: new Map(), copar: 500 });
  assert.equal(r.total.copar, 0);
});
test('sugerir: mes anterior, mismo proyecto o código dentro del nombre', () => {
  const l = I.lineasMes(base, '2026-11', 0), lista = [{ codigo: 'GG', nombre: 'Gasto general' }, { codigo: 'IF1000', nombre: 'Alfa' }, { codigo: 'IF2000', nombre: 'Beta' }, { codigo: 'ZZ', nombre: 'Otro' }];
  const previo = new Map([[I.key('IF2000 BETA', 'Contrato'), { codigo: 'ZZ', nombre: 'Otro' }]]);
  const s = I.sugerir(l, { lista, previo });
  assert.equal(s.get(l[2].key).codigo, 'ZZ');              // IF2000 BETA · Adicional: mismo proyecto del mes anterior
  assert.equal(s.get(l[1].key).codigo, 'ZZ');              // IF2000 BETA · Contrato: exacto del mes anterior
  assert.equal(s.get(l[0].key).codigo, 'IF1000');          // sin mes anterior: el código está en el nombre
  assert.equal(I.sugerir(l, { lista: [{ codigo: 'GG', nombre: 'Gasto general' }] }).size, 0);
});
test('coparDelMes: coeficiente × base en pesos, sin los «no aplica» ni los de Neuquén ni los inactivos', () => {
  const o = { mes: '2026-11', base, estado: 'liquida', tc: 1000, ajusteUsd: 0, coefs: { Oficiales: 0.01 }, descCat: new Map([['OF', 'Oficiales']]),
    emp: [{ legajo: 1, categoria_efectivo: 'OF' }, { legajo: 2, categoria_efectivo: 'OF' }, { legajo: 3, categoria_efectivo: 'OF', activo: false }, { legajo: 4, categoria_efectivo: 'OF', grupo: 'nqn' }, { legajo: 5, categoria_efectivo: 'X' }],
    noAplica: new Set([2]), esNqn: e => e.grupo === 'nqn' };
  const r = I.coparDelMes(o);
  assert.equal(r.baseUsd, 1000); assert.equal(r.total, 10000);           // 1 persona × 0,01 × 1000 USD × 1000 $/USD
  assert.equal(I.coparDelMes({ ...o, estado: 'impago' }).total, 0);
  assert.equal(I.coparDelMes({ ...o, tc: null }).total, 0);
});
test('auto: el proyecto de facturación es el proyecto (por nombre, o por código dentro del nombre); lo manual manda; el ajuste no tiene destino', () => {
  const lista = [{ codigo: 'GG', nombre: 'Gasto general' }, { codigo: 'IF1000', nombre: 'IF1000 ALFA' }, { codigo: 'IF2000', nombre: 'Beta srl' }];
  const l = I.lineasMes(base, '2026-11', -20), a = I.auto(l, lista);
  assert.equal(a.get(l[0].key).codigo, 'IF1000');           // mismo nombre (sin importar mayúsculas)
  assert.equal(a.get(l[1].key).codigo, 'IF2000');           // «IF2000 BETA»: el código está en el nombre
  assert.equal(a.has(l[3].key), false);                     // el ajuste se asigna a mano
  const man = new Map([[l[0].key, { codigo: 'GG', nombre: 'Gasto general' }]]);
  assert.equal(I.destinos(l, lista, man).get(l[0].key).codigo, 'GG');
  const r = I.imputar({ lineas: l, destinos: I.destinos(l, lista, new Map()), copar: 980 });
  assert.equal(r.sin.n, 1); assert.equal(r.filas.find(x => x.clave === 'IF1000').copar, 600);   // 600 / 980 de USD × 980
});
