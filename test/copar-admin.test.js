const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-copar-admin.js');
const esc = (categoria, periodo, copar) => ({ grupo: 'administrativo', categoria, periodo, sueldo_recibo: 1, copar });
const ESC = [esc('AAA', '2026-09', 100000), esc('AAA', '2026-11', 120000), esc('BBB', '2026-11', 80000), { grupo: 'operario', categoria: 'OPERARIO', periodo: '2026-11', valor_hora: 5 }];
const EMP = [{ legajo: 901, nombre: 'Prueba, Uno', activo: true, categoria: 'AAA' }, { legajo: 902, nombre: 'Prueba, Dos', activo: true, categoria: 'BBB' }, { legajo: 903, nombre: 'Prueba, Tres', activo: true, categoria: 'OPERARIO' },
  { legajo: 904, nombre: 'Prueba, Cuatro', activo: false, categoria: 'AAA' }, { legajo: 905, nombre: 'Prueba, Cinco', activo: true, categoria: 'ZZZ' }];

test('vigente: el valor del mes o el último anterior; solo administrativos', () => {
  assert.equal(C.vigente(ESC, 'AAA', '2026-11').copar, 120000); assert.equal(C.vigente(ESC, 'AAA', '2026-10').copar, 100000); assert.equal(C.vigente(ESC, 'AAA', '2026-08'), null);
  assert.equal(C.vigente(ESC, 'OPERARIO', '2026-11'), null); assert.equal(C.vigente(ESC, '', '2026-11'), null);
});

test('pagadoDeLiquidacion: solo el concepto 55000, sumado por legajo; pagadoDeHistorico: solo el grupo adm', () => {
  const m = C.pagadoDeLiquidacion([{ legajo: 901, nro_concepto: 55000, importe: '60000.50' }, { legajo: 901, nro_concepto: 55000, importe: 59999.5 }, { legajo: 901, nro_concepto: 55010, importe: 5 }, { legajo: 902, nro_concepto: 55000, importe: 1 }]);
  assert.equal(m.get(901), 120000); assert.equal(m.get(902), 1); assert.equal(m.size, 2);
  const h = C.pagadoDeHistorico([{ legajo: 901, grupo: 'adm', importe: 7 }, { legajo: 901, grupo: 'ope', importe: 9 }]); assert.equal(h.get(901), 7); assert.equal(h.size, 1);
});

test('calcular con liquidación de OC: coincide, difiere, sin pago, sin escala y pagado fuera del padrón', () => {
  const r = C.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC, pagadoOC: new Map([[901, 120000], [902, 70000], [905, 5000], [999, 3000], [903, 0]]), pagadoHist: null });
  assert.equal(r.fuente, 'tango');
  const por = Object.fromEntries(r.filas.map(f => [f.legajo, f]));
  assert.equal(por[901].estado, 'ok'); assert.equal(por[902].estado, 'dif'); assert.equal(por[902].dif, 10000);
  assert.equal(por[905].estado, 'sinescala'); assert.equal(por[999].estado, 'sinescala'); assert.equal(por[999].nombre, '');
  assert.equal(por[903], undefined);          // operario sin pago de copar admin: no es de esta pantalla
  assert.equal(por[904], undefined);          // egresado sin pago ese mes
  assert.deepEqual(r.totales, { copar: 200000, pagado: 198000, dif: 2000 });
});

test('calcular: quien tiene escala y no se le pagó figura «sin pago»; con tolerancia de 1 peso; escala de un mes anterior avisa', () => {
  const r = C.calcular({ periodo: '2026-10', emp: EMP.slice(0, 2), escCat: ESC, pagadoOC: new Map([[901, 100000.4]]), pagadoHist: null });
  const por = Object.fromEntries(r.filas.map(f => [f.legajo, f]));
  assert.equal(por[901].estado, 'ok'); assert.equal(por[901].escalaDesde, '2026-09'); assert.equal(por[902], undefined);   // BBB no tiene escala hasta noviembre
  assert.ok(r.avisos.some(a => /escala de un mes anterior/.test(a)));
  const r2 = C.calcular({ periodo: '2026-11', emp: EMP.slice(0, 2), escCat: ESC, pagadoOC: new Map([[901, 120000]]), pagadoHist: null });
  assert.equal(r2.filas.find(f => f.legajo === 902).estado, 'sinpago');
});

