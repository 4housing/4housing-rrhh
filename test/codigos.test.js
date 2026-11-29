'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-codigos-novedad.js'), F = require('../js/rrhh-fichadas.js');
test('los códigos no se repiten, están en mayúsculas y las dos empresas tienen lista', () => {
  for (const [e, l] of Object.entries(C.POR_EMPRESA)) { assert.ok(l.length > 10, e); assert.strictEqual(new Set(l).size, l.length, e); assert.ok(l.every(c => c === c.toUpperCase()), e); }
});
test('vacaciones: en 4H son VACJOR y VACM, en 4H OC VACJOR y VACMEN', () => {
  assert.deepStrictEqual(C.deVacaciones('4H').map(x => x.codigo), ['VACJOR', 'VACM']); assert.deepStrictEqual(C.deVacaciones('4H_OC').map(x => x.codigo), ['VACJOR', 'VACMEN']); assert.deepStrictEqual(C.deVacaciones('XX'), []);
});
test('paraJustificar: solo códigos que la app reconoce como justificación, sin HSINJ ni vacaciones', () => {
  const c = C.paraJustificar('4H', F.JUSTIFICACION).map(x => x.codigo);
  assert.ok(c.includes('HSENF') && c.includes('LICART') && c.includes('HSJUS')); assert.ok(!c.includes('HSINJ') && !c.includes('VACJOR') && !c.includes('HSTRA') && !c.includes('ADELANTO'));
  assert.ok(C.paraJustificar('4H_OC', F.JUSTIFICACION).every(x => C.existe('4H_OC', x.codigo)));
});
test('existe, texto y opciones', () => {
  assert.ok(C.existe('4H', 'HSENF') && !C.existe('4H', 'SABADO') && C.existe('4H_OC', 'SABADO'));
  assert.strictEqual(C.texto('HSENF'), 'HSENF · Horas de enfermedad'); assert.strictEqual(C.texto('MÉDICO'), 'MÉDICO');
  const html = C.opciones(C.lista('4H').slice(0, 2), 'AJTE', s => s); assert.ok(html.startsWith('<option value="">Elegí…</option>') && html.includes('value="AJTE" selected'));
});
