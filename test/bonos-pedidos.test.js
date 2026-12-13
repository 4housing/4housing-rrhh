// Tests de los pedidos de Bono de Montaje / Postventa. Datos SINTÉTICOS (inventados). node --test test/bonos-pedidos.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/rrhh-bonos-pedidos.js');

test('Operarios: valor base = valor hora × 0,83 × 9; importe = valor base × (hábiles + 1,5 × sábados + 2 × domingos + 2 × feriados)', () => {
  // valor hora inventado 1000 → valor base 7470; 5 hábiles + 1 sábado = 6,5 días ponderados → 48.555 (la base da lo mismo)
  const r = B.importeLinea({ dias_habiles: 5, sabados: 1, domingos: 0, feriados: 0 }, 'OPE', 1000, null);
  assert.equal(r.valorBase, 7470); assert.equal(r.importe, 48555);
  assert.equal(B.importeLinea({ dias_habiles: 0, sabados: 0, domingos: 1, feriados: 1 }, 'OPE', 1000, null).importe, 7470 * 4);
});

test('Administración: valor base = sueldo × 0,2 + bruto × 0,83 × 0,2; importe = valor base / 5 × días ponderados', () => {
  // sueldo 100.000 y bruto 200.000 inventados → valor base 20.000 + 33.200 = 53.200; 3 hábiles → 53.200 / 5 × 3 = 31.920
  const r = B.importeLinea({ dias_habiles: 3 }, 'ADM', 200000, 100000);
  assert.equal(Math.round(r.valorBase * 100) / 100, 53200); assert.equal(r.importe, 31920);
  assert.equal(B.importeLinea({ dias_habiles: 1, sabados: 1 }, 'ADM', 200000, 100000).importe, 53200 / 5 * 2.5);
});

test('medios días, redondeo a centavos y parámetros editables', () => {
  assert.equal(B.importeLinea({ dias_habiles: 0.5 }, 'OPE', 1000.01, null).importe, B.centavos(1000.01 * 0.83 * 9 * 0.5));
  const q = { factor_bruto: 0.5, horas_jornada_ope: 8, coef_feriado: 3 };
  assert.equal(B.importeLinea({ feriados: 1 }, 'OPE', 1000, null, q).importe, 1000 * 0.5 * 8 * 3);
  assert.throws(() => B.importeLinea({ dias_habiles: 1 }, 'XX', 1, 1));
});

test('departamentoDe: reconoce Operarios y Administración; lo demás queda para elegir a mano', () => {
  assert.equal(B.departamentoDe('OPERARIOS'), 'OPE'); assert.equal(B.departamentoDe('ope'), 'OPE');
  assert.equal(B.departamentoDe('ADMINISTRACIÓN'), 'ADM'); assert.equal(B.departamentoDe('Administracion'), 'ADM'); assert.equal(B.departamentoDe('ADM'), 'ADM');
  assert.equal(B.departamentoDe('GERENCIA TECNICA'), null); assert.equal(B.departamentoDe(null), null);
});

test('validar pedido: proyecto, fechas, legajos repetidos, días negativos o con decimales raros, líneas vacías', () => {
  const ok = { tipo: 'montaje', proyecto: 'Proyecto inventado', desde: '2026-11-02', hasta: '2026-11-13' };
  assert.deepEqual(B.validarPedido(ok, [{ legajo: 7, dias_habiles: 5, sabados: 1 }, { legajo: 8, dias_habiles: 2.5 }]).errores, []);
  const e = B.validarPedido({ tipo: 'otro', proyecto: ' ', desde: '2026-13-01', hasta: '' }, []).errores;
  assert.ok(e.some(x => x.includes('Montaje o Posventa')) && e.some(x => x.includes('proyecto')) && e.some(x => x.includes('desde')) && e.some(x => x.includes('hasta')) && e.some(x => x.includes('al menos una persona')));
  assert.ok(B.validarPedido({ ...ok, hasta: '2026-11-01' }, [{ legajo: 7, dias_habiles: 1 }]).errores.some(x => x.includes('anterior')));
  const m = B.validarPedido(ok, [{ legajo: 7, dias_habiles: 1 }, { legajo: 7, dias_habiles: 1 }, { legajo: 8, dias_habiles: -1 }, { legajo: 9, dias_habiles: 0.3 }, { legajo: 10 }, { legajo: '' }]).errores;
  assert.ok(m.some(x => x.includes('repetido')) && m.some(x => x.includes('de 0 en adelante')) && m.some(x => x.includes('medios días')) && m.some(x => x.includes('ningún día')) && m.some(x => x.includes('falta el legajo')));
  const av = B.validarPedido({ ...ok, desde: '2026-11-02', hasta: '2026-11-03' }, [{ legajo: 7, dias_habiles: 5 }]);
  assert.deepEqual(av.errores, []); assert.ok(av.avisos.some(x => x.includes('2 días corridos')));
});