test('calcular: sin liquidación OC usa el efectivo histórico; sin ninguna fuente solo muestra lo calculado', () => {
  const h = C.calcular({ periodo: '2026-11', emp: EMP.slice(0, 1), escCat: ESC, pagadoOC: null, pagadoHist: new Map([[901, 120000]]) });
  assert.equal(h.fuente, 'historico'); assert.equal(h.filas[0].estado, 'ok');
  const n = C.calcular({ periodo: '2026-11', emp: EMP.slice(0, 2), escCat: ESC, pagadoOC: null, pagadoHist: null });
  assert.equal(n.fuente, null); assert.deepEqual(n.filas.map(f => [f.legajo, f.copar, f.pagado, f.dif, f.estado]), [[901, 120000, null, null, 'sinfuente'], [902, 80000, null, null, 'sinfuente']]);
  assert.ok(n.avisos.some(a => /No hay pago/.test(a))); assert.equal(n.totales.copar, 200000);
});

test('calcular: con fecha de egreso se incluye hasta ese mes y después no aparece (salvo que se le haya pagado)', () => {
  const emp = [{ legajo: 911, nombre: 'Prueba, A', activo: true, categoria: 'AAA', fechaEgreso: '2026-10-30' }, { legajo: 912, nombre: 'Prueba, B', activo: true, categoria: 'AAA', fechaEgreso: '2026-11-27' },
    { legajo: 913, nombre: 'Prueba, C', activo: true, categoria: 'AAA', fechaEgreso: '2026-09-15' }];
  const r = C.calcular({ periodo: '2026-11', emp, escCat: ESC, pagadoOC: new Map([[913, 50000]]), pagadoHist: null });
  assert.deepStrictEqual(r.filas.map(f => f.legajo), [912, 913]);
});
test('socios: sin pago en Tango se dan por pagados por asiento (copar de la escala), sin diferencia', () => {
  const C = require('../js/rrhh-copar-admin.js');
  const r = C.calcular({ periodo: '2026-11', emp: [{ legajo: 9101, nombre: 'Prueba, Socio', activo: true, categoria: 'SOCIOS' }, { legajo: 9102, nombre: 'Prueba, Adm', activo: true, categoria: 'ADM X' }],
    escCat: [{ grupo: 'administrativo', categoria: 'SOCIOS', periodo: '2026-11', copar: 2500000 }, { grupo: 'administrativo', categoria: 'ADM X', periodo: '2026-11', copar: 800000 }], pagadoOC: new Map(), pagadoHist: null });
  assert.equal(r.filas.find(f => f.legajo === 9101).estado, 'asiento'); assert.equal(r.filas.find(f => f.legajo === 9101).dif, 0);
  assert.equal(r.filas.find(f => f.legajo === 9102).estado, 'sinpago');   // un administrativo común sigue figurando sin pago
  assert.equal(r.totales.dif, 800000);
});

test('calcular: sin fecha de alta posterior al mes y egreso posterior gana sobre activo=false', () => {
  const C2 = require('../js/rrhh-copar-admin.js');
  const esc = [{ grupo: 'administrativo', categoria: 'AAA', periodo: '2025-01', sueldo_recibo: 0, copar: 1000 }];
  const emp = [{ legajo: 1, activo: true, categoria: 'AAA', fechaAlta: '2025-06-01' }, { legajo: 2, activo: true, categoria: 'AAA', fechaAlta: '2025-04-30' },
    { legajo: 3, activo: false, categoria: 'AAA', fechaEgreso: '2025-06-06' }, { legajo: 4, activo: false, categoria: 'AAA', fechaEgreso: '2025-03-01' }];
  const r = C2.calcular({ periodo: '2025-04', emp, escCat: esc, pagadoOC: null, pagadoHist: null });
  assert.deepEqual(r.filas.map(f => f.legajo), [2, 3]);
});

test('calcular: en meses sin Tango, lo pagado menor que la escala es «Proporcional» y no hay diferencia', () => {
  const C3 = require('../js/rrhh-copar-admin.js');
  const e = [{ grupo: 'administrativo', categoria: 'AAA', periodo: '2025-01', sueldo_recibo: 0, copar: 1000 }];
  const emp = [{ legajo: 1, activo: true, categoria: 'AAA' }, { legajo: 2, activo: true, categoria: 'AAA' }];
  const r = C3.calcular({ periodo: '2025-05', emp, escCat: e, pagadoOC: null, pagadoHist: new Map([[1, 400], [2, 1000]]) });
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert.equal(f[1].estado, 'prorrata'); assert.equal(f[1].dif, 0); assert.equal(f[1].copar, 400); assert.equal(f[1].coparEscala, 1000);
  assert.equal(f[2].estado, 'ok');
  const t = C3.calcular({ periodo: '2025-05', emp, escCat: e, pagadoOC: new Map([[1, 400], [2, 1000]]), pagadoHist: null });
  assert.equal(t.filas[0].estado, 'dif');   // con Tango sigue siendo una diferencia real
});
