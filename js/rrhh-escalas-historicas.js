/* ==========================================================================
   RRHH · escalas por categoría y mes: lectura de los Excel de sueldos y búsqueda del valor vigente. Lógica pura, sin DOM.
   · leerAdmin(matriz, hoy)  — hoja «SUE Adm.» (Código Cat., Periodo AAAAMM, IPC, Sueldo Recibo, Copar) → filas del grupo «administrativo».
   · leerUom(matriz, hoy)    — hoja «Valor Diario» (categoría en la columna A y una columna de valor por mes, con su columna «%») → filas del grupo «operario» (valor por hora).
   · vigente(filas, grupo, categoria, periodo) — el valor del mes o el último anterior.
   Una fila sospechosa NO se carga por defecto: un cambio de pocos pesos sin IPC, o una categoría con un solo mes.
   No se lee ningún dato personal.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEscalasHist = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const clave = s => norm(s).toUpperCase();
  const num = x => { if (x == null || x === '') return null; const n = typeof x === 'number' ? x : Number(String(x).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  /** 202504 · '202504' · '2025-04' · Date · serie de Excel → 'AAAA-MM' (o null). */
  function aPeriodo(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : v.getFullYear() + '-' + pad(v.getMonth() + 1);
    if (typeof v === 'number') {
      if (v >= 190001 && v <= 299912 && Number.isInteger(v) && v % 100 >= 1 && v % 100 <= 12) return Math.floor(v / 100) + '-' + pad(v % 100);
      if (v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1); }
      return null;
    }
    const t = String(v).trim(); let m = /^(\d{4})-?(\d{2})/.exec(t); if (m && +m[2] >= 1 && +m[2] <= 12) return m[1] + '-' + m[2];
    m = /^(\d{1,2})\/(\d{4})$/.exec(t); return m && +m[1] >= 1 && +m[1] <= 12 ? m[2] + '-' + pad(m[1]) : null;
  }
  const mesAnterior = p => { const [y, m] = p.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + pad(m - 1); };
  const resultado = () => ({ filas: [], errores: [], avisos: [], sospechosas: [], ignoradasFuturas: 0 });

  /** Marca como sospechosas las filas que cambian unos pesos sin IPC (campo = 'sueldo_recibo' | 'valor_hora') y las categorías con un solo mes. Devuelve las filas ordenadas. */
  function revisar(filas, campo, out) {
    const por = new Map(); for (const f of filas) { if (!por.has(f.categoria)) por.set(f.categoria, []); por.get(f.categoria).push(f); }
    for (const [cat, fs] of por) {
      fs.sort((a, b) => a.periodo.localeCompare(b.periodo));
      if (fs.length === 1 && por.size > 1) { fs[0].sospechosa = 'La categoría ' + cat + ' tiene un solo mes cargado'; continue; }
      for (let i = 1; i < fs.length; i++) {
        const d = Math.abs(fs[i][campo] - fs[i - 1][campo]);
        if (d > 0 && d <= 5 && !(fs[i].ipc > 0)) fs[i].sospechosa = 'Cambia ' + d.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' pesos respecto del mes anterior sin IPC';
      }
    }
    for (const f of filas) if (f.sospechosa) out.sospechosas.push({ categoria: f.categoria, periodo: f.periodo, motivo: f.sospechosa });
  }

  function leerAdmin(matriz, hoy) {
    const out = resultado(), h = matriz.findIndex(r => { const n = (r || []).map(norm); return n.some(c => c.startsWith('codigo cat')) && n.includes('periodo') && n.some(c => c === 'sueldo recibo'); });
    if (h < 0) { out.errores.push('No encontré las columnas «Código Cat.», «Periodo» y «Sueldo Recibo» (hoja «SUE Adm.»).'); return out; }
    const idx = {}; matriz[h].forEach((c, i) => { const n = norm(c); if (n.startsWith('codigo cat')) idx.cat = i; else if (n === 'periodo') idx.per = i; else if (n === 'ipc') idx.ipc = i; else if (n === 'sueldo recibo') idx.sue = i; else if (n === 'copar') idx.cop = i; });
    const vistos = new Set(), todas = [];
    for (let i = h + 1; i < matriz.length; i++) {
      const r = matriz[i] || [], cat = r[idx.cat] == null ? '' : String(r[idx.cat]).trim(), per = aPeriodo(r[idx.per]);
      if (!cat || !per) continue;
      const sue = num(r[idx.sue]); if (sue == null || !(sue > 0)) { out.avisos.push('Fila ' + (i + 1) + ': ' + cat + ' ' + per + ' sin sueldo, se omite.'); continue; }
      if (hoy && per > hoy) { out.ignoradasFuturas++; continue; }
      const k = cat + '|' + per; if (vistos.has(k)) { out.avisos.push('Fila ' + (i + 1) + ': ' + cat + ' ' + per + ' está repetida, se toma la primera.'); continue; } vistos.add(k);
      todas.push({ grupo: 'administrativo', categoria: cat, periodo: per, sueldo_recibo: Math.round(sue * 100) / 100, copar: num(r[idx.cop]) == null ? 0 : Math.round(num(r[idx.cop]) * 100) / 100, ipc: num(r[idx.ipc]) });
    }
    revisar(todas, 'sueldo_recibo', out); out.filas = todas;
    if (!todas.length) out.errores.push('La hoja no tiene filas con categoría, período y sueldo.');
    return out;
  }

  function leerUom(matriz, hoy) {
    const out = resultado(), h = matriz.findIndex(r => (r || []).some(c => norm(c).startsWith('descripcion de categoria')));
    if (h < 0) { out.errores.push('No encontré la columna «Descripción de categoría» (hoja «Valor Diario»).'); return out; }
    const enc = matriz[h], cols = [];
    enc.forEach((c, i) => { const p = c == null || c === '' || String(c).trim() === '%' ? null : (typeof c === 'string' && norm(c) === 'sueldo' ? null : aPeriodo(c)); if (p && /^\d{4}-\d{2}$/.test(p) && i > 0) cols.push({ i, periodo: p }); });
    const colBase = enc.findIndex(c => norm(c) === 'sueldo'); if (!cols.length) { out.errores.push('No encontré columnas de meses.'); return out; }
    if (colBase >= 0) cols.unshift({ i: colBase, periodo: mesAnterior(cols[0].periodo), base: true });
    const todas = [];
    for (let i = h + 1; i < matriz.length; i++) {
      const r = matriz[i] || [], cat = r[0] == null ? '' : clave(r[0]); if (!cat || typeof r[0] === 'number') continue;
      let alguno = false;
      for (const c of cols) {
        const v = num(r[c.i]); if (v == null || !(v > 0)) continue;
        if (hoy && c.periodo > hoy) { out.ignoradasFuturas++; continue; }
        alguno = true; todas.push({ grupo: 'operario', categoria: cat, periodo: c.periodo, valor_hora: Math.round(v * 10000) / 10000, base: !!c.base });
      }
      if (!alguno) out.avisos.push('Fila ' + (i + 1) + ': «' + cat + '» no tiene valores.');
    }
    if (cols[0].base) out.avisos.push('La columna «Sueldo» se tomó como el valor de ' + cols[0].periodo + ' (el mes anterior al primero con fecha). Confirmalo.');
    revisar(todas, 'valor_hora', out); out.filas = todas;
    if (!todas.length) out.errores.push('La hoja no tiene valores.');
    return out;
  }

  /** Valor del mes o el último anterior: filas = [{grupo, categoria, periodo, …}] → fila o null. */
  function vigente(filas, grupo, categoria, periodo) {
    let mejor = null; const cat = grupo === 'operario' ? clave(categoria) : String(categoria == null ? '' : categoria).trim();
    for (const f of filas) if (f.grupo === grupo && (grupo === 'operario' ? clave(f.categoria) : f.categoria) === cat && f.periodo <= periodo && (!mejor || f.periodo > mejor.periodo)) mejor = f;
    return mejor;
  }

  /** Categoría de Tango (descripción) → categoría de la escala de administrativos (código). null si no se puede deducir. */
  function categoriaEscalaDeTango(desc) {
    const d = clave(desc), r = /^(AVANZADO|COORDINACION|INTERMEDIO) (I|II|III|IV|V)$/.exec(d);
    if (r) return { AVANZADO: 'AVZ', COORDINACION: 'COO', INTERMEDIO: 'INT' }[r[1]] + ' ' + r[2];
    return { PRINCIPIANTE: 'PPT', TRAINEE: 'TRA' }[d] || null;
  }
  return { leerAdmin, leerUom, vigente, aPeriodo, clave, categoriaEscalaDeTango, mesAnterior };
});
