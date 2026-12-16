const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../js/rrhh-efectivo-mens.js');
// Datos SINTÉTICOS (no son de nadie): base = bruto (sueldo 1.245.000 ÷ 0,83 = 1.500.000) + copar 500.000 = 2.000.000
const ESC = [{ grupo: 'administrativo', categoria: 'CAT A', periodo: '2026-10', sueldo_recibo: 1400000, copar: 400000 }, { grupo: 'administrativo', categoria: 'CAT A', periodo: '2026-11', sueldo_recibo: 1245000, copar: 500000 }];
const EMP = [{ legajo: 1, nombre: 'Prueba, Uno', activo: true, categoria: 'CAT A' }, { legajo: 2, nombre: 'Prueba, Dos', activo: true, categoria: '' }, { legajo: 3, nombre: 'Egresado, Tres', activo: false, categoria: 'CAT A' }];

test('valor de extras: hora 0,0075, sábado 0,06, feriado 0,08 sobre la base', () => {
  assert.equal(E.importeExtra('extra50oc', 2000000, 1.5), 22500);
  assert.equal(E.importeExtra('sabado', 2000000, 2), 240000);
  assert.equal(E.importeExtra('feriado', 2000000, 1), 160000);
  assert.equal(E.importeExtra('extra50', 2000000, 5), 0);          // la extra por recibo no se paga acá
  assert.equal(E.importeExtra('sabado', 0, 1), 0);                  // sin base no se inventa
});
test('redondeo hacia arriba al millar', () => {
  assert.equal(E.redondear(1144236.07), 1145000);
  assert.equal(E.redondear(1637000), 1637000);
  assert.equal(E.redondear(1636000.01), 1637000);
  assert.equal(E.redondear(0), 0);
});
test('liquidación: copar + extras + beneficios, redondeada; ignora anuladas, recibo y otros meses', () => {
  const r = E.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC,
    extras: [{ legajo: 1, fecha: '2026-11-07', tipo: 'sabado', cantidad: 1, estado: 'autorizada' }, { legajo: 1, fecha: '2026-11-09', tipo: 'feriado', cantidad: 1, estado: 'pasada' }, { legajo: 1, fecha: '2026-11-10', tipo: 'extra50oc', cantidad: 1.5, estado: 'autorizada' },
      { legajo: 1, fecha: '2026-11-11', tipo: 'sabado', cantidad: 1, estado: 'anulada' }, { legajo: 1, fecha: '2026-11-12', tipo: 'extra50', cantidad: 3, estado: 'autorizada' }, { legajo: 1, fecha: '2026-10-31', tipo: 'sabado', cantidad: 1, estado: 'autorizada' }],
    benef: new Map([[1, -50000 + 90000]]), tango: null });
  const f = r.filas.find(x => x.legajo === 1);
  assert.equal(f.base, 2000000); assert.equal(f.copar, 500000);
  assert.equal(f.extras, 120000 + 160000 + 22500);
  assert.equal(f.benef, 40000);
  assert.equal(f.subtotal, 500000 + 302500 + 40000);   // 842.500
  assert.equal(f.total, 843000); assert.equal(f.redondeo, 500);
  assert.equal(f.estado, 'sintango');
  assert.equal(E.detalleCant(f.cant), '1,5 hs extra · 1 sáb · 1 fer');
});
test('escala del mes o la última anterior; sin escala no hay extras y se avisa; egresado sin movimientos no figura', () => {
  const r = E.calcular({ periodo: '2026-12', emp: EMP, escCat: ESC, extras: [{ legajo: 2, fecha: '2026-12-05', tipo: 'sabado', cantidad: 1, estado: 'autorizada' }], tango: null });
  const f1 = r.filas.find(x => x.legajo === 1), f2 = r.filas.find(x => x.legajo === 2);
  assert.equal(f1.escalaDesde, '2026-11'); assert.equal(f1.copar, 500000);
  assert.equal(f2.estado, 'sinescala'); assert.equal(f2.extras, 0);
  assert.ok(r.avisos.some(a => /mes anterior/.test(a))); assert.ok(r.avisos.some(a => /sin escala/.test(a)));
});
test('comparación con Tango: coincide o difiere; adelantos preparados', () => {
  const r = E.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC, extras: [], tango: new Map([[1, 500000]]) });
  assert.equal(r.filas[0].estado, 'ok');
  const r2 = E.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC, extras: [], adelantos: new Map([[1, -100000]]), tango: new Map([[1, 500000]]) });
  assert.equal(r2.filas[0].total, 400000); assert.equal(r2.filas[0].dif, -100000); assert.equal(r2.filas[0].estado, 'dif');
});
test('detalle de beneficios por persona (solo para mostrarlo)', () => {
  const r = E.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC, extras: [], benef: new Map([[1, -10000]]), benefDet: new Map([[1, { 7: -50000, 8: 40000 }]]), tango: null });
  assert.deepEqual(r.filas[0].ben, { 7: -50000, 8: 40000 }); assert.equal(r.filas[0].benef, -10000);
});
test('vacaciones trabajadas: bruto de recibo ÷ 25 por día (sin el copar)', () => {
  assert.equal(E.importeExtra('vacaciones', 2000000, 2, 1500000), 120000);
  assert.equal(E.importeExtra('vacaciones', 2000000, 2, 0), 0);          // sin sueldo de recibo no se inventa
  const r = E.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC, extras: [{ legajo: 1, fecha: '2026-11-10', tipo: 'vacaciones', cantidad: 2, estado: 'autorizada' }], tango: null });
  const f = r.filas.find(x => x.legajo === 1);
  assert.equal(f.cant.vacaciones, 2); assert.equal(f.extras, 120000); assert.equal(f.bruto, 1500000);
});

