/* ==========================================================================
   RRHH · planificación del bono (la planilla que manda producción): lectura y validación. Lógica pura.
   Columnas (cualquier orden, no importan tildes ni mayúsculas): Persona («legajo · Apellido, Nombre», se elige de la lista del modelo) o Legajo, Llegada, Inicio en obra, Fin en obra, Salida,
   Horas extra estimadas (opcional) y Observaciones (opcional). No se lee ni se guarda D.N.I., fecha de nacimiento, nacionalidad ni C.U.I.L.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHPlanificacion = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const COLS = { persona: ['persona', 'personal', 'empleado', 'apellido y nombre'], legajo: ['legajo', 'nro legajo', 'numero de legajo', 'leg'], llegada: ['llegada', 'ida'], inicio: ['inicio en obra', 'inicio'],
    fin: ['fin en obra', 'fin'], salida: ['salida', 'vuelta'], horasExtra: ['horas extra estimadas', 'horas extra', 'hrs extra', 'hrs xtra'], obs: ['observaciones', 'obs', 'observacion'] };
  const pad = n => String(n).padStart(2, '0');
  /** Número de serie de Excel → 'AAAA-MM-DD' (sin pasar por la zona horaria local). */
  const serialAIso = n => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  /** Acepta número de serie, Date, 'AAAA-MM-DD' o 'dd/mm/aaaa'. → 'AAAA-MM-DD' o null. */
  function aIso(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number') return v > 20000 && v < 80000 ? serialAIso(v) : null;
    const t = String(v).trim(); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
    if (!m) { const k = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t); if (k) m = [0, k[3].length === 2 ? '20' + k[3] : k[3], pad(k[2]), pad(k[1])]; }
    if (!m) return null; const iso = m[1] + '-' + m[2] + '-' + m[3], d = new Date(iso + 'T12:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
  }
  const num = x => (x === '' || x == null ? null : Number(String(x).replace(',', '.')));
  /**
   * matriz: filas de la hoja (arreglos) · padron: Map(legajo → nombre) · → { filas:[{ fila, legajo, nombre, llegada, inicio, fin, salida, horasExtra, obs }], errores:[texto], avisos:[texto] }
   * Un error saca esa fila; un aviso la deja pero la marca (fechas fuera de orden).
   */
  function leer(matriz, padron) {
    const out = { filas: [], errores: [], avisos: [] };
    const h = matriz.findIndex(r => { const n = (r || []).map(norm); return n.some(c => COLS.llegada.includes(c)) && n.some(c => COLS.salida.includes(c)) && n.some(c => COLS.persona.includes(c) || COLS.legajo.includes(c)); });
    if (h < 0) { out.errores.push('No encontré la fila de encabezados (Persona o Legajo, Llegada, Inicio en obra, Fin en obra, Salida).'); return out; }
    const idx = {}; matriz[h].forEach((c, i) => { const n = norm(c); for (const k of Object.keys(COLS)) if (idx[k] == null && COLS[k].includes(n)) idx[k] = i; });
    const vistos = new Map();
    for (let i = h + 1; i < matriz.length; i++) {
      const r = matriz[i] || []; if (!r.some(c => c != null && String(c).trim() !== '')) continue;
      const fila = i + 1, per = idx.persona != null ? r[idx.persona] : null, leg0 = idx.legajo != null ? r[idx.legajo] : null;
      const m = /^\s*(\d+)\s*[·\-–]/.exec(String(per == null ? '' : per));
      const entero = x => (x !== '' && x != null && Number.isInteger(Number(x)) ? Number(x) : null);
      const legajo = m ? Number(m[1]) : (entero(leg0) || entero(per));
      if (!legajo) { out.errores.push('Fila ' + fila + ': falta elegir la persona de la lista.'); continue; }
      if (padron && !padron.has(legajo)) { out.errores.push('Fila ' + fila + ': el legajo ' + legajo + ' no figura en el padrón.'); continue; }
      const f = { fila, legajo, nombre: padron ? padron.get(legajo) : '', llegada: aIso(r[idx.llegada]), inicio: idx.inicio != null ? aIso(r[idx.inicio]) : null, fin: idx.fin != null ? aIso(r[idx.fin]) : null, salida: aIso(r[idx.salida]),
        horasExtra: idx.horasExtra != null ? num(r[idx.horasExtra]) : null, obs: idx.obs != null && r[idx.obs] != null ? String(r[idx.obs]).trim() : '' };
      if (!f.llegada || !f.salida) { out.errores.push('Fila ' + fila + ' (legajo ' + legajo + '): faltan o no son válidas la llegada o la salida.'); continue; }
      if (f.salida < f.llegada) { out.errores.push('Fila ' + fila + ' (legajo ' + legajo + '): la salida es anterior a la llegada.'); continue; }
      if (f.horasExtra != null && !(f.horasExtra >= 0)) { out.errores.push('Fila ' + fila + ' (legajo ' + legajo + '): las horas extra no son un número.'); continue; }
      if (vistos.has(legajo)) { out.errores.push('Fila ' + fila + ': el legajo ' + legajo + ' ya está en la fila ' + vistos.get(legajo) + '.'); continue; }
      vistos.set(legajo, fila);
      const orden = [f.llegada, f.inicio, f.fin, f.salida].filter(Boolean);
      if (orden.some((x, k) => k && x < orden[k - 1])) out.avisos.push('Fila ' + fila + ' (legajo ' + legajo + '): las fechas no están en orden (llegada, inicio, fin, salida).');
      out.filas.push(f);
    }
    if (!out.filas.length && !out.errores.length) out.errores.push('La planilla no tiene personas cargadas.');
    return out;
  }
  /**
   * Valida UNA persona cargada a mano (mismas reglas que la planilla). x: { legajo, llegada, inicio, fin, salida, horasExtra, obs } con fechas 'AAAA-MM-DD' (o vacías).
   * padron: Map/Set de legajos válidos (opcional). → { error } o { fila: {legajo, llegada, inicio, fin, salida, horasExtra, obs}, aviso }
   */
  function validarPersona(x, padron) {
    const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null), legajo = Number(x && x.legajo);
    if (!Number.isInteger(legajo) || legajo <= 0) return { error: 'Elegí la persona (legajo).' };
    if (padron && !padron.has(legajo)) return { error: 'El legajo ' + legajo + ' no figura en el padrón.' };
    const f = { legajo, llegada: iso(x.llegada), inicio: iso(x.inicio), fin: iso(x.fin), salida: iso(x.salida), obs: String(x.obs || '').trim() || null };
    if (!f.llegada || !f.salida) return { error: 'Faltan la fecha de viaje (llegada) o la de regreso (salida).' };
    if (f.salida < f.llegada) return { error: 'El regreso es anterior al viaje.' };
    const he = x.horasExtra == null || String(x.horasExtra).trim() === '' ? null : Number(String(x.horasExtra).replace(',', '.'));
    if (he != null && !(he >= 0)) return { error: 'Las horas extra no son un número.' };
    f.horasExtra = he;
    const orden = [f.llegada, f.inicio, f.fin, f.salida].filter(Boolean);
    return { fila: f, aviso: orden.some((v, k) => k && v < orden[k - 1]) ? 'Las fechas no están en orden (viaje, inicio en obra, fin en obra, regreso).' : null };
  }
  return { leer, aIso, serialAIso, validarPersona, COLS };
});
