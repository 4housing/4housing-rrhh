/* ==========================================================================
   RRHH · Previsiones para Tango. Lógica pura, sin pantalla ni base.
   Traduce lo que autoriza el supervisor (avisos de ausencia y pedidos de vacaciones) a lo que la persona de RRHH tiene que cargar en Tango ANTES de subir el .txt de fichadas:
     1) Previsión de ausencias · 2) Previsión de anormalidades · 3) Vacaciones (tramos en Vacaciones y generar las novedades).
   Los conceptos son los que el modelo de integración con Sueldos «JORNALIZA» ya exporta (captura de Tango, dic-2026); lo que no está ahí no se ofrece (se completa con RRHH).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHPrevisiones = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** Motivos que el operario puede elegir. previsión: dónde se carga en Tango. horas: 'si' = exige horario · 'no' = día entero.
   *  concepto = concepto de justificación de Tango; novedad = novedad de Sueldos que genera el modelo JORNALIZA. */
  const MOTIVOS = [
    { id: 'medico', etiqueta: 'Médico', prevision: 'anormalidad', horas: 'si', concepto: 'MÉDICO', descripcion: 'Visita a médico', novedad: 'MÉDICO' },
    { id: 'enfermedad', etiqueta: 'Enfermedad', prevision: 'ausencia', horas: 'no', concepto: 'ENFERMEDAD', descripcion: 'Enfermedad', novedad: 'HSENF' },
    { id: 'tramites', etiqueta: 'Trámites', prevision: 'ausencia', horas: 'no', concepto: 'TRAMITES', descripcion: 'Trámites personales', novedad: 'HSJUS' }];
  /** Motivos viejos (avisos cargados antes del cambio): se ven, pero RRHH decide el concepto. */
  const LEGADO = { tramite: 'Trámite (anterior)', salud: 'Salud (anterior)', familiar: 'Familiar (anterior)', otro: 'Otro (anterior)' };
  const etiqueta = id => { const m = MOTIVOS.find(x => x.id === id); return m ? m.etiqueta : (LEGADO[id] || String(id || '')); };
  const hh = v => String(v || '').slice(0, 5);

  /** Aviso de ausencia autorizado → qué cargar en Tango. Motivo viejo = sin concepto (concepto null). */
  function deAviso(a) {
    const m = MOTIVOS.find(x => x.id === a.motivo), conHoras = !!a.hora_desde;
    return { clave: 'aviso|' + a.id, id: a.id, tipo: 'aviso', paso: m ? (m.prevision === 'anormalidad' ? 2 : 1) : (conHoras ? 2 : 1),
      pasoTxt: m ? (m.prevision === 'anormalidad' ? 'Anormalidad' : 'Ausencia') : (conHoras ? 'Anormalidad' : 'Ausencia'),
      legajo: a.legajo, concepto: m ? m.concepto : null, conceptoTxt: m ? m.concepto : 'A definir con RRHH', novedad: m ? m.novedad : null,
      desde: a.fecha, hasta: a.fecha, horario: conHoras ? hh(a.hora_desde) + '–' + hh(a.hora_hasta) : 'Día entero',
      cargada: !!a.tango_cargado_en, motivo: etiqueta(a.motivo), comentario: a.comentario || '' };
  }
  /** Pedido de vacaciones autorizado → paso 3. Está resuelto cuando ya se generaron las novedades. */
  function deVacaciones(p) {
    return { clave: 'vac|' + p.id, id: p.id, tipo: 'vacaciones', paso: 3, pasoTxt: 'Vacaciones', legajo: p.legajo, concepto: null, conceptoTxt: 'Tramo en Vacaciones + novedad', novedad: null,
      desde: p.desde, hasta: p.hasta, horario: (p.dias != null ? p.dias + (Number(p.dias) === 1 ? ' día' : ' días') : ''), cargada: !!p.novedades_generadas_en, motivo: 'Vacaciones', comentario: '' };
  }
  /** → { ausencias, anormalidades, vacaciones, total } pendientes de cargar. */
  function pendientes(items) {
    const p = items.filter(x => !x.cargada), n = k => p.filter(x => x.paso === k).length;
    return { ausencias: n(1), anormalidades: n(2), vacaciones: n(3), total: p.length };
  }
  /** Texto del aviso previo a bajar el .txt depurado para Tango. null = no hay nada pendiente. */
  function avisoAntesDelTxt(pend) {
    if (!pend || !pend.total) return null;
    const partes = [];
    if (pend.ausencias) partes.push(pend.ausencias + ' previsión(es) de ausencia');
    if (pend.anormalidades) partes.push(pend.anormalidades + ' previsión(es) de anormalidad');
    if (pend.vacaciones) partes.push(pend.vacaciones + ' vacación(es) sin novedad');
    return 'Antes de subir el .txt a Tango, falta cargar: ' + partes.join(', ') + '. Si lo subís ahora, esos días van a aparecer como anomalías o ausencias sin aviso (SIN_AVISO). ¿Descargar igual?';
  }
  return { MOTIVOS, LEGADO, etiqueta, deAviso, deVacaciones, pendientes, avisoAntesDelTxt };
});