test('validar la autorización: departamento, BRUTO y SUELDO (solo Administración)', () => {
  const ls = [{ legajo: 7 }, { legajo: 8 }, { legajo: 9 }];
  const e = B.validarAutorizacion(ls, { 7: { departamento: 'OPE', bruto: 1000 }, 8: { departamento: 'ADM', bruto: 5 }, 9: {} });
  assert.equal(e.length, 2); assert.ok(e[0].includes('Legajo 8') && e[0].includes('SUELDO')); assert.ok(e[1].includes('Legajo 9') && e[1].includes('departamento'));
  assert.deepEqual(B.validarAutorizacion(ls, { 7: { departamento: 'OPE', bruto: '1000,5' }, 8: { departamento: 'ADM', bruto: 5, sueldo: 1 }, 9: { departamento: 'OPE', bruto: 0 } }), []);
});

test('calcular el pedido: importes por legajo y total exacto en centavos', () => {
  const ls = [{ legajo: 7, dias_habiles: 5, sabados: 1 }, { legajo: 8, dias_habiles: 3 }];
  const r = B.calcularPedido(ls, { 7: { departamento: 'OPE', bruto: 1000 }, 8: { departamento: 'ADM', bruto: 200000, sueldo: 100000 } });
  assert.deepEqual(r.filas.map(f => [f.legajo, f.departamento, f.importe]), [[7, 'OPE', 48555], [8, 'ADM', 31920]]);
  assert.equal(r.total, 80475);
  assert.equal(B.calcularPedido(ls, {}).filas[0].importe, null);          // sin datos de RRHH todavía
});

test('estados: quién puede editar, enviar, autorizar, rechazar y anular', () => {
  const sup = { carga: true, esDuenio: true }, ajeno = { carga: true, esDuenio: false }, rrhh = { autoriza: true };
  assert.ok(B.puedeAccion('borrador', 'enviar', sup) && B.puedeAccion('rechazado', 'editar', sup));
  assert.ok(!B.puedeAccion('enviado', 'editar', sup) && !B.puedeAccion('borrador', 'editar', ajeno));
  assert.ok(B.puedeAccion('borrador', 'eliminar', sup) && !B.puedeAccion('rechazado', 'eliminar', sup));
  assert.ok(B.puedeAccion('enviado', 'autorizar', rrhh) && B.puedeAccion('enviado', 'rechazar', rrhh) && !B.puedeAccion('borrador', 'autorizar', rrhh) && !B.puedeAccion('autorizado', 'autorizar', rrhh));
  assert.ok(B.puedeAccion('autorizado', 'anular', rrhh) && !B.puedeAccion('rechazado', 'anular', rrhh) && !B.puedeAccion('enviado', 'autorizar', sup));
});

test('novedades para Tango: un renglón por tipo de día con cantidad, con el código de montaje o de posventa', () => {
  const ls = [{ legajo: 8, dias_habiles: 3 }, { legajo: 7, dias_habiles: 5, sabados: 1, feriados: 0.5 }];
  const m = B.novedadesTango({ tipo: 'montaje', proyecto: 'Proyecto inventado', hasta: '2026-11-13' }, ls);
  assert.deepEqual(m.map(x => [x['Número de legajo'], x['Código de novedad'], x.Cantidad]), [[7, 'HABMTJ', 5], [7, 'SABMTJ', 1], [7, 'FERMTJ', 0.5], [8, 'HABMTJ', 3]]);
  assert.ok(m.every(x => x.Fecha === '2026-11-13' && x.Valor === 0 && x.Eliminar === 'No' && x.Observaciones === 'Proyecto inventado'));
  const p = B.novedadesTango({ tipo: 'posventa', proyecto: 'X', hasta: '2026-11-13' }, [{ legajo: 7, domingos: 1, dias_habiles: 2 }]);
  assert.deepEqual(p.map(x => x['Código de novedad']), ['HABVTA', 'DOMVTA']);
  assert.deepEqual(B.novedadesTango({ tipo: 'otro', hasta: '2026-11-13' }, ls), []);
});

test('conformidad: número legible, personas, total y si está completa', () => {
  const ped = { tipo: 'posventa', proyecto: 'Proyecto inventado', desde: '2026-11-02', hasta: '2026-11-13', conformidad_nro: 7 };
  const ls = [{ legajo: 8, dias_habiles: 3 }, { legajo: 7, dias_habiles: 5, sabados: 1 }];
  const c = B.conformidad(ped, ls, [{ legajo: 7, departamento: 'OPE', importe: 48555 }, { legajo: 8, departamento: 'ADM', importe: 31920.5 }]);
  assert.equal(c.numero, 'BPV-0007'); assert.equal(c.tipo, 'Posventa'); assert.equal(c.personas, 2); assert.equal(c.total, 80475.5); assert.equal(c.completa, true);
  assert.deepEqual(c.filas.map(f => f.legajo), [7, 8]);
  assert.equal(B.conformidad(ped, ls, []).completa, false);
  assert.equal(B.numeroConformidad('montaje', 12), 'BM-0012'); assert.equal(B.numeroConformidad('montaje', null), '');
});

test('validarAutorizacion: un BRUTO o SUELDO vacío cuenta como faltante, no como cero', () => {
  const P = require('../js/rrhh-bonos-pedidos.js');
  const lineas = [{ legajo: 1 }, { legajo: 2 }];
  const errs = P.validarAutorizacion(lineas, { 1: { departamento: 'OPE', bruto: '' }, 2: { departamento: 'ADM', bruto: '100', sueldo: '  ' } });
  assert.equal(errs.length, 2);
  assert.match(errs[0], /falta el BRUTO/);
  assert.match(errs[1], /falta el SUELDO/);
});
