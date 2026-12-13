/* ==========================================================================
   RRHH · presentismo de operarios por quincena, calculado desde Fichadas. Lógica pura, sin DOM ni nombres: solo legajos.
   Regla de administración: se liquida por quincena, no se prorratea al ingresar y se cobra solo si se trabajó TODA la quincena sin ninguna falta,
   sin importar el motivo (ausencia justificada o no, enfermedad, ART…).
   Decisiones que la regla no cierra y quedan como opciones (a confirmar con RRHH):
     · vacacionesCuentan: si los días de vacaciones cuentan como falta (por defecto no).
     · tardanzasCuentan: si las llegadas tarde y salidas antes de hora (horas de menos) cuentan como falta (por defecto sí).
   Entrada: partes del período ya armados como en Fichadas (con esperadoMin, marcas, n, pagado, resolucion, clase, codigos) y la función de ausentismo de Fichadas.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHPresentismo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ANOMALIAS = ['ausente', 'fichada_unica', 'tarde', 'salida_temprana'];   // decisiones de Fichadas que cambian si hubo falta (un feriado a revisar no es una falta)
  /** Primera y última fecha de una quincena: q = 1 (1 al 15) o 2 (16 a fin de mes). */
  function quincena(mes, q) {
    const [y, m] = mes.split('-').map(Number), pad = n => String(n).padStart(2, '0'), ult = new Date(y, m, 0).getDate();
    return q === 2 ? { desde: mes + '-16', hasta: mes + '-' + pad(ult) } : { desde: mes + '-01', hasta: mes + '-15' };
  }
  /**
   * partes: [{ legajo, fecha, marcas, clase, ... }] · ausentismo(parte) → { inj, just, vac } en minutos · opts: { vacacionesCuentan, tardanzasCuentan }
   * → Map legajo → { estado:'cobra'|'no_cobra'|'pendiente', cobra, faltas:[{ fecha, tipo:'ausencia'|'menos'|'vacaciones', min, justificada }], pendientes:[fecha], dias }
   *   Una falta CONFIRMADA es una ausencia justificada, una ausencia o horas de menos ya resueltas en Fichadas, o (si se pide) vacaciones.
   *   Un día con una decisión SIN RESOLVER en Fichadas (ausente sin justificar, fichada única, llegada tarde, salida temprana, y que no esté ya revisado) no es falta todavía: queda «pendiente»,
   *   porque RRHH puede completar la fichada o justificarlo. Estado: no cobra si hay una falta confirmada; pendiente si no hay faltas pero sí días sin resolver; cobra si no hay ninguna de las dos.
   */
  function evaluar(partes, ausentismo, opts) {
    opts = opts || {}; const vacCuentan = !!opts.vacacionesCuentan, tarde = opts.tardanzasCuentan !== false, out = new Map();
    for (const p of partes) {
      let r = out.get(p.legajo); if (!r) out.set(p.legajo, r = { estado: 'cobra', cobra: true, faltas: [], pendientes: [], dias: 0 }); r.dias++;
      const a = ausentismo(p) || {}, marcas = p.marcas || [], esAusencia = marcas.includes('ausente'), sinResolver = p.clase === 'revisar' && !p.revisado && marcas.some(m => ANOMALIAS.includes(m));
      if (a.inj > 0 || a.just > 0) {
        if (!esAusencia && !tarde) continue;
        if (a.inj > 0 && sinResolver) r.pendientes.push(p.fecha);
        else r.faltas.push({ fecha: p.fecha, tipo: esAusencia ? 'ausencia' : 'menos', min: (a.inj || 0) + (a.just || 0), justificada: !(a.inj > 0) });
      } else if (a.vac > 0 && vacCuentan) r.faltas.push({ fecha: p.fecha, tipo: 'vacaciones', min: a.vac, justificada: true });
      else if (sinResolver) r.pendientes.push(p.fecha);
    }
    for (const r of out.values()) { r.cobra = !r.faltas.length && !r.pendientes.length; r.estado = r.faltas.length ? 'no_cobra' : r.pendientes.length ? 'pendiente' : 'cobra'; }
    return out;
  }
  return { quincena, evaluar };
});
