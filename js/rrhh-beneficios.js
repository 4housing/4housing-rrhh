/* ==========================================================================
   RRHH · «Beneficios»: Combo Hogar, cochera y los que se agreguen. Lógica pura, sin DOM (se prueba en test/beneficios.test.js).
   · Cada beneficio tiene un signo: -1 = se le descuenta a la persona del efectivo (Combo Hogar) · +1 = es a su favor (cochera).
   · Cada mes tiene un valor por beneficio y la lista de quiénes lo usaron. Un mes «guardado» es el que tiene fila de valor.
   · Un mes sin guardar muestra como propuesta el valor y los tildes del último mes guardado anterior (hay que guardarlo para que valga).
   · Impacto de la persona = suma de signo × valor de los beneficios que usa. Negativo = se le descuenta del valor a pagar (copar o bonos).
   Solo se usa el legajo y el nombre del padrón.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHBeneficios = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round(n * 100) / 100;

  /** Último mes guardado de un beneficio que no es posterior a `periodo` → 'AAAA-MM' o null. */
  function mesBase(valores, benId, periodo) {
    let m = null;
    for (const v of valores || []) if (Number(v.beneficio_id) === Number(benId) && v.periodo <= periodo && (!m || v.periodo > m)) m = v.periodo;
    return m;
  }

  /**
   * o: { periodo, beneficios:[{id,nombre,signo,activo,orden}], valores:[{beneficio_id,periodo,valor}], usos:[{beneficio_id,periodo,legajo}], emp:[{legajo,nombre,activo}] }
   * → { beneficios:[{ id,nombre,signo,valor,guardado,base }], filas:[{ legajo,nombre,marcas:{id:bool}, impacto }], totales:{ porBeneficio:{id:importe}, impacto }, avisos:[] }
   *   guardado = el mes ya tiene valor guardado · base = mes del que sale la propuesta cuando no está guardado (null si no hay ninguno).
   */
  function armar(o) {
    const periodo = o.periodo, avisos = [];
    const bens = (o.beneficios || []).filter(b => b.activo !== false).slice().sort((a, b) => (num(a.orden) - num(b.orden)) || (num(a.id) - num(b.id)));
    const info = bens.map(b => {
      const propio = (o.valores || []).find(v => Number(v.beneficio_id) === Number(b.id) && v.periodo === periodo);
      const base = propio ? periodo : mesBase(o.valores, b.id, periodo), v = propio || (base ? (o.valores || []).find(x => Number(x.beneficio_id) === Number(b.id) && x.periodo === base) : null);
      return { id: Number(b.id), nombre: b.nombre, signo: Number(b.signo) < 0 ? -1 : 1, valor: v ? num(v.valor) : 0, guardado: !!propio, base: propio ? null : base };
    });
    const sets = new Map(info.map(b => [b.id, new Set((o.usos || []).filter(u => Number(u.beneficio_id) === b.id && u.periodo === (b.guardado ? periodo : b.base)).map(u => Number(u.legajo)))]));
    const pend = info.filter(b => !b.guardado);
    if (pend.length) avisos.push('Sin guardar para ' + periodo + ': ' + pend.map(b => b.nombre + (b.base ? ' (propuesta de ' + b.base + ')' : ' (sin valor anterior)')).join(', ') + '.');
    const filas = [], vistos = new Set();
    const fila = (legajo, nombre) => {
      const marcas = {}; let impacto = 0;
      for (const b of info) { const u = sets.get(b.id).has(legajo); marcas[b.id] = u; if (u) impacto += b.signo * b.valor; }
      return { legajo, nombre: nombre || '', marcas, impacto: r2(impacto) };
    };
    for (const e of o.emp || []) {
      const legajo = Number(e.legajo), usa = info.some(b => sets.get(b.id).has(legajo));
      if (e.activo === false && !usa) continue;                          // egresado que no usa nada: no se lista
      vistos.add(legajo); filas.push(fila(legajo, e.nombre));
    }
    for (const b of info) for (const l of sets.get(b.id)) if (!vistos.has(l)) { vistos.add(l); filas.push(fila(l, '')); avisos.push('El legajo ' + l + ' usa un beneficio y no está en el padrón.'); }
    filas.sort((a, b) => a.legajo - b.legajo);
    const porBeneficio = {}; for (const b of info) porBeneficio[b.id] = r2(filas.filter(f => f.marcas[b.id]).length * b.valor * b.signo);
    return { beneficios: info, filas, totales: { porBeneficio, impacto: r2(filas.reduce((s, f) => s + f.impacto, 0)) }, avisos };
  }

  /** Recalcula el impacto de una fila después de tildar/destildar (marcas ya modificadas). */
  function impactoDe(marcas, beneficios) { return r2((beneficios || []).reduce((s, b) => s + (marcas[b.id] ? b.signo * b.valor : 0), 0)); }

  /** Filas a guardar de un mes: valor por beneficio y legajos tildados. */
  function paraGuardar(res, periodo) {
    return {
      valores: res.beneficios.map(b => ({ beneficio_id: b.id, periodo, valor: r2(b.valor) })),
      usos: res.beneficios.flatMap(b => res.filas.filter(f => f.marcas[b.id]).map(f => ({ beneficio_id: b.id, periodo, legajo: f.legajo })))
    };
  }
  return { mesBase, armar, impactoDe, paraGuardar };
});
