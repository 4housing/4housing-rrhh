const test = require('node:test'), assert = require('node:assert');
const P = require('../js/rrhh-paritaria-uom.js');
test('mes con tramo devuelve su %', () => { const r = P.pctDeMes('2026-12'); assert.equal(r.cubierto, true); assert.equal(r.tramo, true); assert.equal(r.pct, 0.04); assert.equal(P.pctDeMes('2027-03').pct, 0.035); });
test('mes del acta sin tramo no cambia el valor', () => { const r = P.pctDeMes('2026-11'); assert.deepEqual([r.cubierto, r.tramo, r.pct], [true, false, 0]); assert.equal(P.pctDeMes('2027-02').pct, 0); });
test('fuera del acta no hay % (se escribe a mano)', () => { for (const m of ['2026-07', '2027-05', '', 'x']) { const r = P.pctDeMes(m); assert.equal(r.cubierto, false); assert.equal(r.pct, null); } });
test('tramos y acta de prueba propios', () => { const r = P.pctDeMes('2030-02', { '2030-02': 0.1 }, { nombre: 'x', desde: '2030-01', hasta: '2030-03' }); assert.equal(r.pct, 0.1); });
