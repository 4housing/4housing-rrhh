/* ==========================================================================
   RRHH · «Mi día» del operario: lógica pura (sin DOM ni red).
   El operario entra con legajo + clave; por detrás el «correo» es interno (l<legajo>@operarios.interno). No se guarda correo real ni teléfono.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHMiDia = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const sumar = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const dow = iso => new Date(iso + 'T12:00:00Z').getUTCDay();
  /** «lun 02/11» */
  const diaTxt = iso => DIAS[dow(iso)] + ' ' + iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const mayus = s => { s = String(s == null ? '' : s).trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
  const legajoOk = v => /^\d{1,6}$/.test(String(v == null ? '' : v).trim()) && Number(v) > 0;
  /** Correo interno con el que se crea el usuario en Supabase Auth. */
  const emailDe = v => legajoOk(v) ? 'l' + Number(v) + '@operarios.interno' : null;
  function validarIngreso(legajo, clave) {
    const e = [];
    if (!legajoOk(legajo)) e.push('Escribí tu número de legajo.');
    if (!clave || String(clave).length < 4) e.push('Escribí tu clave.');
    return e;
  }
  /**
   * resp = respuesta de rrhh_mi_dia: { detalle:[{fecha,proyecto_nombre,estacion,subtarea,horas,ausente,es_extra}], no_disponibilidad:[{tipo,desde,hasta}], feriados:[{fecha,nombre,se_trabaja}] }
   * → un elemento por día, desde `desde` y `n` días: { fecha, titulo, estado: 'trabaja'|'ausente'|'no_disp'|'feriado'|'libre'|'sin_plan', texto, tareas:[{proyecto, tarea, horas}] }
   */
  function armarDias(resp, desde, n) {
    const det = (resp && resp.detalle) || [], nd = (resp && resp.no_disponibilidad) || [], fer = new Map(((resp && resp.feriados) || []).map(f => [f.fecha, f]));
    const out = [];
    for (let i = 0; i < n; i++) {
      const fecha = sumar(desde, i), g = dow(fecha), filas = det.filter(d => d.fecha === fecha);
      const tareas = filas.filter(d => !d.ausente).map(d => ({ proyecto: d.proyecto_nombre || null, tarea: [d.estacion, d.subtarea].filter(Boolean).join(' · ') || null, estacion: mayus(d.estacion), subtareas: String(d.subtarea || '').split(',').map(x => mayus(x.trim())).filter(Boolean), horas: d.horas == null ? null : Number(d.horas) }));
      const dis = nd.find(x => x.desde <= fecha && (x.hasta || x.desde) >= fecha), f = fer.get(fecha);
      let estado, texto = '';
      if (dis) { estado = 'no_disp'; texto = dis.tipo || 'No disponible'; }
      else if (filas.length && !tareas.length) { estado = 'ausente'; texto = 'Figurás ausente'; }
      else if (tareas.length) { estado = 'trabaja'; texto = f ? 'Feriado (' + f.nombre + ') · se trabaja' : ''; }
      else if (f) { estado = 'feriado'; texto = f.nombre || 'Feriado'; }
      else if (g === 0 || g === 6) { estado = 'libre'; texto = 'Sin trabajo asignado'; }
      else { estado = 'sin_plan'; texto = 'Todavía no hay tarea asignada'; }
      out.push({ fecha, titulo: diaTxt(fecha), estado, texto, tareas });
    }
    return out;
  }
  /** Motivos = conceptos de Tango. Médico va con horario; Enfermedad es por el día entero; Trámites admite las dos (lo habitual es por horas). Misma regla en la base: sql/rrhh_40. */
  const MOTIVOS = [['medico', 'Médico'], ['enfermedad', 'Enfermedad'], ['tramites', 'Trámites']];
  const HORAS_DE = { medico: 'si', enfermedad: 'no', tramites: 'opcional' };
  const VIEJOS = { tramite: 'Trámite', salud: 'Salud', familiar: 'Familiar', otro: 'Otro' };   // avisos cargados antes del cambio
  const ESTADOS = { pendiente: 'Pendiente de autorización', pedido: 'Pendiente de autorización', autorizada: 'Autorizada', aprobado: 'Autorizada', rechazada: 'Rechazada', rechazado: 'Rechazada', cancelada: 'Cancelada', cancelado: 'Cancelada' };
  const fechaOk = f => /^\d{4}-\d{2}-\d{2}$/.test(f || '') && new Date(f + 'T12:00:00Z').toISOString().slice(0, 10) === f;
  const horaOk = h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h || '');
  const dmy = f => f.slice(8, 10) + '/' + f.slice(5, 7);
  /** Pedido de vacaciones: inicio posterior a hoy + días corridos enteros. → { errores, hasta, reincorpora } (el último día lo calcula también la base). */
  function validarVacaciones(desde, dias, hoy, feriados) {
    const e = [], n = Number(dias);
    if (!fechaOk(desde)) e.push('Elegí la fecha de inicio.'); else if (desde <= hoy) e.push('La fecha de inicio tiene que ser posterior a hoy.');
    if (!Number.isInteger(n) || n < 1 || n > 60) e.push('Escribí cuántos días (entre 1 y 60).');
    if (e.length) return { errores: e, hasta: null, reincorpora: null };
    const hasta = sumar(desde, n - 1), fer = new Set(feriados || []);
    let r = sumar(hasta, 1);
    for (let i = 0; i < 40 && (dow(r) === 0 || dow(r) === 6 || fer.has(r)); i++) r = sumar(r, 1);
    return { errores: [], hasta, reincorpora: r };
  }
  /** Aviso de ausencia: hoy o futuro; sin horas = día entero. Para días pasados es otro trámite. */
  function validarAusencia(a, hoy) {
    const e = [];
    if (!fechaOk(a.fecha)) e.push('Elegí la fecha.'); else if (a.fecha < hoy) e.push('Para días que ya pasaron usá «Justificar una ausencia».');
    const d = a.horaDesde || '', h = a.horaHasta || '';
    if ((d && !h) || (!d && h)) e.push('Completá la hora de inicio y la de fin, o dejá las dos vacías si es el día entero.');
    else if (d && (!horaOk(d) || !horaOk(h))) e.push('Las horas no son válidas.');
    else if (d && h <= d) e.push('La hora de fin tiene que ser posterior a la de inicio.');
    if (!MOTIVOS.some(m => m[0] === a.motivo)) e.push('Elegí un motivo.');
    else if (HORAS_DE[a.motivo] === 'si' && !(d && h)) e.push('Para un turno médico indicá desde y hasta qué hora.');
    else if (HORAS_DE[a.motivo] === 'no' && (d || h)) e.push('Enfermedad se avisa por el día entero. Si es por unas horas, elegí Médico o Trámites.');
    if (a.comentario && String(a.comentario).length > 200) e.push('El comentario pasa los 200 caracteres.');
    return e;
  }
  /** Texto corto de una solicitud para la lista «Mis solicitudes». */
  function resumirSolicitud(tipo, x) {
    if (tipo === 'vacaciones') return 'Vacaciones · ' + dmy(x.desde) + ' al ' + dmy(x.hasta) + ' (' + x.dias + ' ' + (Number(x.dias) === 1 ? 'día' : 'días') + ')';
    const m = (MOTIVOS.find(k => k[0] === x.motivo) || [0, VIEJOS[x.motivo] || x.motivo])[1], hh = v => String(v || '').slice(0, 5);
    return 'Ausencia · ' + dmy(x.fecha) + ' · ' + (x.hora_desde ? hh(x.hora_desde) + ' a ' + hh(x.hora_hasta) : 'día entero') + ' · ' + m;
  }
  return { sumar, dow, diaTxt, legajoOk, emailDe, validarIngreso, armarDias, MOTIVOS, HORAS_DE, ESTADOS, validarVacaciones, validarAusencia, resumirSolicitud };
});
