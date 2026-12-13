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
    const idx = {}; matriz[h].forEach((c, i) => { const n = norm(c); if (n.startsWith('codigo cat')) idx.cat = i; else if (n === 'categoria') idx.desc = i; else if (n === 'periodo') idx.per = i; else if (n === 'ipc') idx.ipc = i; else if (n === 'sueldo recibo') idx.sue = i; else if (n === 'copar') idx.cop = i; });
    const vistos = new Set(), todas = [];
    for (let i = h + 1; i < matriz.length; i++) {
      const r = matriz[i] || [], cat = r[idx.cat] == null ? '' : String(r[idx.cat]).trim(), per = aPeriodo(r[idx.per]);
      if (!cat || !per) continue;
      const sue = num(r[idx.sue]); if (sue == null || !(sue > 0)) { out.avisos.push('Fila ' + (i + 1) + ': ' + cat + ' ' + per + ' sin sueldo, se omite.'); continue; }
      if (hoy && per > hoy) { out.ignoradasFuturas++; continue; }
      const k = cat + '|' + per; if (vistos.has(k)) { out.avisos.push('Fila ' + (i + 1) + ': ' + cat + ' ' + per + ' está repetida, se toma la primera.'); continue; } vistos.add(k);
      todas.push({ grupo: 'administrativo', categoria: cat, descripcion: idx.desc != null && r[idx.desc] != null ? String(r[idx.desc]).trim() : '', periodo: per, sueldo_recibo: Math.round(sue * 100) / 100, copar: num(r[idx.cop]) == null ? 0 : Math.round(num(r[idx.cop]) * 100) / 100, ipc: num(r[idx.ipc]) });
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

  /** Categoría de Tango (descripción) → categoría de la escala (código de Tango). Con el catálogo busca por descripción (si es ambigua, null); sin catálogo usa reglas para administrativos. null si no se puede deducir. */
  function categoriaEscalaDeTango(desc, catalogo) {
    if (catalogo && catalogo.length) { const k = clave(desc), m = [...new Set(catalogo.filter(c => clave(c.descripcion) === k).map(c => c.codigo))]; return m.length === 1 ? m[0] : null; }
    const d = clave(desc), r = /^(AVANZADO|COORDINACION|INTERMEDIO) (I|II|III|IV|V)$/.exec(d);
    if (r) return { AVANZADO: 'AVZ', COORDINACION: 'COO', INTERMEDIO: 'INT' }[r[1]] + ' ' + r[2];
    return { PRINCIPIANTE: 'PPT', TRAINEE: 'TRA' }[d] || null;
  }

  /* ---------------- catálogo de categorías de Tango ---------------- */
  const singular = d => { const p = clave(d).split(' '); p[0] = p[0].endsWith('CIONES') ? p[0].slice(0, -2) : p[0].length > 3 && p[0].endsWith('S') ? p[0].slice(0, -1) : p[0]; return p.join(' '); };
  /** Hoja «Traducción de categorías» (una por empresa): Código de convenio, Código, Descripción, Código de categoría de referencia, Unidad de expresión, Sueldo. → { filas:[{ convenio, codigo, descripcion, unidad, valor, referencia }], errores } */
  function leerCatalogoTango(matriz) {
    const out = { filas: [], errores: [] }, h = matriz.findIndex(r => { const n = (r || []).map(norm); return n.includes('codigo') && n.includes('descripcion') && n.some(c => c.startsWith('unidad de expresion')); });
    if (h < 0) { out.errores.push('No encontré las columnas «Código», «Descripción» y «Unidad de expresión».'); return out; }
    const ix = {}; matriz[h].forEach((c, i) => { const n = norm(c); if (n === 'codigo de convenio') ix.conv = i; else if (n === 'codigo') ix.cod = i; else if (n === 'descripcion') ix.desc = i; else if (n.startsWith('codigo de categoria de ref')) ix.ref = i; else if (n.startsWith('unidad de expresion')) ix.uni = i; else if (n === 'sueldo') ix.val = i; });
    const vistos = new Set();
    for (let i = h + 1; i < matriz.length; i++) {
      const r = matriz[i] || [], cod = r[ix.cod] == null ? '' : String(r[ix.cod]).trim(), desc = r[ix.desc] == null ? '' : String(r[ix.desc]).trim(); if (!cod || !desc) continue;
      if (vistos.has(cod)) continue; vistos.add(cod); const u = norm(r[ix.uni]);
      out.filas.push({ convenio: r[ix.conv] == null ? null : String(r[ix.conv]).trim(), codigo: cod, descripcion: desc, unidad: u.includes('horari') ? 'horario' : u.includes('mensual') ? 'mensual' : null, valor: num(r[ix.val]), referencia: r[ix.ref] == null || r[ix.ref] === '' ? null : String(r[ix.ref]).trim() });
    }
    if (!out.filas.length) out.errores.push('La hoja no tiene categorías.');
    return out;
  }
  /** Traduce las categorías de los Excel de sueldos al código de Tango. catalogo: [{ codigo, descripcion, unidad }]. → { filas (con categoria = código de Tango), sinTraduccion:[texto], sospechosas }. */
  function traducir(res, catalogo) {
    const porCod = new Map(catalogo.map(c => [clave(c.codigo), c])), porDesc = new Map();
    for (const c of catalogo) { const k = clave(c.descripcion), x = porDesc.get(k); porDesc.set(k, x === undefined ? c : x && clave(x.codigo) === clave(c.codigo) ? x : null); }   // la misma descripción con el mismo código en las dos empresas no es ambigua
    const sin = new Set(), filas = [];
    for (const f of res.filas) {
      const hor = f.grupo === 'operario'; let c = null;
      if (!hor) c = porCod.get(clave(f.categoria)) || (f.descripcion && (porDesc.get(clave(f.descripcion)) || porDesc.get(singular(f.descripcion)))) || null;
      else c = porDesc.get(clave(f.categoria)) || porCod.get(clave(f.categoria)) || null;
      if (!c) { sin.add(f.categoria); continue; }
      const g = { ...f, categoria: c.codigo, categoriaOrigen: f.categoria }; if (g.sospechosa && /^La categoría/.test(g.sospechosa)) delete g.sospechosa; filas.push(g);
    }
    return { ...res, filas, sinTraduccion: [...sin], sospechosas: filas.filter(f => f.sospechosa).map(f => ({ categoria: f.categoria, periodo: f.periodo, motivo: f.sospechosa })) };
  }
  /** Control: el valor de cada categoría en Tango contra la escala vigente. empresa '4H': mensual = bruto (= sueldo de recibo ÷ 0,83); '4H_OC': mensual = coparticipación; horario = valor por hora.
   *  → [{ empresa, codigo, descripcion, unidad, tango, escala, diferencia, estado }] estado: ok · tango_atrasado · tango_adelantado · sin_escala · no_aplica (valores de relleno de Tango, 10 o menos) */
  function controlTango(catalogo, escCat, periodo, neto) {
    neto = neto || 0.83; const out = [];
    for (const c of catalogo) {
      const v = Number(c.valor); if (!(v > 10)) { out.push({ empresa: c.empresa, codigo: c.codigo, descripcion: c.descripcion, unidad: c.unidad, tango: v || null, escala: null, diferencia: null, estado: 'no_aplica' }); continue; }
      const grupo = c.unidad === 'horario' ? 'operario' : 'administrativo', f = vigente(escCat, grupo, c.codigo, periodo);
      let e = null; if (f) e = grupo === 'operario' ? Number(f.valor_hora) : c.empresa === '4H' ? Number(f.sueldo_recibo) / neto : Number(f.copar);
      const tol = c.unidad === 'horario' ? 0.02 : 2, d = e == null ? null : Math.round((v - e) * 100) / 100;
      out.push({ empresa: c.empresa, codigo: c.codigo, descripcion: c.descripcion, unidad: c.unidad, tango: v, escala: e == null ? null : Math.round(e * 100) / 100, diferencia: d, estado: e == null ? 'sin_escala' : Math.abs(d) <= tol ? 'ok' : d < 0 ? 'tango_atrasado' : 'tango_adelantado' });
    }
    return out;
  }

  /* ---------------- adicional por hora de operarios (tabla AACFA del libro de bonos) ---------------- */
  /** Hoja «AACFA»: columnas Periodo, Código (de Tango) y AACFA (adicional por hora). → { filas:[{ categoria, periodo, adicional_hora }], errores, avisos } */
  function leerAacfa(matriz) {
    const out = { filas: [], errores: [], avisos: [] }, h = matriz.findIndex(r => { const n = (r || []).map(norm); return n.includes('periodo') && n.includes('codigo') && n.includes('aacfa'); });
    if (h < 0) { out.errores.push('No encontré las columnas «Periodo», «Código» y «AACFA» (hoja «AACFA»).'); return out; }
    const ix = {}; matriz[h].forEach((c, i) => { const n = norm(c); if (n === 'periodo') ix.per = i; else if (n === 'codigo') ix.cod = i; else if (n === 'aacfa') ix.val = i; });
    const vistos = new Set();
    for (let i = h + 1; i < matriz.length; i++) {
      const r = matriz[i] || [], cod = r[ix.cod] == null ? '' : String(r[ix.cod]).trim(), per = aPeriodo(r[ix.per]), v = num(r[ix.val]); if (!cod && !per) continue;
      if (!cod || !per || v == null || v < 0) { out.avisos.push('Fila ' + (i + 1) + ': datos incompletos, se omite.'); continue; }
      const k = cod + '|' + per; if (vistos.has(k)) continue; vistos.add(k); out.filas.push({ categoria: cod, periodo: per, adicional_hora: Math.round(v * 10000) / 10000 });
    }
    if (!out.filas.length) out.errores.push('La hoja no tiene valores.');
    return out;
  }
  /** Presentismo vigente de una categoría de operarios: el del mes o el último anterior que tenga valor (un mes sin presentismo no corta la cadena) → { valor, periodo } o null. */
  function presentismoVigente(filas, categoria, periodo) {
    let mejor = null; const cat = clave(categoria);
    for (const f of filas) if (f.grupo === 'operario' && f.presentismo != null && f.presentismo !== '' && Number.isFinite(Number(f.presentismo)) && clave(f.categoria) === cat && f.periodo <= periodo && (!mejor || f.periodo > mejor.periodo)) mejor = f;
    return mejor ? { valor: Number(mejor.presentismo), periodo: mejor.periodo } : null;
  }

  /** Adicional por hora vigente de una categoría: el del mes o el último anterior → fila o null. */
  function vigenteAdicional(filas, categoria, periodo) {
    let mejor = null; const c = clave(categoria);
    for (const f of filas) if (clave(f.categoria) === c && f.periodo <= periodo && (!mejor || f.periodo > mejor.periodo)) mejor = f;
    return mejor;
  }

  /* ---------------- actualización mensual ---------------- */
  /** Redondea x al múltiplo más cercano de u (1000 para administrativos, 0,01 para UOM). */
  function redondear(x, u) { u = u > 0 ? u : 0.01; return Number((Math.round(x / u) * u).toFixed(4)); }
  /**
   * Propone los valores de un mes nuevo: cada categoría del grupo × (1 + pct) sobre el mes anterior o sobre un mes base (según lo que fije el sindicato o el IPC).
   * o: { grupo, escCat, adic, mes:'AAAA-MM', pct (0,05 = 5 %), base:'ant'|'mes', mesBase, unidad }
   * → { filas:[administrativo { categoria, anteriorSueldo, anteriorCopar, sueldo_recibo, copar } · operario { categoria, anterior, valor_hora, adicional, presentismo }], sinFuente:[categorías sin valor en el mes de partida], fuente }
   */
  function proponerMes(o) {
    const fuente = o.base === 'mes' && o.mesBase ? o.mesBase : mesAnterior(o.mes), f = 1 + (Number(o.pct) || 0), u = o.unidad > 0 ? o.unidad : (o.grupo === 'operario' ? 0.01 : 1000);
    const cats = [...new Set(o.escCat.filter(x => x.grupo === o.grupo).map(x => x.categoria))].sort(), out = { filas: [], sinFuente: [], fuente };
    for (const c of cats) {
      const src = vigente(o.escCat, o.grupo, c, fuente); if (!src) { out.sinFuente.push(c); continue; }
      if (o.grupo === 'operario') {
        const prev = presentismoVigente(o.escCat, c, mesAnterior(o.mes)), ad = vigenteAdicional(o.adic || [], c, o.mes);
        out.filas.push({ categoria: c, anterior: Number(src.valor_hora), valor_hora: redondear(Number(src.valor_hora) * f, u), adicional: ad ? Number(ad.adicional_hora) : null, presentismo: prev ? prev.valor : null });
      } else out.filas.push({ categoria: c, anteriorSueldo: src.sueldo_recibo == null ? null : Number(src.sueldo_recibo), anteriorCopar: Number(src.copar) || 0, sueldo_recibo: src.sueldo_recibo == null ? null : redondear(Number(src.sueldo_recibo) * f, u), copar: redondear((Number(src.copar) || 0) * f, u) });
    }
    return out;
  }

  /**
   * IPC acumulado de los 3 meses anteriores al mes que se actualiza (índice del mes anterior ÷ índice de 4 meses antes − 1: ya es compuesto).
   * indices: [{ periodo:'AAAA-MM', nacional }] · mes: 'AAAA-MM' → { pct (fracción), desde, hasta, base, final } o null si falta algún índice. ES UNA PROPUESTA: RRHH puede forzar otro %.
   */
  function ipcTrimestral(indices, mes) {
    const por = new Map(indices.map(i => [i.periodo, Number(i.nacional)])), fin = mesAnterior(mes), ini = mesAnterior(mesAnterior(mesAnterior(fin)));
    const a = por.get(ini), b = por.get(fin); if (!(a > 0) || !(b > 0)) return null;
    return { pct: b / a - 1, desde: mesAnterior(mesAnterior(fin)), hasta: fin, base: a, final: b };
  }
  return { ipcTrimestral, redondear, proponerMes, leerAacfa, vigenteAdicional, presentismoVigente, leerAdmin, leerUom, vigente, aPeriodo, clave, categoriaEscalaDeTango, mesAnterior, leerCatalogoTango, traducir, controlTango };
});
