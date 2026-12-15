/* ==========================================================================
   RRHH · Justificación de diferencias en Controles. Una diferencia que se revisó y está bien se marca «justificada» con una nota (queda quién y cuándo).
   Lógica pura (resumen, clave) + acceso a rrhh_control_justificacion (sql/rrhh_84). Sin la tabla o sin permiso no rompe: las diferencias figuran como pendientes.
   Claves: 'f931:<concepto>' para las líneas del F.931, 'conc:<clave>' para los controles de la Conciliación.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHJustificaciones = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clave = (origen, texto) => origen + ':' + String(texto == null ? '' : texto).trim();
  /** items: [{ control, difiere }]; just: Map control → { nota }. → { difieren, justificadas, pendientes:[control] } */
  function resumen(items, just) {
    const dif = (items || []).filter(i => i && i.difiere), j = just instanceof Map ? just : new Map();
    const justificadas = dif.filter(i => j.has(i.control)), pendientes = dif.filter(i => !j.has(i.control)).map(i => i.control);
    return { difieren: dif.length, justificadas: justificadas.length, pendientes };
  }
  async function traer(sb, periodo) {
    const m = new Map();
    try { const r = await sb.from('rrhh_control_justificacion').select('control,nota,en').eq('periodo', periodo); if (!r.error) for (const x of r.data || []) m.set(x.control, { nota: x.nota, en: x.en }); } catch (e) { /* sin tabla */ }
    return m;
  }
  /** nota vacía = quita la justificación. Devuelve null si salió bien o el texto del error. */
  async function guardar(sb, periodo, control, nota) {
    try {
      const n = String(nota == null ? '' : nota).trim().slice(0, 600);
      const r = n ? await sb.from('rrhh_control_justificacion').upsert({ periodo, control, nota: n, en: new Date().toISOString() }, { onConflict: 'periodo,control' })
        : await sb.from('rrhh_control_justificacion').delete().eq('periodo', periodo).eq('control', control);
      return r.error ? r.error.message : null;
    } catch (e) { return e.message || String(e); }
  }
  return { clave, resumen, traer, guardar };
});
