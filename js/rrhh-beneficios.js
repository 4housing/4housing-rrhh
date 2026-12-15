/* ==========================================================================
   RRHH · «Beneficios»: Combo Hogar, cochera y los que se agreguen. Lógica pura, sin DOM (se prueba en test/beneficios.test.js).
   · signo: -1 = se le descuenta a la persona del efectivo (Combo Hogar) · +1 = es a su favor (cochera).
   · modo 'uniforme': un valor por mes igual para todos; la persona puede estar «bonificada» (lo usa y no lo paga → aporta 0).
     modo 'individual': el importe es distinto por persona y por mes (cochera: depende de la zona donde vive).
     modo 'sac': no se carga ningún importe: RRHH solo tilda a quién le corresponde y el importe es el 50% de la coparticipación de esa persona en el mes que se liquida (SAC_PCT × copar).
   · Un mes «guardado» es el que tiene fila de valor. Un mes sin guardar muestra como propuesta lo del último mes guardado anterior
     (valor, quiénes lo usan, bonificados e importes individuales); hay que guardarlo para que valga.
   · Impacto de la persona = suma de los aportes de sus beneficios. Negativo = se le descuenta del valor a pagar (copar o bonos).
   Solo se usa el legajo y el nombre del padrón.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHBeneficios = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round(n * 100) / 100;
  const SAC_PCT = 0.5;                                                 // SAC = 50% de la coparticipación del mes
  const MODOS = ['uniforme', 'individual', 'sac'];

  /** Último mes guardado de un beneficio que no es posterior a `periodo` → 'AAAA-MM' o null. */
  function mesBase(valores, benId, periodo) {
    let m = null;
    for (const v of valores || []) if (Number(v.beneficio_id) === Number(benId) && v.periodo <= periodo && (!m || v.periodo > m)) m = v.periodo;
    return m;
  }
  /** Lo que aporta una persona por un beneficio (con signo). b: {id,signo,modo,valor}; fila: {marcas,bonif,importes}. */
  function aporte(b, f) {
    if (!f.marcas[b.id]) return 0;
    if (b.modo === 'sac') return r2(b.signo * SAC_PCT * num(f.copar));
    if (b.modo === 'individual') return r2(b.signo * num(f.importes[b.id]));
    return f.bonif[b.id] ? 0 : r2(b.signo * b.valor);
  }
  /** Recalcula el impacto de una fila después de tocar sus casillas o importes. */
  function impactoDe(f, beneficios) { return r2((beneficios || []).reduce((s, b) => s + aporte(b, f), 0)); }
  /** Importe que se sugiere para una persona en un beneficio individual: el último que tuvo en ese mes o antes (0 si nunca tuvo). */
  function importeSugerido(usos, benId, legajo, periodo) {
    let m = null, imp = 0;
    for (const u of usos || []) if (Number(u.beneficio_id) === Number(benId) && Number(u.legajo) === Number(legajo) && u.periodo <= periodo && u.importe != null && (!m || u.periodo > m)) { m = u.periodo; imp = num(u.importe); }
    return imp;
  }

  /**
   * o: { periodo, beneficios:[{id,nombre,signo,modo,activo,orden}], valores:[{beneficio_id,periodo,valor}], usos:[{beneficio_id,periodo,legajo,importe,bonificado,nota?}], emp:[{legajo,nombre,activo}], copar: Map|objeto legajo → copar del mes (para el modo 'sac') }
   * → { beneficios:[{ id,nombre,signo,modo,valor,guardado,base }], filas:[{ legajo,nombre,marcas:{id:bool},bonif:{id:bool},importes:{id:n},impacto }],
   *     totales:{ porBeneficio:{id:importe}, impacto }, avisos:[] }
   */
  function armar(o) {
    const periodo = o.periodo, avisos = [], valores = o.valores || [], cop = o.copar instanceof Map ? o.copar : new Map(Object.entries(o.copar || {}).map(([k, v]) => [Number(k), v]));
    const bens = (o.beneficios || []).filter(b => b.activo !== false).slice().sort((a, b) => (num(a.orden) - num(b.orden)) || (num(a.id) - num(b.id)));
    const info = bens.map(b => {
      const propio = valores.find(v => Number(v.beneficio_id) === Number(b.id) && v.periodo === periodo);
      const base = propio ? periodo : mesBase(valores, b.id, periodo), v = propio || (base ? valores.find(x => Number(x.beneficio_id) === Number(b.id) && x.periodo === base) : null);
      return { id: Number(b.id), nombre: b.nombre, signo: Number(b.signo) < 0 ? -1 : 1, modo: MODOS.includes(b.modo) ? b.modo : 'uniforme', valor: v ? num(v.valor) : 0, guardado: !!propio, base: propio ? null : base };
    });
    const src = new Map(info.map(b => [b.id, new Map((o.usos || []).filter(u => Number(u.beneficio_id) === b.id && u.periodo === (b.guardado ? periodo : b.base)).map(u => [Number(u.legajo), u]))]));
    const pend = info.filter(b => !b.guardado);
    if (pend.length) avisos.push('Sin guardar para ' + periodo + ': ' + pend.map(b => b.nombre + (b.base ? ' (propuesta de ' + b.base + ')' : ' (sin valor anterior)')).join(', ') + '.');
    const fila = (legajo, nombre) => {
      const f = { legajo, nombre: nombre || '', copar: num(cop.get(legajo)), marcas: {}, bonif: {}, importes: {}, notas: {}, impacto: 0 };
      for (const b of info) { const u = src.get(b.id).get(legajo); f.marcas[b.id] = !!u; f.bonif[b.id] = !!(u && u.bonificado); f.importes[b.id] = u && u.importe != null ? num(u.importe) : 0; f.notas[b.id] = (u && u.nota) || ''; }
      f.impacto = impactoDe(f, info); return f;
    };
    const filas = [], vistos = new Set();
    for (const e of o.emp || []) {
      const legajo = Number(e.legajo), usa = info.some(b => src.get(b.id).has(legajo));
      if (e.activo === false && !usa) continue;                          // egresado que no usa nada: no se lista
      vistos.add(legajo); filas.push(fila(legajo, e.nombre));
    }
    for (const b of info) for (const l of src.get(b.id).keys()) if (!vistos.has(l)) { vistos.add(l); filas.push(fila(l, '')); avisos.push('El legajo ' + l + ' usa un beneficio y no está en el padrón.'); }
    filas.sort((a, b) => a.legajo - b.legajo);
    for (const b of info) if (b.modo === 'individual') { const n = filas.filter(f => f.marcas[b.id] && !(f.importes[b.id] > 0)).length; if (n) avisos.push(n + ' persona(s) con ' + b.nombre + ' sin importe cargado.'); }
    return { beneficios: info, filas, totales: totalesDe(filas, info), avisos };
  }
  function totalesDe(filas, beneficios) {
    const porBeneficio = {}; for (const b of beneficios) porBeneficio[b.id] = r2(filas.reduce((s, f) => s + aporte(b, f), 0));
    return { porBeneficio, impacto: r2(filas.reduce((s, f) => s + f.impacto, 0)) };
  }

  /** Filas a guardar de un mes: el valor por beneficio (0 en los individuales) y, por persona tildada, su importe o su bonificación. */
  function paraGuardar(res, periodo) {
    return {
      valores: res.beneficios.map(b => ({ beneficio_id: b.id, periodo, valor: b.modo !== 'uniforme' ? 0 : r2(b.valor) })),
      usos: res.beneficios.flatMap(b => res.filas.filter(f => f.marcas[b.id]).map(f => Object.assign({ beneficio_id: b.id, periodo, legajo: f.legajo,
        importe: b.modo === 'individual' ? r2(num(f.importes[b.id])) : null, bonificado: b.modo === 'uniforme' ? !!f.bonif[b.id] : false }, (f.notas && f.notas[b.id]) ? { nota: String(f.notas[b.id]).slice(0, 200) } : {})))
    };
  }
  /** Beneficios por grupo ('mens' | 'ope'): deja solo lo del grupo. valores: filas de rrhh_beneficio_mes (con .grupo; sin grupo = 'mens'); usos: filas de rrhh_beneficio_uso;
   *  gr: Map legajo → 'Operario'|'Mensualizado'. Los adelantos de copar NO existen para operarios (son neutros: se anotan en Préstamos, no acá). → { valores, usos, beneficios } */
  const esAdelanto = b => /^adelantos? de copar/i.test(String((b && b.nombre) || '').trim());
  function porGrupo(o) {
    const g = o.grupo === 'ope' ? 'ope' : 'mens', nombre = g === 'ope' ? 'Operario' : 'Mensualizado';
    const del = l => (o.gr && o.gr.get(Number(l))) === nombre;
    return { valores: (o.valores || []).filter(v => (v.grupo || 'mens') === g), usos: (o.usos || []).filter(u => del(u.legajo)),
      beneficios: (o.beneficios || []).filter(b => g !== 'ope' || !esAdelanto(b)), legajos: [...(o.gr || new Map()).entries()].filter(([, x]) => x === nombre).map(([l]) => Number(l)) };
  }
  return { SAC_PCT, porGrupo, esAdelanto, mesBase, aporte, impactoDe, importeSugerido, armar, totalesDe, paraGuardar };
});