test('coparMes: copar de la escala vigente por categoría; sin escala no figura', () => {
  const E2 = require('../js/rrhh-efectivo-mens.js');
  const esc = [{ grupo: 'administrativo', categoria: 'X', periodo: '2026-11', sueldo_recibo: 100, copar: 500 }, { grupo: 'administrativo', categoria: 'X', periodo: '2026-12', sueldo_recibo: 100, copar: 600 }];
  const m = E2.coparMes([{ legajo: 1, categoria: 'X' }, { legajo: 2, categoria: 'Y' }], esc, '2026-12');
  assert.equal(m.get(1), 600); assert.equal(m.has(2), false);
  assert.equal(E2.coparMes([{ legajo: 1, categoria: 'X' }], esc, '2026-11').get(1), 500);
});

test('extras pendientes de autorización no suman; las autorizadas y pasadas sí', () => {
  const E2 = require('../js/rrhh-efectivo-mens.js');
  const esc = [{ grupo: 'administrativo', categoria: 'X', periodo: '2026-11', sueldo_recibo: 830000, copar: 500000 }];
  const mk = estado => E2.calcular({ periodo: '2026-11', emp: [{ legajo: 1, nombre: 'Uno', categoria: 'X' }], escCat: esc, extras: [{ legajo: 1, fecha: '2026-11-07', tipo: 'sabado', cantidad: 1, estado }] }).filas[0].extras;
  assert.equal(mk('pendiente'), 0); assert.equal(mk('anulada'), 0);
  assert.ok(mk('autorizada') > 0); assert.equal(mk('pasada'), mk('autorizada'));
});

test('otros de Tango: comisiones y vacaciones se toman de lo liquidado; vacaciones no se duplican si hay novedades', () => {
  const otros = E.otrosDeTango([{ legajo: 1, nro_concepto: 55050, importe: 700000.5 }, { legajo: 1, nro_concepto: 55051, importe: 500000 }, { legajo: 1, nro_concepto: 55000, importe: 999 }, { legajo: 2, nro_concepto: 55200, importe: 300000 }]);
  assert.deepStrictEqual(otros.get(1), { 55050: 700000.5, 55051: 500000 });
  const r = E.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC, extras: [], otros, tango: null });
  const f = r.filas.find(x => x.legajo === 1);
  assert.equal(f.otros, 1200000.5); assert.equal(f.subtotal, f.copar + 1200000.5); assert.equal(f.total, E.redondear(f.subtotal));
  const g = r.filas.find(x => x.legajo === 2); assert.equal(g.otros, 300000);
  const r2_ = E.calcular({ periodo: '2026-11', emp: EMP, escCat: ESC, extras: [{ legajo: 2, fecha: '2026-11-05', tipo: 'vacaciones', cantidad: 1, estado: 'autorizada' }], otros, tango: null });
  assert.equal(r2_.filas.find(x => x.legajo === 2).otros, 0);
});
test('socios: cobran el copar de la escala; lo que Tango no liquidó se paga por asiento y la diferencia queda explicada', () => {
  const esc = [{ grupo: 'administrativo', categoria: 'SOCIOS', periodo: '2026-11', sueldo_recibo: 3000000, copar: 2000000 }];
  const emp = [{ legajo: 9001, nombre: 'Prueba, Socio', activo: true, categoria: 'SOCIOS' }];
  const r = E.calcular({ periodo: '2026-11', emp, escCat: esc, extras: [], otros: new Map(), tango: new Map([[9001, 800000]]) });
  const f = r.filas[0];
  assert.equal(f.copar, 2000000); assert.equal(f.total, 2000000); assert.equal(f.dif, 1200000); assert.equal(f.estado, 'asiento');
  assert.equal(r.totales.asiento, 1200000);                 // se descuenta de la comparación con Tango
  const r2 = E.calcular({ periodo: '2026-11', emp, escCat: esc, extras: [], otros: new Map(), tango: new Map([[9001, 2000000]]) });
  assert.equal(r2.filas[0].estado, 'ok'); assert.equal(r2.totales.asiento, 0);
  const r3 = E.calcular({ periodo: '2026-11', emp: [{ legajo: 9002, nombre: 'Prueba, Otro', activo: true, categoria: 'CAT Z' }], escCat: [{ grupo: 'administrativo', categoria: 'CAT Z', periodo: '2026-11', copar: 500000 }], extras: [], otros: new Map(), tango: new Map([[9002, 300000]]) });
  assert.equal(r3.filas[0].estado, 'dif');                  // un administrativo común con diferencia sigue difiriendo
});

