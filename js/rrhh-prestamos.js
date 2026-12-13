/* ==========================================================================
   RRHH · Préstamos (adelantos de sueldo). Lógica pura, sin pantalla ni base.
   Entrada: las filas del Excel «Novedades registradas» de Delta (Fecha, Número de legajo, Apellido y nombre, Código de novedad, Valor).
   Solo se usan ADELANTO (se da) y DESCADEL (se devuelve, descuento en el recibo). Lo demás se ignora.
   El mes de un movimiento es el mes de la fecha de la novedad (estoy suponiendo que coincide con el recibo: verificar con RRHH).
   Los movimientos con fecha posterior a «hoy» son la PROYECCIÓN: lo que Delta ya tiene cargado para devolver.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHPrestamos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TOL = 1;                                   // $1 de tolerancia: los descuentos en cuotas redondean a centavos
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const num = x => { if (typeof x === 'number') return x; const t = String(x == null ? '' : x).trim(); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); };   // «1.250,50» (es) o «1250.5»

  /** Fecha del Excel (Date, número de serie o texto dd/mm/aaaa o aaaa-mm-dd) → 'aaaa-mm-dd', o null. */
  function aIso(v) {
    if (v instanceof Date) return isNaN(v) ? null : new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10);   // +12 h: evita el corrimiento de un día por zona horaria
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
    const s = String(v == null ? '' : v).trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return null;
  }

  /** Filas del Excel (objetos por encabezado) → { movs, ignoradas, errores }. */
  function leer(filas) {
    const out = { movs: [], ignoradas: 0, errores: [] };
    (filas || []).forEach((f, i) => {
      const g = {}; Object.keys(f).forEach(k => { g[norm(k)] = f[k]; });
      const cod = String(g['codigo de novedad'] == null ? '' : g['codigo de novedad']).trim().toUpperCase();
      if (cod !== 'ADELANTO' && cod !== 'DESCADEL') { out.ignoradas++; return; }
      const fecha = aIso(g['fecha']), legajo = Number(g['numero de legajo']), importe = num(g['valor']);
      if (!fecha) { out.errores.push('Fila ' + (i + 2) + ': fecha no válida'); return; }
      if (!Number.isInteger(legajo) || legajo <= 0) { out.errores.push('Fila ' + (i + 2) + ': legajo no válido'); return; }
      if (!(importe > 0)) { out.errores.push('Fila ' + (i + 2) + ': importe no válido'); return; }
      out.movs.push({ fecha, legajo, nombre: String(g['apellido y nombre'] || '').trim(), tipo: cod === 'ADELANTO' ? 'adelanto' : 'descuento', importe });
    });
    return out;
  }

  const r2 = x => Math.round(x * 100) / 100;
  const ESTADOS = { saldado: 'Saldado', plan: 'Se cancela con los descuentos cargados', sinplan: 'Queda saldo sin descuento cargado', demas: 'Descontado de más (revisar)' };

  /** Una fila por legajo. hoy = 'aaaa-mm-dd'. */
  function porPersona(movs, hoy) {
    const m = new Map();
    for (const x of movs) {
      if (!m.has(x.legajo)) m.set(x.legajo, { legajo: x.legajo, nombre: x.nombre, adelantos: 0, descHoy: 0, descFut: 0, nFut: 0, ultAdelanto: null, ultDesc: null });
      const p = m.get(x.legajo);
      if (x.nombre) p.nombre = x.nombre;
      if (x.tipo === 'adelanto') { p.adelantos += x.importe; if (!p.ultAdelanto || x.fecha > p.ultAdelanto) p.ultAdelanto = x.fecha; }
      else { if (x.fecha <= hoy) p.descHoy += x.importe; else { p.descFut += x.importe; p.nFut++; } if (!p.ultDesc || x.fecha > p.ultDesc) p.ultDesc = x.fecha; }
    }
    return [...m.values()].map(p => {
      const saldoHoy = r2(p.adelantos - p.descHoy), saldoProy = r2(saldoHoy - p.descFut);
      const estado = saldoProy < -TOL ? 'demas' : saldoProy > TOL ? 'sinplan' : saldoHoy > TOL ? 'plan' : 'saldado';
      return { ...p, adelantos: r2(p.adelantos), descHoy: r2(p.descHoy), descFut: r2(p.descFut), saldoHoy, saldoProy, estado, texto: ESTADOS[estado],
        cancelaEl: estado === 'plan' ? p.ultDesc : null };
    }).sort((a, b) => a.legajo - b.legajo);
  }

  /** Una fila por legajo y mes (recibo): lo que se da, lo que se descuenta y el saldo acumulado al cierre de ese mes. */
  function porRecibo(movs, hoy) {
    const m = new Map();
    for (const x of movs) {
      const k = x.legajo + '|' + x.fecha.slice(0, 7);
      if (!m.has(k)) m.set(k, { legajo: x.legajo, nombre: x.nombre, mes: x.fecha.slice(0, 7), adelanto: 0, descuento: 0 });
      const r = m.get(k); if (x.nombre) r.nombre = x.nombre;
      r[x.tipo === 'adelanto' ? 'adelanto' : 'descuento'] += x.importe;
    }
    const filas = [...m.values()].sort((a, b) => a.legajo - b.legajo || a.mes.localeCompare(b.mes)), acum = new Map();
    const mesHoy = hoy.slice(0, 7);
    return filas.map(r => {
      const s = r2((acum.get(r.legajo) || 0) + r.adelanto - r.descuento); acum.set(r.legajo, s);
      return { ...r, adelanto: r2(r.adelanto), descuento: r2(r.descuento), saldo: s, proyectado: r.mes > mesHoy };
    });
  }

  return { TOL, ESTADOS, aIso, leer, porPersona, porRecibo };
});
