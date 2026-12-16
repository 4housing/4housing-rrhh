/* ==========================================================================
   RRHH · «Efectivo mensualizados»: UNA entrada del menú con cuatro solapas adentro (pedido de administración: no sumar más entradas al menú):
     · Coparticipación            → RRHHVistaCoparAdmin   (la pantalla de siempre, sin cambios)           · permiso Ver «Costos»
     · Extras                     → RRHHVistaExtras       (carga del supervisor o RRHH + el mes valorizado por persona y por día; alimenta la columna Extras de la Liquidación) · permiso Ver «Autorizar solicitudes» o «Liquidación»
     · Beneficios                 → RRHHVistaBeneficios   (Combo Hogar, cochera, combustible)               · permiso Ver «Costos»
     · Liquidación                → esta pantalla: el resumen por persona de lo que se paga en efectivo, solo para ver por pantalla  · permiso Ver «Costos»
   Cada solapa se muestra solo si la persona tiene el permiso (un supervisor ve únicamente la carga de extras: no ve sueldos ni la liquidación) y se monta en un contenedor nuevo.
   Se monta con RRHHVistaEfectivoMens.montar({ sb, $main, esc, PERM, XLSX, Tabla, titulo, CoparAdmin:{Copar}, Extras:{Ext}, Beneficios:{Ben}, Efm }) — ver index.html.
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));   // importe con dos decimales
  const mon = n => (n == null || !isFinite(n) ? '' : '$ ' + ars(n));                                                                                      // moneda: $ 1.234,56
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
  const nomCortoBen = n => String(n).replace(/\s+-\s+.*$/, '').replace(/^Monotributo$/, 'Mono-\ntributo').replace(/^Adicionales$/, 'Adicio-\nnales').replace(/ /, '\n');   // «Viáticos - Transporte Público» → «Viáticos»; «Combo Hogar» → dos líneas
  const ESTADOS = { asiento: ['Por asiento', '#d9f0de', '#1e6b32', 'Socios: lo que no liquidó Tango se paga por asiento contable'], ok: ['Coincide', '#d9f0de', '#1e6b32', 'Igual a lo que liquidó Tango'], dif: ['Difiere', '#fff1c2', '#8a6a00', 'Distinto de lo que liquidó Tango'], sinescala: ['Sin escala', '#f8d7d4', '#a5271f', 'No tiene escala salarial administrativa para su categoría'], sintango: ['Sin Tango', '#eceff1', '#5f6368', 'No hay liquidación de Tango de ese mes para comparar'] };

  /* ---------------- solapa «Liquidación» ---------------- */
  async function liquidacion(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, Efm: E, Ben: B } = ctx, Be = ctx.Be || root.RRHHBonoExtra, Ade = ctx.Ade || root.RRHHAdelantosCopar;
    ctx.titulo('Efectivo mensualizados', 'Liquidación del efectivo del mes: copar, extras y beneficios (solo para ver por pantalla)');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver la liquidación en efectivo hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { emp: [], escCat: [], lotes: [], ben: null, extras: [], extrasError: '', mes: mesHoy, res: null, grid: null, cierres: null };
    const puedeCerrar = PERM.editar.has('liquidacion');
    $main.innerHTML = '<div class="barra"><label>Mes <select id="lq-mes"></select></label><span id="lq-cierre" style="display:inline-flex;gap:8px;align-items:center"></span><span class="sp"></span><button type="button" class="btn sec" id="lq-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="lq-msg" style="margin:8px 0"></div><div id="lq-res"></div><div id="lq-tabla" class="es-centro lq-compu"></div>'
      + '<p class="nota"><b>A pagar</b> = copar de la escala + extras, sábados y feriados + bono de proyecto (solapa Bonos Extra, según el mes de cada hito) + beneficios (Combo Hogar resta; los adelantos de copar suman en el mes en que se pagan y restan en cada cuota; cochera, viáticos, OSDE, monotributo y adicionales suman), redondeado <b>hacia arriba al millar siguiente</b>. '
      + '<b>Base</b> = bruto del recibo (sueldo de la escala ÷ 0,83) + copar de la escala (sin presentismo ni antigüedad). Hora extra 50% = base × 0,0075 por hora · sábado = base × 0,06 por día · feriado = base × 0,08 por día '
      + '(derivado de liquidaciones de Tango de octubre; si <b>Tango</b> liquidó ese mes se muestra al lado para comparar). Cuenta solo lo cargado como extra de <b>efectivo</b> (no la «Extra 50% (recibo)», que va a Delta) y solo los beneficios del mes <b>guardados</b>. Solo para ver por pantalla.</p>';
    const msg = (t, c) => { const e = $('lq-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    function meses() { return [...new Set([...est.escCat.map(f => f.periodo), ...est.lotes.map(l => l.periodo), ...(est.ben ? est.ben.valores.map(v => v.periodo) : []), mesHoy])].sort().reverse(); }
    async function cargar() {
      msg('Cargando…');
      try {
        let emp; try { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo,tipo_pago', ['legajo']); } catch (e) { try { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo', ['legajo']); } catch (e2) { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala', ['legajo']); } }
        est.emp = emp.map(e => ({ legajo: e.legajo, nombre: e.nombre, activo: e.activo, categoria: e.categoria_escala || e.categoria_recibo || '', jornalizado: e.tipo_pago === 'jornalizado' }));
        est.vig = new Map(); try { (await traerTodo(sb, 'rrhh_empleados', 'legajo,ultima_alta,alta_tango,fecha_egreso', ['legajo'])).forEach(e => est.vig.set(Number(e.legajo), { alta: e.ultima_alta || e.alta_tango || null, egreso: e.fecha_egreso || null })); } catch (e) { /* sin fechas de alta y egreso: no se filtra por vigencia */ }
        est.catMes = new Map(); try { (await traerTodo(sb, 'rrhh_legajo_categoria_mes', 'legajo,desde,categoria', ['legajo', 'desde'])).forEach(r => { const l = Number(r.legajo); if (!est.catMes.has(l)) est.catMes.set(l, []); est.catMes.get(l).push({ desde: r.desde, categoria: r.categoria }); }); } catch (e) { /* sin sql/rrhh_94: se usa la categoría actual */ }
        est.escCat = await traerTodo(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo'], { grupo: 'administrativo' });
        est.lotes = await traerTodo(sb, 'rrhh_lotes', 'periodo,empresa,tipo', ['periodo', 'empresa', 'tipo']).catch(() => []);
        est.ben = { beneficios: await traerTodo(sb, 'rrhh_beneficio', 'id,nombre,signo,modo,activo,orden', ['orden', 'id']), valores: (await traerTodo(sb, 'rrhh_beneficio_mes', 'beneficio_id,periodo,valor,grupo', ['periodo', 'beneficio_id'])).filter(v => (v.grupo || 'mens') === 'mens'),
          usos: await traerTodo(sb, 'rrhh_beneficio_uso', 'beneficio_id,periodo,legajo,importe,bonificado', ['periodo', 'beneficio_id', 'legajo']) };
        // bonos extra por proyecto (hitos y personas); si todavía no corriste sql/rrhh_63_bonos_extra.sql, la columna «Bono proyecto» no aparece
        est.pagosBono = null;
        if (Be) { try { est.pagosBono = Be.pagos({ bonos: await traerTodo(sb, 'rrhh_bono_extra', 'id,nombre,activo', ['id']), hitos: await traerTodo(sb, 'rrhh_bono_extra_hito', 'bono_id,nro,descripcion,referencia,periodo,porcentaje', ['bono_id', 'nro']),
          personas: await traerTodo(sb, 'rrhh_bono_extra_persona', 'bono_id,legajo,base', ['bono_id', 'legajo']), ajustes: await traerTodo(sb, 'rrhh_bono_extra_ajuste', 'bono_id,nro,legajo,importe', ['bono_id', 'nro', 'legajo']) }); } catch (e) { est.pagosBono = null; } }
        // meses cerrados (sql/rrhh_67_cierre_liquidacion.sql); sin ese SQL no hay botón de cierre
        est.cierres = null; try { const c = await sb.from('rrhh_liquidacion_cierre').select('periodo,cerrado_en'); if (!c.error) est.cierres = new Map((c.data || []).map(x => [x.periodo, x.cerrado_en])); } catch (e) { est.cierres = null; }
        // adelantos de copar (solapa Préstamos › Adelantos de Copar): + en el mes de pago, − en cada cuota; sin sql/rrhh_66 o sin permiso, la columna sale solo con lo manual de Beneficios
        est.adelantos = null; est.adelError = '';
        if (Ade) { const ar = await sb.from('rrhh_adelanto_copar').select('legajo,importe,mes_pago,cuotas,mes_desde').order('id'); if (ar.error) est.adelError = ar.error.message; else est.adelantos = ar.data || []; }
        const x = await sb.rpc('rrhh_extra_listar', { p_dias: 400 });
        if (x.error) { est.extras = []; est.extrasError = x.error.message; } else { est.extras = x.data || []; est.extrasError = ''; }
      } catch (e) { msg('No pude cargar: ' + e.message + ' (¿ya corriste sql/rrhh_52_beneficios.sql y sql/rrhh_54_extras_mensualizados.sql?)', 'mal'); return; }
      const conOC = est.lotes.filter(l => l.empresa === '4H_OC' && (l.tipo === 'liquidacion' || l.tipo === 'resumen')).map(l => l.periodo).sort();
      est.mes = (conOC.length ? conOC[conOC.length - 1] : meses().find(m => m <= mesHoy)) || mesHoy;
      pintarMeses();
      await cargarMes();
    }
    const cerrado = m => !!(est.cierres && est.cierres.has(m));
    function pintarMeses() { $('lq-mes').innerHTML = meses().map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + (cerrado(m) ? ' 🔒' : '') + '</option>').join(''); }
    function pintarCierre() {
      const w = $('lq-cierre'); if (!w) return;
      if (!est.cierres) { w.innerHTML = ''; return; }
      if (cerrado(est.mes)) w.innerHTML = '<span style="background:#e8f0e0;color:#3d5a1f;padding:2px 8px;border-radius:4px;font-weight:600" title="Extras, beneficios, bonos extra y adelantos de este mes no se pueden modificar">🔒 Cerrada el ' + new Date(est.cierres.get(est.mes)).toLocaleDateString('es-AR') + '</span>' + (puedeCerrar ? '<button type="button" class="btn sec" id="lq-reabrir" title="Solo dirección puede reabrirla">Reabrir</button>' : '');
      else w.innerHTML = '<span style="color:#6b6b6b">Abierta</span>' + (puedeCerrar ? '<button type="button" class="btn" id="lq-cerrar">Cerrar liquidación</button>' : '');
    }
    async function cambiarCierre(cerrar) {
      const m = est.mes;
      if (cerrar && !confirm('¿Cerrar la liquidación de ' + mmy(m) + '?\n\nDespués no se pueden cargar ni modificar extras, beneficios, bonos extra ni adelantos de copar de ese mes. Solo dirección puede reabrirla.')) return;
      if (!cerrar && !confirm('¿Reabrir la liquidación de ' + mmy(m) + '? Queda registrado quién la reabrió.')) return;
      const r = await sb.rpc(cerrar ? 'rrhh_liquidacion_cerrar' : 'rrhh_liquidacion_reabrir', { p_periodo: m });
      if (r.error) { msg(r.error.message, 'mal'); return; }
      const c = await sb.from('rrhh_liquidacion_cierre').select('periodo,cerrado_en'); if (!c.error) est.cierres = new Map((c.data || []).map(x => [x.periodo, x.cerrado_en]));
      pintarMeses(); pintarCierre(); msg(cerrar ? 'Liquidación de ' + mmy(m) + ' cerrada.' : 'Liquidación de ' + mmy(m) + ' reabierta.', 'ok');
    }
    $main.addEventListener('click', ev => { const id = (ev.target.closest('button') || {}).id; if (id === 'lq-cerrar') cambiarCierre(true); else if (id === 'lq-reabrir') cambiarCierre(false); });
    async function cargarMes() {
      msg('Calculando ' + mmy(est.mes) + '…');
      const avisos = [];
      try {
        let tango = null, otros = null;
        if (est.lotes.some(l => l.periodo === est.mes && l.empresa === '4H_OC' && (l.tipo === 'liquidacion' || l.tipo === 'resumen'))) {
          tango = new Map();
          const filasT = await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,nro_concepto,importe', ['id'], { periodo: est.mes, empresa: '4H_OC' });
          otros = E.otrosDeTango(filasT);
          for (const f of filasT) if (Number(f.nro_concepto) >= 55000) tango.set(Number(f.legajo), (tango.get(Number(f.legajo)) || 0) + Number(f.importe || 0));
        }
        // beneficios: solo los que tienen valor GUARDADO en el mes (no se paga una propuesta sin confirmar)
        const guardados = new Set(est.ben.valores.filter(v => v.periodo === est.mes).map(v => Number(v.beneficio_id)));
        const bens = est.ben.beneficios.filter(b => b.activo !== false && guardados.has(Number(b.id))), faltan = est.ben.beneficios.filter(b => b.activo !== false && !guardados.has(Number(b.id)));
        let benef = new Map(), benefDet = new Map();
        if (bens.length) { const r = B.armar({ periodo: est.mes, beneficios: bens, valores: est.ben.valores, usos: est.ben.usos, emp: est.emp, copar: E.coparMes(est.emp, est.escCat, est.mes) }); for (const f of r.filas) { if (Math.abs(f.impacto) > 0.004) benef.set(Number(f.legajo), f.impacto); const d = {}; for (const b of r.beneficios) if (f.marcas[b.id]) d[b.id] = B.aporte(b, f); if (Object.keys(d).length) benefDet.set(Number(f.legajo), d); } }
        // comisiones cargadas como beneficio (importadas de Copar): si Tango también las trae ese mes, no se cuentan dos veces (queda la de Beneficios)
        if (otros) { const idsCom = bens.filter(b => /comision rental/.test(String(b.nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())).map(b => String(b.id));
          if (idsCom.length) for (const [l, d] of benefDet) if (idsCom.some(i => d[i] != null) && otros.get(l)) { const o2 = Object.assign({}, otros.get(l)); delete o2[55050]; delete o2[55051]; otros.set(l, o2); } }
        if (faltan.length) avisos.push('Beneficios sin guardar en ' + mmy(est.mes) + ': ' + faltan.map(b => b.nombre).join(', ') + ' (no se cuentan; guardalos en la solapa Beneficios).');
        if (est.extrasError) avisos.push('No pude leer las extras (' + est.extrasError + '): no se cuentan. Hace falta permiso Ver en «Autorizar solicitudes» o «Liquidación».');
        const empMes = E.empDelMes(est.emp, est.catMes, est.vig, est.mes);   // categoría vigente en el mes y vigencia por fechas
        // los jornalizados no van acá (se liquidan con jornales): se sacan salvo que tengan escala administrativa (legajos 1000 a 1003, socios)
        const fuera = new Set(empMes.filter(e => (e.jornalizado || /^(op|opc|operario)\b/i.test(String(e.categoria || '').trim())) && !E.vigente(est.escCat, e.categoria, est.mes)).map(e => Number(e.legajo)));
        // quien todavía no había ingresado en el mes, o ya se había ido, no se liquida (según las fechas de alta y egreso del padrón; sin fecha se asume vigente)
        const ini = est.mes + '-01', fin = est.mes + '-31', fueraVig = new Set();
        for (const [l, v] of est.vig || []) if ((v.alta && String(v.alta).slice(0, 10) > fin) || (v.egreso && String(v.egreso).slice(0, 10) < ini)) { fueraVig.add(Number(l)); fuera.add(Number(l)); }
        // Meses SIN liquidación de Tango OC: la dirección (hoja Gcia) y quien cobró en efectivo sin tener escala ese mes (por ejemplo, solo comisión) salen del efectivo histórico cargado con el libro del mes
        const histOtros = new Map(); let coparPagado = null;
        if (!otros) {
          try {
            const h = await traerTodo(sb, 'rrhh_efectivo_hist', 'legajo,grupo,importe', ['legajo'], { periodo: est.mes });
            const catDe = new Map(empMes.map(e => [Number(e.legajo), e.categoria]));
            coparPagado = E.coparPagadoDeHistorico(h);
            for (const [l, d] of E.otrosDeHistorico(h, catDe, est.escCat, est.mes, new Set([...(est.vig || new Map())].filter(([, v]) => v.egreso && String(v.egreso).slice(0, 7) === est.mes).map(([l]) => Number(l))))) histOtros.set(l, d);
          } catch (e) { /* sin sql/rrhh_22 o sin permiso: esas personas no se agregan */ }
        }
        const emp = empMes.filter(e => !fuera.has(Number(e.legajo)) || histOtros.has(Number(e.legajo)));
        const bonos = est.pagosBono ? Be.mapaMes(est.pagosBono, est.mes) : null;
        const adel = est.adelantos ? Ade.mapaMes(est.adelantos, est.mes) : null;
        if (est.adelError && !/does not exist|schema cache|relation/i.test(est.adelError)) avisos.push('No pude leer los adelantos de copar (' + est.adelError + '): no se cuentan. Hace falta permiso Ver en «Liquidación».');
        for (const m of [benef, benefDet, tango, bonos, adel, otros]) if (m) for (const l of [...m.keys()]) if (fuera.has(Number(l))) m.delete(l);
        if (histOtros.size) {
          const idsCom2 = est.ben.beneficios.filter(bn => /comision rental/.test(String(bn.nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())).map(bn => String(bn.id));
          otros = otros || new Map();
          for (const [l, d] of histOtros) {
            if (d[90002] && idsCom2.some(i => benefDet.get(l) && benefDet.get(l)[i] != null)) delete d[90002];   // la comisión ya está cargada como beneficio: no se cuenta dos veces
            if (Object.keys(d).length) otros.set(l, Object.assign({}, otros.get(l) || {}, d));
          }
        }
        const extras = est.extras.filter(x => !fuera.has(Number(x.legajo)));
        const pendExtras = extras.filter(x => x.estado === 'pendiente' && String(x.fecha).slice(0, 7) === est.mes).length;
        if (pendExtras) avisos.push(pendExtras + ' novedad(es) de extras pendiente(s) de autorización en ' + mmy(est.mes) + ': no se cuentan hasta que se autoricen (solapa Extras › Novedades).');
        est.res = E.calcular({ periodo: est.mes, emp, escCat: est.escCat, extras, otros, benef, benefDet, bonos, adelantos: adel, tango, coparPagado });
        if (PERM.editar.has('costos') && root.RRHHConciliacion && est.res.filas.length) root.RRHHConciliacion.guardarFoto(sb, { periodo: est.mes, grupo: 'mens', personas: est.res.filas.length, totalApp: est.res.totales.total - est.res.totales.asiento, totalTango: est.res.filas.some(f => f.tango != null) ? est.res.totales.tango : null });
        if (PERM.editar.has('costos') && root.RRHHEfectivoApp && !cerrado(est.mes)) { const bn = new Map(est.ben.beneficios.map(b => [Number(b.id), b.nombre])); root.RRHHEfectivoApp.guardar(sb, { periodo: est.mes, grupo: 'mens', filas: est.res.filas.map(f => root.RRHHEfectivoApp.deFila('mens', f, bn)) }); }
        est.res.fuera = fuera.size; est.res.fueraVig = fueraVig.size; est.extrasMes = extras;
        est.res.benCols = est.ben.beneficios.filter(b => b.activo !== false).map(b => ({ id: Number(b.id), nombre: b.nombre, modo: b.modo }));
        const conOtros = est.res.filas.filter(f => Math.abs(f.otros) > 0.004);
        if (conOtros.length) avisos.push('Tomado tal cual lo liquidó Tango (comisiones rental/DTM, ventas y vacaciones): ' + conOtros.length + ' persona(s), $ ' + ars(est.res.totales.otros) + '. Columna «Otros Tango».');
        est.res.avisos = avisos.concat(est.res.avisos);
        if (est.res.fuera) est.res.avisos.push((est.res.fuera - est.res.fueraVig) + ' jornalizado(s) no se incluyen (se liquidan con jornales)' + (est.res.fueraVig ? ' y ' + est.res.fueraVig + ' persona(s) sin vigencia en el mes (alta posterior o egreso anterior).' : '.'));
      } catch (e) { msg('No pude calcular ' + mmy(est.mes) + ': ' + e.message, 'mal'); return; }
      pintar(); pintarCierre();
    }
    function pintar() {
      const r = est.res, t = r.totales, hayTango = r.filas.some(f => f.tango != null), cuenta = k => r.filas.filter(f => f.estado === k).length;
      msg('', '');
      $('lq-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · ' + r.filas.length + ' persona(s)<br>'
        + '<b>Copar:</b> $ ' + ars(t.copar) + ' · <b>Extras:</b> $ ' + ars(t.extras) + ' · <b>Beneficios:</b> $ ' + ars(t.benef) + (t.otros ? ' · <b>Otros Tango:</b> $ ' + ars(t.otros) : '') + (t.bono ? ' · <b>Bono proyecto:</b> $ ' + ars(t.bono) : '') + (t.adelantos ? ' · <b>Adelantos:</b> $ ' + ars(t.adelantos) : '') + ' · <b>Redondeo:</b> $ ' + ars(t.redondeo)
        + '<br><b>Total a pagar en efectivo: $ ' + ars(t.total) + '</b>' + (hayTango ? ' · Tango liquidó: $ ' + ars(t.tango) + ' · Diferencia: $ ' + ars(t.total - t.tango) + ' (coinciden ' + cuenta('ok') + ', por asiento ' + cuenta('asiento') + ' = $ ' + ars(t.asiento) + ', difieren ' + cuenta('dif') + ', sin escala ' + cuenta('sinescala') + ')' : '')
        + r.avisos.map(a => '<br><span style="color:#a15c00">⚠ ' + esc(a) + '</span>').join('') + '</div></div>';
      const num0 = v => Number(v) || 0, esSac = b => b.modo === 'sac', esAdel = b => /^adelantos? de copar/i.test(String(b.nombre || '').trim()), adelBen = r.benCols.find(esAdel);
      const num = (k, tit, f, min, tip) => Object.assign({ k, titulo: tit, tipo: 'n', min: min || 98, texto: x => mon(f(x) || 0), valor: x => f(x) || 0 }, tip ? { html: x => (tip(x) ? '<span title="' + esc(tip(x)) + '" style="cursor:help;color:#a15c00">' + mon(f(x) || 0) + '</span>' : mon(f(x) || 0)) } : {});
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 38, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 100, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón') + (f.categoria ? ' · ' + f.categoria : '')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>', valor: f => f.nombre },
        { k: 'base', titulo: 'Base', tipo: 'n', min: 90, texto: f => mon(f.base), html: f => '<span title="Bruto de recibo $ ' + ars(f.sueldo / E.NETO) + ' (sueldo ' + mon(f.sueldo) + ' ÷ 0,83) + copar $ ' + ars(f.copar) + (f.escalaDesde && f.escalaDesde !== est.mes ? ' · escala de ' + mmy(f.escalaDesde) : '') + '">' + mon(f.base) + '</span>', valor: f => f.base },
        num('copar', 'Copar', f => f.copar, 90, f => (f.coparEscala > f.copar + 0.5 ? 'Escala: $ ' + ars(f.coparEscala) + ' · se tomó lo pagado (proporcional por días o ajuste): $ ' + ars(f.copar) : '')),
        { k: 'extras', titulo: 'Extras', tipo: 'n', min: 90, texto: f => mon(f.extras), html: f => '<span title="' + esc(E.detalleCant(f.cant)) + '" style="cursor:help">' + mon(f.extras || 0) + '</span>', valor: f => f.extras },
        ...(r.totales.otros ? [{ k: 'otros', titulo: 'Otros\nTango', tipo: 'n', min: 84, texto: f => mon(f.otros || 0), html: f => '<span title="' + esc(Object.entries(f.otrosDet || {}).map(([n, v]) => (E.OTROS_TANGO[n] || n) + ': $ ' + ars(v)).join(' · ')) + '" style="cursor:help">' + mon(f.otros || 0) + '</span>', valor: f => f.otros || 0 }] : []),
        // orden: beneficios comunes · Bono proyecto · SAC · Adelantos de Copar (manual de Beneficios + registro de la solapa Préstamos › Adelantos de Copar)
        ...r.benCols.filter(b => !esSac(b) && !esAdel(b)).map(b => num('b' + b.id, nomCortoBen(b.nombre), f => f.ben[b.id], 80)),
        ...(r.totales.bono ? [num('bono', 'Bono\nproyecto', f => f.bono, 80)] : []),
        ...r.benCols.filter(esSac).map(b => num('b' + b.id, nomCortoBen(b.nombre), f => f.ben[b.id], 80)),
        ...((r.benCols.some(esAdel) || r.totales.adelantos) ? [num('bad', 'Adelantos\nde Copar', f => (adelBen ? num0(f.ben[adelBen.id]) : 0) + num0(f.adelantos), 80)] : []),
        { k: 'total', titulo: 'A pagar', tipo: 'n', min: 90, texto: f => mon(f.total), html: f => '<b title="Subtotal $ ' + ars(f.subtotal) + ' + redondeo $ ' + ars(f.redondeo) + '">' + mon(f.total) + '</b>', valor: f => f.total }];
      if (hayTango) cols.push(num('tango', 'Tango', f => f.tango, 90), num('dif', 'Dife-\nrencia', f => f.dif, 90));
      if (hayTango) cols.push({ k: 'estado', titulo: 'Estado', cls: 'izq', min: 68, texto: f => ESTADOS[f.estado][0], html: f => { const c = ESTADOS[f.estado]; return '<span title="' + esc(c[3]) + '" style="background:' + c[1] + ';color:' + c[2] + ';padding:1px 6px;border-radius:4px;font-weight:600">' + esc(c[0]) + '</span>'; } });
      cols.forEach(c => { c.fijo = true; });
      // el ancho de cada columna de plata es el de su texto más largo (filas y total) a 11 px, así toda la tabla entra en la pantalla de una compu sin desplazar
      const cv = document.createElement('canvas').getContext('2d'), fam = getComputedStyle(document.body).fontFamily || 'sans-serif';
      const tot = { copar: 'copar', extras: 'extras', otros: 'otros', total: 'total', tango: 'tango', dif: 'dif' };
      for (const c of cols) {
        if (c.tipo !== 'n' || c.k === 'leg') continue;
        const sumaK = c.k[0] === 'b' && c.k !== 'base' ? rows => rows.reduce((a, f) => a + (c.valor(f) || 0), 0) : tot[c.k] ? rows => rows.reduce((a, f) => a + (f[tot[c.k]] || 0), 0) : null;
        cv.font = '400 11px ' + fam; let w = Math.max(...r.filas.map(f => cv.measureText(c.texto(f)).width), 0);
        if (sumaK) { cv.font = '700 11px ' + fam; w = Math.max(w, cv.measureText(mon(sumaK(r.filas))).width); }
        c.min = Math.max(c.min, Math.ceil(w) + 12);
      }
      const sum = (rows, k) => mon(rows.reduce((s, f) => s + (f[k] || 0), 0));
      est.grid = Tabla.crear({ el: $('lq-tabla'), id: 'efectivo-mens-v8', columnas: cols, esc, compacta: true, vacio: 'No hay mensualizados con escala ni movimientos en este mes.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : ['copar', 'extras', 'otros', 'total', 'tango', 'dif'].includes(c.k) ? sum(rows, c.k) : c.k[0] === 'b' && c.k !== 'base' ? mon(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)) : '')) });
      est.grid.render(r.filas);
    }
    $('lq-mes').addEventListener('change', async ev => { est.mes = ev.target.value; await cargarMes(); });

    $('lq-xlsx').addEventListener('click', () => {
      if (!est.grid) return;
      const aoa = [['Legajo', 'Persona', 'Categoría', 'Escala de', 'Sueldo escala', 'Copar', 'Base', 'Hs extra', 'Sábados', 'Feriados', 'Extras $', 'Otros Tango $'].concat(est.res.benCols.map(b => b.nombre + ' $'), ['Beneficios $', 'Bono proyecto $', 'Adelantos $', 'Subtotal', 'Redondeo', 'A pagar', 'Tango', 'Diferencia', 'Estado'])]
        .concat(est.grid.filtradas().map(f => [f.legajo, f.nombre, f.categoria, f.escalaDesde ? mmy(f.escalaDesde) : '', f.sueldo, f.copar, f.base, f.cant.extra50oc, f.cant.sabado, f.cant.feriado, f.extras, f.otros].concat(est.res.benCols.map(b => f.ben[b.id] == null ? '' : f.ben[b.id]), [f.benef, f.bono, f.adelantos, f.subtotal, f.redondeo, f.total, f.tango, f.dif, ESTADOS[f.estado][0]])));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Efectivo mensualizados'); XLSX.writeFile(wb, 'efectivo_mensualizados_' + est.mes + '.xlsx');
    });
    await cargar();
  }

  /* ---------------- contenedor con las solapas ---------------- */
  const RECUERDO = { tab: null };
  function montar(ctx) {
    const { $main, PERM } = ctx;
    const TABS = [['copar', 'Coparticipación', () => PERM.ver.has('costos')], ['extras', 'Extras', () => PERM.ver.has('autorizar') || PERM.ver.has('liquidacion')],
      ['beneficios', 'Beneficios', () => PERM.ver.has('costos')], ['liquidacion', 'Liquidación', () => PERM.ver.has('costos')]].filter(t => t[2]());
    if (!TABS.length) { $main.innerHTML = '<div class="empty">No tenés permiso para ninguna de las solapas de efectivo de mensualizados. Pedíselo a dirección en el portal.</div>'; return; }
    $main.innerHTML = '<div class="barra" id="em-tabs" style="margin-bottom:8px;position:sticky;top:' + ((document.querySelector('.topbar') || {}).offsetHeight || 0) + 'px;z-index:16;background:var(--bg,#eceae1);padding:4px 0">' + TABS.map(t => '<button type="button" class="btn sec" data-em="' + t[0] + '">' + t[1] + '</button>').join(' ') + '</div><div id="em-cuerpo"></div>';
    function abrir(tab) {
      RECUERDO.tab = tab;
      document.querySelectorAll('[data-em]').forEach(b => b.classList.toggle('sec', b.dataset.em !== tab));
      const viejo = document.getElementById('em-cuerpo'), nuevo = document.createElement('div'); nuevo.id = 'em-cuerpo'; viejo.replaceWith(nuevo);
      const c = { ...ctx, $main: nuevo };
      if (tab === 'copar') root.RRHHVistaCoparAdmin.montar({ ...c, Copar: ctx.Copar });
      else if (tab === 'extras') root.RRHHVistaExtras.montar({ ...c, Ext: ctx.Ext });
      else if (tab === 'beneficios') root.RRHHVistaBeneficios.montar({ ...c, Ben: ctx.Ben, grupoFijo: 'mens' });
      else liquidacion(c);
    }
    document.getElementById('em-tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-em]'); if (b) abrir(b.dataset.em); });
    abrir(TABS.some(t => t[0] === RECUERDO.tab) ? RECUERDO.tab : TABS[0][0]);
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaEfectivoMens = api;
})(typeof self !== 'undefined' ? self : this);
