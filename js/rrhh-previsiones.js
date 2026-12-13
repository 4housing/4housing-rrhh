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
  /** Motivos que el operario puede elegir. previsión: dónde se carga en Tango. horas: 'si' = exige horario · 'no' = día entero · 'opcional' = lo habitual es por horas (anormalidad) y el día entero es una ausencia.
   *  concepto = concepto de justificación de Tango; novedad = novedad de Sueldos que genera el modelo JORNALIZA. */
  const MOTIVOS = [
    { id: 'medico', etiqueta: 'Médico', prevision: 'anormalidad', horas: 'si', concepto: 'MÉDICO', descripcion: 'Visita a médico', novedad: 'MÉDICO' },
    { id: 'enfermedad', etiqueta: 'Enfermedad', prevision: 'ausencia', horas: 'no', concepto: 'ENFERMEDAD', descripcion: 'Enfermedad', novedad: 'HSENF' },
    { id: 'tramites', etiqueta: 'Trámites', prevision: 'segun_horario', horas: 'opcional', concepto: 'TRAMITES', descripcion: 'Trámites personales', novedad: 'HSJUS' }];
  /** Motivos viejos (avisos cargados antes del cambio): se ven, pero RRHH decide el concepto. */
  const LEGADO = { tramite: 'Trámite (anterior)', salud: 'Salud (anterior)', familiar: 'Familiar (anterior)', otro: 'Otro (anterior)' };
  const etiqueta = id => { const m = MOTIVOS.find(x => x.id === id); return m ? m.etiqueta : (LEGADO[id] || String(id || '')); };
  const hh = v => String(v || '').slice(0, 5);

  /** Aviso de ausencia autorizado → qué cargar en Tango. Motivo viejo = sin concepto (concepto null). */
  function deAviso(a) {
    const m = MOTIVOS.find(x => x.id === a.motivo), conHoras = !!a.hora_desde;
    const anorm = m ? (m.prevision === 'anormalidad' || (m.prevision === 'segun_horario' && conHoras)) : conHoras;
    // Trámites por horas = anormalidad TRAMITES: en el modelo JORNALIZA, TRAMITES figura solo como ausencia → hay que confirmar que genere novedad.
    const sinFila = !!m && m.id === 'tramites' && anorm;
    return { clave: 'aviso|' + a.id, id: a.id, tipo: 'aviso', paso: anorm ? 2 : 1, pasoTxt: anorm ? 'Anormalidad' : 'Ausencia',
      legajo: a.legajo, concepto: m ? m.concepto : null, conceptoTxt: m ? m.concepto + (sinFila ? ' ⚠' : '') : 'A definir con RRHH', novedad: m && !sinFila ? m.novedad : null,
      nota: sinFila ? 'Anormalidad TRAMITES: no figura en el modelo JORNALIZA (solo como ausencia). Confirmar con RRHH que genere novedad.' : '',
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
  const p2 = n => String(n).padStart(2, '0'), dm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  /** Las últimas n quincenas (1–15 y 16–fin de mes) hasta la de «hoy» inclusive, de la más nueva a la más vieja. */
  function quincenas(hoy, n) {
    let y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7)), seg = Number(hoy.slice(8, 10)) <= 15 ? 1 : 2;
    const out = [];
    for (let i = 0; i < n; i++) {
      const ult = new Date(Date.UTC(y, m, 0)).getUTCDate(), mes = y + '-' + p2(m);
      const desde = mes + (seg === 1 ? '-01' : '-16'), hasta = mes + (seg === 1 ? '-15' : '-' + p2(ult));
      out.push({ id: desde, desde, hasta, etiqueta: (seg === 1 ? '1ª' : '2ª') + ' quincena ' + p2(m) + '/' + y + ' (' + dm(desde) + ' al ' + dm(hasta) + ')' });
      if (seg === 2) seg = 1; else { seg = 2; m--; if (m === 0) { m = 12; y--; } }
    }
    return out;
  }
  /** ¿El renglón (desde–hasta) toca el período? Un pedido de vacaciones largo cuenta en cada quincena que atraviesa. */
  const enPeriodo = (it, desde, hasta) => it.desde <= hasta && it.hasta >= desde;
  return { quincenas, enPeriodo, MOTIVOS, LEGADO, etiqueta, deAviso, deVacaciones, pendientes, avisoAntesDelTxt };
});
