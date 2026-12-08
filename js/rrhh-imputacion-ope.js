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
      return { id: 'ope|' + k, key: k, legajo: e.legajo, fecha: e.fecha, tipo: e.tipo, cantidad: e.cantidad, estado: 'autorizada', proyecto: d ? d.codigo : '', proyecto_nombre: d ? d.nombre || d.codigo : '', persona: o.nombre ? o.nombre(e.legajo) : '', jornal: true, importe, origen: d && d.origen || '', plani: (o.textos && o.textos.get(k)) || '', varios: !!(d && d.varios) };
    });
  }

  const norm = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  /** Proyecto habilitado que corresponde a un proyecto de la planificación: mismo nombre, mismo código, o su código como palabra en el nombre. */
  function emparejar(lista, p) {
    const L = (lista || []).filter(x => x.codigo !== 'GG'), t = [norm(p.codigo), norm(p.nombre)].filter(Boolean).flatMap(x => /^\d/.test(x) ? [x, 'if' + x] : [x]); // «4417 VICUÑA» → «IF4417 VICUÑA» (misma regla que Asientos)
    for (const x of L) if (t.includes(norm(x.nombre)) || t.includes(norm(x.codigo))) return x;
    for (const x of L) { const c = norm(x.codigo); if (c && t.some(s => (' ' + s + ' ').includes(' ' + c + ' '))) return x; }
    // Por el código alfanumérico (IF4417, PL0096) donde esté: «VICUÑA 4417», «IF-4417», «4417». Sin prefijo, solo si los números identifican a un único proyecto habilitado.
    const raw = [p.codigo, p.nombre].map(x => String(x == null ? '' : x).toLowerCase()).join(' ');
    const toks = [...raw.matchAll(/(?:\b([a-z]{1,3})-?)?(\d{3,})/g)].map(m => ({ l: m[1] || '', n: m[2].replace(/^0+/, '') }));
    const num2 = x => { const m = String(x.codigo).toLowerCase().match(/^([a-z]*)0*(\d+)$/); return m ? { l: m[1], n: m[2] } : null; };
    for (const tk of toks) { const c = L.filter(x => { const m = num2(x); return m && m.n === tk.n && tk.l && m.l === tk.l; }); if (c.length === 1) return c[0]; }
    // El prefijo de la plani puede ser otro (OE-V-4432-03 es el IF4432): se deduce por el número si identifica a un único proyecto.
    for (const tk of toks) { const c = L.filter(x => { const m = num2(x); return m && m.n === tk.n; }); if (c.length === 1) return c[0]; }
    return null;
  }
  /**
   * Destino sugerido desde la PLANIFICACIÓN: para cada entrada (persona + día) el proyecto en el que esa persona figura ese día (persona real, sin ausencia).
   * Si hay varios, gana el de más horas (para horas extra, el de más horas extra). Solo cuenta si coincide con un proyecto habilitado.
   * o: { entradas, detalle:[{ fecha, legajo, proyecto_codigo, proyecto_nombre, horas_normales, horas_extra, ausente }], lista:[{ codigo, nombre }] }
   * → Map('AAAA-MM-DD|legajo|tipo' → { codigo, nombre, origen:'planificación', varios:boolean })
   */
  function desdePlani(o) {
    const por = new Map();
    for (const d of o.detalle || []) {
      if (d.ausente || d.legajo == null || !(d.proyecto_codigo || d.proyecto_nombre)) continue;
      const k = iso(d.fecha) + '|' + Number(d.legajo); if (!por.has(k)) por.set(k, []); por.get(k).push(d);
    }
    const out = new Map();
    for (const e of o.entradas || []) {
      const ds = por.get(iso(e.fecha) + '|' + Number(e.legajo)); if (!ds) continue;
      const hs = d => e.tipo === 'extra50oc' ? num(d.horas_extra) : num(d.horas_normales) + num(d.horas_extra);
      const ok = ds.map(d => ({ d, h: emparejar(o.lista, { codigo: d.proyecto_codigo, nombre: d.proyecto_nombre }) })).filter(x => x.h);
      if (!ok.length) continue;
      ok.sort((a, b) => hs(b.d) - hs(a.d));
      out.set(key(e.fecha, e.legajo, e.tipo), { codigo: ok[0].h.codigo, nombre: ok[0].h.nombre, origen: 'planificación', varios: new Set(ok.map(x => x.h.codigo)).size > 1 });
    }
    return out;
  }
  /** Qué dice la planificación de cada entrada (para diagnosticar lo que no se pudo emparejar). → Map(key → texto) */
  function textoPlani(o) {
    const por = new Map();
    for (const d of o.detalle || []) { if (d.legajo == null) continue; const k = iso(d.fecha) + '|' + Number(d.legajo); if (!por.has(k)) por.set(k, []); por.get(k).push(d); }
    const out = new Map();
    for (const e of o.entradas || []) {
      const ds = por.get(iso(e.fecha) + '|' + Number(e.legajo));
      out.set(key(e.fecha, e.legajo, e.tipo), !ds ? 'No figura en la plani ese día' : ds.map(d => [d.proyecto_codigo, d.proyecto_nombre].filter(Boolean).join(' · ') || '(sin proyecto)').join(' | ') + (ds.every(d => d.ausente) ? ' [ausente]' : ''));
    }
    return out;
  }
  return { key, entradas, filas, emparejar, desdePlani, textoPlani };
});
