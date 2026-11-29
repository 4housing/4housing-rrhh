'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-codigos-novedad.js'), F = require('../js/rrhh-fichadas.js');
test('los códigos no se repiten, están en mayúsculas y las dos empresas tienen lista', () => {
  for (const e of ['4H', '4H_OC']) { const l = C.lista(e).map(x => x.codigo); assert.ok(l.length > 20, e); assert.strictEqual(new Set(l).size, l.length, e); assert.ok(l.every(c => c === c.toUpperCase()), e); }
  assert.strictEqual(C.DATOS['4H'].length, 34); assert.strictEqual(C.DATOS['4H_OC'].length, 27);
});
test('MATRIMONIO está marcado «NO USAR» en 4H: no se ofrece ni existe', () => {
  assert.ok(!C.lista('4H').some(x => x.codigo === 'MATRIMONIO')); assert.ok(!C.existe('4H', 'MATRIMONIO')); assert.ok(C.existe('4H', 'MATRIM'));
});
test('vacaciones: en 4H son VACJOR y VACM, en 4H OC VACJOR y VACMEN', () => {
  assert.deepStrictEqual(C.deVacaciones('4H').map(x => x.codigo), ['VACJOR', 'VACM']); assert.deepStrictEqual(C.deVacaciones('4H_OC').map(x => x.codigo), ['VACJOR', 'VACMEN']); assert.deepStrictEqual(C.deVacaciones('XX'), []);
});
test('el mismo código puede significar otra cosa en cada empresa', () => {
  assert.strictEqual(C.descripcion('4H', 'TRANSPORTE'), 'INCONVENIENTES DE TRANSPORTE'); assert.strictEqual(C.descripcion('4H_OC', 'TRANSPORTE'), 'Viáticos - Transporte Público');
  assert.strictEqual(C.descripcion('4H', 'SABADO'), ''); assert.ok(C.existe('4H_OC', 'SABADO') && !C.existe('4H', 'SABADO'));
});
test('paraJustificar: solo licencias y anormalidades que la app reconoce; sin HSINJ, HSFER ni vacaciones', () => {
  const c = C.paraJustificar('4H', F.JUSTIFICACION).map(x => x.codigo);
  assert.ok(c.includes('HSENF') && c.includes('LICART') && c.includes('HSJUS') && c.includes('PATERNIDAD')); assert.ok(!c.includes('HSINJ') && !c.includes('HSFER') && !c.includes('VACJOR') && !c.includes('HSTRA') && !c.includes('ADELANTO') && !c.includes('MATRIMONIO'));
  assert.ok(C.paraJustificar('4H_OC', F.JUSTIFICACION).every(x => C.existe('4H_OC', x.codigo)));
});
test('tipoDe, texto y opciones', () => {
  assert.strictEqual(C.tipoDe('4H', 'ADELANTO'), 'importe'); assert.strictEqual(C.tipoDe('4H', 'EXAMEN'), 'dias'); assert.strictEqual(C.tipoDe('4H', 'HSENF'), 'horas'); assert.strictEqual(C.tipoDe('4H_OC', 'SABMTJ'), 'dias'); assert.strictEqual(C.tipoDe('4H_OC', 'BRUTO'), 'importe');
  assert.strictEqual(C.texto(C.buscar('4H', 'HSENF')), 'HSENF · HS ENFERMEDAD (HS)');
  const html = C.opciones(C.lista('4H').slice(0, 2), 'AJTE', s => s); assert.ok(html.startsWith('<option value="">Elegí…</option>') && html.includes('value="AJTE" selected'));
});
