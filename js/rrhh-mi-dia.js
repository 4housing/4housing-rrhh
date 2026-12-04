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
  return { sumar, dow, diaTxt, legajoOk, emailDe, validarIngreso, armarDias };
});
