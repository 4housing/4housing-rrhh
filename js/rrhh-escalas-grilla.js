/* ==========================================================================
   RRHH · escalas por categoría mes a mes con IPC y cierre mensual. Lógica pura, sin DOM.
   · indiceIpc(filas)                 — filas de compras_idx_ipc { periodo: 202610, nacional: 12785.93 } → Map('AAAA-MM' → nivel del índice).
   · variacion(idx, periodo)          — % del mes contra el anterior: nivel[m] / nivel[m-1] − 1.
   · acumulado(idx, desde, hasta)     — % acumulado entre dos meses del índice: nivel[hasta] / nivel[desde] − 1 (compuesto: no se suma).
   · ventanaIpc(idx, ultimoCierre)    — desde (el último mes de IPC ya aplicado; sin cierre previo, 3 meses antes) y hasta (el último publicado).
   (Redondear y proponer los valores nuevos: RRHHEscalasHist.proponerMes / redondear, que ya existían: acá no se duplican.)
   · matriz(filas, grupo, periodos, campo) — categorías en filas y meses en columnas, con la variación de cada mes contra el anterior.
   · siguiente(periodo), periodoDeIpc(n), ipcDePeriodo(p).
   Los valores de sueldos NO van en el código ni en los tests (son datos reales): los tests usan números inventados.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEscalasGrilla = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const periodoDeIpc = n => { if (typeof n === 'string' && /^\d{4}-\d{2}$/.test(n.trim())) n = n.trim().replace('-', ''); const s = String(Math.trunc(Number(n))); return /^\d{6}$/.test(s) && +s.slice(4) >= 1 && +s.slice(4) <= 12 ? s.slice(0, 4) + '-' + s.slice(4) : null; };
  const ipcDePeriodo = p => Number(String(p).replace('-', ''));
  const anterior = p => { const [y, m] = p.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + pad(m - 1); };
  const siguiente = p => { const [y, m] = p.split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1); };

  function indiceIpc(filas) {
    const m = new Map();
    for (const f of filas || []) { const p = periodoDeIpc(f.periodo), v = Number(f.nacional); if (p && Number.isFinite(v) && v > 0) m.set(p, v); }
    return m;
  }
  function variacion(idx, periodo) {
    const a = idx.get(periodo), b = idx.get(anterior(periodo));
    return a && b ? a / b - 1 : null;
  }
  function acumulado(idx, desde, hasta) {
    const a = idx.get(desde), b = idx.get(hasta);
    return a && b ? b / a - 1 : null;
  }
  /** ultimoCierre: { ipc_hasta: 202607 } o null. → { desde, hasta, periodos } (desde < hasta, ambos del índice) o { desde: null }. */
  function ventanaIpc(idx, ultimoCierre) {
    const periodos = [...idx.keys()].sort(); if (periodos.length < 2) return { desde: null, hasta: null, periodos };
    const hasta = periodos[periodos.length - 1];
    let desde = ultimoCierre && ultimoCierre.ipc_hasta ? periodoDeIpc(ultimoCierre.ipc_hasta) : null;
    if (desde && desde >= hasta) return { desde: hasta, hasta, periodos, alDia: true };         // el último cierre ya usó el último IPC publicado: no hay IPC nuevo
    if (!desde || !idx.has(desde) || desde >= hasta) { const t = anterior(anterior(anterior(hasta))); desde = idx.has(t) ? t : periodos[0]; }   // sin cierre previo: 3 meses antes del último (trimestral, como se venía haciendo)
    if (desde >= hasta) desde = periodos[periodos.length - 2];
    return { desde, hasta, periodos };
  }
  /** → { categorias:[…] (de menor a mayor valor del último mes), periodos:[…], celda(cat, per) → { valor, pct } } */
  function matriz(filas, grupo, periodos, campo) {
    const f = (filas || []).filter(x => x.grupo === grupo), por = new Map();
    for (const x of f) por.set(x.categoria + '|' + x.periodo, x[campo] == null ? null : Number(x[campo]));
    const todos = [...new Set(f.map(x => x.periodo))].sort(), pers = periodos && periodos.length ? periodos : todos, ult = todos[todos.length - 1];
    const cats = [...new Set(f.map(x => x.categoria))].sort((a, b) => ((por.get(a + '|' + ult) || 0) - (por.get(b + '|' + ult) || 0)) || a.localeCompare(b));
    const celda = (cat, per) => {
      const v = por.get(cat + '|' + per); if (v == null) return { valor: null, pct: null };
      const prev = por.get(cat + '|' + anterior(per));
      return { valor: v, pct: prev ? v / prev - 1 : null };
    };
    return { categorias: cats, periodos: pers, celda };
  }
  /** El orden de las categorías como las lista RRHH (por código de Tango); las que no están en la lista van al final, en el orden en que vengan. */
  const ORDEN = {
    operario: ['OP', 'OPC', 'MOF', 'OPE', 'OEM', 'OFI', 'OFM', 'OMS', 'LIM', 'SPROC1', 'SPROC2', 'SPROC3', 'SPROY1', 'SPROY2', 'SPROY3'],
    administrativo: ['CEO', 'GER', 'TRA', 'PPT', 'INT I', 'INT II', 'INT III', 'AVZ I', 'AVZ II', 'COO I', 'COO II', 'COO III', 'COO IV', 'COO V']
  };
  function ordenar(categorias, grupo) {
    const lista = ORDEN[grupo] || [], pos = c => { const i = lista.indexOf(String(c).trim().toUpperCase()); return i < 0 ? 1e6 : i; };
    return (categorias || []).map((c, i) => [c, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map(x => x[0]);
  }
  /**
   * Administrativos: la categoría es la misma en las dos liquidaciones (recibo y efectivo), aunque Tango use otro código en cada una
   * (ej.: TRA en recibo y TRAINEE en efectivo, misma descripción). La escala se guarda con el código de RECIBO: las filas con el código solo-efectivo
   * se pasan a ese código y, si el mes ya tiene fila con el código de recibo, esa gana. En operarios no se unifica (el efectivo es otra cosa: grupos de copar).
   * cats = filas de rrhh_categorias { codigo, descripcion, en_recibo, en_efectivo, grupo }.
   */
  const sd = x => String(x == null ? '' : x).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  function codigoRecibo(cats) {
    const m = new Map();
    for (const c of cats || []) if (c.grupo === 'administrativo' && !c.en_recibo && c.en_efectivo) {
      const r = (cats || []).find(x => x.grupo === 'administrativo' && x.en_recibo && x.codigo !== c.codigo && sd(x.descripcion) === sd(c.descripcion));
      if (r) m.set(sd(c.codigo), r.codigo);
    }
    return m;
  }
  function unificar(escCat, cats) {
    const m = codigoRecibo(cats); if (!m.size) return escCat;
    const out = [], hay = new Set(), alias = [];
    for (const f of escCat) { const a = f.grupo === 'administrativo' && m.get(sd(f.categoria)); if (a) alias.push([f, a]); else { out.push(f); hay.add(f.grupo + '|' + sd(f.categoria) + '|' + f.periodo); } }
    for (const [f, a] of alias) { const k = f.grupo + '|' + sd(a) + '|' + f.periodo; if (!hay.has(k)) { hay.add(k); out.push({ ...f, categoria: a }); } }
    return out;
  }
  return { unificar, codigoRecibo, ordenar, periodoDeIpc, ipcDePeriodo, anterior, siguiente, indiceIpc, variacion, acumulado, ventanaIpc, matriz };
});
