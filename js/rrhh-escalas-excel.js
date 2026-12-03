/* ==========================================================================
   RRHH · carga de las escalas desde el Excel de RRHH («Escala Operarios» y «Escala Administrativos») con vista previa. Lógica pura, sin DOM.
   · leer(matOperarios, matAdmin, hoy) — lee las dos hojas →
       { operarios:[{ categoria, periodo, valor_hora, ipc }], acfa:[{ categoria, acfa, pres }], copar:[{ grupo, coef }],
         administrativos:[{ categoria, periodo, sueldo_recibo, copar, ipc }], ignoradasFuturas, avisos, errores }.
     «Escala Operarios»: fila de títulos «Concepto · Código recibo · Categoría 4H (recibo)» + un mes por columna con su «%» al lado (bruto UOM por hora);
       más abajo el bloque «ACFA / PRES» por categoría y, a la derecha, «COPAR EFECTIVO / COPOPE» (% de la facturación de cada grupo de copar: 0,00075 = 0,075 %).
     «Escala Administrativos»: un bloque de 8 columnas por mes (el mes AAAAMM está en la primera fila): Sueldo Recibo · % · Copar · % · Sue Total Neto · Bruto Recibo · · % de variación.
     Los meses posteriores a «hoy» (proyecciones) NO se cargan: se cuentan en ignoradasFuturas.
   · comparar(leido, estado) — qué cambiaría contra lo que ya tiene la app: [{ grupo, tipo, categoria, periodo, campo, antes, despues, estado }],
     estado: nuevo · cambia · igual · cerrado (mes cerrado: no se toca). estado = { escCat, adic, coefs:{ clave → fracción }, cierres:[{grupo,periodo}], periodoAcfa }.
   No se lee ningún dato personal: solo categorías, meses y valores de escala.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEscalasExcel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const cod = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
  const num = x => { if (x === '' || x == null) return null; const n = typeof x === 'number' ? x : Number(String(x).replace(/[^\d,.\-]/g, '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  /** serie de Excel, Date, 'AAAA-MM' o 202610 → 'AAAA-MM' (o null) */
  function periodo(v) {
    if (v instanceof Date) return isNaN(v) ? null : v.getFullYear() + '-' + pad(v.getMonth() + 1);
    if (typeof v === 'number') {
      if (Number.isInteger(v) && v >= 190001 && v <= 299912 && v % 100 >= 1 && v % 100 <= 12) return Math.floor(v / 100) + '-' + pad(v % 100);
      if (v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1); }
      return null;
    }
    const m = /^(\d{4})-?(\d{2})/.exec(String(v == null ? '' : v).trim()); return m && +m[2] >= 1 && +m[2] <= 12 ? m[1] + '-' + m[2] : null;
  }
  const redondear = (x, d) => Math.round(x * Math.pow(10, d)) / Math.pow(10, d);

  function leerOperarios(mat, hoy, out) {
    const h = mat.findIndex(r => (r || []).some(c => norm(c) === 'codigo recibo') && (r || []).some(c => norm(c) === 'concepto'));
    if (h < 0) { out.errores.push('«Escala Operarios»: no encuentro las columnas «Concepto» y «Código recibo».'); return; }
    const cab = mat[h], iCod = cab.findIndex(c => norm(c) === 'codigo recibo'), meses = [];
    cab.forEach((c, i) => { const p = periodo(c); if (p && i > iCod + 1 && typeof c !== 'string') meses.push({ i, p }); });
    if (!meses.length) { out.errores.push('«Escala Operarios»: no encuentro los meses en la fila de títulos.'); return; }
    let i = h + 1;
    for (; i < mat.length; i++) {                                      // bloque de valores por hora: hasta la primera fila sin código
      const r = mat[i] || [], c = cod(r[iCod]); if (!c) break;
      for (const m of meses) {
        const v = num(r[m.i]); if (v == null || !(v > 0)) continue;
        if (hoy && m.p > hoy) { out.ignoradasFuturas++; continue; }
        const pc = num(r[m.i + 1]);
        out.operarios.push({ categoria: c, descripcion: String(r[iCod + 1] == null ? '' : r[iCod + 1]).trim(), periodo: m.p, valor_hora: redondear(v, 4), ipc: pc == null ? null : redondear(pc, 5) });
      }
    }
    for (; i < mat.length; i++) {                                      // bloque «ACFA / PRES» y, a la derecha, «COPAR EFECTIVO / COPOPE»
      const r = mat[i] || [], t = (r || []).map(norm);
      const iA = t.indexOf('acfa'), iP = t.indexOf('pres');
      if (iA >= 0 && iP >= 0) out._acfa = { iA, iP };                  // fila de títulos del bloque ACFA / PRES (puede traer también la primera fila del copar)
      else if (out._acfa) { const c = cod(r[iCod]), a = num(r[out._acfa.iA]), p = num(r[out._acfa.iP]); if (c && (a != null || p != null)) out.acfa.push({ categoria: c, acfa: a, pres: p }); }
      const k = t.indexOf('copope'); if (k >= 0 && cod(r[k + 1]) && num(r[k + 2]) != null) out.copar.push({ grupo: cod(r[k + 1]), coef: num(r[k + 2]) });
    }
    delete out._acfa;
  }

  function leerAdmin(mat, hoy, out) {
    const h = mat.findIndex(r => (r || []).some(c => norm(c).startsWith('codigo cat')) && (r || []).some(c => norm(c) === 'sueldo recibo'));
    if (h < 0) { out.errores.push('«Escala Administrativos»: no encuentro las columnas «Código Cat.» y «Sueldo Recibo».'); return; }
    const cab = mat[h], bloques = [];
    cab.forEach((c, i) => { if (norm(c) === 'sueldo recibo') { const p = periodo(mat.slice(0, h).map(r => (r || [])[i]).find(v => periodo(v) && typeof v === 'number')); bloques.push({ i, p }); } });
    if (!bloques.length || bloques.some(b => !b.p)) { out.errores.push('«Escala Administrativos»: no encuentro el mes (AAAAMM) arriba de cada «Sueldo Recibo».'); return; }
    for (let i = h + 1; i < mat.length; i++) {
      const r = mat[i] || [], c = cod(r[0]); if (!c) continue;
      for (const b of bloques) {
        const s = num(r[b.i]); if (s == null || !(s > 0)) continue;
        if (hoy && b.p > hoy) { out.ignoradasFuturas++; continue; }
        const cp = num(r[b.i + 2]), v = num(r[b.i + 7]);
        out.administrativos.push({ categoria: c, descripcion: String(r[1] == null ? '' : r[1]).trim(), periodo: b.p, sueldo_recibo: redondear(s, 2), copar: cp == null ? 0 : redondear(cp, 2), ipc: v == null ? null : redondear(v, 5) });
      }
    }
  }

  function leer(matOp, matAdm, hoy) {
    const out = { operarios: [], acfa: [], copar: [], administrativos: [], ignoradasFuturas: 0, avisos: [], errores: [] };
    if (matOp) leerOperarios(matOp, hoy, out); else out.avisos.push('El archivo no tiene la hoja «Escala Operarios».');
    if (matAdm) leerAdmin(matAdm, hoy, out); else out.avisos.push('El archivo no tiene la hoja «Escala Administrativos».');
    if (!out.operarios.length && !out.administrativos.length && !out.errores.length) out.errores.push('No encontré valores de escala en el archivo.');
    return out;
  }

  const clave = s => cod(s);
  function comparar(leido, estado) {
    const e = estado || {}, filas = [];
    // La base puede tener la categoría como código (OP) o como descripción de la escala (OPERARIO): las dos se reconocen como la misma
    const alias = new Map(); for (const f of [...(leido.operarios || []), ...(leido.administrativos || [])]) { alias.set(clave(f.categoria), clave(f.categoria)); if (f.descripcion) alias.set(clave(f.descripcion), clave(f.categoria)); }
    const aCod = c => alias.get(clave(c)) || clave(c);
    const por = new Map((e.escCat || []).map(x => [x.grupo + '|' + aCod(x.categoria) + '|' + x.periodo, x]));
    const cerrado = (g, p) => (e.cierres || []).some(c => c.grupo === g && c.periodo === p);
    const hay = (antes, despues, dec) => antes == null ? 'nuevo' : Math.abs(Number(antes) - despues) < Math.pow(10, -dec) / 2 ? 'igual' : 'cambia';
    const add = (grupo, tipo, categoria, per, campo, antes, despues, dec, claveDb) => {
      const a = antes == null ? null : Number(antes), est = per && cerrado(grupo, per) && hay(a, despues, dec) !== 'igual' ? 'cerrado' : hay(a, despues, dec);
      filas.push({ grupo, tipo, categoria, claveDb: claveDb || categoria, periodo: per, campo, antes: a, despues, estado: est });
    };
    for (const f of leido.operarios || []) { const x = por.get('operario|' + clave(f.categoria) + '|' + f.periodo); add('operario', 'escala', f.categoria, f.periodo, 'valor_hora', x ? x.valor_hora : null, f.valor_hora, 2, x && x.categoria); }
    for (const f of leido.administrativos || []) {
      const x = por.get('administrativo|' + clave(f.categoria) + '|' + f.periodo);
      add('administrativo', 'escala', f.categoria, f.periodo, 'sueldo_recibo', x ? x.sueldo_recibo : null, f.sueldo_recibo, 0, x && x.categoria);
      add('administrativo', 'escala', f.categoria, f.periodo, 'copar', x ? x.copar : null, f.copar, 0, x && x.categoria);
    }
    const pa = e.periodoAcfa;
    if (pa) for (const f of leido.acfa || []) {
      const ad = (e.adic || []).find(x => aCod(x.categoria) === clave(f.categoria) && x.periodo === pa), x = por.get('operario|' + clave(f.categoria) + '|' + pa);
      if (f.acfa != null) add('operario', 'acfa', f.categoria, pa, 'adicional_hora', ad ? ad.adicional_hora : null, f.acfa, 2, ad && ad.categoria);
      if (f.pres != null) add('operario', 'pres', f.categoria, pa, 'presentismo', x ? x.presentismo : null, f.pres, 0, x && x.categoria);
    }
    for (const f of leido.copar || []) { const a = (e.coefs || {})[clave(f.grupo)] ?? null; add('operario', 'copar', f.grupo, null, 'coeficiente', a, f.coef, 6); }
    return filas;
  }
  return { leer, comparar, periodo };
});