test('categoriaEn: la categoría vigente al mes; antes de la primera, la primera; sin lista, la actual', () => {
  const E = require('../js/rrhh-efectivo-mens.js');
  const l = [{ desde: '2025-10', categoria: 'COO II' }, { desde: '2025-05', categoria: 'COO I' }];
  assert.equal(E.categoriaEn('COO II', l, '2025-04'), 'COO I');
  assert.equal(E.categoriaEn('COO II', l, '2025-09'), 'COO I');
  assert.equal(E.categoriaEn('COO II', l, '2025-10'), 'COO II');
  assert.equal(E.categoriaEn('X', [], '2025-10'), 'X');
  assert.equal(E.categoriaEn('X', undefined, '2025-10'), 'X');
});
test('empDelMes: categoría del mes y vigencia por fechas gana sobre activo=false', () => {
  const E = require('../js/rrhh-efectivo-mens.js');
  const emp = [{ legajo: 1, activo: false, categoria: 'B' }, { legajo: 2, activo: false, categoria: 'B' }, { legajo: 3, activo: true, categoria: 'B' }];
  const vig = new Map([[1, { alta: '2024-01-02', egreso: '2025-06-06' }], [2, { alta: '2024-01-02', egreso: '2025-03-01' }]]);
  const r = E.empDelMes(emp, new Map([[3, [{ desde: '2025-01', categoria: 'A' }]]]), vig, '2025-04');
  assert.equal(r[0].activo, true);   // egreso posterior al mes: entra
  assert.equal(r[1].activo, false);  // egreso anterior: sigue sin entrar
  assert.equal(r[2].categoria, 'A');
  assert.equal(emp[0].activo, false); // no muta el original
});

test('otrosDeHistorico: dirección y quien cobró sin escala salen del histórico; con escala no se duplica', () => {
  const esc = [{ grupo: 'administrativo', categoria: 'AAA', periodo: '2025-01', sueldo_recibo: 0, copar: 1000 }];
  const catDe = new Map([[1, 'AAA'], [2, 'COMISION'], [3, 'SOCIOS']]);
  const h = [{ legajo: 1, grupo: 'adm', importe: 1000 }, { legajo: 2, grupo: 'adm', importe: 500 }, { legajo: 3, grupo: 'dir', importe: 2000 }, { legajo: 1, grupo: 'dir', importe: 700 }, { legajo: 9, grupo: 'ope', importe: 50 }];
  const r = E.otrosDeHistorico(h, catDe, esc, '2025-04');
  assert.deepEqual([...r.keys()].sort(), [2, 3]);
  assert.equal(r.get(2)[90002], 500);
  assert.equal(r.get(3)[90001], 2000);
});

test('otrosDeHistorico: el pago de la hoja Gcia a quien se fue ese mes es liquidación final', () => {
  const r = E.otrosDeHistorico([{ legajo: 5, grupo: 'dir', importe: 700 }, { legajo: 6, grupo: 'dir', importe: 300 }], new Map(), [], '2025-04', new Set([5]));
  assert.equal(r.get(5)[90003], 700);
  assert.equal(r.get(6)[90001], 300);
});

test('calcular: si se pagó menos copar que la escala (proporcional por días) se toma lo pagado; si se pagó más (aguinaldo) no', () => {
  const esc = [{ grupo: 'administrativo', categoria: 'AAA', periodo: '2025-01', sueldo_recibo: 830000, copar: 1000000 }];
  const emp = [{ legajo: 1, nombre: 'A', activo: true, categoria: 'AAA' }, { legajo: 2, nombre: 'B', activo: true, categoria: 'AAA' }, { legajo: 3, nombre: 'C', activo: true, categoria: 'AAA' }];
  const r = E.calcular({ periodo: '2025-05', emp, escCat: esc, extras: [], coparPagado: new Map([[1, 325000], [2, 1000000], [3, 1500000]]) });
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert.equal(f[1].copar, 325000); assert.equal(f[1].coparEscala, 1000000); assert.equal(f[1].total, 325000);
  assert.equal(f[2].copar, 1000000);
  assert.equal(f[3].copar, 1000000);   // el exceso (aguinaldo) lo agrega el beneficio SAC, no se toma de acá
  const sin = E.calcular({ periodo: '2025-05', emp, escCat: esc, extras: [] });
  assert.equal(sin.filas[0].copar, 1000000);
});
test('coparPagadoDeHistorico: suma el grupo adm por legajo', () => {
  const m = E.coparPagadoDeHistorico([{ legajo: 1, grupo: 'adm', importe: 100 }, { legajo: 1, grupo: 'adm', importe: 50 }, { legajo: 1, grupo: 'dir', importe: 999 }]);
  assert.equal(m.get(1), 150); assert.equal(m.size, 1);
});
