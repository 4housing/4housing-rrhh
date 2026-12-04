/* ==========================================================================
   RRHH · pantalla «Vacaciones» (etapa 3a): saldos y pedidos cargados por RRHH, circuito pedido → jefe → RRHH, generación de las novedades VACJOR / VACM
   y control de integridad. Los días los escribe RRHH; la app no calcula cuántos corresponden.
   Se monta con RRHHVistaVacaciones.montar({ sb, $main, esc, PERM, XLSX, Vacaciones, Novedades, Tabla, titulo }).
   Necesita sql/rrhh_07_novedades.sql y sql/rrhh_08_vacaciones.sql. Ver y editar: sección «liquidación».
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
  const dec = n => (n == null ? '' : String(Number(n)).replace('.', ','));
  const hoy = new Date();
  async function traerTodo(sb, tabla, columnas, orden, filtrar) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                       // la base entrega máx. 1000 filas por pedido
      let q = sb.from(tabla).select(columnas); if (filtrar) q = filtrar(q);
      const { data, error } = await orden.reduce((x, c) => x.order(c), q).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Vacaciones: V, Novedades: N, Tabla, Combo, titulo } = ctx, C = ctx.Codigos || root.RRHHCodigos;
    titulo('Vacaciones', 'Saldos y pedidos de vacaciones, aprobación y novedades para Delta');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver las vacaciones hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    const est = { empleados: [], comboVa: null, comboVs: null, saldos: [], pedidos: [], novVac: [], nombres: new Map(), feriados: new Set(), uid: null, vista: 'pedidos', anio: hoy.getFullYear(), grid: null, gen: null };
    const $ = id => document.getElementById(id);
    const nombre = l => est.nombres.get(l) || '(sin padrón)';

    $main.innerHTML = `
      <div class="barra">
        <button type="button" class="btn" data-tab="pedidos">Pedidos</button> <button type="button" class="btn sec" data-tab="saldos">Saldos y control</button> <button type="button" class="btn sec" data-tab="plan">Plan anual</button>
        <span class="sp"></span><button type="button" class="btn sec" id="va-xlsx">Exportar la tabla a Excel</button>
      </div>
      <div id="va-form"></div><div class="est" id="va-msg" style="margin:8px 0"></div><div id="va-tabla"></div><div id="va-panel"></div>`;
    const msg = (t, c) => { const e = $('va-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const plan = root.RRHHVistaVacPlan && root.RRHHVacPlan ? root.RRHHVistaVacPlan.crear({ sb, esc, Tabla, XLSX, V, P: root.RRHHVacPlan, est, $, msg, traer: traerTodo, puedeEditar }) : null;   // solapa «Plan anual» (js/rrhh-vista-vac-plan.js)

    async function cargar() {
      $('va-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        if (!est.uid && sb.auth && sb.auth.getUser) { const u = await sb.auth.getUser(); est.uid = u && u.data && u.data.user ? u.data.user.id : null; }
        const [sal, ped, nv, emp, fer] = await Promise.all([
          traerTodo(sb, 'rrhh_vac_saldos', '*', ['anio', 'legajo']), traerTodo(sb, 'rrhh_vac_pedidos', '*', ['desde', 'legajo', 'id']),
          traerTodo(sb, 'rrhh_novedades_carga', 'id,vac_pedido,cantidad', ['id'], q => q.not('vac_pedido', 'is', null)),
          traerTodo(sb, 'rrhh_empleados', '*', ['legajo']), traerTodo(sb, 'rrhh_feriados', '*', ['fecha'])]);
        Object.assign(est, { saldos: sal, pedidos: ped, novVac: nv, empleados: emp, nombres: new Map(emp.map(e => [e.legajo, e.nombre])), feriados: new Set(fer.map(f => f.fecha)) });
      } catch (e) { $('va-tabla').innerHTML = '<div class="empty">No pude cargar las vacaciones: ' + esc(e.message) + '<br>¿Se corrieron <code>sql/rrhh_07_novedades.sql</code> y <code>sql/rrhh_08_vacaciones.sql</code> en Supabase?</div>'; return; }
      pintar();
    }

    /* ---------------- formularios ---------------- */
    function pintarForm() {
      if (!puedeEditar) { $('va-form').innerHTML = '<div class="est av">Tu usuario puede ver las vacaciones pero no cargarlas.</div>'; return; }
      $('va-form').innerHTML = est.vista === 'pedidos'
        ? `<div class="card"><div class="card-h"><h3>Cargar un pedido de vacaciones</h3></div><div class="card-b"><div class="barra">
            <label>Empresa<select id="va-empresa">${Object.entries(N.EMPRESAS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}</select></label>
            <label>Persona<span id="va-persona"></span></label>
            <label>Desde<input type="date" id="va-desde"></label>
            <label>Días corridos<input type="text" id="va-dias" inputmode="decimal" style="width:70px"></label>
            <label>Código<select id="va-codigo" style="min-width:110px"></select></label>
            <label>Observaciones<input type="text" id="va-obs" maxlength="200" size="24"></label><button type="button" class="btn" id="va-agregar">Cargar pedido</button></div>
            <div class="est" id="va-calc" style="margin:8px 0 0"></div>
            <p class="nota" style="margin-bottom:0">Cargá la fecha de inicio y los días corridos (incluyen sábados, domingos y feriados): la app calcula hasta cuándo es y cuándo se reincorpora. El pedido nace en «Pedido». Después se registra la aprobación del jefe y la de RRHH; al aprobar, se genera <b>una novedad</b> en Novedades, con la fecha de inicio y la cantidad de días (como las informa Delta).</p></div></div>`
        : `<div class="card"><div class="card-h"><h3>Cargar o corregir el saldo de un año</h3></div><div class="card-b"><div class="barra">
            <label>Empresa<select id="vs-empresa">${Object.entries(N.EMPRESAS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}</select></label>
            <label>Persona<span id="vs-persona"></span></label><label>Año<input type="number" id="vs-anio" value="${est.anio}" style="width:80px"></label>
            <label>Días que le corresponden<input type="text" id="vs-dias" inputmode="decimal" style="width:90px"></label><label>Nota<input type="text" id="vs-nota" maxlength="200" size="30"></label>
            <button type="button" class="btn" id="vs-guardar">Guardar saldo</button></div>
            <p class="nota" style="margin-bottom:0">Los días que le corresponden los escribe RRHH (la pantalla «Legajos» muestra los que da la escala de la ley, para comparar). Cada año se carga aparte y las vacaciones se toman primero del año más viejo. Si ya hay un saldo de ese legajo y año, se reemplaza.</p></div></div>`;
    }
    const DIAS3S = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], dsem = f => DIAS3S[new Date(f + 'T12:00:00Z').getUTCDay()], largo = f => dsem(f) + ' ' + dmy(f).slice(0, 5);
    /** Con «Desde» y «Días» muestra hasta cuándo son las vacaciones y cuándo se reincorpora (primer día hábil, sin feriados). */
    function calcularPedido() {
      const d = $('va-desde'), n = $('va-dias'), box = $('va-calc'); if (!d || !n || !box) return;
      const dias = Number(String(n.value).replace(',', '.')), hasta = d.value && dias > 0 ? V.hastaDe(d.value, dias) : null;
      if (!hasta) { box.className = 'est'; box.textContent = ''; return; }
      const reinc = V.reincorporacion(hasta, est.feriados), saltados = [];
      for (let f = V.rango(hasta, reinc)[1]; f && f < reinc; f = V.rango(f, reinc)[1]) saltados.push(f);
      const motivo = saltados.map(f => largo(f) + (est.feriados.has(f) ? ' (feriado)' : '')).join(', ');
      box.className = 'est' + (saltados.some(f => est.feriados.has(f)) ? ' av' : '');
      box.innerHTML = 'Hasta: <b>' + esc(largo(hasta)) + '/' + hasta.slice(0, 4) + '</b> · Se reincorpora: <b>' + esc(largo(reinc)) + '/' + reinc.slice(0, 4) + '</b>' + (motivo ? ' <span style="opacity:.8">(se salta ' + esc(motivo) + ')</span>' : '');
    }
    function enlazarFechas() { ['va-desde', 'va-dias'].forEach(i => { const e = $(i); if (e) { e.addEventListener('input', calcularPedido); e.addEventListener('change', calcularPedido); } }); }
    const opcionesPersonas = () => est.empleados.map(e => ({ legajo: e.legajo, nombre: e.nombre, depto: ctx.Persona ? ctx.Persona.deptoTxt(e.departamento) : (e.departamento || ''), egresado: !!e.fecha_egreso }));
    function montarCombos() {
      const a = $('va-persona'), b = $('vs-persona');
      est.comboVa = a && Combo ? Combo.montar(a, { opciones: opcionesPersonas() }) : null;
      const llenar = () => { const e = $('va-empresa'), c = $('va-codigo'); if (e && c) c.innerHTML = C.opciones(C.deVacaciones(e.value), c.value, esc); };
      llenar(); if ($('va-empresa')) $('va-empresa').addEventListener('change', llenar);
      est.comboVs = b && Combo ? Combo.montar(b, { opciones: opcionesPersonas() }) : null;
    }
    async function accion(fn, ok) { try { const r = await fn(); if (ok && r !== false) msg(ok, 'ok'); } catch (e) { msg('No se pudo guardar: ' + e.message, 'mal'); } }
    $('va-form').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.id === 'va-agregar') accion(async () => {
        if (!est.comboVa || est.comboVa.valor() == null) { msg('Elegí una persona de la lista (escribí el legajo, el apellido o el nombre).', 'mal'); return false; }
        const diasN = Number(String($('va-dias').value).replace(',', '.'));
        const p = V.normalizarPedido({ empresa: $('va-empresa').value, legajo: est.comboVa ? est.comboVa.valor() : '', desde: $('va-desde').value, hasta: V.hastaDe($('va-desde').value, diasN) || '', dias: $('va-dias').value, codigo: $('va-codigo').value, observaciones: $('va-obs').value });
        const errs = V.validarPedido(p); if (errs.length) { msg(errs.join(' '), 'mal'); return false; }
        const sup = est.pedidos.find(x => x.empresa === p.empresa && x.legajo === p.legajo && ['pedido', 'aprobado_jefe', 'aprobado'].includes(x.estado) && x.desde <= p.hasta && x.hasta >= p.desde);
        if (sup && !window.confirm('Ya hay un pedido de ese legajo (' + dmy(sup.desde) + ' al ' + dmy(sup.hasta) + ', ' + V.ESTADOS[sup.estado] + ') que se superpone. ¿Cargar igual?')) return false;
        // Vacaciones que ya figuran por otra vía (export de Tango, novedades de Delta ya importadas, novedades de la app): se avisa para no duplicarlas.
        const d0 = new Date(Date.parse(p.desde + 'T12:00:00Z') - 70 * 86400000).toISOString().slice(0, 10);
        const [tr, nd, nc] = await Promise.all([
          sb.from('rrhh_vac_tango_tramos').select('desde,hasta').eq('legajo', p.legajo).lte('desde', p.hasta).gte('hasta', p.desde),
          sb.from('rrhh_novedades').select('fecha,cantidad').eq('legajo', p.legajo).in('cod_novedad', ['VACJOR', 'VACM']).gte('fecha', d0).lte('fecha', p.hasta),
          sb.from('rrhh_novedades_carga').select('fecha,cantidad').eq('legajo', p.legajo).in('codigo', ['VACJOR', 'VACM']).gte('fecha', d0).lte('fecha', p.hasta)]);
        const sol = V.solapes(p.desde, p.hasta, { tramos: tr.data || [], novedades: (nd.data || []).map(x => ({ ...x, fuente: 'Novedades de Delta' })).concat((nc.data || []).map(x => ({ ...x, fuente: 'Novedades de la app' }))) });
        if (sol.length && !window.confirm('Ese legajo ya tiene vacaciones cargadas que se superponen con estas fechas: ' + sol.map(r => r.fuente + ' ' + dmy(r.desde) + ' al ' + dmy(r.hasta)).join(' · ') + '.\n\nSi cargás el pedido igual, pueden quedar duplicadas. ¿Cargar igual?')) return false;
        const { data, error } = await sb.from('rrhh_vac_pedidos').insert(p).select(); if (error) throw new Error(error.message);
        est.pedidos.push(data[0]); ['va-dias', 'va-obs'].forEach(i => { $(i).value = ''; }); calcularPedido(); pintar();
      }, 'Pedido cargado.');
      if (b.id === 'vs-guardar') accion(async () => {
        if (!est.comboVs || est.comboVs.valor() == null) { msg('Elegí una persona de la lista (escribí el legajo, el apellido o el nombre).', 'mal'); return false; }
        const s = V.normalizarSaldo({ empresa: $('vs-empresa').value, legajo: est.comboVs ? est.comboVs.valor() : '', anio: $('vs-anio').value, dias: $('vs-dias').value, nota: $('vs-nota').value });
        const errs = V.validarSaldo(s); if (errs.length) { msg(errs.join(' '), 'mal'); return false; }
        const { data, error } = await sb.from('rrhh_vac_saldos').upsert({ ...s, actualizado_por: est.uid, actualizado_en: new Date().toISOString() }, { onConflict: 'empresa,legajo,anio' }).select(); if (error) throw new Error(error.message);
        est.saldos = est.saldos.filter(x => !(x.empresa === s.empresa && x.legajo === s.legajo && x.anio === s.anio)).concat(data); est.anio = s.anio; pintar();
      }, 'Saldo guardado.');
    });

    /* ---------------- tablas ---------------- */
    function botones(f) {
      if (!puedeEditar) return '';
      const b = (a, t) => '<button type="button" class="btn-mini" data-a="' + a + '" data-id="' + esc(f.id) + '">' + t + '</button> ';
      let h = '';
      if (V.puedePasar(f, 'aprobado_jefe')) h += b('jefe', 'Aprobó el jefe');
      if (V.puedePasar(f, 'aprobado') && f.estado === 'aprobado_jefe') h += b('rrhh', 'Aprobar (RRHH)');
      if (f.estado === 'aprobado' && !f.novedades_generadas_en) h += b('gen', 'Generar novedades');
      if (V.puedePasar(f, 'rechazado')) h += b('rech', 'Rechazar');
      if (V.puedePasar(f, 'cancelado')) h += b('canc', 'Cancelar');
      if (f.estado === 'pedido') h += b('borrar', 'Borrar');
      return h;
    }
    function pintar() {
      document.querySelectorAll('[data-tab]').forEach(b => { b.className = 'btn' + (b.dataset.tab === est.vista ? '' : ' sec'); });
      if (est.vista === 'plan') { if (plan) plan.pintar(); else { $('va-form').innerHTML = ''; $('va-panel').innerHTML = ''; $('va-tabla').innerHTML = '<div class="empty">Falta cargar js/rrhh-vac-plan.js y js/rrhh-vista-vac-plan.js.</div>'; } return; }
      pintarForm(); enlazarFechas(); montarCombos(); $('va-panel').innerHTML = '';
      if (est.vista === 'pedidos') {
        const cols = [
          { k: 'desde', titulo: 'Desde', cls: 'izq', sticky: true, min: 90, texto: f => dmy(f.desde), valor: f => f.desde }, { k: 'hasta', titulo: 'Hasta', cls: 'izq', min: 90, texto: f => dmy(f.hasta), valor: f => f.hasta }, { k: 'reinc', titulo: 'Se reincorpora', cls: 'izq', min: 110, texto: f => dmy(V.reincorporacion(f.hasta, est.feriados)), valor: f => V.reincorporacion(f.hasta, est.feriados) || '' },
          { k: 'empresa', titulo: 'Empresa', cls: 'izq', min: 80, texto: f => (f.empresa === '4H_OC' ? '4H OC' : f.empresa) },
          { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', min: 60, texto: f => String(f.legajo) }, { k: 'persona', titulo: 'Persona', cls: 'izq', min: 190, texto: f => nombre(f.legajo) },
          { k: 'dias', titulo: 'Días', tipo: 'n', texto: f => dec(f.dias), valor: f => Number(f.dias) }, { k: 'codigo', titulo: 'Código', cls: 'izq', min: 90 },
          { k: 'estado', titulo: 'Estado', cls: 'izq', min: 150, texto: f => V.ESTADOS[f.estado] || f.estado },
          { k: 'jefe', titulo: 'Aprobó el jefe', cls: 'izq', min: 130, texto: f => (f.jefe_nombre ? f.jefe_nombre + (f.jefe_fecha ? ' · ' + dmy(f.jefe_fecha) : '') : '') },
          { k: 'nov', titulo: 'Novedades', cls: 'izq', min: 110, texto: f => (f.novedades_generadas_en ? 'Generadas ' + dmy(f.novedades_generadas_en) : f.estado === 'aprobado' ? 'Falta generar' : '') },
          { k: 'obs', titulo: 'Observaciones', cls: 'izq', min: 180, texto: f => [f.observaciones, f.motivo_rechazo ? 'Rechazo: ' + f.motivo_rechazo : ''].filter(Boolean).join(' · ') },
          { k: 'acc', titulo: '', cls: 'izq', min: 380, anchoMin: 380, texto: () => '', html: botones }];
        est.cols = cols; est.grid = Tabla.crear({ el: $('va-tabla'), id: 'vacaciones-pedidos-v1', columnas: cols, esc, filaAttrs: f => (f.estado === 'aprobado' && !f.novedades_generadas_en ? 'style="background:#fbf6e6"' : ''),
          pie: rows => ['', '', '', '', '', 'TOTAL · ' + rows.length + ' pedidos', dec(rows.reduce((s, f) => s + Number(f.dias), 0)), '', '', '', '', '', ''] });
        est.grid.render(est.pedidos);
      } else {
        const res = V.resumen(est.saldos, est.pedidos, est.novVac).map(r => ({ ...r, persona: nombre(r.legajo) }));
        const cols = [
          { k: 'anio', titulo: 'Año', tipo: 'n', cls: 'izq', min: 60, texto: f => String(f.anio) }, { k: 'empresa', titulo: 'Empresa', cls: 'izq', min: 80, texto: f => (f.empresa === '4H_OC' ? '4H OC' : f.empresa) }, { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', sticky: true, min: 60, texto: f => String(f.legajo) },
          { k: 'persona', titulo: 'Persona', cls: 'izq', min: 190 },
          { k: 'dias', titulo: 'Corresponden', tipo: 'n', texto: f => dec(f.dias), valor: f => (f.dias == null ? '' : f.dias) }, { k: 'aprobados', titulo: 'Aprobados', tipo: 'n', texto: f => dec(f.aprobados), valor: f => f.aprobados },
          { k: 'pendientes', titulo: 'Sin decidir', tipo: 'n', texto: f => dec(f.pendientes), valor: f => f.pendientes },
          { k: 'restante', titulo: 'Restan', tipo: 'n', texto: f => dec(f.restante), valor: f => (f.restante == null ? '' : f.restante) },
          { k: 'conPendientes', titulo: 'Restarían si\napruebo todo', tipo: 'n', texto: f => dec(f.conPendientes), valor: f => (f.conPendientes == null ? '' : f.conPendientes) },
          { k: 'acumulado', titulo: 'Acumulado\nde la persona', tipo: 'n', texto: f => dec(f.acumulado), valor: f => (f.acumulado == null ? '' : f.acumulado) },
          { k: 'control', titulo: 'Control de integridad', cls: 'izq', min: 280, texto: f => f.control.join(' · ') || 'OK' }, { k: 'nota', titulo: 'Nota', cls: 'izq', min: 160 }];
        est.cols = cols; est.grid = Tabla.crear({ el: $('va-tabla'), id: 'vacaciones-saldos-v1', columnas: cols, esc, filaAttrs: f => (f.control.length ? 'style="background:#fbf6e6"' : ''),
          pie: rows => ['', '', '', 'TOTAL · ' + rows.length + ' filas', dec(rows.reduce((s, f) => s + (f.dias || 0), 0)), dec(rows.reduce((s, f) => s + f.aprobados, 0)), dec(rows.reduce((s, f) => s + f.pendientes, 0)), '', '', '', '', ''] });
        est.grid.render(res);
      }
    }
    document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { est.vista = b.dataset.tab; msg(''); pintar(); }));

    /* ---------------- acciones sobre un pedido ---------------- */
    async function pasar(p, estado, extra) {
      const upd = { estado, decidido_por: est.uid, decidido_en: new Date().toISOString(), ...(extra || {}) };
      const { data, error } = await sb.from('rrhh_vac_pedidos').update(upd).eq('id', p.id).select(); if (error) throw new Error(error.message);
      const i = est.pedidos.findIndex(x => x.id === p.id); if (i >= 0 && data[0]) est.pedidos[i] = data[0];
    }
    $('va-tabla').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-a]'); if (!b) return;
      const p = est.pedidos.find(x => x.id === b.dataset.id); if (!p) return;
      accion(async () => {
        const a = b.dataset.a;
        if (a === 'jefe') { const j = window.prompt('¿Quién aprobó por el jefe? (nombre, obligatorio)'); if (!j || !j.trim()) return; await pasar(p, 'aprobado_jefe', { jefe_nombre: j.trim().slice(0, 100), jefe_fecha: hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1) + '-' + pad(hoy.getDate()) }); }
        else if (a === 'rrhh') { if (!window.confirm('¿Aprobar el pedido de ' + nombre(p.legajo) + ' (' + dmy(p.desde) + ' al ' + dmy(p.hasta) + ', ' + dec(p.dias) + ' días)?')) return; await pasar(p, 'aprobado'); }
        else if (a === 'rech') { const m = window.prompt('Motivo del rechazo (obligatorio):'); if (!m || !m.trim()) return; await pasar(p, 'rechazado', { motivo_rechazo: m.trim().slice(0, 200) }); }
        else if (a === 'canc') { if (!window.confirm('¿Cancelar este pedido?')) return; await pasar(p, 'cancelado'); }
        else if (a === 'borrar') { if (!window.confirm('¿Borrar este pedido?')) return; const { error } = await sb.from('rrhh_vac_pedidos').delete().eq('id', p.id); if (error) throw new Error(error.message); est.pedidos = est.pedidos.filter(x => x.id !== p.id); }
        else if (a === 'gen') { await generar(p); return; }
        pintar();
      });
    });

    /* ---------------- generar la novedad de un pedido aprobado ---------------- */
    // Delta informa las vacaciones con UNA novedad por pedido: fecha de inicio y cantidad de días corridos (el calendario de Fichadas las reparte día por día).
    async function generar(p) {
      const r = V.novedadesDePedido(p); if (r.errores.length) { msg(r.errores.join(' '), 'mal'); return; }
      if (r.novedades.some(n => N.validar(N.normalizar(n)).length)) { msg('La novedad no es válida: revisá el código y los días del pedido.', 'mal'); return; }
      if (!window.confirm('Se genera 1 novedad ' + p.codigo + ' de ' + nombre(p.legajo) + ': desde el ' + dmy(p.desde) + ', ' + dec(p.dias) + ' días corridos (hasta el ' + dmy(p.hasta) + ', se reincorpora el ' + dmy(V.reincorporacion(p.hasta, est.feriados)) + '). ¿Generar?')) return;
      const ins = await sb.from('rrhh_novedades_carga').insert(r.novedades).select('id,vac_pedido,cantidad'); if (ins.error) throw new Error(ins.error.message);
      est.novVac.push(...ins.data);
      try { await pasar(p, 'aprobado', { novedades_generadas_en: new Date().toISOString(), decidido_por: p.decidido_por || est.uid }); }
      catch (e) { msg('Se generó la novedad pero no pude marcar el pedido: ' + e.message + '. No generes de nuevo: revisá en Novedades.', 'mal'); await cargar(); return; }
      pintar(); msg('Se generó 1 novedad pendiente de exportar (pantalla Novedades).', 'ok');
    }

    $('va-xlsx').addEventListener('click', () => {
      if (!est.grid || !est.cols) { msg('Para exportar, usá la vista «Tabla».', 'av'); return; }
      const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
      const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => L.textoDe(c, f))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), est.vista === 'pedidos' ? 'Pedidos' : est.vista === 'plan' ? 'Plan' : 'Saldos'); XLSX.writeFile(wb, est.vista === 'pedidos' ? 'vacaciones_pedidos.xlsx' : est.vista === 'plan' ? 'vacaciones_plan.xlsx' : 'vacaciones_saldos.xlsx');
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaVacaciones = api;
})(typeof self !== 'undefined' ? self : this);
