'use strict';
const test = require('node:test'), assert = require('node:assert');
const M = require('../js/rrhh-mi-dia.js');

test('legajo y correo interno', () => {
  assert.strictEqual(M.emailDe('901'), 'l901@operarios.interno'); assert.strictEqual(M.emailDe(' 0170 '), 'l170@operarios.interno');
  assert.strictEqual(M.emailDe('abc'), null); assert.strictEqual(M.emailDe(''), null); assert.strictEqual(M.emailDe('0'), null);
  assert.deepStrictEqual(M.validarIngreso('901', 'abcd'), []);
  assert.strictEqual(M.validarIngreso('', '12').length, 2);
});
test('fechas: lun 02/11 sin zona horaria', () => {
  assert.strictEqual(M.diaTxt('2026-11-02'), 'lun 02/11'); assert.strictEqual(M.sumar('2026-11-30', 1), '2026-12-01');
});
test('armarDias: tarea, ausente, vacaciones, feriado, fin de semana y sin plan', () => {
  const resp = {
    detalle: [{ fecha: '2026-11-02', proyecto_nombre: 'Obra X', estacion: 'Montaje', subtarea: 'Paneles', horas: 8, ausente: false },
      { fecha: '2026-11-03', proyecto_nombre: 'Obra X', estacion: 'Montaje', subtarea: '', horas: 8, ausente: true }],
    no_disponibilidad: [{ tipo: 'Vacaciones', desde: '2026-11-05', hasta: '2026-11-05' }],
    feriados: [{ fecha: '2026-11-06', nombre: 'Feriado puente', se_trabaja: false }]
  };
  const d = M.armarDias(resp, '2026-11-02', 8), por = f => d.find(x => x.fecha === f);
  assert.strictEqual(d.length, 8);
  assert.deepStrictEqual([por('2026-11-02').estado, por('2026-11-02').tareas[0].proyecto, por('2026-11-02').tareas[0].tarea], ['trabaja', 'Obra X', 'Montaje · Paneles']);
  const t = M.armarDias({ detalle: [{ fecha: '2026-11-02', proyecto_nombre: 'Obra X', estacion: 'montaje', subtarea: 'Montaje en obra, Nivelación,  unión de módulos', horas: 8 }] }, '2026-11-02', 1)[0].tareas[0];
  assert.strictEqual(t.estacion, 'Montaje'); assert.deepStrictEqual(t.subtareas, ['Montaje en obra', 'Nivelación', 'Unión de módulos']);
  assert.strictEqual(por('2026-11-03').estado, 'ausente');
  assert.strictEqual(por('2026-11-04').estado, 'sin_plan');
  assert.deepStrictEqual([por('2026-11-05').estado, por('2026-11-05').texto], ['no_disp', 'Vacaciones']);
  assert.strictEqual(por('2026-11-06').estado, 'feriado');
  assert.strictEqual(por('2026-11-07').estado, 'libre');
  assert.deepStrictEqual(M.armarDias(null, '2026-11-02', 1).map(x => x.estado), ['sin_plan']);
});
