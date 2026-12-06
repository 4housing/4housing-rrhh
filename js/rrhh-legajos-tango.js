/* ==========================================================================
   RRHH · actualizar los legajos desde el export «Legajos» de Tango (4Commerce) y llevar el historial de cambios. Un solo archivo.
   · esFormato(matriz) / leer(matriz) — lee el export (columnas «Número», «Apellido», «Nombre», «Fecha de ingreso», «Fecha de egreso de último tramo»,
       «Código de categoría», «Código de departamento») → { formato:'tango', filas:[{ legajo, nombre, departamento, categoria_recibo, alta_tango, fecha_egreso }], avisos, errores }.
       Nombre = «Apellido, Nombre» (sin apellido materno). El departamento viene como código (01…05) y se traduce con DEPTOS.
       NO se lee ni se guarda C.U.I.L., documento, domicilio, teléfono, correo, sueldo ni nada que no sea de la lista de arriba.
   · comparar(filas, actuales) — qué cambiaría contra rrhh_empleados → { cambios:[{ legajo, campo, antes, despues }], nuevos:[fila a insertar], noEnArchivo:[legajo], iguales }.
       Un dato vacío en el archivo no borra el que ya hay.
   · cambiosEdicion(antes, despues, campos) — cambios de una edición a mano, para el historial.
   · guardar(sb, res, origen) / registrar(sb, legajo, cambios, origen) — aplican y escriben en rrhh_legajo_historial (necesita sql/rrhh_35_legajo_historial.sql).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHLegajosTango = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // código de departamento de Tango → nombre del padrón. Los nombres son los que ya usa la app; la tabla se dedujo cruzando el export con las pantallas (confirmada por RRHH).
  const DEPTOS = { '01': 'GERENCIA ADMIN Y FINANZAS', '02': 'GERENCIA COMERCIAL', '03': 'GERENCIA TECNICA', '04': 'GERENCIA COMPRAS Y LOGISTICA', '05': 'GERENCIA OPERACIONES' };
  const CAMPOS = ['nombre', 'departamento', 'categoria_recibo', 'alta_tango', 'fecha_egreso'];
  const ETIQUETAS = { nombre: 'Nombre', departamento: 'Departamento', categoria_recibo: 'Categoría de recibo', categoria_efectivo: 'Categoría de efectivo', alta_tango: 'Ingreso (Tango)', fecha_egreso: 'Egreso',
    alta_original: 'Alta original', ultima_alta: 'Última alta', grupo: 'Grupo', tipo_pago: 'Tipo de pago', mensual_desde: 'Mensualizado desde', horas_dia: 'Horas por día', legajo_nuevo: 'Legajo nuevo' };
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const txt = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const pad = n => String(n).padStart(2, '0');

  /** Date (con +12 h para no caer en el día anterior), serie de Excel, 'AAAA-MM-DD' o 'dd/mm/aaaa' → 'AAAA-MM-DD' (o null) */
  function fechaDe(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) { if (isNaN(v)) return null; return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10); }
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10); }
    const s = String(v).trim(); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); return m ? m[3] + '-' + pad(m[2]) + '-' + pad(m[1]) : null;
  }

  function cabecera(mat) {
    const h = (mat || []).findIndex(r => Array.isArray(r) && r.some(c => norm(c) === 'numero') && r.some(c => norm(c) === 'codigo de departamento') && r.some(c => norm(c) === 'codigo de categoria'));
    return h;
  }
  const esFormato = mat => cabecera(mat) >= 0;

  function leer(mat) {
    const out = { formato: 'tango', filas: [], avisos: [], errores: [] };
    const h = cabecera(mat); if (h < 0) { out.errores.push('No encuentro las columnas «Número», «Código de departamento» y «Código de categoría». ¿Es el export de Legajos de Tango?'); return out; }
    const c = mat[h].map(norm), ix = k => c.indexOf(k);
    const iN = ix('numero'), iA = ix('apellido'), iNo = ix('nombre'), iI = ix('fecha de ingreso'), iE = ix('fecha de egreso de ultimo tramo'), iC = ix('codigo de categoria'), iD = ix('codigo de departamento');
    if (iA < 0 || iNo < 0) { out.errores.push('Faltan las columnas «Apellido» y «Nombre».'); return out; }
    const vistos = new Set(), codigosRaros = new Set(); let sinDepto = 0;
    for (let i = h + 1; i < mat.length; i++) {
      const r = mat[i]; if (!Array.isArray(r)) continue;
      const legajo = Number(r[iN]); if (!Number.isInteger(legajo) || legajo <= 0) continue;
      if (vistos.has(legajo)) { out.avisos.push('Legajo ' + legajo + ' repetido: se usa la primera fila.'); continue; } vistos.add(legajo);
      const ap = txt(r[iA]), no = txt(r[iNo]), cod = txt(r[iD]).padStart(2, '0');
      let depto = null; if (!txt(r[iD])) sinDepto++; else if (DEPTOS[cod]) depto = DEPTOS[cod]; else codigosRaros.add(txt(r[iD]));
      out.filas.push({ legajo, nombre: ap && no ? ap + ', ' + no : (ap || no), departamento: depto, categoria_recibo: txt(r[iC]).toUpperCase() || null, alta_tango: iI >= 0 ? fechaDe(r[iI]) : null, fecha_egreso: iE >= 0 ? fechaDe(r[iE]) : null });
    }
    if (codigosRaros.size) out.avisos.push('Códigos de departamento que no conozco (no se cambia el departamento de esos legajos): ' + [...codigosRaros].join(', ') + '.');
    if (sinDepto) out.avisos.push(sinDepto + ' legajo(s) sin código de departamento: no se cambia su departamento.');
    if (!out.filas.length) out.errores.push('No encontré legajos con número en el archivo.');
    return out;
  }

  function comparar(filas, actuales) {
    const por = new Map((actuales || []).map(e => [Number(e.legajo), e])), cambios = [], nuevos = [], visto = new Set(); let iguales = 0;
    for (const f of filas || []) {
      visto.add(f.legajo); const e = por.get(f.legajo);
      if (!e) {
        nuevos.push({ legajo: f.legajo, nombre: f.nombre || null, departamento: f.departamento == null ? null : f.departamento, categoria_recibo: f.categoria_recibo == null ? null : f.categoria_recibo,
          alta_tango: f.alta_tango || null, ultima_alta: f.alta_tango || null, fecha_egreso: f.fecha_egreso || null });
        cambios.push({ legajo: f.legajo, campo: 'legajo_nuevo', antes: null, despues: f.nombre || String(f.legajo) }); continue;
      }
      let hubo = false;
      for (const k of CAMPOS) {
        const nv = f[k]; if (nv === undefined || nv === null || nv === '') continue;      // un dato vacío no borra el que ya hay
        const ant = e[k] == null || e[k] === '' ? null : String(e[k]);
        if (ant !== String(nv)) { cambios.push({ legajo: f.legajo, campo: k, antes: ant, despues: String(nv) }); hubo = true; }
      }
      if (!hubo) iguales++;
    }
    return { cambios, nuevos, noEnArchivo: [...por.keys()].filter(l => !visto.has(l)).sort((a, b) => a - b), iguales };
  }

  /** cambios de una edición a mano: solo los campos que se pasan y que cambian (vacío ≡ null) */
  function cambiosEdicion(antes, despues, campos) {
    const v = x => (x == null || x === '' ? null : String(x)), out = [];
    for (const k of campos) if (Object.prototype.hasOwnProperty.call(despues, k) && v((antes || {})[k]) !== v(despues[k])) out.push({ campo: k, antes: v((antes || {})[k]), despues: v(despues[k]) });
    return out;
  }

  async function traerActuales(sb) {
    const out = [];
    for (let d = 0; ; d += 1000) {
      const { data, error } = await sb.from('rrhh_empleados').select('legajo,nombre,departamento,categoria_recibo,alta_tango,fecha_egreso,ultima_alta').order('legajo').range(d, d + 999);
      if (error) throw new Error('rrhh_empleados: ' + error.message); out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  async function escribirHistorial(sb, filas) {
    for (let i = 0; i < filas.length; i += 500) { const { error } = await sb.from('rrhh_legajo_historial').insert(filas.slice(i, i + 500)); if (error) throw new Error(error.message); }
  }
  async function registrar(sb, legajo, cambios, origen) {
    if (!cambios || !cambios.length) return null;
    try { await escribirHistorial(sb, cambios.map(c => ({ legajo, campo: c.campo, antes: c.antes, despues: c.despues, origen: origen || 'Manual' }))); return null; }
    catch (e) { return 'El cambio se guardó, pero no pude anotarlo en el historial (' + e.message + '). ¿Se corrió sql/rrhh_35_legajo_historial.sql?'; }
  }
  /** aplica el archivo: actualiza solo los campos que cambian, da de alta los legajos nuevos y anota todo en el historial. Falla antes de tocar nada si falta la tabla del historial. */
  async function guardar(sb, res, origen) {
    const sonda = await sb.from('rrhh_legajo_historial').select('id').limit(1);
    if (sonda.error) throw new Error('Falta correr sql/rrhh_35_legajo_historial.sql en Supabase (historial de cambios): ' + sonda.error.message);
    const C = comparar(res.filas, await traerActuales(sb)), porLeg = new Map();
    for (const c of C.cambios) if (c.campo !== 'legajo_nuevo') { if (!porLeg.has(c.legajo)) porLeg.set(c.legajo, {}); porLeg.get(c.legajo)[c.campo] = c.despues; }
    for (const [leg, obj] of porLeg) { const { error } = await sb.from('rrhh_empleados').update(obj).eq('legajo', leg); if (error) throw new Error('legajo ' + leg + ': ' + error.message); }
    for (let i = 0; i < C.nuevos.length; i += 200) { const { error } = await sb.from('rrhh_empleados').insert(C.nuevos.slice(i, i + 200)); if (error) throw new Error('legajos nuevos: ' + error.message); }
    try { await escribirHistorial(sb, C.cambios.map(c => ({ legajo: c.legajo, campo: c.campo, antes: c.antes, despues: c.despues, origen: origen || 'Importación de Tango' }))); }
    catch (e) { throw new Error('Los legajos se actualizaron pero no pude escribir el historial: ' + e.message); }
    return { cambios: C.cambios.length, legajosCambiados: porLeg.size, nuevos: C.nuevos.length, iguales: C.iguales, noEnArchivo: C.noEnArchivo.length };
  }
  return { DEPTOS, CAMPOS, ETIQUETAS, fechaDe, esFormato, leer, comparar, cambiosEdicion, traerActuales, registrar, guardar };
});
