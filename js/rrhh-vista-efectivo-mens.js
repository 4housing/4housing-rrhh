/* ==========================================================================
   RRHH · «Efectivo mensualizados»: UNA entrada del menú con cuatro solapas adentro (pedido de administración: no sumar más entradas al menú):
     · Coparticipación            → RRHHVistaCoparAdmin   (la pantalla de siempre, sin cambios)           · permiso Ver «Costos»
     · Horas extra y feriados     → RRHHVistaExtras       (carga del supervisor; lo de efectivo no va a Delta) · permiso Ver «Autorizar solicitudes» o «Liquidación»
     · Beneficios                 → RRHHVistaBeneficios   (Combo Hogar, cochera, combustible)               · permiso Ver «Costos»
     · Liquidación                → esta pantalla: el resumen por persona de lo que se paga en efectivo, solo para ver por pantalla  · permiso Ver «Costos»
   Cada solapa se muestra solo si la persona tiene el permiso (un supervisor ve únicamente la carga de extras: no ve sueldos ni la liquidación) y se monta en un contenedor nuevo.
   Se monta con RRHHVistaEfectivoMens.montar({ sb, $main, esc, PERM, XLSX, Tabla, titulo, CoparAdmin:{Copar}, Extras:{Ext}, Beneficios:{Ben}, Efm }) — ver index.html.
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : Math.round(n).toLocaleString('es-AR'));
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  async function traerTodo(sb, tabla, columnas, orden, filtros) {
    const out = [];
    for (let d = 0; ; d += 1000) {
      let q = sb.from(tabla).select(columnas); for (const [k, v] of Object.entries(filtros || {})) q = q.eq(k, v);
      const { data, error } = await orden.reduce((x, c) => x.order(c), q).range(d, d + 999); if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  const nomCortoBen = n => String(n).replace(/\s+-\s+.*$/, '').replace(/ /, '\n');   // «Viáticos - Transporte Público» → «Viáticos»; «Combo Hogar» → dos líneas
  const ESTADOS = { ok: ['Coincide', '#d9f0de', '#1e6b32', 'Igual a lo que liquidó Tango'], dif: ['Difiere', '#fff1c2', '#8a6a00', 'Distinto de lo que liquidó Tango'], sinescala: ['Sin escala', '#f8d7d4', '#a5271f', 'No tiene escala salarial administrativa para su categoría'], sintango: ['Sin Tango', '#eceff1', '#5f6368', 'No hay liquidación de Tango de ese mes para comparar'] };

  /* ---------------- solapa «Liquidación» ---------------- */
  async function liquidacion(ctx, modo) {
    const { sb, $main, esc, PERM, XLSX, Tabla, Efm: E, Ben: B } = ctx;
    ctx.titulo('Efectivo mensualizados', modo === 'extras' ? 'Extras a liquidar: horas extra, sábados y feriados del mes valorizados (alimentan la columna Extras de la Liquidación)' : 'Liquidación del efectivo del mes: copar, extras y beneficios (solo para ver por pantalla)');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver la liquidación en efectivo hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { emp: [], escCat: [], lotes: [], ben: null, extras: [], extrasError: '', mes: mesHoy, res: null, grid: null };
    $main.innerHTML = '<div class="barra"><label>Mes <select id="lq-mes"></select></label><span class="sp"></span><button type="button" class="btn sec" id="lq-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="lq-msg" style="margin:8px 0"></div><div id="lq-res"></div><div id="lq-tabla" class="es-centro"></div><div id="lq-tabla2" class="es-centro" style="margin-top:16px"></div>'
      + '<p class="nota"><b>A pagar</b> = copar de la escala + extras, sábados y feriados + beneficios (Combo Hogar y adelantos de copar restan; cochera, viáticos, OSDE, monotributo y adicionales suman), redondeado <b>hacia arriba al millar siguiente</b>. '
      + '<b>Base</b> = bruto del recibo (sueldo de la escala ÷ 0,83) + copar de la escala (sin presentismo ni antigüedad). Hora extra 50% = base × 0,0075 por hora · sábado = base × 0,06 por día · feriado = base × 0,08 por día '
      + '(derivado de liquidaciones de Tango de octubre; si <b>Tango</b> liquidó ese mes se muestra al lado para comparar). Cuenta solo lo cargado como extra de <b>efectivo</b> (no la «Extra 50% (recibo)», que va a Delta) y solo los beneficios del mes <b>guardados</b>. Solo para ver por pantalla.</p>';
    if (modo === 'extras') $main.querySelector('p.nota').innerHTML = '<b>Importe</b> = base × factor × cantidad: hora extra 50% = base × 0,0075 por hora · sábado = base × 0,06 por día · feriado = base × 0,08 por día · vacaciones trabajadas = bruto de recibo ÷ 25 por día (sin el copar; fórmula deducida de 3 liquidaciones de Tango, verificala con RRHH). <b>Base</b> = bruto del recibo (sueldo de la escala ÷ 0,83) + copar. Cuenta lo cargado como extra de <b>efectivo</b> (la «Extra 50% (recibo)» va a Delta y no figura acá). El <b>domingo</b> todavía no está definido. Solo para ver por pantalla.';
    const msg = (t, c) => { const e = $('lq-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    function meses() { return [...new Set([...est.escCat.map(f => f.periodo), ...est.lotes.map(l => l.periodo), ...(est.ben ? est.ben.valores.map(v => v.periodo) : []), mesHoy])].sort().reverse(); }
    async function cargar() {
      msg('Cargando…');
      try {
        let emp; try { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo,tipo_pago', ['legajo']); } catch (e) { try { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo', ['legajo']); } catch (e2) { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala', ['legajo']); } }
        est.emp = emp.map(e => ({ legajo: e.legajo, nombre: e.nombre, activo: e.activo, categoria: e.categoria_escala || e.categoria_recibo || '', jornalizado: e.tipo_pago === 'jornalizado' }));
        est.escCat = await traerTodo(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo'], { grupo: 'administrativo' });
        est.lotes = await traerTodo(sb, 'rrhh_lotes', 'periodo,empresa,tipo', ['periodo', 'empresa', 'tipo']).catch(() => []);
        est.ben = { beneficios: await traerTodo(sb, 'rrhh_beneficio', 'id,nombre,signo,modo,activo,orden', ['orden', 'id']), valores: await traerTodo(sb, 'rrhh_beneficio_mes', 'beneficio_id,periodo,valor', ['periodo', 'beneficio_id']),
          usos: await traerTodo(sb, 'rrhh_beneficio_uso', 'beneficio_id,periodo,legajo,importe,bonificado', ['periodo', 'beneficio_id', 'legajo']) };
        const x = await sb.rpc('rrhh_extra_listar', { p_dias: 400 });
        if (x.error) { est.extras = []; est.extrasError = x.error.message; } else { est.extras = x.data || []; est.extrasError = ''; }
      } catch (e) { msg('No pude cargar: ' + e.message + ' (¿ya corriste sql/rrhh_52_beneficios.sql y sql/rrhh_54_extras_mensualizados.sql?)', 'mal'); return; }
      const conOC = est.lotes.filter(l => l.empresa === '4H_OC' && l.tipo === 'resumen').map(l => l.periodo).sort();
      est.mes = (conOC.length ? conOC[conOC.length - 1] : meses().find(m => m <= mesHoy)) || mesHoy;
      $('lq-mes').innerHTML = meses().map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
      await cargarMes();
    }
    async function cargarMes() {
      msg('Calculando ' + mmy(est.mes) + '…');
      const avisos = [];
      try {
        let tango = null;
        if (est.lotes.some(l => l.periodo === est.mes && l.empresa === '4H_OC' && l.tipo === 'resumen')) {
          tango = new Map();
          for (const f of await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,nro_concepto,importe', ['id'], { periodo: est.mes, empresa: '4H_OC' })) if (Number(f.nro_concepto) >= 55000) tango.set(Number(f.legajo), (tango.get(Number(f.legajo)) || 0) + Number(f.importe || 0));
        }
        // beneficios: solo los que tienen valor GUARDADO en el mes (no se paga una propuesta sin confirmar)
        const guardados = new Set(est.ben.valores.filter(v => v.periodo === est.mes).map(v => Number(v.beneficio_id)));
        const bens = est.ben.beneficios.filter(b => b.activo !== false && guardados.has(Number(b.id))), faltan = est.ben.beneficios.filter(b => b.activo !== false && !guardados.has(Number(b.id)));
        let benef = new Map(), benefDet = new Map();
        if (bens.length) { const r = B.armar({ periodo: est.mes, beneficios: bens, valores: est.ben.valores, usos: est.ben.usos, emp: est.emp }); for (const f of r.filas) { if (Math.abs(f.impacto) > 0.004) benef.set(Number(f.legajo), f.impacto); const d = {}; for (const b of r.beneficios) if (f.marcas[b.id]) d[b.id] = B.aporte(b, f); if (Object.keys(d).length) benefDet.set(Number(f.legajo), d); } }
        if (faltan.length) avisos.push('Beneficios sin guardar en ' + mmy(est.mes) + ': ' + faltan.map(b => b.nombre).join(', ') + ' (no se cuentan; guardalos en la solapa Beneficios).');
        if (est.extrasError) avisos.push('No pude leer las extras (' + est.extrasError + '): no se cuentan. Hace falta permiso Ver en «Autorizar solicitudes» o «Liquidación».');
        // los jornalizados no van acá (se liquidan con jornales): se sacan salvo que tengan escala administrativa (legajos 1000 a 1003, socios)
        const fuera = new Set(est.emp.filter(e => e.jornalizado && !E.vigente(est.escCat, e.categoria, est.mes)).map(e => Number(e.legajo)));
        const emp = est.emp.filter(e => !fuera.has(Number(e.legajo)));
        for (const m of [benef, benefDet, tango]) if (m) for (const l of [...m.keys()]) if (fuera.has(Number(l))) m.delete(l);
        const extras = est.extras.filter(x => !fuera.has(Number(x.legajo)));
        est.res = E.calcular({ periodo: est.mes, emp, escCat: est.escCat, extras, benef, benefDet, bonos: est.bonos || null, tango });
        est.res.fuera = fuera.size; est.extrasMes = extras;
        est.res.benCols = est.ben.beneficios.filter(b => b.activo !== false).map(b => ({ id: Number(b.id), nombre: b.nombre }));
        est.res.avisos = avisos.concat(est.res.avisos);
        if (est.res.fuera) est.res.avisos.push(est.res.fuera + ' jornalizado(s) no se incluyen (se liquidan con jornales).');
      } catch (e) { msg('No pude calcular ' + mmy(est.mes) + ': ' + e.message, 'mal'); return; }
      pintar();
    }
    function pintar() {
      if (modo === 'extras') return pintarExtras();
      const r = est.res, t = r.totales, hayTango = r.filas.some(f => f.tango != null), cuenta = k => r.filas.filter(f => f.estado === k).length;
      msg('', '');
      $('lq-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · ' + r.filas.length + ' persona(s)<br>'
        + '<b>Copar:</b> $ ' + ars(t.copar) + ' · <b>Extras:</b> $ ' + ars(t.extras) + ' · <b>Beneficios:</b> $ ' + ars(t.benef) + (t.adelantos ? ' · <b>Adelantos:</b> $ ' + ars(t.adelantos) : '') + ' · <b>Redondeo:</b> $ ' + ars(t.redondeo)
        + '<br><b>Total a pagar en efectivo: $ ' + ars(t.total) + '</b>' + (hayTango ? ' · Tango liquidó: $ ' + ars(t.tango) + ' · Diferencia: $ ' + ars(t.total - t.tango) + ' (coinciden ' + cuenta('ok') + ', difieren ' + cuenta('dif') + ', sin escala ' + cuenta('sinescala') + ')' : '')
        + r.avisos.map(a => '<br><span style="color:#a15c00">⚠ ' + esc(a) + '</span>').join('') + '</div></div>';
      const num = (k, tit, f, min) => ({ k, titulo: tit, tipo: 'n', min: min || 74, texto: x => ars(f(x) || 0), valor: x => f(x) || 0 });
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 108, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón') + (f.categoria ? ' · ' + f.categoria : '')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>', valor: f => f.nombre },
        { k: 'base', titulo: 'Base', tipo: 'n', min: 84, texto: f => ars(f.base), html: f => '<span title="Bruto de recibo $ ' + ars(f.sueldo / E.NETO) + ' (sueldo ' + ars(f.sueldo) + ' ÷ 0,83) + copar $ ' + ars(f.copar) + (f.escalaDesde && f.escalaDesde !== est.mes ? ' · escala de ' + mmy(f.escalaDesde) : '') + '">' + ars(f.base) + '</span>', valor: f => f.base },
        num('copar', 'Copar', f => f.copar, 90),
        { k: 'extras', titulo: 'Extras', tipo: 'n', min: 72, texto: f => ars(f.extras), html: f => '<span title="' + esc(E.detalleCant(f.cant)) + '" style="cursor:help">' + ars(f.extras || 0) + '</span>', valor: f => f.extras },
        ...r.benCols.map(b => num('b' + b.id, nomCortoBen(b.nombre), f => f.ben[b.id], 100)),
        ...(r.totales.bono ? [num('bono', 'Bono\nproyecto', f => f.bono, 76)] : []),
        ...(r.totales.adelantos ? [num('adelantos', 'Adelan-\ntos', f => f.adelantos, 72)] : []),
        { k: 'total', titulo: 'A pagar', tipo: 'n', min: 84, texto: f => ars(f.total), html: f => '<b title="Subtotal $ ' + ars(f.subtotal) + ' + redondeo $ ' + ars(f.redondeo) + '">' + ars(f.total) + '</b>', valor: f => f.total }];
      if (hayTango) cols.push(num('tango', 'Tango', f => f.tango, 76), num('dif', 'Dife-\nrencia', f => f.dif, 70));
      cols.push({ k: 'estado', titulo: 'Estado', cls: 'izq', min: 68, texto: f => ESTADOS[f.estado][0], html: f => { const c = ESTADOS[f.estado]; return '<span title="' + esc(c[3]) + '" style="background:' + c[1] + ';color:' + c[2] + ';padding:1px 6px;border-radius:4px;font-weight:600">' + esc(c[0]) + '</span>'; } });
      cols.forEach(c => { c.fijo = true; });
      const sum = (rows, k) => ars(rows.reduce((s, f) => s + (f[k] || 0), 0));
      est.grid = Tabla.crear({ el: $('lq-tabla'), id: 'efectivo-mens-v4', columnas: cols, esc, compacta: true, vacio: 'No hay mensualizados con escala ni movimientos en este mes.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : ['copar', 'extras', 'adelantos', 'total', 'tango', 'dif'].includes(c.k) ? sum(rows, c.k) : c.k[0] === 'b' && c.k !== 'base' ? ars(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)) : '')) });
      est.grid.render(r.filas);
    }
    $('lq-mes').addEventListener('change', async ev => { est.mes = ev.target.value; await cargarMes(); });

    /* ---- modo «Extras a liquidar»: lo mismo que alimenta la columna Extras, pero abierto por persona y por día ---- */
    const DS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], fechaCorta = iso => DS[new Date(iso + 'T12:00:00').getDay()] + ' ' + iso.slice(8, 10) + '/' + iso.slice(5, 7);
    const TIPO_ETQ = { extra50oc: 'Hora extra 50%', sabado: 'Sábado', feriado: 'Feriado', vacaciones: 'Vacaciones trab.' };
    function detalleDias() {
      const base = new Map(est.res.filas.map(f => [Number(f.legajo), f]));
      return (est.extrasMes || []).filter(x => E.TIPOS_EF.includes(x.tipo) && x.estado !== 'anulada' && String(x.fecha || '').slice(0, 7) === est.mes).map(x => {
        const f = base.get(Number(x.legajo)) || { base: 0, nombre: x.persona || '' };
        return { fecha: String(x.fecha).slice(0, 10), legajo: Number(x.legajo), nombre: f.nombre || x.persona || '', tipo: x.tipo, cantidad: Number(x.cantidad), importe: E.importeExtra(x.tipo, f.base, x.cantidad, f.bruto), estado: x.estado, comentario: x.comentario || '' };
      }).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.legajo - b.legajo);
    }
    function pintarExtras() {
      const r = est.res, filas = r.filas.filter(f => f.cant.extra50oc + f.cant.sabado + f.cant.feriado + f.cant.vacaciones > 0), dias = detalleDias();
      const imp = (f, t) => E.importeExtra(t, f.base, f.cant[t], f.bruto);
      const tot = t => filas.reduce((s, f) => s + imp(f, t), 0), cn = t => filas.reduce((s, f) => s + f.cant[t], 0), cnt = x => String(Math.round(x * 100) / 100).replace('.', ',');
      msg('', '');
      $('lq-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · ' + filas.length + ' persona(s) con extras de efectivo<br>'
        + '<b>Horas extra 50%:</b> ' + cnt(cn('extra50oc')) + ' h · $ ' + ars(tot('extra50oc')) + ' &nbsp;|&nbsp; <b>Sábados:</b> ' + cnt(cn('sabado')) + ' · $ ' + ars(tot('sabado')) + ' &nbsp;|&nbsp; <b>Feriados:</b> ' + cnt(cn('feriado')) + ' · $ ' + ars(tot('feriado')) + ' &nbsp;|&nbsp; <b>Vacaciones trabajadas:</b> ' + cnt(cn('vacaciones')) + ' · $ ' + ars(tot('vacaciones'))
        + '<br><b>Total extras de efectivo: $ ' + ars(r.totales.extras) + '</b> (es lo que suma la columna Extras de la Liquidación)'
        + (r.avisos.filter(x => !/Tango/.test(x)).length ? '<br><span style="color:#8a6a00">' + r.avisos.filter(x => !/Tango/.test(x)).map(esc).join('<br>') + '</span>' : '') + '</div></div>';
      const num = (k, tit, f, min) => ({ k, titulo: tit, tipo: 'n', min: min || 78, texto: x => ars(f(x) || 0), valor: x => f(x) || 0 });
      const cn2 = (k, tit, t) => ({ k, titulo: tit, tipo: 'n', min: 66, texto: x => x.cant[t] ? cnt(x.cant[t]) : '0', valor: x => x.cant[t] });
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón') + (f.categoria ? ' · ' + f.categoria : '')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>' },
        num('base', 'Base', f => f.base, 88), cn2('h', 'Horas\nextra', 'extra50oc'), cn2('s', 'Sába-\ndos', 'sabado'), cn2('fe', 'Feria-\ndos', 'feriado'), cn2('va', 'Vaca-\nciones', 'vacaciones'),
        num('ih', '$ Horas\nextra', f => imp(f, 'extra50oc')), num('is', '$ Sába-\ndos', f => imp(f, 'sabado')), num('if', '$ Feria-\ndos', f => imp(f, 'feriado')), num('iv', '$ Vaca-\nciones', f => imp(f, 'vacaciones')), num('tot', 'Total\nextras', f => f.extras, 92)];
      cols.forEach(c => { c.fijo = true; });
      const sumPie = (rows, k) => ars(rows.reduce((s, f) => s + (cols.find(c => c.k === k).valor(f) || 0), 0));
      est.grid = Tabla.crear({ el: $('lq-tabla'), id: 'efectivo-extras-v2', columnas: cols, esc, compacta: true, vacio: 'No hay extras de efectivo cargadas en ' + mmy(est.mes) + '. Se cargan en la solapa «Horas extra y feriados».',
        pie: rows => cols.map(c => c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : ['h', 's', 'fe', 'va'].includes(c.k) ? cnt(rows.reduce((s, f) => s + f.cant[{ h: 'extra50oc', s: 'sabado', fe: 'feriado', va: 'vacaciones' }[c.k]], 0)) : ['ih', 'is', 'if', 'iv', 'tot'].includes(c.k) ? sumPie(rows, c.k) : '') });
      est.grid.render(filas);
      $('lq-tabla2').innerHTML = '<h3 style="margin:0 0 6px;font-size:14px">Detalle por día</h3><div id="lq-det"></div>';
      const cols2 = [{ k: 'fecha', titulo: 'Fecha', cls: 'izq', min: 84, texto: x => fechaCorta(x.fecha), valor: x => x.fecha },
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 44, texto: x => String(x.legajo), valor: x => x.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 130, texto: x => corto(x.nombre), html: x => '<span title="' + esc(x.nombre + (x.comentario ? ' · ' + x.comentario : '')) + '">' + esc(corto(x.nombre)) + '</span>' },
        { k: 'tipo', titulo: 'Tipo', cls: 'izq', min: 104, texto: x => TIPO_ETQ[x.tipo] },
        { k: 'cant', titulo: 'Cant.', tipo: 'n', min: 56, texto: x => cnt(x.cantidad), valor: x => x.cantidad },
        { k: 'imp', titulo: 'Importe', tipo: 'n', min: 92, texto: x => ars(x.importe), valor: x => x.importe },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 76, texto: () => 'Efectivo' }];
      cols2.forEach(c => { c.fijo = true; });
      est.grid2 = Tabla.crear({ el: $('lq-det'), id: 'efectivo-extras-det-v1', columnas: cols2, esc, compacta: true, vacio: 'Sin movimientos en el mes.',
        pie: rows => cols2.map(c => c.k === 'fecha' ? 'TOTAL · ' + rows.length + ' mov.' : c.k === 'imp' ? ars(rows.reduce((s, x) => s + x.importe, 0)) : '') });
      est.grid2.render(dias);
    }
    function exportarExtras() {
      if (!est.grid) return;
      const tn = { extra50oc: 'Hs extra', sabado: 'Sábados', feriado: 'Feriados', vacaciones: 'Vacaciones' }, imp = (f, t) => E.importeExtra(t, f.base, f.cant[t], f.bruto);
      const a1 = [['Legajo', 'Persona', 'Base', 'Hs extra', 'Sábados', 'Feriados', 'Vacaciones', '$ Hs extra', '$ Sábados', '$ Feriados', '$ Vacaciones', 'Total extras']].concat(est.grid.filtradas().map(f => [f.legajo, f.nombre, f.base, f.cant.extra50oc, f.cant.sabado, f.cant.feriado, f.cant.vacaciones, imp(f, 'extra50oc'), imp(f, 'sabado'), imp(f, 'feriado'), imp(f, 'vacaciones'), f.extras]));
      const a2 = [['Fecha', 'Legajo', 'Persona', 'Tipo', 'Cantidad', 'Importe', 'Estado', 'Comentario']].concat(est.grid2.filtradas().map(x => [x.fecha, x.legajo, x.nombre, TIPO_ETQ[x.tipo] || tn[x.tipo], x.cantidad, x.importe, x.estado, x.comentario]));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a1), 'Por persona'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Detalle por día'); XLSX.writeFile(wb, 'extras_efectivo_mensualizados_' + est.mes + '.xlsx');
    }
    $('lq-xlsx').addEventListener('click', () => {
      if (modo === 'extras') return exportarExtras();
      if (!est.grid) return;
      const aoa = [['Legajo', 'Persona', 'Categoría', 'Escala de', 'Sueldo escala', 'Copar', 'Base', 'Hs extra', 'Sábados', 'Feriados', 'Extras $'].concat(est.res.benCols.map(b => b.nombre + ' $'), ['Beneficios $', 'Bono proyecto $', 'Adelantos $', 'Subtotal', 'Redondeo', 'A pagar', 'Tango', 'Diferencia', 'Estado'])]
        .concat(est.grid.filtradas().map(f => [f.legajo, f.nombre, f.categoria, f.escalaDesde ? mmy(f.escalaDesde) : '', f.sueldo, f.copar, f.base, f.cant.extra50oc, f.cant.sabado, f.cant.feriado, f.extras].concat(est.res.benCols.map(b => f.ben[b.id] == null ? '' : f.ben[b.id]), [f.benef, f.bono, f.adelantos, f.subtotal, f.redondeo, f.total, f.tango, f.dif, ESTADOS[f.estado][0]])));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Efectivo mensualizados'); XLSX.writeFile(wb, 'efectivo_mensualizados_' + est.mes + '.xlsx');
    });
    await cargar();
  }

  /* ---------------- contenedor con las solapas ---------------- */
  const RECUERDO = { tab: null };
  function montar(ctx) {
    const { $main, PERM } = ctx;
    const TABS = [['copar', 'Coparticipación', () => PERM.ver.has('costos')], ['extras', 'Horas extra y feriados', () => PERM.ver.has('autorizar') || PERM.ver.has('liquidacion')],
      ['extrasliq', 'Extras a liquidar', () => PERM.ver.has('costos')], ['beneficios', 'Beneficios', () => PERM.ver.has('costos')], ['liquidacion', 'Liquidación', () => PERM.ver.has('costos')]].filter(t => t[2]());
    if (!TABS.length) { $main.innerHTML = '<div class="empty">No tenés permiso para ninguna de las solapas de efectivo de mensualizados. Pedíselo a dirección en el portal.</div>'; return; }
    $main.innerHTML = '<div class="barra" id="em-tabs" style="margin-bottom:8px;position:sticky;top:' + ((document.querySelector('.topbar') || {}).offsetHeight || 0) + 'px;z-index:16;background:var(--bg,#eceae1);padding:4px 0">' + TABS.map(t => '<button type="button" class="btn sec" data-em="' + t[0] + '">' + t[1] + '</button>').join(' ') + '</div><div id="em-cuerpo"></div>';
    function abrir(tab) {
      RECUERDO.tab = tab;
      document.querySelectorAll('[data-em]').forEach(b => b.classList.toggle('sec', b.dataset.em !== tab));
      const viejo = document.getElementById('em-cuerpo'), nuevo = document.createElement('div'); nuevo.id = 'em-cuerpo'; viejo.replaceWith(nuevo);
      const c = { ...ctx, $main: nuevo };
      if (tab === 'copar') root.RRHHVistaCoparAdmin.montar({ ...c, Copar: ctx.Copar });
      else if (tab === 'extras') root.RRHHVistaExtras.montar({ ...c, Ext: ctx.Ext });
      else if (tab === 'beneficios') root.RRHHVistaBeneficios.montar({ ...c, Ben: ctx.Ben });
      else if (tab === 'extrasliq') liquidacion(c, 'extras');
      else liquidacion(c);
    }
    document.getElementById('em-tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-em]'); if (b) abrir(b.dataset.em); });
    abrir(TABS.some(t => t[0] === RECUERDO.tab) ? RECUERDO.tab : TABS[0][0]);
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaEfectivoMens = api;
})(typeof self !== 'undefined' ? self : this);
