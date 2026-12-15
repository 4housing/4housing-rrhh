/* ==========================================================================
   RRHH · «Efectivo emitido desde la app». Desde CORTE (diciembre 2026) el efectivo YA NO se liquida en Tango: lo calculan las solapas de efectivo
   (mensualizados, operarios, Neuquén) y se guarda por persona y mes en rrhh_efectivo_app. «Costo por empleado», «Guardar costo del mes» y la
   Conciliación leen de ahí. Los meses anteriores siguen saliendo de lo importado de Tango / del Excel de control.
   Lógica pura, sin DOM (se prueba en test/efectivo-app.test.js). No guarda datos personales: solo legajo e importes.

   Cada fila guardada = una persona, un grupo ('mens'|'ope'|'nqn') y sus importes ya separados como los necesita el informe de costo:
     costo        copar + extras/sábados/feriados + comisiones + beneficios que son costo + redondeo
     cuenta_rrhh  beneficios que van a la cuenta Recursos Humanos (Combo Hogar, cochera, viáticos)
     bono         bono de proyecto (se imputa directo al proyecto)
     adelantos    adelantos de copar incluidos en «a pagar» (con signo)
     total        lo que se le paga en efectivo (= costo + cuenta_rrhh + bono + adelantos)
   Para que el informe existente funcione sin tocarlo, las filas guardadas se «traducen» a filas de liquidación OC con el concepto del catálogo
   que corresponde a cada importe (55010 costo · 55300 cuenta RRHH · 55015 bono · 55041 adelantos).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEfectivoApp = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CORTE = '2026-12';                       // primer mes cuyo efectivo se emite desde la app
  const GRUPOS = ['mens', 'ope', 'nqn'];
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const desdeApp = periodo => /^\d{4}-\d{2}$/.test(String(periodo || '')) && String(periodo) >= CORTE;
  /** Beneficios que van a la cuenta Recursos Humanos (igual que en el catálogo de conceptos de Tango: 55035, 55300, 55302). El resto es costo. */
  const esRRHH = nombre => /combo\s*hogar|cochera|vi[aá]tico/i.test(String(nombre || ''));

  /**
   * Una fila de solapa → fila guardada. f: fila calculada por la solapa; ben: { idBeneficio: importe con signo } (opcional); benNombre: Map|obj id → nombre.
   * Se arma por partes y «adelantos» es el residuo para que total = suma de las partes (no se pierde ni un peso).
   */
  function deFila(grupo, f, benNombre) {
    const nom = id => (benNombre instanceof Map ? benNombre.get(Number(id)) : (benNombre || {})[id]);
    let rrhh = 0;
    for (const [id, imp] of Object.entries(f.ben || {})) if (esRRHH(nom(id))) rrhh += num(imp);
    const benCosto = num(f.benef) - rrhh;
    const trabajo = grupo === 'ope' ? num(f.copar) + num(f.sabado) + num(f.feriado) + num(f.extra) : grupo === 'nqn' ? num(f.aPagar) : num(f.copar) + num(f.extras) + num(f.otros);
    const total = r2(grupo === 'nqn' ? num(f.aPagar) : num(f.total));
    const bono = r2(num(f.bono));
    const costo = r2(grupo === 'nqn' ? total : trabajo + benCosto + num(f.redondeo));
    rrhh = r2(rrhh);
    const adelantos = r2(total - costo - rrhh - bono);
    return { legajo: Number(f.legajo), grupo, costo, cuenta_rrhh: rrhh, bono, adelantos, total };
  }

  /** Filas guardadas → filas de liquidación OC (formato de rrhh_liquidacion_filas) para el informe de costo. */
  function aFilas(registros) {
    const out = [];
    const push = (legajo, nro, importe) => { if (Math.abs(importe) >= 0.005) out.push({ empresa: '4H_OC', legajo: Number(legajo), tipo_liquidacion: 'Mensual', nro_concepto: nro, importe: r2(importe), cantidad: 0 }); };
    for (const r of registros || []) {
      push(r.legajo, r.grupo === 'nqn' ? 55011 : r.grupo === 'ope' ? 55010 : 55010, num(r.costo));
      push(r.legajo, 55300, num(r.cuenta_rrhh));
      push(r.legajo, 55015, num(r.bono));
      push(r.legajo, 55041, num(r.adelantos));
    }
    return out;
  }

  /** Si el mes se emite desde la app, saca las filas de OC de Tango y pone las de la app. Antes del CORTE devuelve las filas tal cual. */
  function aplicar(filas, registros, periodo) {
    if (!desdeApp(periodo)) return filas;
    return (filas || []).filter(f => f.empresa !== '4H_OC').concat(aFilas(registros));
  }

  /** Lee lo guardado del mes. Sin la tabla (SQL 81) o sin permiso devuelve [] y no rompe la pantalla. */
  async function traer(sb, periodo) {
    const out = [];
    try {
      for (let d = 0; ; d += 1000) {
        const { data, error } = await sb.from('rrhh_efectivo_app').select('legajo,grupo,costo,cuenta_rrhh,bono,adelantos,total').eq('periodo', periodo).order('legajo').range(d, d + 999);
        if (error) return out;
        out.push(...(data || []).map(x => ({ legajo: Number(x.legajo), grupo: x.grupo, costo: num(x.costo), cuenta_rrhh: num(x.cuenta_rrhh), bono: num(x.bono), adelantos: num(x.adelantos), total: num(x.total) })));
        if (!data || data.length < 1000) break;
      }
    } catch (e) { /* sin tabla */ }
    return out;
  }

  /**
   * Guarda lo que calculó una solapa: { periodo, grupo, filas:[fila guardada] }. Reemplaza lo del grupo en ese mes (borra quien ya no está).
   * Nunca rompe la pantalla: si falta la tabla o el permiso, no hace nada y devuelve false.
   */
  async function guardar(sb, o) {
    try {
      if (!sb || !o || !desdeApp(o.periodo) || !GRUPOS.includes(o.grupo)) return false;
      const filas = (o.filas || []).map(f => Object.assign({ periodo: o.periodo }, f, { actualizado_en: new Date().toISOString() }));
      if (filas.length) { const u = await sb.from('rrhh_efectivo_app').upsert(filas, { onConflict: 'periodo,legajo' }); if (u.error) return false; }
      const quedan = filas.map(f => f.legajo);
      let q = sb.from('rrhh_efectivo_app').delete().eq('periodo', o.periodo).eq('grupo', o.grupo);
      if (quedan.length) q = q.not('legajo', 'in', '(' + quedan.join(',') + ')');
      const d = await q; return !d.error;
    } catch (e) { return false; }
  }

  return { CORTE, GRUPOS, desdeApp, esRRHH, deFila, aFilas, aplicar, traer, guardar };
});
