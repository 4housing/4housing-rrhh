/* ==========================================================================
   RRHH · coparticipación de operarios sobre la facturación. Lógica pura, sin DOM.
   Cada persona cobra  coeficiente de su categoría de coparticipación × base del mes en pesos.
   Base del mes en pesos = (facturación proyectada del mes en dólares + ajuste) × tipo de cambio de cierre.
   · leerBase(matriz)  — hoja COPAR del Excel de base de cálculo: proyecto, concepto y un importe en dólares por mes → filas largas.
   · baseUsd(filas, mes, ajuste) · calcular(o) — copar de cada persona.
   El redondeo a miles NO se hace acá: Tango lo hace sobre el total no remunerativo de cada persona (concepto «Redondeo»).
   No se leen ni guardan datos personales (solo legajos).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHCopar = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const clave = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const num = x => { if (x == null || x === '') return null; const n = typeof x === 'number' ? x : Number(String(x).replace(/[^\d,.\-]/g, '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const aPeriodo = v => {
    if (v instanceof Date) return isNaN(v) ? null : v.getFullYear() + '-' + pad(v.getMonth() + 1);
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1); }
    const m = /^(\d{4})-(\d{2})/.exec(String(v == null ? '' : v).trim()); return m && +m[2] >= 1 && +m[2] <= 12 ? m[1] + '-' + m[2] : null;
  };
  const fechaIso = v => {
    if (v instanceof Date) return isNaN(v) || v.getFullYear() < 1990 ? null : v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v == null ? '' : v).trim()); return m ? m[0] : null;
  };
  /** Hoja COPAR: fila de encabezados con PROYECTO y CONCEPTO y, a la derecha de TOTAL, una columna por mes (fecha de fin de mes). → { filas:[{ proyecto, concepto, mes, usd, orden, f_inicio }], totales:[{ proyecto, concepto, total_usd }] (la columna TOTAL), errores, avisos } (orden = posición del renglón en la hoja; f_inicio = columna F. INICIO) */
  function leerBase(matriz) {
    const out = { filas: [], errores: [], avisos: [] }, h = matriz.findIndex(r => { const n = (r || []).map(clave); return n.includes('PROYECTO') && n.includes('CONCEPTO'); });
    if (h < 0) { out.errores.push('No encontré las columnas «PROYECTO» y «CONCEPTO» (hoja COPAR).'); return out; }
    const enc = matriz[h], cols = []; enc.forEach((c, i) => { const p = aPeriodo(c); if (p && i >= 3) cols.push({ i, mes: p }); });
    if (!cols.length) { out.errores.push('No encontré columnas de meses.'); return out; }
    const vistos = new Set(), orden = new Map(), totales = new Map();
    for (let i = h + 1; i < matriz.length; i++) {
      const r = matriz[i] || [], pro = r[0] == null ? '' : String(r[0]).trim(), con = r[1] == null ? '' : String(r[1]).trim();
      if ([r[1], r[3]].some(x => typeof x === 'string' && (/^\s*T\.?C\.?\s*$/i.test(x) || /BASE/i.test(x)))) break;   // desde la fila del tipo de cambio y la base empiezan los totales
      if (!pro || pro === '-' || !con || con === '-') continue;
      const lk = pro + '|' + con; if (!orden.has(lk)) orden.set(lk, orden.size + 1); const tot = num(r[3]); if (tot != null && tot !== 0 && !totales.has(lk)) totales.set(lk, Math.round(tot * 100) / 100);
      for (const c of cols) {
        const v = num(r[c.i]); if (v == null || v === 0) continue; const k = pro + '|' + con + '|' + c.mes;
        if (vistos.has(k)) { out.avisos.push('Fila ' + (i + 1) + ': ' + pro + ' / ' + con + ' / ' + c.mes + ' está repetido, se suma.'); out.filas.find(f => f.proyecto + '|' + f.concepto + '|' + f.mes === k).usd += v; continue; }
        vistos.add(k); out.filas.push({ proyecto: pro, concepto: con, mes: c.mes, usd: Math.round(v * 100) / 100, orden: orden.get(lk), f_inicio: fechaIso(r[2]) });
      }
    }
    if (!out.filas.length) out.errores.push('La hoja no tiene importes por mes.');
    out.totales = [...totales].map(([k, v]) => { const i = k.indexOf('|'); return { proyecto: k.slice(0, i), concepto: k.slice(i + 1), total_usd: v }; });
    return out;
  }
  /** Redondea al múltiplo más cercano de la unidad (por defecto 1.000); la mitad sube: 91.600 → 92.000, 91.500 → 92.000, 91.400 → 91.000. */
  const redondearA = (x, u) => { u = u > 0 ? u : 1000; return Math.floor(Number(x) / u + 0.5 + 1e-9) * u; };
  const baseUsd = (filas, mes, ajuste) => Math.round((filas.filter(f => f.mes === mes).reduce((s, f) => s + Number(f.usd), 0) + (Number(ajuste) || 0)) * 100) / 100;
  /**
   * o: { filas (proyección), mes, estado ('liquida'|'impago'), tc, ajusteUsd, coefs: { categoria: fracción }, personas: [{ legajo, categoria }] }
   * → { baseUsd, tc, baseArs, liquida, filas:[{ legajo, categoria, coef, importe, redondeado }], total, totalRedondeado, sinCategoria:[legajo] } (redondeado = importe cerrado en miles; o.unidadRedondeo lo cambia)
   * Un mes «impago» no liquida (importe 0): los dólares se pasan a mano al mes en que se paguen (ajuste).
   */
  function calcular(o) {
    const usd = baseUsd(o.filas, o.mes, o.ajusteUsd), tc = Number(o.tc) > 0 ? Number(o.tc) : null, ars = tc ? usd * tc : null, liquida = o.estado !== 'impago' && ars != null;
    const cf = new Map(Object.entries(o.coefs || {}).map(([k, v]) => [clave(k), Number(v)])), filas = [], sin = [];
    for (const p of o.personas) { const c = cf.get(clave(p.categoria)); if (c == null) { sin.push(p.legajo); continue; } const importe = liquida ? c * ars : 0; filas.push({ legajo: p.legajo, categoria: p.categoria, coef: c, importe, redondeado: redondearA(importe, o.unidadRedondeo) }); }
    return { baseUsd: usd, tc, baseArs: ars, liquida, filas, total: filas.reduce((s, f) => s + f.importe, 0), totalRedondeado: filas.reduce((s, f) => s + f.redondeado, 0), sinCategoria: sin };
  }

  /** Texto de una celda → número. Acepta «USD 1.234,56», «1234,56», «$ 1.540», «-32.000» y «25 %» (porcentaje del total del renglón). null si está vacío; NaN si no se entiende o si pide % sin total. */
  function parseUsd(t, total) {
    if (t == null) return null; let s = String(t).trim(); if (s === '') return null; const pct = /%\s*$/.test(s); s = s.replace(/usd|u\$s|us\$|\$|%/gi, '').replace(/\s/g, ''); let neg = false;
    if (s.startsWith('-')) { neg = true; s = s.slice(1); } else if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (!/^[\d.,]+$/.test(s)) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    let n = Number(s); if (!Number.isFinite(n)) return NaN; if (pct) { if (!total || !Number.isFinite(Number(total))) return NaN; n = Number(total) * n / 100; }   // el total de un ajuste puede ser negativo
    return Math.round((neg ? -n : n) * 100) / 100;
  }
  /** Número → «USD 1.234,56» (siempre 2 decimales; negativos «-USD 32.000,00»). */
  const fmtUsd = n => (n == null || !Number.isFinite(Number(n)) ? '' : (Number(n) < 0 ? '-' : '') + 'USD ' + Math.abs(Number(n)).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  /** Control de un renglón: el total del contrato contra la suma de sus meses. → { estado:'ok'|'falta'|'excede'|'sin_total', dif (total − suma) } */
  function controlLinea(total, suma, tol) {
    if (total == null || !Number.isFinite(Number(total))) return { estado: 'sin_total', dif: null }; const d = Math.round((Number(total) - Number(suma)) * 100) / 100, t = tol == null ? 0.05 : tol;
    return { estado: Math.abs(d) <= t ? 'ok' : d > 0 ? 'falta' : 'excede', dif: d };
  }
  return { redondearA, leerBase, baseUsd, calcular, aPeriodo, clave, fechaIso, parseUsd, fmtUsd, controlLinea };
});
