/* ==========================================================================
   RRHH · escala de los jornalizados de Neuquén (NQN). Lógica pura, sin DOM.
   Se liquida por quincena: el jornal EFECTIVO sube con la paritaria UOM; el RECIBO sale de la liquidación de Tango.
   · leer(matResumen, matHoja1) — lee la hoja «Resumen Quincenal» (y, si está, «Hoja1» con la base) →
       { meses:[{ periodo, jornal_efectivo }], quincenas:[{ periodo, quincena, dias, jornal_base, neto_recibo, neto_efectivo, personas }],
         base:{ recibo, efectivo, dias } | null, avisos, errores }
     Del detalle por empleado solo se CUENTAN las personas por quincena: no se lee ni nombre, ni legajo, ni importes individuales.
   · derivar(jornal, dias) — valor hora (jornal / 8), hora extra al 50 % y lo que sale una quincena de 10 / 11 / 12 días.
   · variaciones(filas) — % de cada mes contra el anterior.
   · comparar(leido, estado) — qué cambiaría contra lo que ya tiene la app: [{ tabla, clave, campo, antes, despues, estado }] (nuevo · cambia · igual).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHNqn = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const num = x => { if (x === '' || x == null) return null; const n = typeof x === 'number' ? x : Number(String(x).replace(/[^\d,.\-]/g, '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const r2 = x => Math.round(x * 100) / 100;
  const DIAS_BASE = 11, HS_DIA = 8;

  const mesDe = v => { const m = /^(\d{4})-(\d{2})$/.exec(String(v == null ? '' : v).trim()); return m && +m[2] >= 1 && +m[2] <= 12 ? v.trim() : null; };
  const quinDe = v => { const m = /^(\d{4}-\d{2})\s*([12])\s*Q$/i.exec(String(v == null ? '' : v).trim()); return m && mesDe(m[1]) ? { periodo: m[1], quincena: +m[2] } : null; };

  function leer(mat, matHoja1, hoy) {
    const out = { meses: [], quincenas: [], base: null, avisos: [], errores: [] };
    if (!mat) { out.errores.push('No encuentro la hoja «Resumen Quincenal».'); return out; }
    const hq = mat.findIndex(r => (r || []).some(c => norm(c) === 'quincena') && (r || []).some(c => norm(c).startsWith('jornal base')));
    if (hq < 0) { out.errores.push('«Resumen Quincenal»: no encuentro la tabla «Quincena · Jornal Base».'); return out; }
    const t = (mat[hq] || []).map(norm), ix = k => t.findIndex(c => c.startsWith(k));
    const iQ = ix('quincena'), iD = ix('dias'), iJ = ix('jornal base'), iR = ix('neto recibo'), iE = ix('neto efectivo');
    const porQ = new Map();
    for (let i = hq + 1; i < mat.length; i++) {
      const r = mat[i] || [], q = quinDe(r[iQ]); if (!q) { if (out.quincenas.length) break; else continue; }
      const f = { periodo: q.periodo, quincena: q.quincena, dias: num(r[iD]), jornal_base: num(r[iJ]), neto_recibo: num(r[iR]), neto_efectivo: num(r[iE]), personas: 0 };
      out.quincenas.push(f); porQ.set(q.periodo + '|' + q.quincena, f);
    }
    const hm = mat.findIndex((r, i) => i > hq && (r || []).some(c => norm(c) === 'mes') && (r || []).some(c => norm(c).startsWith('jornal base')));
    if (hm >= 0) {
      const tm = (mat[hm] || []).map(norm), iM = tm.indexOf('mes'), iJm = tm.findIndex(c => c.startsWith('jornal base'));
      for (let i = hm + 1; i < mat.length; i++) { const r = mat[i] || [], p = mesDe(r[iM]), j = num(r[iJm]); if (!p) { if (out.meses.length) break; else continue; } if (j != null && j > 0) out.meses.push({ periodo: p, jornal_efectivo: r2(j) }); }
    } else {                                   // sin tabla mensual: el valor del último quincena de cada mes
      const ult = new Map(); for (const q of out.quincenas) if (q.jornal_base > 0) ult.set(q.periodo, q.jornal_base);
      for (const [p, j] of ult) out.meses.push({ periodo: p, jornal_efectivo: r2(j) });
      out.avisos.push('No encontré la tabla «Por mes»: tomé el jornal de la última quincena de cada mes.');
    }
    const hd = mat.findIndex(r => (r || []).some(c => norm(c).startsWith('detalle por empleado')));       // solo se cuentan filas por quincena
    if (hd >= 0) for (let i = hd + 1; i < mat.length; i++) { const q = quinDe((mat[i] || [])[iQ]); if (q && porQ.has(q.periodo + '|' + q.quincena)) porQ.get(q.periodo + '|' + q.quincena).personas++; }
    if (hoy) { out.meses = out.meses.filter(m => m.periodo <= hoy); out.quincenas = out.quincenas.filter(q => q.periodo <= hoy); }
    if (matHoja1) {
      const f = (txt) => { const r = matHoja1.find(x => (x || []).some(c => norm(c) === txt)); return r ? num(r.find(c => typeof c === 'number')) : null; };
      const rec = f('recibo'), efe = f('efectivo'); if (rec != null && efe != null) out.base = { recibo: rec, efectivo: efe, dias: DIAS_BASE };
    } else out.avisos.push('No encontré «Hoja1» con la base (recibo / efectivo de 11 días): la escala se carga sin el recibo de referencia.');
    if (!out.meses.length) out.errores.push('No encontré jornales por mes.');
    out.meses.sort((a, b) => a.periodo < b.periodo ? -1 : 1);
    return out;
  }

  function derivar(jornal, dias) {
    const j = Number(jornal); if (!Number.isFinite(j)) return {};
    const vh = j / HS_DIA, d = dias || DIAS_BASE;
    return { valor_hora: vh, hora_extra_50: vh * 1.5, quincena: j * d, q10: j * 10, q11: j * 11, q12: j * 12 };
  }

  /** filas ordenadas por periodo: agrega pct = valor / valor anterior − 1 (null en la primera) */
  function variaciones(filas, campo) {
    const o = [...filas].sort((a, b) => a.periodo < b.periodo ? -1 : 1); let ant = null;
    return o.map(f => { const v = Number(f[campo]), pct = ant && Number.isFinite(v) ? v / ant - 1 : null; if (Number.isFinite(v)) ant = v; return Object.assign({}, f, { pct }); });
  }

  function comparar(leido, estado) {
    const e = estado || {}, filas = [];
    const hay = (a, d, dec) => a == null ? 'nuevo' : Math.abs(Number(a) - d) < Math.pow(10, -dec) / 2 ? 'igual' : 'cambia';
    const add = (tabla, clave, campo, a, d, dec) => { if (d == null) return; filas.push({ tabla, clave, campo, antes: a == null ? null : Number(a), despues: d, estado: hay(a, d, dec) }); };
    const pm = new Map((e.meses || []).map(x => [x.periodo, x])), pq = new Map((e.quincenas || []).map(x => [x.periodo + '|' + x.quincena, x]));
    leido.meses.forEach((m, i) => {
      const x = pm.get(m.periodo);
      add('mes', m.periodo, 'jornal_efectivo', x && x.jornal_efectivo, m.jornal_efectivo, 2);
      if (i === 0 && leido.base) { add('mes', m.periodo, 'recibo_quincenal_ref', x && x.recibo_quincenal_ref, leido.base.recibo, 2); add('mes', m.periodo, 'efectivo_quincenal_ref', x && x.efectivo_quincenal_ref, leido.base.efectivo, 2); }
    });
    for (const q of leido.quincenas) {
      const k = q.periodo + ' ' + q.quincena + 'Q', x = pq.get(q.periodo + '|' + q.quincena);
      add('quincena', k, 'dias', x && x.dias, q.dias, 0); add('quincena', k, 'jornal_base', x && x.jornal_base, q.jornal_base, 2);
      add('quincena', k, 'neto_recibo', x && x.neto_recibo, q.neto_recibo, 0); add('quincena', k, 'neto_efectivo', x && x.neto_efectivo, q.neto_efectivo, 0);
      add('quincena', k, 'personas', x && x.personas, q.personas, 0);
    }
    return filas;
  }
  return { leer, derivar, variaciones, comparar, DIAS_BASE, HS_DIA };
});
