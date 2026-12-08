/* ==========================================================================
   RRHH · pantalla «Extras» de mensualizados en efectivo: horas extra, sábados, feriados y vacaciones trabajadas de personas que no fichan.
   Es UNA sola solapa: arriba se carga (legajo, fecha, tipo, cantidad), abajo se ve el mes valorizado por persona y por día. Lo que se ve acá es lo que suma la columna «Extras» de la Liquidación.
   Los carga y autoriza a la vez el supervisor o RRHH (permiso «Autorizar solicitudes» con Editar). No tiene nada que ver con Delta.
   Se monta con RRHHVistaExtras.montar({ sb, $main, esc, PERM, XLSX, Ext: RRHHExtras, Efm: RRHHEfectivoMens, Tabla, titulo }). Necesita sql/rrhh_54 (y sql/rrhh_60 para «Vacaciones trabajadas»).
   Todo pasa por funciones de la base que validan el permiso: rrhh_extra_personas / listar / cargar / anular. Para valorizar hace falta además permiso Ver en «Costos» (escala); sin él no se muestran importes.
   ========================================================================== */
(function (root) {
  'use strict';
  const DIAS3 = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const diaC = f => (f ? DIAS3[new Date(f + 'T12:00:00Z').getUTCDay()] + ' ' + f.slice(8, 10) + '/' + f.slice(5, 7) : '');
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  const pad = n => String(n).padStart(2, '0');
  const MESES = ['', 'ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const mmy = p => pad(Number(p.slice(5, 7))) + '/' + p.slice(0, 4);
  const ars = n => (n == null || !isFinite(n) ? '' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));   // importe con dos decimales
  const mon = n => (n == null || !isFinite(n) ? '' : '$ ' + ars(n));                                                                                      // moneda: $ 1.234,56
  const cnt = x => String(Math.round(x * 100) / 100).replace('.', ',');
  const TIPOS_VISTA = ['extra50oc', 'sabado', 'feriado', 'vacaciones'];       // la «Extra 50% (recibo)» ya no se maneja acá
  const ESTADO_TXT = { pendiente: 'Pendiente', autorizada: 'Autorizada', pasada: 'Autorizada' };
  const ETQ = { extra50oc: 'Hora extra 50%', sabado: 'Sábado', feriado: 'Feriado', vacaciones: 'Vacaciones trabajadas' };

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx, X = ctx.Ext || root.RRHHExtras, E = ctx.Efm || root.RRHHEfectivoMens, PR = ctx.Proyectos || root.RRHHProyectos, GG = root.RRHHImputacionExtras.GG;
    titulo('Efectivo mensualizados', 'Extras: horas extra, sábados, feriados y vacaciones trabajadas de quienes no fichan (alimentan la columna Extras de la Liquidación)');
    if (!(PERM.ver.has('autorizar') || PERM.ver.has('liquidacion'))) { $main.innerHTML = '<div class="empty">Para ver las extras hace falta permiso de <b>Ver</b> en «Autorizar solicitudes» o en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeCargar = PERM.editar.has('autorizar'), $ = id => document.getElementById(id);
    const hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { filas: [], personas: [], mes: mesHoy, val: null, gPers: null, gDia: null, gDet: null, sub: puedeCargar ? 'novedades' : 'resumen', sel: new Set(), bus: '', proy: { lista: [], error: null } };
    $main.innerHTML = '<div class="barra" style="gap:8px"><label>Mes <select id="ex-mes"></select></label>'
      + '<button type="button" class="btn" data-sub="resumen">Resumen del mes</button><button type="button" class="btn sec" data-sub="novedades">Novedades (carga)</button><span class="sp"></span><button type="button" class="btn sec" id="ex-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="ex-msg" style="margin:8px 0"></div>'
      + '<div id="ex-p-resumen"><div id="ex-res"></div>'
      + '<h3 style="margin:10px 0 6px;font-size:14px">Por persona</h3><div id="ex-pers" class="es-centro lq-compu"></div>'
      + '<h3 style="margin:16px 0 6px;font-size:14px">Por día</h3><div id="ex-dia" class="es-centro"></div>'
      + '<p class="nota" style="margin-top:8px"><b>Importe</b> = base × factor × cantidad: hora extra 50% = base × 0,0075 por hora · sábado = base × 0,06 por día · feriado = base × 0,08 por día · vacaciones trabajadas = bruto de recibo ÷ 25 por día (sin el copar; deducida de 3 liquidaciones de Tango, verificala con RRHH). '
      + '<b>Base</b> = bruto del recibo (sueldo de la escala ÷ 0,83) + copar. Los importes se ven con permiso «Costos». Esto es lo que suma la columna Extras de la Liquidación.</p></div>'
      + '<div id="ex-p-novedades" style="display:none">' + (puedeCargar ? '<div class="card"><div class="card-b">'
        + '<div class="barra" style="flex-wrap:wrap;gap:8px"><label>Fecha <input type="date" id="ex-fecha"></label>'
        + '<label>Concepto <select id="ex-tipo">' + TIPOS_VISTA.map(k => '<option value="' + k + '">' + esc(ETQ[k]) + '</option>').join('') + '</select></label>'
        + '<label><span id="ex-uni">Horas</span> <input type="number" id="ex-cant" min="0.25" max="24" step="0.25" style="width:80px"></label>'
        + '<label>Comentario <input id="ex-com" maxlength="200" placeholder="tarea, obra (opcional)" style="min-width:180px"></label>'
        + '<label>Proyecto <input id="ex-proy" list="ex-dl" placeholder="elegí el proyecto" autocomplete="off" style="min-width:230px"></label><span id="ex-dlw"></span></div>'
        + '<div class="barra" style="gap:8px;margin-top:8px"><label>Personas <input id="ex-bus" placeholder="buscar legajo o apellido" style="min-width:200px" autocomplete="off"></label>'
        + '<button type="button" class="btn sec" id="ex-todos">Marcar las que se ven</button><button type="button" class="btn sec" id="ex-nada">Limpiar</button><span id="ex-nsel" class="nota" style="margin:0"></span></div>'
        + '<div id="ex-chk" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:2px 12px;max-height:210px;overflow:auto;border:1px solid var(--line,#d8d4c8);border-radius:6px;padding:6px 8px;margin:8px 0;background:#fff"></div>'
        + '<button type="button" class="btn" id="ex-cargar">Cargar</button>'
        + '<p class="nota" style="margin:6px 0 0">Elegí la fecha, el concepto y las personas: se genera <b>un registro por persona</b>. Sábado y feriado: 1 día. «Vacaciones trabajadas» es un caso no habitual (se paga el día además de las vacaciones). <b>Toda carga queda «Pendiente» hasta que la autorice otra persona</b> (no quien la cargó; lo mismo vale para lo que cargan los supervisores desde la app) y recién ahí suma en la Liquidación. Una misma persona, día y concepto no se puede cargar dos veces. El domingo todavía no está definido. Las que cargan los supervisores desde la app aparecen acá también.</p></div></div>' : '')
      + '<h3 style="margin:12px 0 6px;font-size:14px">Novedades cargadas (un renglón por carga)</h3><div id="ex-aut" class="barra" style="margin:0 0 6px"></div><div id="ex-tabla" class="es-centro"></div></div>';
    const msg = (t, c) => { const e = $('ex-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    async function pg(tabla, cols, ord, fil) { const out = []; for (let d = 0; ; d += 1000) { let q = sb.from(tabla).select(cols); for (const [k, v] of Object.entries(fil || {})) q = q.eq(k, v); const { data, error } = await ord.reduce((x, c) => x.order(c), q).range(d, d + 999); if (error) throw new Error(error.message); out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; }

    async function cargar() {
      msg('Cargando…');
      const r = await sb.rpc('rrhh_extra_listar', { p_dias: 400 });
      if (r.error) { msg('No pude leer las extras: ' + r.error.message + ' (¿ya se corrió sql/rrhh_54_extras_mensualizados.sql?)', 'mal'); return; }
      est.filas = (r.data || []).filter(f => TIPOS_VISTA.includes(f.tipo) && f.estado !== 'anulada');
      await cargarValores();
      const ult12 = Array.from({ length: 12 }, (_, k) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); });
      const meses = [...new Set([...est.filas.map(f => String(f.fecha).slice(0, 7)), ...ult12])].sort().reverse();
      if (!meses.includes(est.mes)) est.mes = meses[0];
      $('ex-mes').innerHTML = meses.map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
      msg(''); pintar();
    }
    // Para valorizar hace falta la escala (permiso «Costos»); sin permiso o sin datos no se muestran importes
    async function cargarValores() {
      est.val = null; if (!E || !PERM.ver.has('costos')) return;
      try {
        let emp; try { emp = await pg('rrhh_empleados', 'legajo,categoria_escala,categoria_recibo,tipo_pago', ['legajo']); } catch (e) { try { emp = await pg('rrhh_empleados', 'legajo,categoria_escala,categoria_recibo', ['legajo']); } catch (e2) { emp = await pg('rrhh_empleados', 'legajo,categoria_escala', ['legajo']); } }
        const esc2 = await pg('rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo'], { grupo: 'administrativo' });
        est.val = { cat: new Map(emp.map(e => [Number(e.legajo), e.categoria_escala || e.categoria_recibo || ''])), esc: esc2, jorn: new Set(emp.filter(e => e.tipo_pago === 'jornalizado').map(e => Number(e.legajo))) };
      } catch (e) { est.val = null; }
    }
    // base y bruto de una persona en un mes (null = sin escala)
    const baseDe = (legajo, periodo) => {
      if (!est.val) return null; const e = E.vigente(est.val.esc, est.val.cat.get(Number(legajo)), periodo); if (!e) return null;
      const bruto = Math.round(Number(e.sueldo_recibo || 0) / E.NETO * 100) / 100; return { bruto, base: Math.round((bruto + Number(e.copar || 0)) * 100) / 100 };
    };
    const importe = f => { const b = baseDe(f.legajo, String(f.fecha).slice(0, 7)); return b ? E.importeExtra(f.tipo, b.base, f.cantidad, b.bruto) : null; };

    // los jornalizados (sin escala administrativa) no van acá: se liquidan con jornales
    function filasMes(conPendientes) { return est.filas.filter(f => String(f.fecha).slice(0, 7) === est.mes && (conPendientes || f.estado !== 'pendiente') && !(est.val && est.val.jorn.has(Number(f.legajo)) && !baseDe(f.legajo, est.mes))).sort((a, b) => a.legajo - b.legajo || String(a.fecha).localeCompare(String(b.fecha))); }
    function porPersona(rows) {
      const m = new Map();
      for (const f of rows) {
        const l = Number(f.legajo), o = m.get(l) || { legajo: l, nombre: f.persona || '', base: null, cant: { extra50oc: 0, sabado: 0, feriado: 0, vacaciones: 0 }, imp: { extra50oc: 0, sabado: 0, feriado: 0, vacaciones: 0 }, sinEscala: false };
        o.cant[f.tipo] += Number(f.cantidad); const i = importe(f); if (i == null) { if (est.val) o.sinEscala = true; } else o.imp[f.tipo] += i;
        const b = baseDe(l, est.mes); o.base = b ? b.base : null; m.set(l, o);
      }
      return [...m.values()].sort((a, b) => a.legajo - b.legajo).map(o => ({ ...o, total: Math.round(TIPOS_VISTA.reduce((s, t) => s + o.imp[t], 0) * 100) / 100 }));
    }
    function pintar() {
      document.querySelectorAll('[data-sub]').forEach(b => b.classList.toggle('sec', b.dataset.sub !== est.sub));
      $('ex-p-resumen').style.display = est.sub === 'resumen' ? '' : 'none'; $('ex-p-novedades').style.display = est.sub === 'novedades' ? '' : 'none';
      if (est.sub === 'resumen') pintarResumen(); else pintarNovedades();
    }
    function pintarResumen() {
      const rows = filasMes(), pers = porPersona(rows), val = !!est.val, pend = filasMes(true).filter(f => f.estado === 'pendiente').length;
      const tot = t => pers.reduce((s, p) => s + p.imp[t], 0), cn = t => pers.reduce((s, p) => s + p.cant[t], 0), totalGral = pers.reduce((s, p) => s + p.total, 0), sinEsc = pers.filter(p => p.sinEscala);
      $('ex-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · ' + pers.length + ' persona(s) · ' + rows.length + ' carga(s)<br>'
        + TIPOS_VISTA.map(t => '<b>' + esc(ETQ[t]) + ':</b> ' + cnt(cn(t)) + (t === 'extra50oc' ? ' h' : ' día(s)') + (val ? ' · $ ' + ars(tot(t)) : '')).join(' &nbsp;|&nbsp; ')
        + (val ? '<br><b>Total extras de efectivo: $ ' + ars(totalGral) + '</b> (es lo que suma la columna Extras de la Liquidación)' : '<br><span style="color:#8a6a00">Sin permiso «Costos» o sin escala cargada: se ven las cantidades, no los importes.</span>')
        + (pend ? '<br><span style="color:#8a6a00">' + pend + ' novedad(es) pendiente(s) de autorización: no se cuentan hasta que otra persona las autorice (solapa «Novedades»).</span>' : '') + (sinEsc.length ? '<br><span style="color:#8a6a00">Sin escala salarial (importe $ 0): ' + sinEsc.map(p => esc(corto(p.nombre) || p.legajo)).join(', ') + '.</span>' : '') + '</div></div>';
      const num = (k, tit, f, min) => ({ k, titulo: tit, tipo: 'n', min: min || 102, texto: x => mon(f(x) || 0), valor: x => f(x) || 0 });
      const cn2 = (k, tit, t) => ({ k, titulo: tit, tipo: 'n', min: 66, texto: x => cnt(x.cant[t]), valor: x => x.cant[t] });
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 44, texto: p => String(p.legajo), valor: p => p.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, texto: p => corto(p.nombre) || '(sin padrón)', html: p => '<span title="' + esc(p.legajo + ' · ' + (p.nombre || '')) + '">' + esc(corto(p.nombre) || '(sin padrón)') + '</span>' },
        ...(val ? [num('base', 'Base', p => p.base, 104)] : []),
        cn2('h', 'Hrs Extra', 'extra50oc'), ...(val ? [num('ih', '$ Hrs Extra', p => p.imp.extra50oc)] : []),
        cn2('s', 'Sáb.', 'sabado'), ...(val ? [num('is', '$ Sáb.', p => p.imp.sabado)] : []),
        cn2('fe', 'Fer.', 'feriado'), ...(val ? [num('if', '$ Fer.', p => p.imp.feriado)] : []),
        cn2('va', 'Vacaciones', 'vacaciones'), ...(val ? [num('iv', '$ Vacaciones', p => p.imp.vacaciones), num('tot', 'Total\nextras', p => p.total, 112)] : [])];
      cols.forEach(c => { c.fijo = true; });
      // títulos en una sola línea (salvo «Total extras») y columnas con el ancho de su texto más largo, a 11 px
      const cv = document.createElement('canvas').getContext('2d'), fam = getComputedStyle(document.body).fontFamily || 'sans-serif';
      const ancho = (t, peso) => { cv.font = peso + ' 11px ' + fam; return cv.measureText(t).width; };
      const IMAPA0 = { ih: 'extra50oc', is: 'sabado', if: 'feriado', iv: 'vacaciones' };
      for (const c of cols) {
        if (c.k === 'leg' || c.k === 'persona') continue;
        let w = Math.max(...String(c.titulo).split('\n').map(l => ancho(l, 700) + 40));
        w = Math.max(w, ...pers.map(p => ancho(c.texto(p), 400) + 14));
        const sumaT = IMAPA0[c.k] ? pers.reduce((a, p) => a + p.imp[IMAPA0[c.k]], 0) : c.k === 'tot' ? totalGral : null;
        if (sumaT != null) w = Math.max(w, ancho(mon(sumaT), 700) + 14);
        c.min = Math.max(c.min || 0, Math.ceil(w) + 6);
      }
      const MAPA = { h: 'extra50oc', s: 'sabado', fe: 'feriado', va: 'vacaciones' }, IMAPA = { ih: 'extra50oc', is: 'sabado', if: 'feriado', iv: 'vacaciones' };
      est.gPers = Tabla.crear({ el: $('ex-pers'), id: 'extras-pers-v3', columnas: cols, esc, compacta: true, vacio: 'No hay extras cargadas en ' + mmy(est.mes) + '.',
        pie: r => cols.map(c => c.k === 'persona' ? 'TOTAL · ' + r.length + ' pers.' : MAPA[c.k] ? cnt(r.reduce((s, p) => s + p.cant[MAPA[c.k]], 0)) : IMAPA[c.k] ? mon(r.reduce((s, p) => s + p.imp[IMAPA[c.k]], 0)) : c.k === 'tot' ? mon(r.reduce((s, p) => s + p.total, 0)) : '') });
      est.gPers.render(pers);
      // por día: una fila por fecha y concepto
      const dm = new Map();
      for (const f of rows) { const k = String(f.fecha).slice(0, 10) + '|' + f.tipo, o = dm.get(k) || { fecha: String(f.fecha).slice(0, 10), tipo: f.tipo, pers: new Set(), cant: 0, imp: 0 }; o.pers.add(Number(f.legajo)); o.cant += Number(f.cantidad); o.imp += importe(f) || 0; dm.set(k, o); }
      const dias = [...dm.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo));
      const cd = [{ k: 'fecha', titulo: 'Fecha', cls: 'izq', min: 84, texto: d => diaC(d.fecha), valor: d => d.fecha }, { k: 'tipo', titulo: 'Concepto', cls: 'izq', min: 150, texto: d => ETQ[d.tipo] },
        { k: 'np', titulo: 'Perso-\nnas', tipo: 'n', min: 62, texto: d => String(d.pers.size), valor: d => d.pers.size }, { k: 'cant', titulo: 'Cantidad', tipo: 'n', min: 78, texto: d => cnt(d.cant), valor: d => d.cant },
        ...(val ? [{ k: 'imp', titulo: 'Importe', tipo: 'n', min: 112, texto: d => mon(d.imp), valor: d => d.imp }] : [])];
      cd.forEach(c => { c.fijo = true; });
      est.gDia = Tabla.crear({ el: $('ex-dia'), id: 'extras-dia-v2', columnas: cd, esc, compacta: true, vacio: 'No hay extras cargadas en ' + mmy(est.mes) + '.',
        pie: r => cd.map(c => c.k === 'fecha' ? 'TOTAL · ' + r.length + ' día(s)' : c.k === 'imp' ? mon(r.reduce((s, d) => s + d.imp, 0)) : c.k === 'np' ? '' : c.k === 'cant' ? cnt(r.reduce((s, d) => s + d.cant, 0)) : '') });
      est.gDia.render(dias);
    }
    function pintarNovedades() {
      const rows = filasMes(true), val = !!est.val;
      const cols2 = [];
      cols2.push({ k: 'fecha', titulo: 'Fecha', cls: 'izq', min: 76, texto: f => diaC(String(f.fecha).slice(0, 10)), valor: f => String(f.fecha) },
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 120, texto: f => corto(f.persona) || '(sin padrón)', html: f => '<span title="' + esc((f.persona || '') + (f.cargado_por ? ' · cargó ' + f.cargado_por : '')) + '">' + esc(corto(f.persona) || '(sin padrón)') + '</span>' },
        { k: 'tipo', titulo: 'Tipo', cls: 'izq', min: 130, texto: f => ETQ[f.tipo] },
        { k: 'proy', titulo: 'Proyecto', cls: 'izq', min: 92, texto: f => f.proyecto || 'Sin clasificar', html: f => (f.proyecto ? '<span title="' + esc(f.proyecto_nombre || f.proyecto) + '">' + esc(f.proyecto) + '</span>' : '<span style="color:#8a6a00">—</span>') },
        { k: 'cant', titulo: 'Cant.', tipo: 'n', min: 62, texto: f => cnt(Number(f.cantidad)) + (f.tipo === 'extra50oc' ? ' h' : ' d'), valor: f => Number(f.cantidad) },
        ...(val ? [{ k: 'imp', titulo: 'Importe', tipo: 'n', min: 108, texto: f => (importe(f) == null ? '' : mon(importe(f))), valor: f => importe(f) || 0 }] : []),
        { k: 'est', titulo: 'Estado', cls: 'izq', min: 84, texto: f => ESTADO_TXT[f.estado] || f.estado, html: f => '<span title="' + esc(f.estado === 'pendiente' ? 'Cargó ' + (f.cargado_por || '') + ' · falta que la autorice otra persona' : f.autorizada_por ? 'Autorizó ' + f.autorizada_por : '') + '" style="padding:1px 6px;border-radius:4px;font-weight:600;background:' + (f.estado === 'pendiente' ? '#fff1cc;color:#8a5a00' : '#e3efd9;color:#37432c') + '">' + esc(ESTADO_TXT[f.estado] || f.estado) + '</span>' },
        { k: 'com', titulo: 'Coment.', cls: 'izq', min: 56, texto: f => (f.comentario ? 'Sí' : ''), html: f => (f.comentario ? '<span title="' + esc(f.comentario) + '" style="cursor:help">💬</span>' : '') });
      if (puedeCargar) cols2.push({ k: 'acc', titulo: '', fijo: true, min: 150, anchoMin: 150, texto: () => '', html: f => (f.estado === 'pendiente' ? (f.propia ? '<span class="nota" style="margin:0" title="La tiene que autorizar otra persona">la autoriza otra</span> ' : '<button type="button" class="btn" style="padding:1px 8px;font-size:12px;line-height:1.3;min-height:0;height:auto" data-autorizar="' + esc(f.id) + '" title="Autorizar esta carga">Autorizar</button> ') : '')
        + '<button type="button" class="btn sec" style="padding:1px 8px;font-size:12px;line-height:1.3;min-height:0;height:auto" data-anular="' + esc(f.id) + '" title="Anular esta carga">Anular</button>' });
      cols2.forEach(c => { c.fijo = true; });
      est.gDet = Tabla.crear({ el: $('ex-tabla'), id: 'extras-det-v4', columnas: cols2, esc, compacta: true, vacio: 'No hay extras cargadas en ' + mmy(est.mes) + '.',
        pie: r => cols2.map(c => c.k === 'persona' ? 'TOTAL · ' + r.length + ' carga(s)' : c.k === 'imp' ? mon(r.reduce((s, f) => s + (importe(f) || 0), 0)) : '') });
      est.gDet.render(rows);
      pintarAut();
    }
    // autorizar de a muchas: las pendientes que se ven en la tabla (con los filtros puestos), salvo las que cargó la misma persona que está mirando
    function pintarAut() {
      const b = $('ex-aut'); if (!b) return;
      const pend = filasMes(true).filter(f => f.estado === 'pendiente');
      const mias = pend.filter(f => f.propia).length, aut = pend.length - mias;
      b.innerHTML = puedeCargar && pend.length ? '<button type="button" class="btn" id="ex-autorizar-todas"' + (aut ? '' : ' disabled') + '>Autorizar las pendientes que se ven</button>'
        + (mias ? '<span class="nota" style="margin:0 0 0 8px">' + mias + ' cargada(s) por vos: las autoriza otra persona.</span>' : '') : '';
    }

    $main.addEventListener('click', async ev => {
      const au = ev.target.closest('[data-autorizar],#ex-autorizar-todas');
      if (au) {
        const ids = au.id === 'ex-autorizar-todas' ? est.gDet.filtradas().filter(f => f.estado === 'pendiente' && !f.propia).map(f => f.id) : [au.dataset.autorizar];
        if (!ids.length) return; if (ids.length > 1 && !confirm('¿Autorizar ' + ids.length + ' novedad(es)? Pasan a sumar en la columna Extras de la Liquidación.')) return;
        au.disabled = true; const r = await sb.rpc('rrhh_extra_autorizar', { p_ids: ids });
        if (r.error) { au.disabled = false; msg('No se pudo autorizar: ' + r.error.message, 'mal'); return; }
        await cargar(); msg('Autorizadas: ' + r.data + '.', 'ok'); return;
      }
      const a = ev.target.closest('[data-anular]'); if (!a) return;
      const motivo = prompt('Motivo de la anulación (obligatorio):'); if (motivo == null) return;
      const r = await sb.rpc('rrhh_extra_anular', { p_id: a.dataset.anular, p_motivo: motivo });
      if (r.error) { msg('No se pudo anular: ' + r.error.message, 'mal'); return; }
      await cargar(); msg('Carga anulada.', 'ok');
    });
    $('ex-mes').addEventListener('change', ev => { est.mes = ev.target.value; pintar(); });
    async function cargarPersonas() {
      if (!puedeCargar) return;
      // proyectos habilitados (el diccionario se arma en Bonos de proyecto › Proyectos habilitados); sin acceso a Compras ni a Costos
      { const h = await sb.from('rrhh_proyecto_habilitado').select('codigo,nombre').order('nombre'); est.proy = h.error ? { lista: [], error: h.error.message } : { lista: h.data || [], error: null }; pintarProy(); }
      const r = await sb.rpc('rrhh_extra_personas'); if (r.error) { msg('No pude leer las personas: ' + r.error.message, 'mal'); return; }
      est.personas = r.data || [];
      // quien ya egresó no se ofrece para cargar (si no hay permiso para leer las fechas del padrón, se ofrecen todos)
      try { est.egreso = new Map((await pg('rrhh_empleados', 'legajo,fecha_egreso', ['legajo'])).filter(e => e.fecha_egreso).map(e => [Number(e.legajo), String(e.fecha_egreso).slice(0, 10)])); } catch (e) { est.egreso = null; }
      pintarChk();
    }
    const listaProy = () => root.RRHHImputacionExtras.listaHabilitada(est.proy.lista);
    function pintarProy() { const w = $('ex-dlw'); if (w && PR) w.innerHTML = PR.datalist('ex-dl', listaProy()); }
    const visibles = () => { const q = est.bus.trim().toLowerCase(), hoyIso = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1) + '-' + pad(hoy.getDate()); return est.personas.filter(p => !(est.egreso && est.egreso.get(Number(p.legajo)) && est.egreso.get(Number(p.legajo)) < hoyIso)).filter(p => !q || (p.legajo + ' ' + p.nombre).toLowerCase().includes(q)).sort((a, b) => Number(a.legajo) - Number(b.legajo)); };
    function pintarChk() {
      if (!puedeCargar) return;
      $('ex-chk').innerHTML = visibles().map(p => '<label style="display:flex;gap:6px;align-items:center;font-size:12.5px;cursor:pointer"><input type="checkbox" data-l="' + p.legajo + '"' + (est.sel.has(Number(p.legajo)) ? ' checked' : '') + '> <span>' + esc(p.legajo + ' · ' + corto(p.nombre)) + '</span></label>').join('') || '<span class="nota">Sin coincidencias.</span>';
      $('ex-nsel').textContent = est.sel.size + ' seleccionada(s)'; $('ex-cargar').textContent = 'Cargar' + (est.sel.size ? ' (' + est.sel.size + ')' : '');
    }
    document.querySelectorAll('[data-sub]').forEach(b => b.addEventListener('click', () => { est.sub = b.dataset.sub; pintar(); }));
    if (puedeCargar) {
      const ajustarTipo = () => { const t = X.TIPOS[$('ex-tipo').value]; $('ex-uni').textContent = t.unidad === 'DIA' ? 'Días' : 'Horas'; if (t.cantidad) $('ex-cant').value = t.cantidad; else if ($('ex-cant').value === '1' && t.unidad === 'HS') $('ex-cant').value = ''; };
      $('ex-tipo').addEventListener('change', ajustarTipo); ajustarTipo();
      $('ex-bus').addEventListener('input', ev => { est.bus = ev.target.value; pintarChk(); });
      $('ex-chk').addEventListener('change', ev => { const c = ev.target.closest('[data-l]'); if (!c) return; const l = Number(c.dataset.l); if (c.checked) est.sel.add(l); else est.sel.delete(l); pintarChk(); });
      $('ex-todos').addEventListener('click', () => { visibles().forEach(p => est.sel.add(Number(p.legajo))); pintarChk(); });
      $('ex-nada').addEventListener('click', () => { est.sel.clear(); pintarChk(); });
      $('ex-cargar').addEventListener('click', async () => {
        const base = { fecha: $('ex-fecha').value, tipo: $('ex-tipo').value, cantidad: $('ex-cant').value, comentario: $('ex-com').value.trim() };
        if (!est.sel.size) { msg('Marcá al menos una persona.', 'warn'); return; }
        const pOk = PR && !est.proy.error ? PR.valido($('ex-proy').value, listaProy()) : null;
        if (PR && !est.proy.error && !pOk) { msg('Elegí el proyecto de la lista (o «Gasto general» si no va a un proyecto).' + (listaProy().length === 1 ? ' Todavía no hay proyectos habilitados: se habilitan en Bonos de proyecto › Proyectos habilitados.' : ''), 'warn'); return; }
        if (est.proy.error) msg('No pude leer los proyectos habilitados (' + est.proy.error + ', ¿corriste sql/rrhh_65_proyectos_habilitados.sql?): se carga sin proyecto y después se clasifica en «Bonos de Producción».', 'warn');
        const e = X.validar({ ...base, legajo: [...est.sel][0] }); if (e.length) { msg(e.join(' '), 'warn'); return; }
        const b = $('ex-cargar'); b.disabled = true; const ok = [], mal = [], nom = new Map(est.personas.map(p => [Number(p.legajo), p.nombre]));
        for (const legajo of [...est.sel].sort((a, c) => a - c)) {
          msg('Cargando ' + (ok.length + mal.length + 1) + ' de ' + est.sel.size + '…');
          if (X.duplicada(est.filas, { ...base, legajo })) { mal.push(legajo + ' (ya estaba cargada)'); continue; }
          const r = await sb.rpc('rrhh_extra_cargar', { p_legajo: legajo, p_fecha: base.fecha, p_tipo: base.tipo, p_cantidad: Number(String(base.cantidad).replace(',', '.')), p_comentario: base.comentario || null, ...(pOk ? { p_proyecto: pOk.codigo, p_proyecto_nombre: pOk.nombre } : {}) });
          if (r.error) mal.push(legajo + ' (' + r.error.message + (base.tipo === 'vacaciones' ? ' ¿ya corriste sql/rrhh_60_extras_vacaciones_trabajadas.sql?' : '') + ')'); else ok.push(legajo);
        }
        b.disabled = false; est.mes = base.fecha.slice(0, 7);
        for (const l of ok) est.sel.delete(l);
        $('ex-fecha').value = ''; $('ex-com').value = ''; if (!X.TIPOS[base.tipo].cantidad) $('ex-cant').value = '';
        await cargar(); pintarChk();
        msg((ok.length ? 'Cargadas (pendientes de autorización): ' + ok.length + ' persona(s) · ' + diaC(base.fecha) + ' · ' + ETQ[base.tipo] + '.' : 'No se cargó ninguna.') + (mal.length ? ' No se pudieron cargar: ' + mal.join('; ') + '.' : ''), mal.length ? 'warn' : 'ok');
      });
    }
    $('ex-xlsx').addEventListener('click', () => {
      const rows = filasMes(true), pers = porPersona(rows.filter(f => f.estado !== 'pendiente'));
      const a1 = [['Legajo', 'Persona', 'Base', 'Hrs Extra', '$ Hrs Extra', 'Sáb.', '$ Sáb.', 'Fer.', '$ Fer.', 'Vacaciones', '$ Vacaciones', 'Total extras']].concat(pers.map(p => [p.legajo, p.nombre, p.base, p.cant.extra50oc, p.imp.extra50oc, p.cant.sabado, p.imp.sabado, p.cant.feriado, p.imp.feriado, p.cant.vacaciones, p.imp.vacaciones, p.total]));
      const a2 = [['Fecha', 'Legajo', 'Persona', 'Concepto', 'Cantidad', 'Importe', 'Comentario', 'Cargó', 'Estado', 'Autorizó', 'Proyecto']].concat(rows.map(f => [String(f.fecha).slice(0, 10), f.legajo, f.persona, ETQ[f.tipo], Number(f.cantidad), importe(f), f.comentario || '', f.cargado_por || '', ESTADO_TXT[f.estado] || f.estado, f.autorizada_por || '', f.proyecto_nombre || f.proyecto || '']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a1), 'Por persona'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Novedades'); XLSX.writeFile(wb, 'extras_efectivo_' + est.mes + '.xlsx');
    });
    await cargarPersonas(); await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaExtras = api;
})(typeof self !== 'undefined' ? self : this);
