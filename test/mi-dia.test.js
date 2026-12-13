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

test('vacaciones del operario: inicio posterior a hoy, días enteros, reincorporación hábil', () => {
  const hoy = '2026-12-04';
  assert.strictEqual(M.validarVacaciones('2026-12-04', 5, hoy).errores.length, 1);            // hoy no vale
  assert.strictEqual(M.validarVacaciones('', 5, hoy).errores.length, 1);
  assert.ok(M.validarVacaciones('2026-12-10', 2.5, hoy).errores.length); assert.ok(M.validarVacaciones('2026-12-10', 0, hoy).errores.length);
  const r = M.validarVacaciones('2027-02-01', 7, hoy);                                        // lun 01/02 + 7 días corridos = hasta dom 07/02
  assert.deepStrictEqual([r.errores, r.hasta, r.reincorpora], [[], '2027-02-07', '2027-02-08']);
  assert.strictEqual(M.validarVacaciones('2027-02-01', 7, hoy, ['2027-02-08']).reincorpora, '2027-02-09');   // lunes feriado
});
test('aviso de ausencia: hoy o futuro, motivo = concepto de Tango (Médico con horas; Enfermedad día entero; Trámites ambos)', () => {
  const hoy = '2026-12-04', ok = { fecha: '2026-12-04', horaDesde: '', horaHasta: '', motivo: 'enfermedad', comentario: '' }, med = { ...ok, motivo: 'medico', horaDesde: '09:00', horaHasta: '11:30' };
  assert.deepStrictEqual(M.validarAusencia(ok, hoy), []);                                      // hoy y día entero
  assert.deepStrictEqual(M.validarAusencia(med, hoy), []);
  assert.deepStrictEqual(M.validarAusencia({ ...ok, motivo: 'tramites' }, hoy), []);
  assert.ok(M.validarAusencia({ ...med, horaDesde: '', horaHasta: '' }, hoy).some(x => /turno médico/.test(x)));          // Médico exige horario
  assert.ok(M.validarAusencia({ ...ok, horaDesde: '09:00', horaHasta: '10:00' }, hoy).some(x => /día entero/.test(x)));  // Enfermedad: día entero
  assert.deepStrictEqual(M.validarAusencia({ ...ok, motivo: 'tramites', horaDesde: '09:00', horaHasta: '10:00' }, hoy), []);   // Trámites por horas (lo habitual)
  assert.ok(M.validarAusencia({ ...ok, motivo: 'tramites', horaDesde: '09:00', horaHasta: '' }, hoy).length);                  // horario incompleto
  assert.ok(M.validarAusencia({ ...ok, fecha: '2026-12-03' }, hoy).some(x => /ya pasaron/.test(x)));
  assert.ok(M.validarAusencia({ ...med, horaDesde: '09:00', horaHasta: '' }, hoy).length);
  assert.ok(M.validarAusencia({ ...med, horaDesde: '11:00', horaHasta: '09:00' }, hoy).length);
  assert.ok(M.validarAusencia({ ...med, horaDesde: '9', horaHasta: '10' }, hoy).length);
  assert.ok(M.validarAusencia({ ...ok, motivo: '' }, hoy).length); assert.ok(M.validarAusencia({ ...ok, motivo: 'inventado' }, hoy).length);
  assert.ok(M.validarAusencia({ ...ok, motivo: 'salud' }, hoy).length);                        // los motivos viejos ya no se ofrecen
  assert.ok(M.validarAusencia({ ...ok, comentario: 'x'.repeat(201) }, hoy).length);
  assert.match(M.resumirSolicitud('ausencia', { fecha: '2026-12-08', hora_desde: null, motivo: 'salud' }), /Salud/);       // un aviso viejo se sigue viendo
});
test('resumen de solicitudes', () => {
  assert.strictEqual(M.resumirSolicitud('vacaciones', { desde: '2027-02-01', hasta: '2027-02-07', dias: 7 }), 'Vacaciones · 01/02 al 07/02 (7 días)');
  assert.strictEqual(M.resumirSolicitud('ausencia', { fecha: '2026-12-10', hora_desde: '09:00:00', hora_hasta: '11:30:00', motivo: 'medico' }), 'Ausencia · 10/12 · 09:00 a 11:30 · Médico');
  assert.strictEqual(M.resumirSolicitud('ausencia', { fecha: '2026-12-10', motivo: 'otro' }), 'Ausencia · 10/12 · día entero · Otro');
});
