const test = require('node:test'), assert = require('node:assert/strict');
const P = require('../js/rrhh-previsiones.js');
// Datos SINTÉTICOS (no son de personas reales)
test('motivos = conceptos que el modelo JORNALIZA ya exporta', () => {
  const m = Object.fromEntries(P.MOTIVOS.map(x => [x.id, x]));
  assert.deepEqual([m.medico.prevision, m.medico.concepto, m.medico.novedad, m.medico.horas], ['anormalidad', 'MÉDICO', 'MÉDICO', 'si']);
  assert.deepEqual([m.enfermedad.prevision, m.enfermedad.concepto, m.enfermedad.novedad, m.enfermedad.horas], ['ausencia', 'ENFERMEDAD', 'HSENF', 'no']);
  assert.deepEqual([m.tramites.prevision, m.tramites.concepto, m.tramites.novedad, m.tramites.horas], ['segun_horario', 'TRAMITES', 'HSJUS', 'opcional']);
  assert.equal(P.etiqueta('salud'), 'Salud (anterior)'); assert.equal(P.etiqueta('medico'), 'Médico');
});
test('deAviso: paso 1 ausencia, paso 2 anormalidad; motivo viejo sin concepto', () => {
  const a = P.deAviso({ id: 'a1', legajo: 901, fecha: '2026-12-10', hora_desde: null, hora_hasta: null, motivo: 'enfermedad', tango_cargado_en: null });
  assert.deepEqual([a.paso, a.pasoTxt, a.concepto, a.desde, a.hasta, a.horario, a.cargada], [1, 'Ausencia', 'ENFERMEDAD', '2026-12-10', '2026-12-10', 'Día entero', false]);
  const m = P.deAviso({ id: 'a2', legajo: 902, fecha: '2026-12-11', hora_desde: '13:00:00', hora_hasta: '16:30:00', motivo: 'medico', tango_cargado_en: '2026-12-05T12:00:00Z' });
  assert.deepEqual([m.paso, m.pasoTxt, m.concepto, m.horario, m.cargada], [2, 'Anormalidad', 'MÉDICO', '13:00–16:30', true]);
  const v = P.deAviso({ id: 'a3', legajo: 903, fecha: '2026-12-12', hora_desde: '09:00', hora_hasta: '10:00', motivo: 'otro' });
  assert.deepEqual([v.paso, v.concepto, v.conceptoTxt, v.motivo], [2, null, 'A definir con RRHH', 'Otro (anterior)']);
});
test('deAviso Trámites: con horas = anormalidad (paso 2, avisa que falta en el modelo); día entero = ausencia', () => {
  const h = P.deAviso({ id: 't1', legajo: 901, fecha: '2026-12-10', hora_desde: '09:00:00', hora_hasta: '11:00:00', motivo: 'tramites' });
  assert.deepEqual([h.paso, h.pasoTxt, h.concepto, h.novedad, h.horario], [2, 'Anormalidad', 'TRAMITES', null, '09:00–11:00']);
  assert.match(h.conceptoTxt, /⚠/); assert.match(h.nota, /JORNALIZA/);
  const d = P.deAviso({ id: 't2', legajo: 901, fecha: '2026-12-10', motivo: 'tramites' });
  assert.deepEqual([d.paso, d.pasoTxt, d.novedad, d.nota], [1, 'Ausencia', 'HSJUS', '']);
});
test('deVacaciones y pendientes', () => {
  const v = P.deVacaciones({ id: 'v1', legajo: 901, desde: '2027-01-04', hasta: '2027-01-17', dias: 14, novedades_generadas_en: null });
  assert.deepEqual([v.paso, v.horario, v.cargada], [3, '14 días', false]);
  assert.equal(P.deVacaciones({ id: 'v2', legajo: 1, desde: '2027-01-04', hasta: '2027-01-04', dias: 1, novedades_generadas_en: '2026-12-01T00:00:00Z' }).cargada, true);
  const items = [v, P.deAviso({ id: 'a1', legajo: 1, fecha: '2026-12-10', motivo: 'tramites' }), P.deAviso({ id: 'a2', legajo: 1, fecha: '2026-12-10', hora_desde: '09:00', hora_hasta: '10:00', motivo: 'medico', tango_cargado_en: 'x' })];
  assert.deepEqual(P.pendientes(items), { ausencias: 1, anormalidades: 0, vacaciones: 1, total: 2 });
});
test('avisoAntesDelTxt: null si no hay nada pendiente; si hay, lo detalla', () => {
  assert.equal(P.avisoAntesDelTxt({ ausencias: 0, anormalidades: 0, vacaciones: 0, total: 0 }), null);
  const t = P.avisoAntesDelTxt({ ausencias: 2, anormalidades: 1, vacaciones: 0, total: 3 });
  assert.match(t, /2 previsión\(es\) de ausencia/); assert.match(t, /1 previsión\(es\) de anormalidad/); assert.doesNotMatch(t, /vacación/);
});
test('quincenas y enPeriodo', () => {
  const q = P.quincenas('2026-12-05', 3);
  assert.deepEqual(q.map(x => [x.desde, x.hasta]), [['2026-12-01', '2026-12-15'], ['2026-11-16', '2026-11-30'], ['2026-11-01', '2026-11-15']]);
  assert.match(q[0].etiqueta, /^1ª quincena 12\/2026/);
  const e = P.quincenas('2026-01-20', 3).map(x => [x.desde, x.hasta]);
  assert.deepEqual(e, [['2026-01-16', '2026-01-31'], ['2026-01-01', '2026-01-15'], ['2025-12-16', '2025-12-31']]);
  assert.equal(P.quincenas('2028-03-31', 2)[1].hasta, '2028-03-15'); assert.equal(P.quincenas('2028-03-31', 1)[0].hasta, '2028-03-31');
  assert.equal(P.quincenas('2028-03-01', 2)[1].hasta, '2028-02-29');
  assert.equal(P.enPeriodo({ desde: '2026-12-10', hasta: '2026-12-10' }, '2026-12-01', '2026-12-15'), true);
  assert.equal(P.enPeriodo({ desde: '2026-11-25', hasta: '2026-12-03' }, '2026-12-01', '2026-12-15'), true);
  assert.equal(P.enPeriodo({ desde: '2026-11-16', hasta: '2026-11-30' }, '2026-12-01', '2026-12-15'), false);
});
