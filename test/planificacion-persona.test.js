// Persona cargada a mano en un precálculo de bono. Datos SINTÉTICOS (inventados). node --test test/planificacion-persona.test.js
const test = require('node:test'), assert = require('node:assert/strict');

// ---- persona cargada a mano (datos SINTÉTICOS) ----
test('validarPersona: acepta una persona con viaje y regreso, y normaliza horas extra y vacíos', () => {
  const P2 = require('../js/rrhh-planificacion.js');
  const r = P2.validarPersona({ legajo: '7', llegada: '2026-11-03', inicio: '', fin: '', salida: '2026-11-14', horasExtra: '2,5', obs: ' va en camioneta ' }, new Map([[7, 'x']]));
  assert.deepEqual(r.fila, { legajo: 7, llegada: '2026-11-03', inicio: null, fin: null, salida: '2026-11-14', obs: 'va en camioneta', horasExtra: 2.5 }); assert.equal(r.aviso, null);
});
test('validarPersona: errores claros (sin persona, fuera de padrón, sin fechas, regreso antes del viaje, horas mal) y aviso de orden', () => {
  const P2 = require('../js/rrhh-planificacion.js'), pad = new Set([7]);
  assert.match(P2.validarPersona({ legajo: '' }, pad).error, /persona/);
  assert.match(P2.validarPersona({ legajo: 9, llegada: '2026-11-03', salida: '2026-11-04' }, pad).error, /padrón/);
  assert.match(P2.validarPersona({ legajo: 7, llegada: '2026-11-03', salida: '' }, pad).error, /Faltan/);
  assert.match(P2.validarPersona({ legajo: 7, llegada: '2026-11-10', salida: '2026-11-04' }, pad).error, /anterior/);
  assert.match(P2.validarPersona({ legajo: 7, llegada: '2026-11-03', salida: '2026-11-04', horasExtra: 'abc' }, pad).error, /horas/);
  assert.match(P2.validarPersona({ legajo: 7, llegada: '2026-11-03', inicio: '2026-11-02', salida: '2026-11-04' }, pad).aviso, /orden/);
});
