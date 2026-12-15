/* ==========================================================================
   RRHH · «Conciliación del mes»: que el costo cierre entre lo que se liquidó en el recibo (F.931) y el efectivo de cada grupo
   (mensualizados, operarios, Neuquén). Lógica pura, sin DOM (test/conciliacion.test.js). Solo usa legajos e importes.
   o: { informeFilas:[{legajo,costo4H,oc,aguinaldo,bajas,bono,cuestaTotal}], filas:[{empresa,legajo,nro_concepto,importe}] (liquidación del mes),
        excluir: { grupo: [nroConcepto] } | null (conceptos que se sacan del efectivo Tango de un grupo, igual que hace su solapa), grupoDe: legajo → 'mens'|'ope'|'nqn'|'' , fotos:[{grupo,totalApp,totalTango,actualizadoEn}] | null (lo guardado por las solapas de efectivo), efHist:[{legajo,importe}] | null (efectivo histórico cargado del mes), tol }
   → { grupos:[{clave,etiqueta,personas,costo4H,oc,lineas,bono,cuesta,efectivoTango,efHist}], total, controles:[{clave,etiqueta,a,b,dif,ok,nota}] }
   «Efectivo Tango» = lo que Tango liquidó en 4H_OC con concepto desde el 55000, redondeo 99999 incluido (lo mismo contra lo que comparan las solapas de efectivo).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHConciliacion = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const GRUPOS = [['mens', 'Mensualizados'], ['ope', 'Operarios'], ['nqn', 'Neuquén'], ['', 'Sin grupo asignado']];

  function conciliar(o) {
    const tol = o.tol == null ? 1 : o.tol, gd = l => o.grupoDe(Number(l)) || '';
    const mk = (c, e) => ({ clave: c, etiqueta: e, personas: 0, costo4H: 0, oc: 0, lineas: 0, bono: 0, cuesta: 0, efectivoTango: 0, efHist: null });
    const gs = new Map(GRUPOS.map(([c, e]) => [c, mk(c, e)]));
    for (const f of o.informeFilas || []) {
      const g = gs.get(gd(f.legajo)) || gs.get('');
      g.personas++; g.costo4H += num(f.costo4H); g.oc += num(f.oc); g.lineas += num(f.aguinaldo) + num(f.bajas); g.bono += num(f.bono); g.cuesta += num(f.cuestaTotal);
    }
    for (const f of o.filas || []) {
      const n = Number(f.nro_concepto); if (f.empresa !== '4H_OC' || n < 55000) continue;      // igual que las solapas de efectivo: todo lo de 4H_OC desde el 55000 (incluye el redondeo 99999)
      const gk = gd(f.legajo); if (((o.excluir || {})[gk] || []).includes(n)) continue;      // p. ej. adelantos neutros de operarios (55041): ni la app ni Tango los cuentan en esa solapa
      (gs.get(gk) || gs.get('')).efectivoTango += num(f.importe);
    }
    if (o.efHist) { for (const g of gs.values()) g.efHist = 0; for (const f of o.efHist) (gs.get(gd(f.legajo)) || gs.get('')).efHist += num(f.importe); }
    const grupos = [...gs.values()].filter(g => g.clave !== '' || g.personas || Math.abs(g.efectivoTango) > 0.004 || Math.abs(g.efHist || 0) > 0.004);
    for (const g of grupos) for (const k of ['costo4H', 'oc', 'lineas', 'bono', 'cuesta', 'efectivoTango']) g[k] = r2(g[k]);
    for (const g of grupos) if (g.efHist != null) g.efHist = r2(g.efHist);
    const suma = k => r2(grupos.reduce((s, g) => s + (g[k] || 0), 0));
    const total = { clave: 'total', etiqueta: 'TOTAL', personas: grupos.reduce((s, g) => s + g.personas, 0), costo4H: suma('costo4H'), oc: suma('oc'), lineas: suma('lineas'), bono: suma('bono'), cuesta: suma('cuesta'), efectivoTango: suma('efectivoTango'), efHist: o.efHist ? suma('efHist') : null };
    const ctl = (clave, etiqueta, a, b, nota) => { const dif = r2(a - b); return { clave, etiqueta, a: r2(a), b: r2(b), dif, ok: Math.abs(dif) <= tol, nota }; };
    const controles = [];
    const sinG = gs.get('');
    controles.push(Object.assign(ctl('sin_grupo', 'Efectivo de personas sin grupo asignado (debe ser 0)', sinG.efectivoTango, 0, 'Asignales grupo en Legajos › Editar o en el Catálogo de categorías.'), { b: 0 }));
    const cuestaInf = r2((o.informeFilas || []).reduce((s, f) => s + num(f.cuestaTotal), 0));
    controles.push(ctl('cuesta', 'Costo total = recibo 4H + efectivo de los grupos (+ líneas propias y bono)', total.costo4H + total.oc + total.lineas + total.bono, cuestaInf, 'Suma de los grupos contra el total de «Costo por empleado».'));
    if (o.efHist) controles.push(ctl('ef_hist', 'Efectivo liquidado por Tango = efectivo histórico cargado', total.efectivoTango, total.efHist, 'Solo hay histórico en los meses importados desde las hojas Admin / Ope / Gcia.'));
    const ETQ = { mens: 'mensualizados', ope: 'operarios', nqn: 'Neuquén' };
    for (const g of grupos) {
      const ft = (o.fotos || []).find(x => x.grupo === g.clave); if (!ETQ[g.clave]) continue;
      g.efApp = ft ? r2(num(ft.totalApp)) : null; g.efAppFecha = ft ? ft.actualizadoEn || null : null;
      if (ft) controles.push(ctl('app_' + g.clave, 'Efectivo ' + ETQ[g.clave] + ': calculado por la app = lo que liquidó Tango', g.efApp, g.efectivoTango, 'Total «a pagar» de la solapa (guardado al calcularla' + (ft.actualizadoEn ? ' el ' + String(ft.actualizadoEn).slice(0, 10) : '') + ') contra el efectivo Tango del grupo.'));
      else if (g.personas) controles.push({ clave: 'app_' + g.clave, etiqueta: 'Efectivo ' + ETQ[g.clave] + ': calculado por la app = lo que liquidó Tango', a: null, b: g.efectivoTango, dif: null, ok: false, pendiente: true, nota: 'Todavía no hay total guardado: abrí la solapa de efectivo de ' + ETQ[g.clave] + ' de este mes (hace falta el SQL 79).' });
    }
    return { grupos, total, controles, ok: controles.every(c => c.ok || c.pendiente) };
  }
  /** Guarda (si se puede) el total del grupo calculado por una solapa de efectivo: { periodo, grupo:'mens'|'ope'|'nqn', personas, totalApp, totalTango|null }. Nunca rompe la pantalla: si falta la tabla (SQL 79) o el permiso, no hace nada. */
  async function guardarFoto(sb, f) {
    try { if (!sb || !f || !f.periodo) return false; const { error } = await sb.from('rrhh_conciliacion_efectivo').upsert({ periodo: f.periodo, grupo: f.grupo, personas: f.personas || 0, total_app: r2(num(f.totalApp)), total_tango: f.totalTango == null ? null : r2(num(f.totalTango)), actualizado_en: new Date().toISOString() }, { onConflict: 'periodo,grupo' }); return !error; } catch (e) { return false; }
  }
  /**
   * «Puente» del efectivo: de qué está hecho lo que se pagó en efectivo (4H_OC desde el 55000) en cada grupo, separado por cómo trata el catálogo cada concepto:
   *   oc (costo) · benef (cuenta RRHH: combo hogar, cochera, viáticos) · bono (directo a proyecto) · adel (excluir: adelantos de copar) · lineas (de una liquidación de Aguinaldo/Bajas: p. ej. gratificación por liquidación final) · otros (sin tratamiento)
   * filas: [{empresa,legajo,nro_concepto,importe,tipo_liquidacion?}] · catalogo: [{empresa,nro_concepto,trata}] · grupoDe: legajo → 'mens'|'ope'|'nqn'|'' → Map grupo → { oc, benef, bono, adel, lineas, otros, total }
   */
  function puente(filas, catalogo, grupoDe, excluir) {
    const cat = new Map((catalogo || []).map(c => [c.empresa + '|' + c.nro_concepto, c])), out = new Map();
    for (const f of filas || []) {
      const n = Number(f.nro_concepto); if (f.empresa !== '4H_OC' || n < 55000) continue;
      const g = grupoDe(Number(f.legajo)) || ''; if (((excluir || {})[g] || []).includes(n)) continue;
      const x = out.get(g) || { oc: 0, benef: 0, bono: 0, adel: 0, lineas: 0, otros: 0, total: 0 }; out.set(g, x);
      const c = cat.get(f.empresa + '|' + f.nro_concepto), t = c ? c.trata : null, imp = num(f.importe);
      const k = /^(aguinaldo|bajas)$/i.test(String(f.tipo_liquidacion || '')) ? 'lineas' : t === 'costo' ? 'oc' : t === 'cuenta_rrhh' ? 'benef' : t === 'directo_proyecto' ? 'bono' : t === 'excluir' ? 'adel' : 'otros';
      x[k] += imp; x.total += imp;
    }
    for (const x of out.values()) for (const k of Object.keys(x)) x[k] = r2(x[k]);
    return out;
  }
  return { GRUPOS, conciliar, guardarFoto, puente };
});
