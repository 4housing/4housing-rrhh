/* ==========================================================================
   RRHH · Imputación de los sábados, domingos/feriados y horas extra de OPERARIOS (jornaleros) a proyectos. Lógica pura, sin DOM (test/imputacion-ope.test.js).
   · entradas(o)  → una entrada por día, persona y tipo (sábado · feriado · hora extra 50 %), con la MISMA fuente que «Efectivo operarios»:
                    las novedades importadas de Tango (4H_OC) y, si el mes no tiene, lo aprobado en Fichadas / las novedades cargadas en la app.
   · filas(o)     → esas entradas como «novedades» listas para la solapa Bonos de Producción: con su importe (valor hora × factor × cantidad, igual que en Efectivo operarios)
                    y el proyecto elegido (rrhh_extra_ope_proyecto). Siempre cuentan como autorizadas: ya están liquidadas o aprobadas.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rrhh-efectivo-ope.js')); else root.RRHHImputacionOpe = factory(root.RRHHEfectivoOpe);
})(typeof self !== 'undefined' ? self : this, function (Efo) {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const iso = f => String(f || '').slice(0, 10);
  const up = s => String(s == null ? '' : s).trim().toUpperCase();
  const key = (fecha, legajo, tipo) => iso(fecha) + '|' + Number(legajo) + '|' + tipo;
  const TIPO_NOV = { SABADO: 'sabado', FERIADO: 'feriado', HRSEX1: 'extra50oc' };

  /**
   * o: { mes:'AAAA-MM', set:Set(legajos jornaleros), nov:[{ legajo, fecha, cod_novedad, cantidad }] (4H_OC del mes), partes:[{ legajo, fecha, estado, extra50_aprobada_min, extra100_aprobada_min }],
   *      feriados:Set('AAAA-MM-DD'), carga:[{ legajo, fecha, codigo, cantidad, empresa }] (novedades cargadas en la app) }
   * → { entradas:[{ legajo, fecha, tipo, cantidad }] ordenadas por persona y fecha, origenDias, origenHoras }
   */
  function entradas(o) {
    const set = o.set || new Set(), mes = o.mes, dentro = f => iso(f).slice(0, 7) === mes, m = new Map();
    const sumar = (legajo, fecha, tipo, cant) => { const k = key(fecha, legajo, tipo), x = m.get(k) || { legajo: Number(legajo), fecha: iso(fecha), tipo, cantidad: 0 }; x.cantidad = r2(x.cantidad + num(cant)); m.set(k, x); };
    const nov = (o.nov || []).filter(n => set.has(Number(n.legajo)) && dentro(n.fecha));
    const novDias = nov.filter(n => ['SABADO', 'FERIADO'].includes(up(n.cod_novedad)));
    let origenDias, origenHoras;
    if (novDias.length) { origenDias = 'novedades importadas de Tango (4H_OC)'; novDias.forEach(n => sumar(n.legajo, n.fecha, TIPO_NOV[up(n.cod_novedad)], n.cantidad)); }
    else {
      origenDias = 'aprobado en Fichadas (no hay novedades de Tango de este mes)'; const fer = o.feriados || new Set();
      (o.partes || []).filter(p => set.has(Number(p.legajo)) && dentro(p.fecha) && p.estado === 'revisado' && num(p.extra50_aprobada_min) + num(p.extra100_aprobada_min) > 0).forEach(p => {
        const f = iso(p.fecha), g = new Date(f + 'T12:00:00').getDay(); if (fer.has(f) || g === 0) sumar(p.legajo, f, 'feriado', 1); else if (g === 6) sumar(p.legajo, f, 'sabado', 1);
      });
    }
    const novHe = nov.filter(n => up(n.cod_novedad) === 'HRSEX1');
    if (novHe.length) { origenHoras = 'novedades importadas de Tango (4H_OC)'; novHe.forEach(n => sumar(n.legajo, n.fecha, 'extra50oc', n.cantidad)); }
    else { origenHoras = 'novedades cargadas en la app'; (o.carga || []).filter(n => n.empresa === '4H_OC' && up(n.codigo) === 'HRSEX1' && set.has(Number(n.legajo)) && dentro(n.fecha)).forEach(n => sumar(n.legajo, n.fecha, 'extra50oc', n.cantidad)); }
    return { entradas: [...m.values()].filter(x => x.cantidad > 0).sort((a, b) => a.legajo - b.legajo || a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo)), origenDias, origenHoras };
  }

  /**
   * o: { entradas, valorHora:(legajo)→número|null, medio:Set(legajo), nombre:(legajo)→texto, destinos:Map('AAAA-MM-DD|legajo|tipo' → { codigo, nombre }) }
   * → [{ id, key, legajo, fecha, tipo, cantidad, estado:'autorizada', proyecto, proyecto_nombre, persona, jornal:true, importe (null si no hay valor hora) }]
   */
  function filas(o) {
    const dest = o.destinos || new Map(), medio = o.medio || new Set();
    return (o.entradas || []).map(e => {
      const k = key(e.fecha, e.legajo, e.tipo), d = dest.get(k), vh = o.valorHora ? o.valorHora(e.legajo) : null;
      let importe = null;
      if (vh != null && vh > 0) { const im = Efo.importes(vh, { sabado: e.tipo === 'sabado' ? e.cantidad : 0, feriado: e.tipo === 'feriado' ? e.cantidad : 0, horas: e.tipo === 'extra50oc' ? e.cantidad : 0 }, medio.has(Number(e.legajo))); importe = e.tipo === 'sabado' ? im.sabado : e.tipo === 'feriado' ? im.feriado : im.extra; }
      return { id: 'ope|' + k, key: k, legajo: e.legajo, fecha: e.fecha, tipo: e.tipo, cantidad: e.cantidad, estado: 'autorizada', proyecto: d ? d.codigo : '', proyecto_nombre: d ? d.nombre || d.codigo : '', persona: o.nombre ? o.nombre(e.legajo) : '', jornal: true, importe };
    });
  }
  return { key, entradas, filas };
});
