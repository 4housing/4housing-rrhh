/* ==========================================================================
   RRHH · pantalla «Fichadas»: carga del .txt de Tango Fichadas, parte diario por persona y día, resumen del período, correcciones de RRHH y archivo depurado para Delta.
   Se monta con RRHHVistaFichadas.montar({ sb, $main, esc, PERM, XLSX, Fichadas, Tabla, titulo }).
   El .txt (y el archivo de novedades, que solo sirve para reconocer ausencias ya justificadas) se leen en el navegador: del .txt se guardan las fichadas (legajo, fecha, hora),
   las correcciones con motivo y usuario y la revisión de cada día; las novedades NO se guardan.
   Ver y corregir: sección «liquidación». Necesita sql/rrhh_06_fichadas.sql y la semilla de horarios, legajos y feriados.
   ========================================================================== */
(function (root) {
  'use strict';

  const MARCAS = { ausente: 'Ausente', fichada_unica: 'Una sola fichada', tarde: 'Llegó tarde', salida_temprana: 'Salió temprano', extra: 'Horas extra', fin_de_semana: 'Fin de semana',
    feriado: 'Feriado', revisar_feriado: 'Revisar feriado', mas_de_dos: 'Más de 2 fichadas', sin_horario: 'Sin horario', dia_sin_horario: 'Día sin horario' };
  const ESTADO = { ok: 'Sin novedades', extra: 'Extra por aprobar', revisar: 'Por revisar', revisado: 'Revisado', resuelta: 'Resuelta' };
  const horasTxt = min => (min ? (min / 60).toFixed(2).replace('.', ',') : '');
  const ORDEN = { rrhh_novedades_carga: ['fecha', 'legajo', 'id'], rrhh_fichadas: ['fecha', 'legajo', 'hora'], rrhh_partes_dia: ['fecha', 'legajo'], rrhh_empleados: ['legajo'], rrhh_legajo_fichadas: ['legajo'], rrhh_horarios: ['codigo'], rrhh_feriados: ['fecha'] };
  async function traerTodo(sb, tabla, columnas, filtrar) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                       // la base entrega máx. 1000 filas por pedido
      let q = sb.from(tabla).select(columnas); if (filtrar) q = filtrar(q);
      q = (ORDEN[tabla] || ['id']).reduce((x, c) => x.order(c), q);
      const { data, error } = await q.range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }
  const pad = n => String(n).padStart(2, '0');
  const finMes = (y, m) => new Date(y, m, 0).getDate();
  function rangoDe(mes, q) { const [y, m] = mes.split('-').map(Number); return q === '1' ? [mes + '-01', mes + '-15'] : q === '2' ? [mes + '-16', mes + '-' + pad(finMes(y, m))] : [mes + '-01', mes + '-' + pad(finMes(y, m))]; }
  const fechaIso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  const MEM = { calSel: null, calOrden: null, verNoFichan: false, verConciliadas: false, extDias: 'lab' };            // lo que se escribió en el filtro del calendario: se recuerda al ir y venir entre solapas y pantallas
  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Fichadas: F, Tabla, titulo, Novedades: N } = ctx, C = ctx.Codigos || root.RRHHCodigos;
    titulo('Fichadas', 'Fichadas de Tango Fichadas: parte diario, resumen de la quincena, correcciones de RRHH y archivo depurado para Delta');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver las fichadas hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    const hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { mes: mesHoy, q: hoy.getDate() <= 15 ? '1' : '2', fichadas: [], novGuard: [], novImp: new Map(), legajos: new Map(), horarios: new Map(), feriados: new Set(), nombres: new Map(), perfiles: new Map(), dias: new Map(), just: new Map(),
      partes: [], filtro: 'decision', vista: 'partes', limExtras: (() => { try { return Number(localStorage.getItem('rrhh-fichadas-extras-altas')) || 30; } catch (e) { return 30; } })(), abierto: null, selA: new Set(), anoFiltro: 'pend', anoTipo: 'todas', anoMotivo: '', anoAutorizo: '', anoFecha: '', anoCodigo: '', anoHoras: '', anoEmp: '4H', gridAn: null, sel: new Set(), extFiltro: 'pend', extSemana: 'todas', gridEx: null, lectura: null, uid: null, grid: null, gridRes: null, resumen: [] };

    $main.innerHTML = `
      <div class="card" id="fi-carga">
        <div class="card-h"><h3>Cargar fichadas</h3></div>
        <div class="card-b">
          <p class="nota" style="margin-top:0">Elegí el <b>.txt</b> que genera Tango Fichadas (se pueden elegir varios). Se lee en tu navegador y se guardan las fichadas; las que ya estaban se ignoran.</p>
          ${puedeEditar ? '<input type="file" id="fi-archivo" accept=".txt" multiple> <button class="btn" id="fi-guardar" type="button" disabled>Guardar fichadas</button>' : '<div class="est av">Tu usuario puede ver las fichadas pero no cargarlas.</div>'}
          <div class="est" id="fi-estado" style="margin-top:8px"></div>
          <p class="nota" style="margin:12px 0 0">Las ausencias justificadas se reconocen con las novedades que ya están en la base (las cargadas en la app y las importadas de Tango en «Importar de Tango»); no hace falta subir ningún otro archivo.</p>
        </div>
      </div>
      <div class="barra">
        <label>Mes<input type="month" id="fi-mes" value="${est.mes}"></label>
        <label>Período<select id="fi-q"><option value="1">1ª quincena (1 al 15)</option><option value="2">2ª quincena (16 al fin)</option><option value="m">Mes completo</option></select></label>
        <label id="fi-lbl-filtro">Mostrar<select id="fi-filtro"><option value="decision">Solo lo que necesita mi decisión</option><option value="revisar">Por revisar</option><option value="extra">Extras por aprobar</option><option value="todos">Todos los días</option><option value="revisados">Ya revisados</option></select></label>
        <span class="sp"></span>
        <button type="button" class="btn sec" id="fi-motivos-btn" title="La lista de motivos que se ofrece al resolver anomalías y corregir fichadas">Motivos</button>
        <button type="button" class="btn sec" id="fi-log" title="Todos los cambios del período: qué había antes, qué quedó, motivo, quién y cuándo">Registro de cambios (Excel)</button>
        <button type="button" class="btn sec" id="fi-xlsx">Exportar a Excel</button>
        <button type="button" class="btn" id="fi-txt">Descargar .txt depurado</button>
      </div>
      <div class="barra" id="fi-tabs"></div>
      <div id="fi-resumen"></div>
      <div class="barra" id="fi-extrabar" style="display:none"></div>
      <div id="fi-anobar" style="display:none"></div>
      <div id="fi-tabla"><div class="empty">Cargando…</div></div>
      <div id="fi-panel"></div>
      <p class="nota" id="fi-nota"></p>`;
    const $ = id => document.getElementById(id);
    // «Modificado»: marca amarilla; al acercar el cursor se ve qué había antes (recuadro flotante, para no ocupar lugar en la tabla)
    if (!$('fi-css')) { const st = document.createElement('style'); st.id = 'fi-css';
      st.textContent = '.mod{display:inline-block;background:#fff3c4;border:1px solid #e0c36a;color:#6b5200;border-radius:9px;padding:1px 8px;font-size:11.5px;font-weight:600;cursor:help}'
        + '.cal{border-collapse:separate;border-spacing:1px;font-size:12.5px;width:100%}.cal th{font-weight:600;font-size:11px;color:#4b5340;padding:3px 0;text-align:center;min-width:44px;background:#ecebe3;position:sticky;top:0;z-index:3}.cal thead th:first-child{left:0;z-index:5;min-width:0}.cal th.fin{background:#e7e5dc}.cal th.fer{background:#f0d9d3}'
        + '.cal td{text-align:center;vertical-align:middle;height:38px;min-width:44px;border-radius:5px;position:relative;line-height:1.1;padding:1px 0;font-size:12.5px}.cal td.nom{text-align:left;white-space:nowrap;background:transparent;font-weight:600;padding:0 8px 0 4px;position:sticky;left:0;max-width:190px;width:190px;font-size:12px;overflow:hidden;text-overflow:ellipsis;z-index:1;background:#f3f1e8}'
        + '.cal td.c-ok{background:#e1f0d9}.cal td.c-vac{background:#d6e9f8;color:#1d4f7a;font-weight:600}.cal td.c-vacped{background:#ffe0b3;color:#8a4a00;font-weight:600}.cal td.c-avisop{background:#fff1d9;color:#8a4a00;font-weight:600;outline:1px dashed #e0a030;outline-offset:-2px}.cal td.c-avisoa{background:#e8f2fb;color:#1d4f7a;font-weight:600;outline:1px dashed #3a7cc0;outline-offset:-2px}.cal td.c-desc{background:#e4e0f2;color:#4a3f7a;font-weight:600}.cal td.c-justificada{background:#fde9c8;color:#7a5200;font-weight:600}.cal td.c-injustificada{background:#f7d3cd;color:#9b2c1e;font-weight:700}.cal td.c-unica{background:#fff3bf;color:#7a5d00;font-weight:700}.cal td.c-fer{background:#ecebe2;color:#6a6a5a}.cal td.fin.c-vacio{background:#ece9df}.cal td.c-vacio{background:transparent}'
        + '.cal td.pen{outline:2px solid #d9b84a;outline-offset:-2px}.cal td.mod2::after{content:"";position:absolute;top:0;right:0;border-top:10px solid #d4a017;border-left:10px solid transparent}.cal td[data-pk]{cursor:pointer}'
        + '.cal .ex{display:block;font-size:9.5px;color:#1f5fa8;font-weight:600;line-height:1.1}.cal .me{display:block;font-size:9.5px;color:#c0392b;font-weight:600;line-height:1.1}.cal td.tot{background:transparent;font-weight:600;min-width:38px;font-size:11px}.cal td.c-injustificada,.cal td.c-justificada,.cal td.c-unica{font-size:9.5px;line-height:1.05;white-space:normal;word-break:break-word}.cal td.c-unica{font-size:13px}.cal tr.total td{font-weight:700;border-top:2px solid #cfcdbf;border-radius:0;height:30px}.cal .dots{display:block;font-size:9px;line-height:1;letter-spacing:1px;margin-top:1px}.cal .d50{color:#1f5fa8}.cal .d100{color:#7a3fa0}.cal .def{color:#d9822b}.cal .me{font-size:9px}'
        + '@media (max-width:1100px){.cal td.nom{max-width:112px;width:112px;font-size:11.5px}.cal th{min-width:38px}.cal td{min-width:38px}.n-l{display:none}}@media (min-width:1101px){.n-c{display:none}}.cal td.aus{color:#9b2c1e}.cal thead th.aus{color:#9b2c1e}#fi-tip{position:fixed;display:none;z-index:9999;max-width:470px;white-space:pre-line;background:#2f3a22;color:#fff;padding:9px 12px;border-radius:9px;font-size:12px;line-height:1.5;box-shadow:0 6px 20px rgba(0,0,0,.25);pointer-events:none}';
      document.head.appendChild(st); }
    const viejo = document.getElementById('fi-tip'); if (viejo) viejo.remove();
    const tip = document.createElement('div'); tip.id = 'fi-tip'; document.body.appendChild(tip);
    const ubicar = ev => { const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(ev.clientX + 14, window.innerWidth - w - 10)) + 'px'; tip.style.top = (ev.clientY + 18 + h > window.innerHeight ? Math.max(8, ev.clientY - h - 12) : ev.clientY + 18) + 'px'; };
    $main.addEventListener('mouseover', ev => { const m = ev.target.closest('.mod, .tipc'); if (!m) return; tip.textContent = m.dataset.tip || ''; tip.style.display = 'block'; ubicar(ev); });
    $main.addEventListener('mousemove', ev => { if (tip.style.display === 'block') ubicar(ev); });
    $main.addEventListener('mouseout', ev => { if (ev.target.closest && ev.target.closest('.mod, .tipc')) tip.style.display = 'none'; });
    const attr = t => esc(t).replace(/"/g, '&quot;');
    const cuando = iso => { const d = new Date(iso); return isNaN(d) ? '' : pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    $('fi-q').value = est.q; $('fi-filtro').value = est.filtro;
    const estado = (t, cls) => { $('fi-estado').className = 'est ' + (cls || ''); $('fi-estado').textContent = t; };

    /* ---------------- datos ---------------- */
    const rango = () => rangoDe($('fi-mes').value || mesHoy, $('fi-q').value);
    const MOTIVOS_BASE = ['Estudios médicos 4H (pedidos por la empresa)', 'En montaje', 'Olvidó fichar', 'Falla del reloj', 'Turno médico personal', 'Trámite personal autorizado'];
    est.motivos = MOTIVOS_BASE.map((n, i) => ({ id: 'b' + i, nombre: n, activo: true })); est.motivosDb = false;
    const optMotivos = () => '<option value="">— Elegí el motivo —</option>' + est.motivos.filter(m => m.activo !== false).map(m => '<option>' + esc(m.nombre) + '</option>').join('') + '<option value="__otro">Otro (escribilo en el detalle)</option>' + (puedeEditar && est.motivosDb ? '<option value="__nuevo">➕ Agregar un motivo nuevo a la lista…</option>' : '');
    async function cargar() {
      $('fi-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      const [desde, hasta] = rango();
      try {
        if (!est.uid && sb.auth && sb.auth.getUser) { const u = await sb.auth.getUser(); est.uid = u && u.data && u.data.user ? u.data.user.id : null; }
        const [hor, leg, fer, emp, fich, dias] = await Promise.all([
          traerTodo(sb, 'rrhh_horarios', '*'), traerTodo(sb, 'rrhh_legajo_fichadas', '*'), traerTodo(sb, 'rrhh_feriados', '*'), traerTodo(sb, 'rrhh_empleados', 'legajo,nombre'),
          traerTodo(sb, 'rrhh_fichadas', '*', q => q.gte('fecha', desde).lte('fecha', hasta)), traerTodo(sb, 'rrhh_partes_dia', '*', q => q.gte('fecha', desde).lte('fecha', hasta))]);
        est.horarios = new Map(hor.map(h => [h.codigo, h.definicion]));
        est.legajos = new Map(leg.map(l => [l.legajo, { horario: l.horario, unidad: l.unidad, habilitado: l.habilitado }]));
        est.feriados = new Set(fer.map(f => f.fecha));
        est.nombres = new Map(emp.map(e => [e.legajo, e.nombre]));
        est.vigencia = new Map();     // alta (última alta) y egreso de la pantalla Legajos: antes del alta o después del egreso no se espera que ficheé
        try { (await traerTodo(sb, 'rrhh_empleados', 'legajo,ultima_alta,alta_tango,fecha_egreso')).forEach(e => est.vigencia.set(e.legajo, { alta: e.ultima_alta || e.alta_tango || null, egreso: e.fecha_egreso || null })); } catch (e) { /* sin las columnas de altas (rrhh_10): no se usa */ }
        est.fichadas = fich; est.dias = new Map(dias.map(d => [d.legajo + '|' + d.fecha, d]));
        try { const m = await traerTodo(sb, 'rrhh_motivos', '*'); if (m.length) { est.motivos = m.sort((a, b) => a.nombre.localeCompare(b.nombre)); est.motivosDb = true; } } catch (e) { /* sin tabla: lista de arranque */ }
        est.novGuard = [];     // novedades cargadas en la app (sql/rrhh_07_novedades.sql): también justifican la ausencia; si la tabla todavía no existe, se sigue sin ellas
        try { est.novGuard = await traerTodo(sb, 'rrhh_novedades_carga', '*', q => q.gte('fecha', desde).lte('fecha', hasta)); } catch (e) { /* sin tabla de novedades */ }
        est.novImp = new Map();   // novedades que ya están en Delta (las del informe «Novedades registradas» importado): también justifican la ausencia, sin subir el archivo
        try { (await traerTodo(sb, 'rrhh_novedades', 'fecha,legajo,cod_novedad', q => q.gte('fecha', desde).lte('fecha', hasta))).forEach(n => { const k = n.legajo + '|' + n.fecha; if (!est.novImp.has(k)) est.novImp.set(k, []); est.novImp.get(k).push(String(n.cod_novedad || '').trim().toUpperCase()); }); } catch (e) { /* sin novedades importadas para el período */ }
        // Vacaciones: la novedad trae la fecha de inicio y la cantidad de DÍAS CORRIDOS (VACJOR 6 días desde el 13/10 = del 13 al 18). Se reparte en cada día del período,
        // aunque la novedad empiece antes (por eso se leen 60 días para atrás).
        est.vacExp = new Map();
        try {
          const sumar = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }, desde0 = sumar(desde, -60);
          const vac = (await traerTodo(sb, 'rrhh_novedades', 'fecha,legajo,cod_novedad,cantidad', q => q.gte('fecha', desde0).lte('fecha', hasta))).concat(
            await traerTodo(sb, 'rrhh_novedades_carga', 'fecha,legajo,codigo,cantidad', q => q.gte('fecha', desde0).lt('fecha', desde)).then(r => r.map(x => ({ ...x, cod_novedad: x.codigo })), () => []),
            est.novGuard.map(x => ({ fecha: x.fecha, legajo: x.legajo, cod_novedad: x.codigo, cantidad: x.cantidad })));
          for (const n of vac) { const cod = String(n.cod_novedad || '').trim().toUpperCase(); if (!/^VAC/.test(cod) || !(Number(n.cantidad) > 1)) continue;
            for (let i = 1; i < Math.min(Math.round(Number(n.cantidad)), 90); i++) { const k = n.legajo + '|' + sumar(n.fecha, i); if (!est.vacExp.has(k)) est.vacExp.set(k, []); est.vacExp.get(k).push(cod); } }
        } catch (e) { /* sin novedades importadas */ }
        // Vacaciones del plan anual (tramos del export de Tango): cada día del tramo figura de vacaciones aunque todavía no haya novedad ni pedido en la app.
        try {
          const sumarT = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
          (await traerTodo(sb, 'rrhh_vac_tango_tramos', 'legajo,desde,hasta', q => q.lte('desde', hasta).gte('hasta', desde))).forEach(t => {
            for (let f = t.desde < desde ? desde : t.desde; f <= t.hasta && f <= hasta; f = sumarT(f, 1)) { const k = t.legajo + '|' + f; if (!est.vacExp.has(k)) est.vacExp.set(k, []); est.vacExp.get(k).push('VACJOR'); } });
        } catch (e) { /* sin tramos del plan */ }
        est.vacPed = new Map();   // pedidos de vacaciones de la app (pedido, aprobado por el jefe o aprobado) sin novedad generada todavía: cada día del período se ve en naranja y justifica la ausencia
        try {
          const sumarP = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
          (await traerTodo(sb, 'rrhh_vac_pedidos', 'legajo,desde,hasta,estado,novedades_generadas_en', q => q.lte('desde', hasta).gte('hasta', desde))).filter(x => ['pedido', 'aprobado_jefe', 'aprobado'].includes(x.estado) && !x.novedades_generadas_en).forEach(x => {
            for (let f = x.desde; f <= x.hasta; f = sumarP(f, 1)) { const k = x.legajo + '|' + f; if (!est.vacPed.has(k)) est.vacPed.set(k, [x.estado === 'aprobado' ? 'VACAPR' : 'VACPED']); } });
        } catch (e) { /* sin tabla de pedidos */ }
        est.avisos = new Map();   // avisos de ausencia que cargan los operarios (pendiente = naranja, autorizada = azul); NO justifican: lo decide RRHH
        try {
          (await traerTodo(sb, 'rrhh_avisos_ausencia', 'legajo,fecha,estado', q => q.gte('fecha', desde).lte('fecha', hasta))).filter(x => x.estado === 'pendiente' || x.estado === 'autorizada').forEach(x => {
            const k = x.legajo + '|' + x.fecha; if (!est.avisos.has(k) || x.estado === 'pendiente') est.avisos.set(k, [x.estado === 'pendiente' ? 'AVISOP' : 'AVISOA']); });
        } catch (e) { /* sin tabla de avisos */ }
        est.novRrhh = [];   // novedades que RRHH ya tiene en Delta (importadas), con horas y origen: para la solapa «Contra RRHH»
        try { est.novRrhh = await traerTodo(sb, 'rrhh_novedades', 'fecha,legajo,cod_novedad,cantidad,origen', q => q.gte('fecha', desde).lte('fecha', hasta)); } catch (e) { /* sin novedades importadas */ }
        if (!est.perfiles.size) { try { const pf = await traerTodo(sb, 'perfiles', 'id,nombre,email'); est.perfiles = new Map(pf.map(x => [x.id, x.nombre || x.email || ''])); } catch (e) { /* sin acceso a perfiles: se muestra «RRHH» */ } }
      } catch (e) { $('fi-tabla').innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '. Si dice que una tabla no existe, falta correr <code>rrhh_06_fichadas.sql</code>.</div>'; return; }
      recalcular();
    }
    /** Novedades del archivo de Delta (si se subió) + las cargadas en la app para ese legajo y día. */
    function codigosDe(k) {
      const g = est.novGuard.filter(n => n.legajo + '|' + n.fecha === k).map(n => n.codigo), a = (est.just.get(k) || []).concat((est.novImp && est.novImp.get(k)) || [], (est.vacExp && est.vacExp.get(k)) || [], (est.vacPed && est.vacPed.get(k)) || [], (est.avisos && est.avisos.get(k)) || []);
      return g.length || a.length ? [...a, ...g] : undefined;
    }
    const codsDe = k => codigosDe(k) || [];
    /** ¿Es feriado para esa persona? (hay feriados que no rigen en todos los horarios: ver `noFeriados` en la definición del horario) */
    const esFer = (legajo, fecha) => { const cfg = est.legajos.get(legajo) || {}; return F.esFeriado(est.feriados, cfg.horario ? est.horarios.get(cfg.horario) : null, fecha); };
    function recalcular() {
      const [desde, hasta] = rango();
      const efectivas = est.fichadas.filter(f => !f.anulada);
      const legajos = new Map([...est.legajos].map(([k, v]) => [k, { ...v, ...(est.vigencia && est.vigencia.get(k) || {}) }]));
      for (const f of efectivas) if (!legajos.has(f.legajo)) legajos.set(f.legajo, { horario: null, unidad: 30, habilitado: true });   // con fichadas pero sin configurar: se ve como «sin horario»
      est.partes = F.armarPartes({ fichadas: efectivas, legajos, horarios: est.horarios, feriados: est.feriados, desde, hasta, ultimaFecha: est.fichadas.reduce((m, f) => (f.fecha > m ? f.fecha : m), '') }).map(p => {
        const rev = est.dias.get(p.legajo + '|' + p.fecha), codigos = codigosDe(p.legajo + '|' + p.fecha), c = F.clasificar(p, codigos, rev ? rev.resolucion : null);
        const revisado = !!(rev && rev.estado === 'revisado');
        const dia = est.fichadas.filter(f => f.legajo === p.legajo && f.fecha === p.fecha);
        let cambios = { modificado: false, lineas: [] }, antesHoras = [];
        if (dia.some(f => f.origen === 'manual' || f.anulada) || (rev && (rev.extra50_aprobada_min != null || rev.extra100_aprobada_min != null || rev.resolucion === 'justificada' || rev.resolucion === 'no_justificada'))) {
          const cfg = legajos.get(p.legajo) || {};
          const antes = F.calcularDia({ fecha: p.fecha, horas: dia.filter(f => f.origen === 'tango').map(f => f.hora), horario: cfg.horario ? est.horarios.get(cfg.horario) : null, unidad: cfg.unidad || 30, feriado: esFer(p.legajo, p.fecha) });
          antesHoras = antes.horas;
          cambios = F.describirCambios({ fichadasDia: dia, antes, ahora: p, aprobacion: rev, resolucion: rev, quien: uid => est.perfiles.get(uid) || 'RRHH', cuando });
        }
        return { ...p, cambios, antesHoras, persona: est.nombres.get(p.legajo) || '(sin padrón)', id: p.legajo + '|' + p.fecha, revisado, aprob50: rev ? rev.extra50_aprobada_min : null, aprob100: rev ? rev.extra100_aprobada_min : null,
          codigos: codigos || [], clase: c.clase, justificacion: c.justificacion, resolucion: rev ? rev.resolucion || null : null,
          estadoTxt: revisado ? ESTADO.revisado : (rev && (rev.resolucion === 'justificada' || rev.resolucion === 'no_justificada') && c.clase === 'ok') ? ESTADO.resuelta : ESTADO[c.clase] };
      });
      est.resumen = F.resumenPersonas(est.partes, { extrasAltasMin: est.limExtras * 60 }).map(r => ({ ...r, persona: est.nombres.get(r.legajo) || '(sin padrón)' }));
      pintar();
    }
    const pendientes = () => est.partes.filter(p => !p.revisado && p.clase !== 'ok');
    const OTRAS = ['ausente', 'fichada_unica', 'mas_de_dos', 'sin_horario', 'dia_sin_horario', 'salida_temprana', 'tarde'];
    const soloFeriado = () => pendientes().filter(p => p.marcas.includes('revisar_feriado') && !p.marcas.some(m => OTRAS.includes(m)));

    /* ---------------- vistas ---------------- */
    function filas() {
      const f = est.filtro;
      return est.partes.filter(p => f === 'todos' || (f === 'decision' ? !p.revisado && p.clase !== 'ok' : f === 'revisar' ? !p.revisado && p.clase === 'revisar' : f === 'extra' ? !p.revisado && p.clase === 'extra' : p.revisado));
    }
    function pintarTabs() {
      const fer = soloFeriado();
      $('fi-tabs').innerHTML = [['partes', 'Partes por día'], ['extras', 'Aprobar extras'], ['anomalias', 'Resolver anomalías'], ['calendario', 'Calendario'], ['contra', 'Contra RRHH'], ['resumen', 'Resumen del período']].map(([k, t]) => '<button type="button" class="btn' + (est.vista === k ? '' : ' sec') + '" data-v="' + k + '">' + t + '</button>').join('')
        + '<span class="sp"></span>' + (est.vista === 'resumen' ? '<label style="flex-direction:row;align-items:center;gap:6px">Extras llamativas desde (h) <input type="number" min="0" step="1" id="fi-lim" value="' + est.limExtras + '" style="width:70px"></label>' : '')
        + (puedeEditar && fer.length ? '<button type="button" class="btn sec" id="fi-bulk-fer" title="Los marca como vistos; no aprueba horas">Marcar como revisados los feriados trabajados (' + fer.length + ' días)</button>' : '');
      $('fi-lbl-filtro').style.display = est.vista === 'partes' ? '' : 'none';
    }
    function pintar() {
      const t = est.partes, rev = t.filter(p => p.revisado), pen = pendientes();
      $('fi-resumen').innerHTML = '<div class="est ' + (pen.length ? 'av' : 'ok') + '" style="margin-bottom:10px">' + t.length + ' partes · <b>' + t.filter(p => !p.revisado && p.clase === 'ok').length + '</b> sin novedades (no hace falta mirarlos) · <b>'
        + pen.filter(p => p.clase === 'revisar').length + '</b> por revisar · <b>' + pen.filter(p => p.clase === 'extra').length + '</b> con extras por aprobar · <b>' + rev.length + '</b> ya revisados · novedades de Delta del período: <b>' + [...est.novImp.values()].reduce((n, l) => n + l.length, 0) + '</b>' + (est.novImp.size ? '' : ' (no hay importadas: si hubo licencias o enfermedades, importá las novedades en «Importar de Tango» para que justifiquen las ausencias)') + '</div>';
      pintarTabs();
      est.abierto && est.vista === 'resumen' ? (est.abierto = null, $('fi-panel').innerHTML = '') : 0;
      $('fi-extrabar').style.display = est.vista === 'extras' ? '' : 'none'; $('fi-anobar').style.display = est.vista === 'anomalias' ? '' : 'none';
      est.vista === 'partes' ? pintarPartes() : est.vista === 'extras' ? pintarExtras() : est.vista === 'anomalias' ? pintarAnomalias() : est.vista === 'calendario' ? pintarCalendario() : est.vista === 'contra' ? pintarContra() : pintarResumen();
      if (est.abierto && est.vista !== 'resumen') abrir(est.abierto);
    }
    /* ---------------- contra lo que declara RRHH ---------------- */
    const CO = root.RRHHControlFichadas;
    /** Conciliación: una diferencia que se da por revisada («RRHH decidió y está bien»). Se guarda en la nota del día: «Conciliado con RRHH [tipos]: detalle». No cambia el parte ni lo que se paga. */
    const CONC = /^Conciliado con RRHH \[([a-z_,]*)\]/;
    const tiposConciliados = id => { const d = est.dias.get(id), m = d && d.nota ? CONC.exec(d.nota) : null; return m ? m[1].split(',').filter(Boolean) : []; };
    /** La nota del día: «Conciliado con RRHH [tipos]: tipo(detalle); tipo(detalle) ¦ nota original». Se separa para poder deshacer un tipo sin perder el resto. */
    function leerNota(nota) {
      if (!nota || !CONC.test(nota)) return { tipos: [], dets: {}, resto: nota || '' };
      const [head, ...r] = nota.split(' ¦ '), dets = {}, cuerpo = head.replace(CONC, '').replace(/^: ?/, '');
      for (const seg of cuerpo.split('; ')) { const m = /^([a-z_]+)\((.*)\)$/.exec(seg); if (m) dets[m[1]] = m[2]; }
      return { tipos: CONC.exec(nota)[1].split(',').filter(Boolean), dets, resto: r.join(' ¦ ') };
    }
    async function guardarConciliacion(f, aceptar) {
      const id = f.id, d = est.dias.get(id) || {}, [legajo, fecha] = id.split('|'), n = leerNota(d.nota);
      const tipos = aceptar ? [...new Set([...n.tipos, f.tipo])] : n.tipos.filter(t => t !== f.tipo);
      if (aceptar) n.dets[f.tipo] = 'app ' + hsTxt(f.app) + ' h, RRHH ' + hsTxt(f.rrhh) + ' h' + (f.origen ? ', ' + f.origen : '');
      const nota = tipos.length ? 'Conciliado con RRHH [' + tipos.join(',') + ']: ' + tipos.map(t => t + '(' + (n.dets[t] || '') + ')').join('; ') + (n.resto ? ' ¦ ' + n.resto : '') : (n.resto || null);
      const { data, error } = await sb.from('rrhh_partes_dia').upsert([{ legajo: Number(legajo), fecha, nota }], { onConflict: 'legajo,fecha' }).select();
      if (error) { alert('No se pudo guardar: ' + error.message); return; }
      (data || []).forEach(x => est.dias.set(x.legajo + '|' + x.fecha, x)); pintarContra();
    }
    const hsTxt = m => (m ? (m / 60).toFixed(2).replace('.', ',') : '0');
    async function comoRrhh(p, minutos) {   // aprueba, para ese día, las extras de lunes a viernes que RRHH ya declaró (queda como «revisado»)
      const nota0 = (est.dias.get(p.id) || {}).nota || null, fila = { legajo: p.legajo, fecha: p.fecha, estado: 'revisado', extra50_aprobada_min: minutos, extra100_aprobada_min: 0, nota: nota0 || 'Extras como las declaró RRHH', revisado_por: est.uid, revisado_en: new Date().toISOString() };
      const { data, error } = await sb.from('rrhh_partes_dia').upsert([fila], { onConflict: 'legajo,fecha' }).select();
      if (error) { alert('No se pudo guardar: ' + error.message); return; }
      (data || []).forEach(d => est.dias.set(d.legajo + '|' + d.fecha, d)); recalcular();
    }
    function pintarContra() {
      if (!CO) { $('fi-tabla').innerHTML = '<div class="empty">Falta cargar <code>js/rrhh-control-fichadas.js</code>.</div>'; return; }
      if (!est.novRrhh || !est.novRrhh.length) { est.gridCo = null; $('fi-tabla').innerHTML = '<div class="empty">No hay novedades de RRHH importadas para este período. Subilas en «Importar de Tango» (informe «Novedades registradas») y volvé.</div>'; $('fi-nota').textContent = ''; return; }
      // Personas que no fichan (sin fila de fichadas o no habilitadas, y sin fichadas en el período): sus extras las informa el supervisor y llegan como novedades.
      const conFich = new Set(est.fichadas.filter(f => !f.anulada).map(f => f.legajo));
      const noFichan = new Set(est.novRrhh.map(n => n.legajo).filter(l => (!est.legajos.has(l) || est.legajos.get(l).habilitado === false) && !conFich.has(l)));
      const r0 = CO.comparar(est.partes, est.novRrhh, { noFichan, verNoFichan: MEM.verNoFichan }), conc = r0.filas.filter(f => tiposConciliados(f.id).includes(f.tipo)).length;
      const r = MEM.verConciliadas ? r0 : { ...r0, filas: r0.filas.filter(f => !tiposConciliados(f.id).includes(f.tipo)) }, fd = iso => iso ? iso.split('-').reverse().slice(0, 2).join('/') : '—';
      const filas = r.filas.map(f => { const p = est.partes.find(x => x.id === f.id), persona = est.nombres.get(f.legajo) || '(sin padrón)', d = new Date(f.fecha + 'T12:00:00'); return { ...f, persona, parte: p || null, diaTxt: DIAS3[d.getDay()] + ' ' + fd(f.fecha), tipoTxt: CO.TIPOS[f.tipo] }; });
      est.contraFilas = filas;
      const hs = m => (m ? (m / 60).toFixed(2).replace('.', ',') : '0'), hm = m => Math.floor(Math.abs(m) / 60) + ' h ' + String(Math.round(Math.abs(m) % 60)).padStart(2, '0') + ' min';
      const CORTO = { normal: 'Horas normales', extra: 'Extras 50 %', ausencia: 'Ausencia en RRHH', sin_parte: 'Sin parte en la app' };
      const cols = [
        { k: 'acc', titulo: 'Acción', cls: 'izq', min: 118, fijo: true, sticky: true, texto: () => '', html: f => (puedeEditar && f.tipo === 'extra' && f.parte && !f.fin && !((f.parte.pagado || {})['EXTRA 100%'] > 0) ? '<button type="button" class="btn-mini" style="padding:3px 7px;font-size:11.5px" data-co="' + esc(f.id) + '" data-min="' + f.rrhh + '" title="Aprueba para ese día las extras tal como las declaró RRHH">Extras como RRHH</button>' : (puedeEditar ? (tiposConciliados(f.id).includes(f.tipo) ? '<button type="button" class="btn-mini" style="padding:3px 7px;font-size:11.5px" data-cdes="' + esc(f.id) + '|' + f.tipo + '" title="Vuelve a mostrar esta diferencia como pendiente">Deshacer</button>' : '<button type="button" class="btn-mini" style="padding:3px 7px;font-size:11.5px" data-cok="' + esc(f.id) + '|' + f.tipo + '" title="Da por buena la decisión de RRHH: la diferencia deja de mostrarse. No cambia el parte ni lo que se paga.">Aceptar lo de RRHH</button>') : (f.parte ? '<span class="nota" style="font-size:11px">tocá la fila</span>' : ''))) },
        { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', min: 68, fijo: true, sticky: true, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 112, fijo: true, sticky: true, texto: f => nombreCorto(f.persona), valor: f => f.persona, html: f => '<span title="' + attr(f.legajo + ' · ' + f.persona) + '">' + esc(nombreCorto(f.persona)) + '</span>' },
        { k: 'diaTxt', titulo: 'Día', cls: 'izq', min: 78, fijo: true, texto: f => f.diaTxt, valor: f => f.fecha },
        { k: 'tipoTxt', titulo: 'Qué difiere', cls: 'izq', min: 130, fijo: true, texto: f => CORTO[f.tipo], valor: f => CORTO[f.tipo], html: f => '<span title="' + attr([f.tipoTxt, f.marcas ? 'Marcas del parte: ' + f.marcas : '', f.codigos ? 'Códigos de RRHH ese día: ' + f.codigos : '', f.fin ? 'Sábado, domingo o feriado: la app lo paga en efectivo' : ''].filter(Boolean).join('\n')) + '">' + esc(CORTO[f.tipo]) + '</span>' },
        { k: 'app', titulo: 'App\n(h)', tipo: 'n', min: 60, fijo: true, texto: f => hs(f.app), valor: f => f.app, html: f => '<span title="' + hm(f.app) + '">' + hs(f.app) + '</span>' },
        { k: 'rrhh', titulo: 'RRHH\n(h)', tipo: 'n', min: 62, fijo: true, texto: f => hs(f.rrhh), valor: f => f.rrhh, html: f => '<span title="' + hm(f.rrhh) + '">' + hs(f.rrhh) + '</span>' },
        { k: 'dif', titulo: 'Dif.\n(h)', tipo: 'n', min: 60, fijo: true, texto: f => (f.dif > 0 ? '+' : '') + hs(f.dif), valor: f => f.dif },
        { k: 'origen', titulo: 'Origen\nRRHH', cls: 'izq', min: 76, fijo: true, texto: f => f.origen || '—' }];
      est.columnas = cols.filter(c => c.titulo);
      est.gridCo = Tabla.crear({ el: $('fi-tabla'), id: 'fichadas-contra-rrhh-v1', compacta: true, columnas: cols, esc, filaAttrs: f => (f.parte ? 'data-pk="' + esc(f.id) + '" style="cursor:pointer"' : ''),
        pie: rows => ['', '', 'TOTAL · ' + rows.length + ' diferencias', '', '', '', '', '', ''] });
      est.gridCo.render(filas);
      const sm = r.resumen;
      $('fi-nota').innerHTML = '<b>' + sm.dias + '</b> días comparados · <b>' + sm.coinciden + '</b> coinciden · diferencias: ' + sm.normal + ' en horas normales, ' + sm.extra + ' en extras, ' + sm.ausencia + ' ausencias de RRHH con horas en la app, ' + sm.sin_parte + ' días con horas de RRHH y sin parte en la app. '
        + 'RRHH tiene horas trabajadas hasta el <b>' + fd(r.hasta.rrhh) + '</b>; la app, hasta el <b>' + fd(r.hasta.app) + '</b>. '
        + '<b>Origen:</b> «Parte» = Delta lo calculó con las fichadas; «Manual» o «Excel» = alguien de RRHH lo cargó o lo cambió. <b>Nada se corrige solo:</b> tocá la fila para abrir el parte y decidir ahí (completar fichada, justificar, aprobar extras); «Extras como RRHH» aprueba ese día las extras como las declaró RRHH. '
        + 'Sábado, domingo y feriado la app paga las extras en efectivo, por eso se comparan contra cero.'
        + (conc ? ' <b>' + conc + ' diferencias conciliadas</b> (aceptadas como están) ' + (MEM.verConciliadas ? 'se muestran' : 'no se listan') + ' acá. <button type="button" class="btn-mini" data-nc="1">' + (MEM.verConciliadas ? 'Ocultarlas' : 'Mostrarlas') + '</button>' : '')
        + (sm.sinParteNoFichan ? ' <b>' + sm.sinParteNoFichan + ' días de ' + sm.personasNoFichan + ' personas que no fichan</b> (sus extras las informa el supervisor y llegan como novedades) ' + (MEM.verNoFichan ? 'se muestran' : 'no se listan') + ' acá. <button type="button" class="btn-mini" data-nf="1">' + (MEM.verNoFichan ? 'Ocultarlas' : 'Mostrarlas') + '</button>' : '');
    }
    function pintarPartes() {
      const num = k => ({ k, tipo: 'n', texto: f => horasTxt((f.pagado || {})[k]), valor: f => (f.pagado || {})[k] || 0 });
      const cols = [
        { k: 'fecha', titulo: 'Fecha', cls: 'izq', sticky: true, min: 90, texto: f => f.dia + ' ' + f.fecha.split('-').reverse().join('/'), valor: f => f.fecha },
        { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', min: 60, texto: f => String(f.legajo) }, { k: 'persona', titulo: 'Persona', cls: 'izq', min: 190 },
        { k: 'horario', titulo: 'Horario', cls: 'izq', texto: f => f.horario || '— sin horario —' },
        { k: 'horas', titulo: 'Fichadas', cls: 'izq', min: 140, texto: f => (f.horas || []).join(' · '), valor: f => (f.horas || []).join(' ') },
        Object.assign(num('NORMAL 1'), { titulo: 'Normal\n(h)' }), Object.assign(num('EXTRA 50%'), { titulo: 'Extra\n50 % (h)' }), Object.assign(num('EXTRA 100%'), { titulo: 'Extra\n100 % (h)' }),
        { k: 'sinHoraMin', titulo: 'Fuera de\nhorario', tipo: 'n', texto: f => (f.sinHoraMin ? f.sinHoraMin + ' min' : ''), valor: f => f.sinHoraMin || 0 },
        { k: 'aprob', titulo: 'Extra\naprobada', cls: 'izq', texto: f => (f.aprob50 == null && f.aprob100 == null ? '' : [f.aprob50 ? horasTxt(f.aprob50) + ' al 50 %' : '', f.aprob100 ? horasTxt(f.aprob100) + ' al 100 %' : ''].filter(Boolean).join(' + ') || '0') },
        { k: 'anorm', titulo: 'Anormalidades', cls: 'izq', min: 230, texto: f => f.marcas.map(m => (m === 'ausente' && f.justificacion ? 'Ausente — ' + f.justificacion : MARCAS[m] || m)).join(' · '), valor: f => f.marcas.join(' ') },
        { k: 'cambios', titulo: 'Cambios', cls: 'izq', min: 100, texto: f => (f.cambios.modificado ? 'Modificado' : ''), valor: f => (f.cambios.modificado ? 1 : 0),
          html: f => (f.cambios.modificado ? '<span class="mod" data-tip="' + attr(f.cambios.lineas.join('\n')) + '">Modificado</span>' : '') },
        { k: 'estadoTxt', titulo: 'Estado', cls: 'izq', min: 120 }];
      est.columnas = cols;
      est.grid = Tabla.crear({ el: $('fi-tabla'), id: 'fichadas-partes-v3', columnas: cols, esc, filaAttrs: f => 'data-pk="' + esc(f.id) + '" style="cursor:pointer' + (f.revisado || f.clase === 'ok' ? '' : f.clase === 'revisar' ? ';background:#fbf6e6' : ';background:#eef3f7') + '"',
        pie: rows => ['', '', 'TOTAL · ' + rows.length + ' partes', '', '', horasTxt(rows.reduce((s, f) => s + (f.pagado['NORMAL 1'] || 0), 0)), horasTxt(rows.reduce((s, f) => s + (f.pagado['EXTRA 50%'] || 0), 0)), horasTxt(rows.reduce((s, f) => s + (f.pagado['EXTRA 100%'] || 0), 0)), '', '', '', '', ''] });
      est.grid.render(filas());
      $('fi-nota').innerHTML = '<b>Cómo leerlo:</b> «Sin novedades» = día normal, no hace falta mirarlo. «Por revisar» (amarillo) = falta algo o es llamativo (fichada única, llegó tarde, ausente sin aviso, feriado…). «Extra por aprobar» (celeste) = solo tiene horas extra para aprobar o no. «Revisado» = RRHH ya lo vio. '
        + 'Tocá una fila para corregir ese día. Las horas son las que calcula la app con el horario de cada legajo; las extras no valen hasta que RRHH las aprueba.';
    }
    const DIAS3 = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    function fechasDelPeriodo() { const [d, h] = rango(), out = []; for (let x = new Date(d + 'T12:00:00'); x <= new Date(h + 'T12:00:00'); x.setDate(x.getDate() + 1)) out.push(fechaIso(x)); return out; }
    function matrizCalendario() {
      const fechas = fechasDelPeriodo(), porId = new Map(est.partes.map(p => [p.id, p])), legajos = [...new Set(est.partes.map(p => p.legajo))].sort((a, b) => a - b);
      const res = new Map(est.resumen.map(r => [r.legajo, r]));
      // Horas de feriado por recibo: el feriado que rige para esa persona, salvo el día que está de licencia o vacaciones y los feriados anteriores al alta o posteriores al egreso.
      // (Con ART no descuento nada: en octubre el recibo pagó la licencia por ART y el feriado aparte; en noviembre no. Con los datos que tengo no hay una regla única.)
      const feriadoDe = l => { const cfg = est.legajos.get(l) || {}, h = cfg.horario ? est.horarios.get(cfg.horario) : null, v = (est.vigencia && est.vigencia.get(l)) || {};
        return fechas.filter(f => F.esFeriado(est.feriados, h, f) && !(v.alta && f < v.alta) && !(v.egreso && f > v.egreso) && !codsDe(l + '|' + f).some(c => F.JUSTIFICACION[c]))
          .reduce((n, f) => n + F.horasFeriadoMin({ fecha: f, horario: h }), 0); };
      return { fechas, filas: legajos.map(l => ({ legajo: l, persona: est.nombres.get(l) || '(sin padrón)', resumen: res.get(l), celdas: fechas.map(f => { const p = porId.get(l + '|' + f); return p ? { p, c: F.celdaCalendario(p) } : null; }),
        ...est.partes.filter(p => p.legajo === l).reduce((a, p) => { const x = F.extrasDia(p), z = F.ausentismoDia(p); a.sem50 += x.sem50; a.sem100 += x.sem100; a.efectivo += x.efectivo; a.ausInj += z.inj; a.ausJust += z.just; return a; }, { sem50: 0, sem100: 0, efectivo: 0, ausInj: 0, ausJust: 0, fer: feriadoDe(l) }) })) };
    }
    /** Texto de cada persona en el filtro y en el calendario: «legajo · apellido y nombre». */
    const personaCal = r => r.legajo + ' · ' + r.persona;
    /** El calendario con el filtro de personas (estilo Excel) y el orden elegidos. */
    function calendarioFiltrado() {
      const todo = matrizCalendario();
      let filas = MEM.calSel ? todo.filas.filter(r => MEM.calSel.has(personaCal(r))) : todo.filas.slice();
      if (MEM.calOrden) filas.sort((a, b) => (MEM.calOrden === 'asc' ? 1 : -1) * String(a.persona).localeCompare(String(b.persona), 'es', { sensitivity: 'base' }));
      return { fechas: todo.fechas, todo, filas };
    }
    function pintarCalendario() {
      const { fechas, filas, todo } = calendarioFiltrado();
      const cab = fechas.map(f => { const d = new Date(f + 'T12:00:00'), g = d.getDay(); return '<th class="' + (g === 0 || g === 6 ? 'fin ' : '') + (est.feriados.has(f) ? 'fer' : '') + '"' + (est.feriados.has(f) ? ' title="Feriado"' : '') + '>' + DIAS3[g] + '<br><span style="font-weight:400">' + d.getDate() + '</span></th>'; }).join('');
      const cuerpo = filas.map(r => '<tr><td class="nom" title="' + attr(r.legajo + ' - ' + r.persona) + '"><b class="leg">' + r.legajo + '</b> <span class="n-l">' + esc(r.persona) + '</span><span class="n-c">' + esc(nombreCorto(r.persona)) + '</span></td>' + r.celdas.map((x, i) => {
        const g = new Date(fechas[i] + 'T12:00:00').getDay(), fin = g === 0 || g === 6 ? ' fin' : '';
        if (!x) { const key = r.legajo + '|' + fechas[i], cs = (est.vacPed && est.vacPed.get(key)) || (est.avisos && est.avisos.get(key)), c0 = cs && cs[0]; if (!c0) return '<td class="c-vacio' + fin + '"></td>';
          const m = { VACPED: ['vacped', 'Vac.', 'Pedido de vacaciones sin autorizar'], VACAPR: ['vac', 'Vac.', 'Vacaciones autorizadas (todavía sin novedad)'], AVISOP: ['avisop', 'Aviso', 'Ausencia avisada, pendiente de autorización'], AVISOA: ['avisoa', 'Aviso', 'Ausencia avisada y autorizada (no la justifica)'] }[c0];
          return '<td class="tipc c-' + m[0] + fin + '" data-tip="' + attr(r.persona + ' · ' + fechas[i].split('-').reverse().join('/') + '\n' + m[2]) + '"><b>' + m[1] + '</b></td>'; }
        const p = x.p, c = x.c, tip = [r.persona + ' · ' + p.fecha.split('-').reverse().join('/') + ' (' + p.dia + ')', 'Fichadas: ' + (p.horas.length ? p.horas.join(' · ') : 'ninguna'),
          p.marcas.length ? p.marcas.map(m => (m === 'ausente' && p.justificacion ? 'Ausente — ' + p.justificacion : MARCAS[m] || m)).join(' · ') : '', 'Estado: ' + p.estadoTxt].concat(c.detalle || []).filter(Boolean).concat(p.cambios.modificado ? ['', 'MODIFICADO:'].concat(p.cambios.lineas) : []);
        return '<td class="tipc c-' + c.clase + fin + (!p.revisado && p.clase !== 'ok' ? ' pen' : '') + (p.cambios.modificado ? ' mod2' : '') + '" data-pk="' + esc(p.id) + '" data-tip="' + attr(tip.join('\n')) + '"><b>' + esc(c.texto) + '</b>'
          + (c.marcas && c.marcas.length ? '<span class="dots">' + c.marcas.map(m => '<span class="' + (m === '50' ? 'd50' : m === '100' ? 'd100' : 'def') + '">●</span>').join('') + '</span>' : '') + (c.menos ? '<span class="me">' + esc(c.menos) + '</span>' : '') + '</td>';
      }).join('') + '<td class="tot">' + (r.resumen ? horasTxt(r.resumen.normalMin) : '') + '</td><td class="tot" title="Horas de feriado de lunes a viernes que se liquidan en el recibo (las del horario de ese día)">' + horasTxt(r.fer) + '</td><td class="tot d50">' + horasTxt(r.sem50) + '</td>'
        + '<td class="tot" title="Ausencias justificadas (enfermedad, ART, HSJUS…). Las vacaciones no cuentan">' + horasTxt(r.ausJust) + '</td><td class="tot aus" title="Sin aviso o injustificado. Las vacaciones no cuentan">' + horasTxt(r.ausInj) + '</td>'
        + '<td class="tot d100">' + horasTxt(r.sem100) + '</td><td class="tot def">' + horasTxt(r.efectivo) + '</td></tr>').join('');
      const sumaC = k => horasTxt(filas.reduce((n, r) => n + r[k], 0)), sumaN = horasTxt(filas.reduce((n, r) => n + (r.resumen ? r.resumen.normalMin : 0), 0));
      const pieC = '<tr class="total"><td class="nom">TOTAL</td>' + fechas.map(() => '<td></td>').join('') + '<td class="tot">' + sumaN + '</td><td class="tot">' + sumaC('fer') + '</td><td class="tot d50">' + sumaC('sem50') + '</td><td class="tot">' + sumaC('ausJust') + '</td><td class="tot aus">' + sumaC('ausInj') + '</td><td class="tot d100">' + sumaC('sem100') + '</td><td class="tot def">' + sumaC('efectivo') + '</td></tr>';
      $('fi-tabla').innerHTML = (MEM.calSel || MEM.calOrden ? '<div class="tbl-barra" style="margin-bottom:6px"><span>' + filas.length + ' de ' + todo.filas.length + ' personas</span> <button type="button" class="btn" data-calquitar="1">Limpiar filtros</button></div>' : '') + (filas.length ? '<div style="overflow:auto;max-width:100%;max-height:calc(100vh - 240px)"><table class="cal"><thead><tr><th class="ccorner"><span data-calord="1" style="cursor:pointer" title="Ordenar por nombre">Legajo · Persona <span class="th-ord">' + (MEM.calOrden === 'asc' ? '▲' : MEM.calOrden === 'desc' ? '▼' : '') + '</span></span> <button type="button" class="th-fil' + (MEM.calSel ? ' on' : '') + '" data-calfil="1" aria-label="Filtrar personas" style="border:0;background:' + (MEM.calSel ? '#5f7a4e' : 'transparent') + ';color:' + (MEM.calSel ? '#fff' : '#94917f') + ';cursor:pointer;font-size:11px;padding:2px 4px;border-radius:5px;line-height:1">▾</button></th>' + cab + '<th>Normal<br>(h)</th><th title="Horas de feriado de lunes a viernes que se liquidan en el recibo («Horas feriado»): las del horario de ese día">Feriado<br>(h)</th><th class="d50" title="Extras al 50 % de lunes a viernes: se liquidan por recibo de sueldo">Extra<br>50 %</th><th title="Ausencias justificadas (enfermedad, ART, HSJUS…): van por recibo. No cuenta vacaciones">Licen-<br>cias</th><th class="aus" title="Ausencias sin aviso o injustificadas, en horas. No cuenta vacaciones ni feriados. Pasá el cursor por la cifra para el detalle">Ausen-<br>tismo</th><th class="d100" title="Extras al 100 % de lunes a viernes: se liquidan por recibo de sueldo">Extra<br>100 %</th><th class="def" title="Horas trabajadas en sábado, domingo o feriado: se pagan en efectivo, no pasan por el recibo">Sáb/Dom<br>Fer.</th></tr></thead><tbody>' + cuerpo + pieC + '</tbody></table></div>' : '<div class="empty">No hay partes en este período.</div>');
      $('fi-nota').innerHTML = '<b>Calendario:</b> una fila por persona y una columna por día. <span style="background:#e1f0d9;padding:0 6px;border-radius:4px">verde</span> horas trabajadas · <span class="d50" style="font-weight:700">●</span> extra al 50 % y <span class="d100" style="font-weight:700">●</span> extra al 100 % (lunes a viernes: van por recibo) · <span class="def" style="font-weight:700">●</span> extra de sábado, domingo o feriado (efectivo, no va por recibo): pasá el cursor para ver cuántas horas. Al final, una columna por cada tipo · <span style="color:#c0392b;font-weight:600">−1 h</span> horas de menos · '
        + '<span style="background:#d6e9f8;padding:0 6px;border-radius:4px">Vac.</span> vacaciones · <span style="background:#ffe0b3;padding:0 6px;border-radius:4px">Vac.</span> naranja: pedido de vacaciones sin autorizar · <span style="background:#fff1d9;padding:0 6px;border-radius:4px;outline:1px dashed #e0a030">Aviso</span> ausencia avisada (naranja: pendiente · azul: autorizada; no la justifica) · <span style="background:#e4e0f2;padding:0 6px;border-radius:4px">Desc.</span> descanso compensatorio (no es ausencia) · <span style="background:#fde9c8;padding:0 6px;border-radius:4px">Aus J.</span> ausencia justificada (Enf., ART…) · <span style="background:#f7d3cd;padding:0 6px;border-radius:4px">Aus. Inj.</span> ausencia injustificada o sin aviso (para justificarla, tocá el día y cargá una novedad) · '
        + '<b>?</b> una sola fichada · <b>Fer.</b> feriado · contorno amarillo = falta decidir · esquina amarilla = modificado. Pasá el cursor por un día para ver el detalle y tocá para corregirlo.';
    }
    function pintarResumen() {
      const hx = k => ({ k, tipo: 'n', texto: f => horasTxt(f[k]), valor: f => f[k] || 0 }), cnt = k => ({ k, tipo: 'n', texto: f => (f[k] ? String(f[k]) : ''), valor: f => f[k] || 0 });
      const cols = [{ k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', sticky: true, min: 60, texto: f => String(f.legajo) }, { k: 'persona', titulo: 'Persona', cls: 'izq', min: 190 }, { k: 'horario', titulo: 'Horario', cls: 'izq', texto: f => f.horario || '— sin horario —' },
        cnt('dias'), Object.assign(hx('normalMin'), { titulo: 'Normal\n(h)' }), Object.assign(hx('sem50Min'), { titulo: 'Extra 50 %\nlun-vie (h)' }), Object.assign(hx('sem100Min'), { titulo: 'Extra 100 %\nlun-vie (h)' }), Object.assign(hx('efectivoMin'), { titulo: 'Sáb/Dom/Fer\n(h, efectivo)' }),
        { k: 'aprob', titulo: 'Extra lun-vie\naprobada (h)', tipo: 'n', texto: f => horasTxt(f.aprob50Min + f.aprob100Min), valor: f => f.aprob50Min + f.aprob100Min },
        Object.assign(hx('extraAutorizarMin'), { titulo: 'Extra lun-vie a\nautorizar (h)' }),
        Object.assign(cnt('extraPorAprobar'), { titulo: 'Días extra\npor aprobar' }), Object.assign(cnt('porRevisar'), { titulo: 'Días por\nrevisar' }), Object.assign(cnt('ausentesSinAviso'), { titulo: 'Ausentes\nsin aviso' }),
        Object.assign(cnt('justificados'), { titulo: 'Ausentes\njustificados' }), Object.assign(cnt('tardes'), { titulo: 'Llegadas\ntarde' }), Object.assign(cnt('fichadasUnicas'), { titulo: 'Fichadas\núnicas' }),
        { k: 'llamativo', titulo: 'Llamativo', cls: 'izq', min: 220, texto: f => f.llamativo.join(' · '), valor: f => f.llamativo.join(' ') }];
      cols[3].titulo = 'Días con\nfichadas';
      est.columnas = cols;
      est.gridRes = Tabla.crear({ el: $('fi-tabla'), id: 'fichadas-resumen-v4', columnas: cols, esc, filaAttrs: f => (f.llamativo.length ? 'style="background:#fbf6e6"' : ''),
        pie: rows => ['', 'TOTAL · ' + rows.length + ' personas', '', String(rows.reduce((s, f) => s + f.dias, 0)), horasTxt(rows.reduce((s, f) => s + f.normalMin, 0)), horasTxt(rows.reduce((s, f) => s + f.extra50Min, 0)), horasTxt(rows.reduce((s, f) => s + f.extra100Min, 0)),
          horasTxt(rows.reduce((s, f) => s + f.aprob50Min + f.aprob100Min, 0)), String(rows.reduce((s, f) => s + f.extraPorAprobar, 0)), String(rows.reduce((s, f) => s + f.porRevisar, 0)), String(rows.reduce((s, f) => s + f.ausentesSinAviso, 0)), String(rows.reduce((s, f) => s + f.justificados, 0)), String(rows.reduce((s, f) => s + f.tardes, 0)), String(rows.reduce((s, f) => s + f.fichadasUnicas, 0)), ''] });
      est.gridRes.render(est.resumen);
      $('fi-nota').innerHTML = '<b>Resumen del período por persona.</b> Las filas amarillas tienen algo llamativo: más de ' + est.limExtras + ' h de extras (se cambia arriba), ausencias sin aviso, 3 o más llegadas tarde o fichadas por completar. Para aprobar horas extra día por día o semana por semana, usá la solapa «Aprobar extras».';
    }

    /* ---------------- aprobar en bloque ---------------- */
    /* ---------------- aprobar extras: día por día o semana por semana, persona por persona ---------------- */
    const lunesDe = iso => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
    const semanaTxt = iso => { const l = lunesDe(iso), d = new Date(l + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 6); const f = x => x.split('-').reverse().slice(0, 2).join('/'); return f(l) + ' al ' + f(d.toISOString().slice(0, 10)); };
    const calcMin = p => (p.pagado['EXTRA 50%'] || 0) + (p.pagado['EXTRA 100%'] || 0);
    const apMin = p => (p.aprob50 || 0) + (p.aprob100 || 0);
    const tieneExtras = p => calcMin(p) > 0 || apMin(p) > 0;
    const estadoExtra = p => (!p.revisado ? 'Pendiente' : apMin(p) === 0 ? 'No aprobada' : apMin(p) < calcMin(p) ? 'Aprobada parcial' : 'Aprobada');
    const ALERTAS = OTRAS.concat('revisar_feriado');
    const alertaTxt = p => p.marcas.filter(m => ALERTAS.includes(m)).map(m => (m === 'ausente' && p.justificacion ? 'Ausente — ' + p.justificacion : MARCAS[m] || m)).join(' · ');
    const esFin = p => [0, 6].includes(new Date(p.fecha + 'T12:00:00').getDay()) || p.marcas.includes('feriado');
    const filasExtras = () => est.partes.filter(tieneExtras).filter(p => MEM.extDias === 'todos' || (MEM.extDias === 'fin' ? esFin(p) : !esFin(p))).filter(p => est.extFiltro === 'todas' || (est.extFiltro === 'pend' ? !p.revisado : p.revisado)).filter(p => est.extSemana === 'todas' || lunesDe(p.fecha) === est.extSemana)
      .map(p => ({ ...p, semana: semanaTxt(p.fecha), semanaK: lunesDe(p.fecha), estadoExtra: estadoExtra(p), alerta: alertaTxt(p) }));
    async function decidirExtras(dias, modo) {
      if (!dias.length) return;
      const ahora = new Date().toISOString();
      const filasDb = dias.map(p => {
        const nota0 = (est.dias.get(p.id) || {}).nota || null, base = { legajo: p.legajo, fecha: p.fecha, revisado_por: est.uid, revisado_en: ahora };
        if (modo === 'des') return { ...base, estado: 'pendiente', extra50_aprobada_min: null, extra100_aprobada_min: null, nota: nota0 };
        const ok = modo === 'ap';
        return { ...base, estado: 'revisado', extra50_aprobada_min: ok ? p.pagado['EXTRA 50%'] || 0 : 0, extra100_aprobada_min: ok ? p.pagado['EXTRA 100%'] || 0 : 0, nota: nota0 || (ok ? 'Extras aprobadas' : 'Extras no aprobadas') };
      });
      try {
        for (let i = 0; i < filasDb.length; i += 200) {
          const { data, error } = await sb.from('rrhh_partes_dia').upsert(filasDb.slice(i, i + 200), { onConflict: 'legajo,fecha' }).select();
          if (error) throw new Error(error.message);
          (data || []).forEach(d => est.dias.set(d.legajo + '|' + d.fecha, d));
        }
        dias.forEach(p => est.sel.delete(p.id)); recalcular();
      } catch (e) { alert('No se pudo guardar: ' + e.message); }
    }
    /** Días PENDIENTES de lunes a viernes cuyas extras se pueden aprobar «como RRHH»: RRHH ya procesó el día (tiene horas trabajadas) y la app tiene un parte con extras al 50 %.
     *  → [{ p, min }] con min = lo que RRHH declaró de extra (0 si no declaró). Se excluyen los días con extras al 100 %, sábado, domingo y feriado. */
    function extrasComoRrhhLista() {
      if (!est.novRrhh || !est.novRrhh.length) return [];
      const rr = new Map();
      for (const n of est.novRrhh) { const c = String(n.cod_novedad || '').trim().toUpperCase(); if (c !== 'HSTRA' && c !== 'HRSEX1') continue; const k = n.legajo + '|' + String(n.fecha).slice(0, 10), x = rr.get(k) || { hs: 0, ex: 0 }; if (c === 'HSTRA') x.hs += Math.round((Number(n.cantidad) || 0) * 60); else x.ex += Math.round((Number(n.cantidad) || 0) * 60); rr.set(k, x); }
      return est.partes.filter(p => !p.revisado && tieneExtras(p) && !((p.pagado || {})['EXTRA 100%'] > 0) && !p.marcas.includes('feriado') && ![0, 6].includes(new Date(p.fecha + 'T12:00:00').getDay()) && (rr.get(p.id) || {}).hs > 0)
        .map(p => ({ p, min: rr.get(p.id).ex }));
    }
    async function aprobarComoRrhhEnBloque(items) {
      const ahora = new Date().toISOString();
      const filasDb = items.map(({ p, min }) => ({ legajo: p.legajo, fecha: p.fecha, estado: 'revisado', extra50_aprobada_min: min, extra100_aprobada_min: 0, nota: (est.dias.get(p.id) || {}).nota || 'Extras como las declaró RRHH', revisado_por: est.uid, revisado_en: ahora }));
      try {
        for (let i = 0; i < filasDb.length; i += 200) {
          const { data, error } = await sb.from('rrhh_partes_dia').upsert(filasDb.slice(i, i + 200), { onConflict: 'legajo,fecha' }).select();
          if (error) throw new Error(error.message);
          (data || []).forEach(d => est.dias.set(d.legajo + '|' + d.fecha, d));
        }
        recalcular();
      } catch (e) { alert('No se pudo guardar: ' + e.message); }
    }
    const selDias = () => est.partes.filter(p => est.sel.has(p.id));
    function barraExtras() {
      const vis = est.gridEx ? est.gridEx.filtradas() : [], sel = selDias(), selMin = sel.reduce((n, p) => n + calcMin(p), 0), pend = vis.filter(p => !p.revisado);
      const sems = [...new Set(est.partes.filter(tieneExtras).map(p => lunesDe(p.fecha)))].sort();
      $('fi-extrabar').innerHTML = '<label>Días<select id="fx-dias"><option value="lab">Laborables (lun a vie)</option><option value="fin">Sáb, dom y feriado (efectivo)</option><option value="todos">Todos</option></select></label><label>Mostrar<select id="fx-filtro"><option value="pend">Pendientes</option><option value="hechas">Ya decididas</option><option value="todas">Todas</option></select></label>'
        + '<label>Semana<select id="fx-semana"><option value="todas">Todas</option>' + sems.map(l => '<option value="' + l + '">' + semanaTxt(l) + '</option>').join('') + '</select></label>'
        + '<button type="button" class="btn sec" data-fx="vis" title="Tilda los días que están a la vista (respeta los filtros de la tabla: persona, semana, fecha…)">Tildar los ' + vis.length + ' visibles</button>'
        + '<button type="button" class="btn sec" data-fx="visok" title="Tilda los visibles que solo tienen extras, sin ausencia, fichada única, llegada tarde, salida temprana ni feriado">Tildar los visibles sin otras alertas</button>'
        + '<button type="button" class="btn sec" data-fx="nada"' + (sel.length ? '' : ' disabled') + '>Destildar todo</button><span class="sp"></span>'
        + (puedeEditar ? '<button type="button" class="btn" data-fx="ap"' + (sel.length ? '' : ' disabled') + '>Aprobar los tildados (' + sel.length + (sel.length ? ' · ' + horasTxt(selMin) + ' h' : '') + ')</button>'
          + '<button type="button" class="btn sec" data-fx="no"' + (sel.length ? '' : ' disabled') + '>No aprobar los tildados</button>'
          + (extrasComoRrhhLista().length ? '<button type="button" class="btn" data-fx="rrhh" title="Aprueba, en todos los días pendientes que RRHH ya procesó, las extras tal como las declaró RRHH (si no declaró, 0)">Aprobar como RRHH (' + extrasComoRrhhLista().length + ' días)</button>' : '') : '');
      $('fx-filtro').value = est.extFiltro; $('fx-semana').value = est.extSemana; $('fx-dias').value = MEM.extDias; void pend;
    }
    /* ---------------- resolver anomalías: fichada única, llegada tarde y salida temprana (etapa 1: las registra RRHH; el supervisor autoriza por fuera) ---------------- */
    const hoyIso = fechaIso(new Date());
    const pendAn = x => x.a.items.length > 0 && !x.p.resolucion;      // cualquier resolución (completada, justificada o rechazada) saca la anomalía de pendientes; «Deshacer» la vuelve a abrir
    const TIPO_AN = { ausente: ['ausente'], fichada_unica: ['fichada_unica'], horario: ['tarde', 'salida_temprana'] };
    const esAus = p => F.anomaliasDe(p).items.some(i => i.tipo === 'ausente');
    const filasAnom = () => est.partes.map(p => ({ p, a: F.anomaliasDe(p) })).filter(x => x.a.items.length || x.p.resolucion)
      .filter(x => est.anoFiltro === 'todas' || (est.anoFiltro === 'pend' ? pendAn(x) : !pendAn(x)))
      .filter(x => est.anoTipo === 'todas' || x.a.items.some(i => TIPO_AN[est.anoTipo].includes(i.tipo)))
      .map(x => ({ ...x.p, esAus: x.a.items.some(i => i.tipo === 'ausente'), pendAn: pendAn(x), anom: x.a.items.map(i => i.corto).join(' · ') || (x.p.resolucion === 'completada' ? 'Fichada completada' : ''), anomLargo: x.a.items.map(i => i.largo).join('\n'), completar: x.a.completar,
        previstoTxt: x.p.previsto || '', estadoAn: pendAn(x) ? 'Pendiente' : (x.p.resolucion === 'no_justificada' && x.p.marcas.includes('ausente') ? 'Injustificada' : F.RESOLUCIONES[x.p.resolucion] || '') }));
    const anoMsg = (t, c) => { const e = $('an-msg'); if (e) { e.className = 'est ' + (c || ''); e.textContent = t || ''; } };
    function barraAnom() {
      const sel = est.partes.filter(p => est.selA.has(p.id)).length, vis = est.gridAn ? est.gridAn.filtradas().length : 0;
      const op = (v, t, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + t + '</option>';
      $('fi-anobar').innerHTML = '<div class="barra"><label>Mostrar<select id="an-filtro">' + op('pend', 'Pendientes', est.anoFiltro) + op('hechas', 'Ya resueltas', est.anoFiltro) + op('todas', 'Todas', est.anoFiltro) + '</select></label>'
        + '<label>Tipo<select id="an-tipo">' + op('todas', 'Todas', est.anoTipo) + op('ausente', 'Ausencias', est.anoTipo) + op('fichada_unica', 'Fichada única', est.anoTipo) + op('horario', 'Llegada tarde o salida temprana', est.anoTipo) + '</select></label>'
        + '<button type="button" class="btn sec" data-fa="vis">Tildar los ' + vis + ' visibles</button><button type="button" class="btn sec" data-fa="nada">Destildar todo</button>'
        + '<span class="sp"></span><button type="button" class="btn sec" data-fa="planilla" title="Excel con las anomalías pendientes que se ven en la tabla (filtrá por persona o por supervisor), con columnas para que el supervisor autorice y firme">Planilla para el supervisor</button></div>'
        + (puedeEditar ? '<div class="barra"><label>Motivo (obligatorio)<input type="text" id="an-motivo" maxlength="200" size="26" value="' + attr(est.anoMotivo) + '" placeholder="p. ej. Turno médico"></label>'
          + '<label>Autorizó (supervisor)<input type="text" id="an-autorizo" maxlength="100" size="16" value="' + attr(est.anoAutorizo) + '"></label>'
          + '<label>Fecha de la autorización<input type="date" id="an-fecha" value="' + (est.anoFecha || hoyIso) + '"></label></div>'
          + '<div class="barra">'
          + '<button type="button" class="btn sec" data-fa="comp"' + (sel ? '' : ' disabled') + ' title="Agrega la fichada que falta con la hora sugerida (solo para fichada única). Hace falta motivo">Completar los tildados</button></div>' : '')
        + '<div class="est" id="an-msg" style="margin-bottom:8px"></div>';
    }
    function pintarAnomalias() {
      const btn = (a, t, id, tip) => '<button type="button" class="btn-mini" style="padding:3px 7px;font-size:11.5px" data-an="' + a + '" data-id="' + esc(id) + '"' + (tip ? ' title="' + attr(tip) + '"' : '') + '>' + t + '</button>';
      const cols = [
        { k: 'sel', titulo: '', cls: 'izq', min: 34, fijo: true, sticky: true, texto: p => (est.selA.has(p.id) ? 'tildado' : ''), valor: p => (est.selA.has(p.id) ? 0 : 1),
          html: p => '<input type="checkbox" data-sela="' + esc(p.id) + '"' + (est.selA.has(p.id) ? ' checked' : '') + (puedeEditar && p.pendAn ? '' : ' disabled') + ' aria-label="Tildar este día">' },
        { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 54, fijo: true, sticky: true, texto: p => String(p.legajo), valor: p => Number(p.legajo) },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 112, fijo: true, sticky: true, texto: p => nombreCorto(p.persona), valor: p => p.persona, html: p => '<span title="' + attr(p.legajo + ' · ' + p.persona) + '">' + esc(nombreCorto(p.persona)) + '</span>' },
        { k: 'acc', titulo: '', cls: 'izq', min: 150, fijo: true, texto: () => '', html: p => (!puedeEditar ? '' : !p.pendAn ? btn('des', 'Deshacer', p.id) : (p.completar ? btn('comp', 'Completar', p.id, 'Agregar ' + p.completar.hora + ' (' + p.completar.motivo + ')') : '') + btn('res', 'Resolver', p.id, 'Abre el día: forzar entrada/salida, o cargar las horas como justificadas o injustificadas')) },
        { k: 'fecha', titulo: 'Día', cls: 'izq', min: 70, fijo: true, texto: fechaCorta, valor: p => p.fecha },
        { k: 'horas', titulo: 'Fich.', cls: 'izq', min: 82, fijo: true, texto: p => (p.horas || []).join('·'), valor: p => (p.horas || []).join(' ') },
        { k: 'anom', titulo: 'Anomalía', cls: 'izq', min: 150, fijo: true, texto: p => p.anom, html: p => '<span title="' + attr((p.anomLargo ? p.anomLargo + '\n' : '') + (p.previstoTxt ? 'Horario previsto: ' + p.previstoTxt : '')) + '">' + esc(p.anom) + '</span>' },
        { k: 'estadoAn', titulo: 'Estado', cls: 'izq', min: 86, fijo: true, html: p => '<span title="' + attr([p.resolucion ? F.RESOLUCIONES[p.resolucion] : '', (est.dias.get(p.id) || {}).motivo || '', (est.dias.get(p.id) || {}).autorizo ? 'Autorizó ' + (est.dias.get(p.id) || {}).autorizo : ''].filter(Boolean).join(' · ')) + '">' + esc(p.estadoAn) + '</span>' }];
      est.columnas = cols.filter(c => c.titulo);
      est.gridAn = Tabla.crear({ el: $('fi-tabla'), id: 'fichadas-anomalias-v1', compacta: true, columnas: cols, esc, filaAttrs: p => 'data-pk="' + esc(p.id) + '" style="cursor:pointer' + (p.pendAn ? ';background:#fbf6e6' : '') + '"',
        pie: rows => ['', '', 'TOTAL · ' + rows.length + ' días', '', '', '', '', ''] });
      est.gridAn.render(filasAnom()); barraAnom();
      $('fi-nota').innerHTML = '<b>Cómo se resuelve:</b> cada fila es un día con una anomalía. <b>Resolver</b> abre el día (lo mismo se hace desde el Calendario): ahí <b>forzás la entrada y/o la salida</b> a la hora que quieras (viene sugerida la del horario; lo que había queda tachado con quién y cuándo) y escribís el motivo, por ejemplo «En montaje»: las horas cuentan como trabajadas y salen en el .txt. '
        + 'Si no corresponde cargar horas, cargás las que faltan como novedad <b>Justificadas</b> (código HSJUS u otro) o <b>Injustificadas</b> (HSINJ), para Delta. <b>Completar</b> agrega de golpe la fichada que falta con la hora sugerida (podés tildar varios). «Planilla para el supervisor» baja un Excel con las pendientes. Cómo toma Delta las novedades de horas justificadas está pendiente de confirmar con RRHH.';
    }
    async function resolverAnom(dias, modo) {
      const motivo = (est.anoMotivo || '').trim(), aut = (est.anoAutorizo || '').trim(), fec = est.anoFecha || hoyIso;
      if (!dias.length) { anoMsg('Tildá al menos un día.', 'av'); return; }
      if (modo !== 'des') {
        if (modo !== 'no' && !motivo) { anoMsg('Escribí el motivo (arriba) antes de resolver.', 'mal'); return; }
        if (modo === 'just' && !aut) { anoMsg('Escribí quién autorizó (el supervisor) para justificar.', 'mal'); return; }
        if (modo === 'just' && dias.some(esAus) && !(est.anoCodigo || '').trim()) { anoMsg('Para justificar una ausencia elegí el código de la novedad (por ejemplo HSENF).', 'mal'); return; }
      }
      const verbo = { just: 'Justificar', no: 'Rechazar o dejar injustificada', comp: 'Completar la fichada de', des: 'Deshacer la resolución de' }[modo];
      if (dias.length > 1 && !window.confirm(verbo + ' ' + dias.length + ' días' + (modo === 'comp' ? ' (solo los que tienen una sola fichada)' : '') + '. ¿Seguir?')) return;
      try {
        const ahora = new Date().toISOString(), filasDb = [], nuevas = []; let omitidos = 0, repetidas = 0;
        const cod = (est.anoCodigo || '').trim().toUpperCase();
        for (const p of dias) {
          if (modo === 'just' && esAus(p)) {                   // justificar una ausencia = cargar la novedad para Delta (las injustificadas no cargan nada)
            const n = N.normalizar({ empresa: est.anoEmp || '4H', fecha: p.fecha, legajo: p.legajo, codigo: cod, cantidad: est.anoHoras ? est.anoHoras : (C.tipoDe(est.anoEmp || '4H', cod) === 'dias' ? 1 : (p.esperadoMin || 0) / 60), valor: '', observaciones: (motivo + (aut ? ' · autorizó ' + aut : '')).slice(0, 200), origen: 'fichadas' });
            const errs = N.validar(n); if (errs.length) throw new Error(p.persona + ' ' + p.fecha.split('-').reverse().join('/') + ': ' + errs.join(' '));
            if (N.duplicada(n, est.novGuard)) repetidas++; else nuevas.push(n);
          }
          if (modo === 'comp') { const c = F.anomaliasDe(p).completar; if (!c) { omitidos++; continue; } await agregar(p, c.hora, motivo); }
          filasDb.push(modo === 'des'
            ? { legajo: p.legajo, fecha: p.fecha, resolucion: null, motivo: null, autorizo: null, autorizo_fecha: null, resuelto_por: est.uid, resuelto_en: ahora }
            : { legajo: p.legajo, fecha: p.fecha, resolucion: modo === 'comp' ? 'completada' : modo === 'just' ? 'justificada' : 'no_justificada', motivo, autorizo: aut || null, autorizo_fecha: aut ? fec : null, resuelto_por: est.uid, resuelto_en: ahora });
        }
        if (nuevas.length) {
          const ins = await sb.from('rrhh_novedades_carga').insert(nuevas).select();
          if (ins.error) throw new Error(ins.error.message + ' — ¿se corrieron rrhh_07_novedades.sql y rrhh_08_vacaciones.sql en Supabase?');
          est.novGuard.push(...ins.data);
        }
        for (let i = 0; i < filasDb.length; i += 200) {
          const { data, error } = await sb.from('rrhh_partes_dia').upsert(filasDb.slice(i, i + 200), { onConflict: 'legajo,fecha' }).select();
          if (error) throw new Error(/resolucion|autorizo|motivo/i.test(error.message) ? error.message + ' — ¿se corrió sql/rrhh_09_anomalias.sql en Supabase?' : error.message);
          (data || []).forEach(d => est.dias.set(d.legajo + '|' + d.fecha, d));
        }
        dias.forEach(p => est.selA.delete(p.id)); recalcular();
        anoMsg(filasDb.length + (filasDb.length === 1 ? ' día resuelto' : ' días resueltos') + (omitidos ? ' · ' + omitidos + ' sin fichada para completar (se omitieron)' : '') + (nuevas.length ? ' · ' + nuevas.length + ' novedad' + (nuevas.length === 1 ? '' : 'es') + ' para Delta (pantalla Novedades)' : '') + (repetidas ? ' · ' + repetidas + ' ya tenían esa novedad' : '') + '.', 'ok');
      } catch (e) { anoMsg('No se pudo guardar: ' + e.message, 'mal'); }
    }
    $('fi-tabla').addEventListener('click', ev => {
      if (est.vista !== 'calendario') return;
      const fil = ev.target.closest('button[data-calfil]');
      if (fil) { const todo = matrizCalendario(); Tabla.filtroPopup({ boton: fil, titulo: 'Persona', opciones: todo.filas.map(personaCal), seleccion: MEM.calSel ? [...MEM.calSel] : null, esc, alAplicar: sel => { MEM.calSel = sel; pintarCalendario(); } }); return; }
      if (ev.target.closest('[data-calord]')) { MEM.calOrden = MEM.calOrden === null ? 'asc' : MEM.calOrden === 'asc' ? 'desc' : null; pintarCalendario(); return; }
      if (ev.target.closest('button[data-calquitar]')) { MEM.calSel = null; MEM.calOrden = null; pintarCalendario(); }
    });
    $('fi-nota').addEventListener('click', ev => { if (est.vista !== 'contra') return; if (ev.target.closest('button[data-nf]')) { MEM.verNoFichan = !MEM.verNoFichan; pintarContra(); } else if (ev.target.closest('button[data-nc]')) { MEM.verConciliadas = !MEM.verConciliadas; pintarContra(); } });
    $('fi-anobar').addEventListener('input', ev => { if (ev.target.id === 'an-motivo') est.anoMotivo = ev.target.value; else if (ev.target.id === 'an-autorizo') est.anoAutorizo = ev.target.value; else if (ev.target.id === 'an-fecha') est.anoFecha = ev.target.value; else if (ev.target.id === 'an-codigo') est.anoCodigo = ev.target.value; else if (ev.target.id === 'an-horas') est.anoHoras = ev.target.value; });
    $('fi-anobar').addEventListener('change', ev => {
      if (ev.target.id === 'an-emp') { est.anoEmp = ev.target.value; est.anoCodigo = ''; barraAnom(); return; }
      if (ev.target.id === 'an-codigo') { est.anoCodigo = ev.target.value; return; }
      if (ev.target.id !== 'an-filtro' && ev.target.id !== 'an-tipo') return;
      if (ev.target.id === 'an-filtro') est.anoFiltro = ev.target.value; else est.anoTipo = ev.target.value;
      est.gridAn.render(filasAnom()); barraAnom();
    });
    $('fi-anobar').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-fa]'); if (!b || !est.gridAn) return;
      const k = b.dataset.fa, vis = est.gridAn.filtradas();
      if (k === 'vis') { vis.filter(p => p.pendAn).forEach(p => est.selA.add(p.id)); est.gridAn.render(filasAnom()); barraAnom(); }
      else if (k === 'nada') { est.selA.clear(); est.gridAn.render(filasAnom()); barraAnom(); }
      else if (k === 'planilla') {
        const pend = vis.filter(p => p.pendAn); if (!pend.length) { anoMsg('No hay anomalías pendientes a la vista para la planilla.', 'av'); return; }
        const aoa = [['Fecha', 'Legajo', 'Persona', 'Anomalía', 'Fichadas', 'Horario previsto', '¿Autoriza? (Sí / No)', 'Motivo', 'Supervisor (nombre y firma)']]
          .concat(pend.map(p => [p.fecha.split('-').reverse().join('/') + ' (' + p.dia + ')', p.legajo, p.persona, p.anom, (p.horas || []).join(' · '), p.previstoTxt, '', '', '']));
        const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 16 }, { wch: 8 }, { wch: 28 }, { wch: 30 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 30 }, { wch: 30 }];
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Planilla supervisor'); XLSX.writeFile(wb, 'planilla_supervisor_anomalias.xlsx');
      } else resolverAnom(est.partes.filter(p => est.selA.has(p.id)), k);
    });
    /** «Almeida, Carlos Ismael» → «Almeida, Car.» (apellido + 3 letras del nombre: distingue a dos personas con el mismo apellido). El nombre completo va en el cursor. */
    const nombreCorto = n => { const m = /^([^,]+),\s*(\S+)/.exec(n || ''); return m ? m[1].trim() + ', ' + (m[2].length > 3 ? m[2].slice(0, 3) + '.' : m[2]) : (n || ''); };
    const fechaCorta = p => p.dia + ' ' + p.fecha.split('-').reverse().slice(0, 2).join('/');
    function pintarExtras() {
      const num = (k, f, t) => ({ k, tipo: 'n', titulo: t, min: 70, fijo: true, texto: p => horasTxt(f(p)), valor: f });
      const btn = (a, t, id) => '<button type="button" class="btn-mini" style="padding:3px 7px;font-size:11.5px" data-ex="' + a + '" data-id="' + esc(id) + '">' + t + '</button>';
      const cols = [
        { k: 'sel', titulo: '', cls: 'izq', min: 34, fijo: true, sticky: true, texto: p => (est.sel.has(p.id) ? 'tildado' : ''), valor: p => (est.sel.has(p.id) ? 0 : 1),
          html: p => '<input type="checkbox" data-sel="' + esc(p.id) + '"' + (est.sel.has(p.id) ? ' checked' : '') + (puedeEditar ? '' : ' disabled') + ' aria-label="Tildar este día">' },
        { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 54, fijo: true, sticky: true, texto: p => String(p.legajo), valor: p => Number(p.legajo) },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 112, fijo: true, sticky: true, texto: p => nombreCorto(p.persona), valor: p => p.persona,
          html: p => '<span title="' + attr(p.legajo + ' · ' + p.persona) + '">' + esc(nombreCorto(p.persona)) + '</span>' },
        { k: 'acc', titulo: '', cls: 'izq', min: 158, fijo: true, texto: () => '', html: p => (!puedeEditar ? '' : p.revisado ? btn('des', 'Deshacer', p.id) : btn('ap', 'Aprobar', p.id) + ' ' + btn('par', 'Parcial', p.id, 'Abre el día para escribir cuántos minutos autorizás') + ' ' + btn('no', 'No aprobar', p.id)) },
        { k: 'fecha', titulo: 'Día', cls: 'izq', min: 70, fijo: true, texto: fechaCorta, valor: p => p.fecha },
        { k: 'horas', titulo: 'Fich.', cls: 'izq', min: 82, fijo: true, texto: p => (p.horas || []).join('·'), valor: p => (p.horas || []).join(' ') },
        { k: 'hTxt', titulo: 'Hora\nen .txt', cls: 'izq', min: 70, fijo: true, texto: p => { const r = txtDe(p); return r ? r.hora : ''; }, valor: p => { const r = txtDe(p); return r ? r.hora : ''; }, html: p => { const r = txtDe(p); return r ? '<b title="' + attr('Fichó ' + r.real + '; en el .txt va ' + r.hora) + '">' + esc(r.hora) + '</b>' : '<span style="color:#8a8576" title="Va la fichada real">=</span>'; } },
        num('c50', p => p.pagado['EXTRA 50%'] || 0, 'Calc.\n50%'), num('c100', p => p.pagado['EXTRA 100%'] || 0, 'Calc.\n100%'),
        { k: 'ap', titulo: 'Aprob.\n50/100', tipo: 'n', min: 76, fijo: true, texto: p => (p.revisado ? (horasTxt(p.aprob50 || 0) || '0') + ' / ' + (horasTxt(p.aprob100 || 0) || '0') : ''), valor: p => (p.revisado ? apMin(p) : 0) },
        { k: 'estadoExtra', titulo: 'Estado', cls: 'izq', min: 84, fijo: true },
        { k: 'alerta', titulo: '⚠', cls: 'izq', min: 34, fijo: true, texto: p => p.alerta || 'sin alertas', html: p => (p.alerta ? '<span title="' + attr(p.alerta) + '">⚠</span>' : '') }];
      est.columnas = cols.filter(c => c.titulo);
      est.gridEx = Tabla.crear({ el: $('fi-tabla'), id: 'fichadas-extras-v3', compacta: true, columnas: cols, esc, filaAttrs: p => 'data-pk="' + esc(p.id) + '" style="cursor:pointer' + (p.revisado ? '' : p.alerta ? ';background:#fbf6e6' : ';background:#eef6fb') + '"',
        pie: rows => ['', '', 'TOTAL · ' + rows.length, '', '', '', '', horasTxt(rows.reduce((n, p) => n + (p.pagado['EXTRA 50%'] || 0), 0)), horasTxt(rows.reduce((n, p) => n + (p.pagado['EXTRA 100%'] || 0), 0)),
          horasTxt(rows.reduce((n, p) => n + (p.revisado ? apMin(p) : 0), 0)), '', ''] });
      est.gridEx.render(filasExtras()); barraExtras();
      $('fi-nota').innerHTML = '<b>Cómo se aprueba:</b> cada fila es un día de una persona con horas extra (en horas; «Calc.» = calculado por la app, «Aprob.» = aprobado, 50 % / 100 %). Pasá el cursor por el nombre para ver el nombre completo y el legajo; ⚠ = tiene otra alerta (ver con el cursor). <b>Aprobar</b> / <b>No aprobar</b> decide ese día. Para varios a la vez: filtrá por persona o por semana (▾ en el título), tildá los días y usá «Aprobar los tildados». '
        + 'Para aprobar <b>solo una parte</b> de un día (por ejemplo 1 h de 2), tocá la fila: se abre el día y ahí escribís los minutos. Fondo celeste = solo extras; amarillo = además tiene otra alerta (mirala antes de aprobar). «No aprobar» deja registrado que se vio y no se paga; «Deshacer» lo vuelve a pendiente.';
    }
    $('fi-extrabar').addEventListener('change', ev => { if (ev.target.id === 'fx-filtro' || ev.target.id === 'fx-semana' || ev.target.id === 'fx-dias') { if (ev.target.id === 'fx-filtro') est.extFiltro = ev.target.value; else if (ev.target.id === 'fx-dias') MEM.extDias = ev.target.value; else est.extSemana = ev.target.value; if (est.vista === 'extras' && est.gridEx) { est.gridEx.render(filasExtras()); barraExtras(); } } });
    $('fi-extrabar').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-fx]'); if (!b || !est.gridEx) return;
      const vis = est.gridEx.filtradas(), k = b.dataset.fx;
      if (k === 'rrhh') { const it = extrasComoRrhhLista(); if (!it.length) return; const igual = it.filter(x => x.min === calcMin(x.p)).length, menos = it.filter(x => x.min < calcMin(x.p)).length, mas = it.filter(x => x.min > calcMin(x.p)).length, cero = it.filter(x => x.min === 0 && calcMin(x.p) > 0).length;
        if (!window.confirm('Aprobar las extras de ' + it.length + ' días tal como las declaró RRHH:\n· ' + igual + ' coinciden con lo calculado por la app\n· ' + menos + ' donde RRHH declaró menos (' + cero + ' sin extras)\n· ' + mas + ' donde RRHH declaró más\nSe marcan como revisados. Se puede deshacer día por día. ¿Seguir?')) return; aprobarComoRrhhEnBloque(it); return; }
      if (k === 'vis') vis.forEach(p => est.sel.add(p.id));
      else if (k === 'visok') vis.filter(p => !p.alerta).forEach(p => est.sel.add(p.id));
      else if (k === 'nada') est.sel.clear();
      else { const dias = selDias(), tot = dias.reduce((n, p) => n + calcMin(p), 0);
        if (!dias.length) return;
        if (!window.confirm((k === 'ap' ? 'Aprobar las extras calculadas de ' : 'NO aprobar las extras de ') + dias.length + ' día' + (dias.length === 1 ? '' : 's') + ' (' + horasTxt(tot) + ' h calculadas). ¿Seguir?')) return;
        decidirExtras(dias, k); return; }
      est.gridEx.render(filasExtras()); barraExtras();
    });
    $('fi-tabla').addEventListener('change', ev => {
      const ca = ev.target.closest('input[data-sela]');
      if (ca) { if (ca.checked) est.selA.add(ca.dataset.sela); else est.selA.delete(ca.dataset.sela); barraAnom(); return; }
      const c = ev.target.closest('input[data-sel]'); if (!c) return;
      if (c.checked) est.sel.add(c.dataset.sel); else est.sel.delete(c.dataset.sel);
      barraExtras();
    });
    async function marcarFeriados() {
      const dias = soloFeriado(); if (!dias.length) return;
      if (!window.confirm('Se van a marcar como revisados ' + dias.length + ' días trabajados en feriado. Esto NO aprueba horas: solo los marca como vistos. ¿Seguir?')) return;
      try {
        const ahora = new Date().toISOString(), filasDb = dias.map(p => ({ legajo: p.legajo, fecha: p.fecha, estado: 'revisado', extra50_aprobada_min: null, extra100_aprobada_min: null, nota: 'Feriado revisado en bloque (no aprueba horas)', revisado_por: est.uid, revisado_en: ahora }));
        for (let i = 0; i < filasDb.length; i += 200) {
          const { data, error } = await sb.from('rrhh_partes_dia').upsert(filasDb.slice(i, i + 200), { onConflict: 'legajo,fecha' }).select();
          if (error) throw new Error(error.message);
          (data || []).forEach(d => est.dias.set(d.legajo + '|' + d.fecha, d));
        }
        recalcular();
      } catch (e) { alert('No se pudo marcar: ' + e.message); }
    }
    $('fi-tabs').addEventListener('change', ev => {
      if (ev.target.id !== 'fi-lim') return;
      est.limExtras = Math.max(0, Number(ev.target.value) || 0); try { localStorage.setItem('rrhh-fichadas-extras-altas', String(est.limExtras)); } catch (e) { /* sin almacenamiento */ }
      recalcular();
    });
    $('fi-tabs').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.v) { est.vista = b.dataset.v; est.abierto = null; $('fi-panel').innerHTML = ''; pintar(); }
      else if (b.id === 'fi-bulk-fer') marcarFeriados();
    });
    $('fi-tabla').addEventListener('click', ev => {
      const an = ev.target.closest('button[data-an]'); if (an) { const p = est.partes.find(x => x.id === an.dataset.id); if (p) { if (an.dataset.an === 'res') abrir(p.id); else resolverAnom([p], an.dataset.an); } return; }
      const cc = ev.target.closest('button[data-cok], button[data-cdes]'); if (cc) { const clave = cc.dataset.cok || cc.dataset.cdes, i = clave.lastIndexOf('|'), f = (est.contraFilas || []).find(x => x.id === clave.slice(0, i) && x.tipo === clave.slice(i + 1)); if (f) guardarConciliacion(f, !!cc.dataset.cok); return; }
      const co = ev.target.closest('button[data-co]'); if (co) { const p = est.partes.find(x => x.id === co.dataset.co); if (p) comoRrhh(p, Number(co.dataset.min)); return; }
      const ex = ev.target.closest('button[data-ex]'); if (ex) { const p = est.partes.find(x => x.id === ex.dataset.id); if (p) { if (ex.dataset.ex === 'par') { abrir(p.id); const c = $('fp-a50'); if (c) { c.focus(); c.select(); } } else decidirExtras([p], ex.dataset.ex); } return; }
      const tr = ev.target.closest('tr[data-pk], td[data-pk]'); if (tr && !ev.target.closest('.th-t,.th-f,.btn-mini,input,button')) abrir(tr.dataset.pk);
    });

    /* ---------------- panel de corrección ---------------- */
    function abrir(id) {
      est.abierto = id; const p = est.partes.find(x => x.id === id); if (!p) { $('fi-panel').innerHTML = ''; return; }
      const dia = est.fichadas.filter(f => f.legajo === p.legajo && f.fecha === p.fecha).sort((a, b) => a.hora.localeCompare(b.hora));
      const a50 = p.aprob50 != null ? p.aprob50 : (p.pagado['EXTRA 50%'] || 0), a100 = p.aprob100 != null ? p.aprob100 : (p.pagado['EXTRA 100%'] || 0);
      const ed = puedeEditar ? '' : ' disabled';
      const ajTxt = txtDe(p), ultVig = (dia.filter(f => !f.anulada).slice(-1)[0] || {}).id;
      $('fi-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>${esc(p.persona)} · legajo ${p.legajo} · ${esc(p.fecha.split('-').reverse().join('/'))} (${esc(p.dia)})</h3><button type="button" class="btn sec" id="fp-cerrar">Cerrar</button></div><div class="card-b">
        <p class="nota" style="margin-top:0">Horario <b>${esc(p.horario || 'sin horario')}</b> · ${p.marcas.length ? esc(p.marcas.map(m => (m === 'ausente' && p.justificacion ? 'Ausente — ' + p.justificacion : MARCAS[m] || m)).join(' · ')) : 'sin anormalidades'}</p>
        <table class="tbl" style="width:auto"><thead><tr><th>Hora</th><th title="La hora con la que esa fichada va en el .txt para Tango">Hora en el .txt</th><th>Origen</th><th>Estado</th><th>Quién y cuándo</th><th>Motivo</th><th></th></tr></thead><tbody>${dia.map(f => `<tr${f.anulada ? ' style="color:#8a8576"' : ''}><td>${f.anulada ? '<s>' + esc(f.hora) + '</s>' : '<b>' + esc(f.hora) + '</b>'}</td><td>${f.anulada ? '<span style="font-size:12px">no sale</span>' : (ajTxt && f.id === ultVig ? '<b style="color:#2d5a27">' + esc(ajTxt.hora) + '</b> <span style="font-size:12px">(ajustada)</span>' : esc(f.hora))}</td><td>${f.origen === 'tango' ? 'Tango (reloj)' : 'Agregada por RRHH'}</td><td>${f.anulada ? 'Anulada' : 'Vigente'}</td><td style="font-size:12px">${[f.origen !== 'tango' && f.creado_por ? 'Agregada por ' + esc(est.perfiles.get(f.creado_por) || 'RRHH') + (f.creado_en ? ' · ' + esc(cuando(f.creado_en)) : '') : '', f.anulada ? 'Anulada por ' + esc(est.perfiles.get(f.anulada_por) || 'RRHH') + (f.anulada_en ? ' · ' + esc(cuando(f.anulada_en)) : '') : ''].filter(Boolean).join('<br>') || '—'}</td><td>${esc(f.motivo || '')}</td><td>${puedeEditar ? (f.anulada ? '<button class="btn sec" type="button" data-acc="reactivar" data-id="' + esc(f.id) + '">Reactivar</button>' : '<button class="btn sec" type="button" data-acc="anular" data-id="' + esc(f.id) + '">Anular</button>') : ''}</td></tr>`).join('') || '<tr><td colspan="7">Sin fichadas</td></tr>'}</tbody></table>
        ${puedeEditar ? `<details style="margin-top:12px"><summary style="cursor:pointer;font-size:13px;color:#6b6556">Agregar o reemplazar una fichada suelta (avanzado: lo normal se hace en «Resolver este día»)</summary><div class="barra" style="margin-top:8px"><label>Agregar fichada (HH:MM)<input type="time" id="fp-hora"></label><label>Reemplaza a<select id="fp-reemplaza"><option value="">— ninguna: es una fichada nueva —</option>${dia.filter(f => !f.anulada).map(f => '<option value="' + esc(f.id) + '">' + esc(f.hora) + (f.origen === 'tango' ? ' (reloj)' : ' (agregada)') + '</option>').join('')}</select></label><label>Motivo (obligatorio)<input type="text" id="fp-motivo" list="fi-motivos" size="34" placeholder="p. ej. Olvidó fichar la salida"><datalist id="fi-motivos">${est.motivos.filter(m => m.activo).map(m => '<option value="' + esc(m.nombre) + '">').join('')}</datalist></label><button type="button" class="btn" id="fp-agregar">Agregar</button></div></details>
        ${p.sugerencias.length ? '<div class="est av">Sugerencias (completan Entrada/Salida de «Resolver este día»; el motivo lo elegís vos): ' + p.sugerencias.map((s, i) => `<button type="button" class="btn sec" data-sug="${i}" title="No guarda nada: solo completa la hora">${esc((/sal/i.test(s.motivo) ? 'Salida ' : 'Entrada ') + (s.de ? s.de + ' → ' : '') + s.hora)}</button>`).join(' ') + '</div>' : ''}` : ''}
        ${puedeEditar ? (() => {
          const novDia = est.novGuard.filter(n => n.legajo === p.legajo && n.fecha === p.fecha).map(n => '<span class="est ok">' + esc(n.codigo + ' ' + Number(n.cantidad || n.valor)) + '</span>').join(' '), pv = (p.previsto || '').split('–'), vig = dia.filter(f => !f.anulada), faltaMin = Math.max(0, (p.esperadoMin || 0) - ((p.pagado || {}).NORMAL || 0));
          const eIni = vig.length && (vig.length > 1 || vig[0].hora < '12:00') ? vig[0].hora : '', eFin = vig.length > 1 ? vig[vig.length - 1].hora : (vig.length === 1 && vig[0].hora >= '12:00' ? vig[0].hora : '');
          const horasFalta = faltaMin ? horasTxt(faltaMin).replace(/,00$/, '') : '';
          return '<div class="barra" style="margin-top:14px;background:#f3f6ee;padding:10px;border-radius:8px"><b style="flex-basis:100%">Resolver este día — Opción A: corregir el horario <span style="font-weight:400;font-size:12.5px">(las horas pasan a ser trabajadas y salen en el .txt)</span></b>'
            + '<label>Entrada<input type="time" id="rs-ent" value="' + attr(!eIni || p.marcas.includes('tarde') ? (pv[0] || eIni) : eIni) + '"></label><label>Salida<input type="time" id="rs-sal" value="' + attr(!eFin || p.marcas.includes('salida_temprana') ? (pv[1] || eFin) : eFin) + '"></label>'
            + '<label>Motivo (obligatorio para el horario)<select id="rs-motivo" style="min-width:210px">' + optMotivos() + '</select></label><label>Detalle (opcional)<input type="text" id="rs-detalle" maxlength="120" size="22" placeholder="p. ej. obra Montevideo"></label>'
            + '<button type="button" class="btn" id="rs-horario" title="Fuerza la entrada y la salida a estas horas (las que había quedan tachadas con quién y cuándo) y deja el día resuelto. Las horas cuentan como trabajadas y salen en el .txt">Cargar este horario</button>'
            + '<div style="flex-basis:100%;height:0"></div><b style="flex-basis:100%;margin-top:6px">Opción B: cargar una novedad <span style="font-weight:400;font-size:12.5px">(no toca las fichadas: vale lo que pongas en Horas, no la Entrada/Salida de arriba; si es injustificada no hace falta motivo)</span></b>'
            + (N ? '<label>Empresa<select id="rs-emp">' + Object.entries(N.EMPRESAS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('') + '</select></label>' : '')
            + '<label>Código de la novedad<select id="rs-cod" style="min-width:150px;max-width:230px">' + (C ? C.opciones(C.lista('4H'), 'HSJUS', esc) : '') + '</select></label>'
            + '<label>Horas<input type="text" id="rs-horas" inputmode="decimal" style="width:70px" value="' + attr(horasFalta) + '"></label>'
            + '<label>Nota (opcional)<input type="text" id="rs-nota" maxlength="120" size="16"></label>'
            + '<button type="button" class="btn sec" id="rs-nov" title="El código define qué es: HSJUS u otro de licencia = justificada; HSINJ = injustificada. Se carga para Delta y el día queda resuelto">Cargar novedad</button>'
            + novDia
            + '<div style="flex-basis:100%;height:0"></div>'
            + '<label style="flex-direction:row;align-items:center;gap:6px;font-size:12.5px" title="Si RRHH ya cargó y liquidó esta novedad en Delta, cargarla de nuevo la duplicaría: esto solo deja registrado en la app que el día está justificado (o no) y lo muestra en el Calendario"><input type="checkbox" id="rs-ya"> Ya la liquidó RRHH en Delta: solo registrarla, sin generar otra novedad</label>'
            + '</div>';
        })() : ''}
        <div class="barra" style="margin-top:14px"><label>Extra 50 % autorizada (min)<input type="number" min="0" step="1" id="fp-a50" value="${a50}"${ed}></label><label>Extra 100 % autorizada (min)<input type="number" min="0" step="1" id="fp-a100" value="${a100}"${ed}></label>
          <label>Nota<input type="text" id="fp-nota" size="34" value="${esc((est.dias.get(p.id) || {}).nota || '')}"${ed}></label>${puedeEditar ? '<button type="button" class="btn" id="fp-revisar" title="Guarda lo que autorizaste (0 = nada, o una parte). El .txt lleva solo lo autorizado: mirá la columna «Hora en el .txt»; la fichada real no se toca">Guardar extras autorizadas</button>' : ''}</div>
        ${p.cambios.modificado ? '<div class="est av" style="margin-top:12px"><b>Modificado.</b> Qué había antes y qué cambió:<br>' + p.cambios.lineas.map(esc).join('<br>') + '</div>' : ''}
        <p class="nota">Calculado por la app: ${esc(Object.entries(p.pagado).map(([k, v]) => k + ' ' + horasTxt(v) + ' h').join(' · ') || 'nada para pagar')}. Las extras aprobadas se cargan en minutos (30 = media hora).</p></div></div>`;
      $('fi-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    async function guardarFichada(fila) {
      const { data, error } = await sb.from('rrhh_fichadas').upsert(fila, { onConflict: 'legajo,fecha,hora,origen' }).select();
      if (error) throw new Error(error.message);
      const f = data[0], i = est.fichadas.findIndex(x => x.id === f.id); if (i >= 0) est.fichadas[i] = f; else est.fichadas.push(f);
    }
    async function agregar(p, hora, motivo) {
      if (!hora) throw new Error('Indicá la hora.'); if (!motivo || !motivo.trim()) throw new Error('El motivo es obligatorio.');
      const reloj = (est.fichadas.find(f => f.reloj) || {}).reloj || 'NEXOF';
      await guardarFichada({ legajo: p.legajo, fecha: p.fecha, hora, codigo: F.codigoFichador(p.legajo), reloj, origen: 'manual', motivo: motivo.trim(), anulada: false });
    }
    function motivoPanel() {
      const m = ($('rs-motivo').value || ''), d = ($('rs-detalle').value || '').trim();
      if (!m || (m === '__otro' && !d)) return ''; return (m === '__otro' ? d : m + (d ? ' — ' + d : '')).slice(0, 200);
    }
    async function marcarResuelto(p, resolucion, motivo) {
      const { data, error } = await sb.from('rrhh_partes_dia').upsert({ legajo: p.legajo, fecha: p.fecha, resolucion, motivo, resuelto_por: est.uid, resuelto_en: new Date().toISOString() }, { onConflict: 'legajo,fecha' }).select();
      if (error) throw new Error(error.message); if (data && data[0]) est.dias.set(p.id, data[0]);
    }
    async function cambiarAnulada(id, anulada, motivo) {
      const upd = anulada ? { anulada: true, motivo, anulada_por: est.uid, anulada_en: new Date().toISOString() } : { anulada: false, anulada_por: null, anulada_en: null };
      const { data, error } = await sb.from('rrhh_fichadas').update(upd).eq('id', id).select();
      if (error) throw new Error(error.message);
      const i = est.fichadas.findIndex(x => x.id === id); if (i >= 0 && data[0]) est.fichadas[i] = data[0];
    }
    function abrirMotivos() {
      est.abierto = null;
      $('fi-panel').innerHTML = '<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Motivos</h3><button type="button" class="btn sec" data-mt="cerrar">Cerrar</button></div>'
        + '<p class="nota" style="margin-top:0">Esta es la lista que se ofrece al resolver anomalías y al corregir fichadas. Un motivo desactivado deja de ofrecerse, pero los ya cargados se conservan.'
        + (est.motivosDb ? '' : ' <b>Todavía no se corrió <code>sql/rrhh_25_motivos.sql</code>: se usa la lista de arranque y no se pueden agregar ni desactivar.</b>') + '</p>'
        + '<table class="tbl" style="width:auto"><tbody>' + est.motivos.map(m => '<tr' + (m.activo ? '' : ' style="color:#8a8576"') + '><td>' + esc(m.nombre) + '</td><td>' + (m.activo ? 'Activo' : 'Desactivado') + '</td><td>'
          + (puedeEditar && est.motivosDb ? '<button type="button" class="btn-mini" data-mt="' + (m.activo ? 'off' : 'on') + '" data-id="' + esc(String(m.id)) + '">' + (m.activo ? 'Desactivar' : 'Activar') + '</button>' : '') + '</td></tr>').join('') + '</tbody></table>'
        + (puedeEditar && est.motivosDb ? '<div class="barra" style="margin-top:12px"><label>Motivo nuevo<input type="text" id="mt-nuevo" maxlength="80" size="40" placeholder="p. ej. Capacitación pedida por 4H"></label><button type="button" class="btn" data-mt="agregar">Agregar motivo</button></div>' : '') + '</div>';
      $('fi-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    $('fi-motivos-btn').addEventListener('click', abrirMotivos);
    $('fi-panel').addEventListener('click', async ev => {
      const b = ev.target.closest('button[data-mt]'); if (!b) return;
      try {
        if (b.dataset.mt === 'cerrar') { $('fi-panel').innerHTML = ''; return; }
        if (b.dataset.mt === 'agregar') {
          const n = ($('mt-nuevo').value || '').trim().replace(/\s+/g, ' '); if (n.length < 2) throw new Error('Escribí el motivo.');
          if (est.motivos.some(m => m.nombre.toLowerCase() === n.toLowerCase())) throw new Error('Ese motivo ya está en la lista.');
          const { data, error } = await sb.from('rrhh_motivos').insert({ nombre: n }).select(); if (error) throw new Error(error.message);
          est.motivos.push(data[0]); est.motivos.sort((a, c) => a.nombre.localeCompare(c.nombre));
        } else {
          const { data, error } = await sb.from('rrhh_motivos').update({ activo: b.dataset.mt === 'on' }).eq('id', b.dataset.id).select(); if (error) throw new Error(error.message);
          const i = est.motivos.findIndex(m => String(m.id) === b.dataset.id); if (i >= 0 && data[0]) est.motivos[i] = data[0];
        }
        abrirMotivos();
      } catch (e) { alert('No se pudo guardar: ' + e.message); }
    });
    $('fi-panel').addEventListener('change', async ev => {
      if (ev.target.id !== 'rs-motivo' || ev.target.value !== '__nuevo') return;
      const sel = ev.target, n = (window.prompt('Nombre del motivo nuevo (queda en la lista para todos):') || '').trim().replace(/\s+/g, ' ');
      if (n.length < 2) { sel.value = ''; return; }
      try {
        let m = est.motivos.find(x => x.nombre.toLowerCase() === n.toLowerCase());
        if (!m) { const { data, error } = await sb.from('rrhh_motivos').insert({ nombre: n }).select(); if (error) throw new Error(error.message); m = data[0]; est.motivos.push(m); est.motivos.sort((a, c) => a.nombre.localeCompare(c.nombre)); }
        else if (!m.activo) { const { data, error } = await sb.from('rrhh_motivos').update({ activo: true }).eq('id', m.id).select(); if (error) throw new Error(error.message); Object.assign(m, data[0]); }
        sel.innerHTML = optMotivos(); sel.value = m.nombre;
      } catch (e) { alert('No se pudo guardar el motivo: ' + e.message); sel.value = ''; }
    });
    $('fi-panel').addEventListener('change', ev => { if (ev.target.id === 'rs-emp') { const c = $('rs-cod'); if (c) c.innerHTML = C.opciones(C.lista(ev.target.value), '', esc); } });
    $('fi-panel').addEventListener('click', async ev => {
      const b = ev.target.closest('button'); if (!b || !est.abierto) return;
      const p = est.partes.find(x => x.id === est.abierto);
      try {
        if (b.id === 'fp-cerrar') { est.abierto = null; $('fi-panel').innerHTML = ''; return; }
        if (b.id === 'rs-horario') {
          const ent = $('rs-ent').value, sal = $('rs-sal').value, mot = motivoPanel();
          if (!ent && !sal) throw new Error('Indicá la entrada y/o la salida.'); if (!mot) throw new Error('El motivo es obligatorio.');
          const vig = est.fichadas.filter(f => f.legajo === p.legajo && f.fecha === p.fecha && !f.anulada).sort((x, y) => x.hora.localeCompare(y.hora));
          const cEnt = vig.length && (vig.length > 1 || vig[0].hora < '12:00') ? vig[0] : null, cSal = vig.length > 1 ? vig[vig.length - 1] : (vig.length === 1 && vig[0].hora >= '12:00' ? vig[0] : null);
          for (const [nueva, cur] of [[ent, cEnt], [sal, cSal]]) {
            if (!nueva || (cur && cur.hora === nueva)) continue;
            if (cur) { await cambiarAnulada(cur.id, true, 'Reemplazada por ' + nueva + ' — ' + mot); await agregar(p, nueva, 'Reemplaza a ' + cur.hora + ' — ' + mot); }
            else await agregar(p, nueva, mot);
          }
          await marcarResuelto(p, 'completada', mot);
        } else if (b.id === 'rs-nov') {
          const cod = $('rs-cod') && $('rs-cod').value; if (!cod) throw new Error('Elegí el código.');
          const mot = [motivoPanel(), ($('rs-nota').value || '').trim()].filter(Boolean).join(' — '), ya = $('rs-ya') && $('rs-ya').checked;
          const resol = cod === 'HSINJ' ? 'no_justificada' : F.JUSTIFICACION[cod] ? 'justificada' : 'completada';
          if (ya) { await marcarResuelto(p, resol, (cod + ' ' + ($('rs-horas').value || '') + ' h ya liquidadas por RRHH' + (mot ? ' — ' + mot : '')).slice(0, 200)); recalcular(); return; }
          const emp = ($('rs-emp') && $('rs-emp').value) || '4H';
          const n = N.normalizar({ empresa: emp, fecha: p.fecha, legajo: p.legajo, codigo: cod, cantidad: $('rs-horas').value, valor: '', observaciones: mot.slice(0, 200), origen: 'fichadas' });
          const errs = N.validar(n); if (errs.length) { alert(errs.join(' ')); return; }
          if (N.duplicada(n, est.novGuard) && !window.confirm('Ya hay una novedad ' + n.codigo + ' ese día para ese legajo. ¿Cargar otra igual?')) return;
          const { data, error } = await sb.from('rrhh_novedades_carga').insert(n).select(); if (error) throw new Error(error.message);
          est.novGuard.push(data[0]);
          await marcarResuelto(p, resol, mot || null);
        } else if (b.id === 'fp-agregar') {
          const rid = $('fp-reemplaza') && $('fp-reemplaza').value, hora = $('fp-hora').value, motivo = ($('fp-motivo').value || '').trim(), orig = rid ? est.fichadas.find(f => String(f.id) === String(rid)) : null;
          if (orig) {      // reemplazo: la original queda tachada (anulada, con quién y cuándo) y la nueva queda cargada con su motivo y su autor
            if (!hora) throw new Error('Indicá la hora nueva.'); if (!motivo) throw new Error('El motivo es obligatorio.');
            await cambiarAnulada(orig.id, true, 'Reemplazada por ' + hora + ' — ' + motivo);
            await agregar(p, hora, 'Reemplaza a ' + orig.hora + ' — ' + motivo);
          } else await agregar(p, hora, motivo);
        }
        else if (b.dataset.sug != null) { const sg = p.sugerencias[+b.dataset.sug], campo = $(/sal/i.test(sg.motivo) ? 'rs-sal' : 'rs-ent'); if (campo) campo.value = sg.hora; const m = $('rs-motivo'); if (m) m.focus(); return; }
        else if (b.dataset.acc === 'anular') { const m = window.prompt('Motivo para anular esta fichada (obligatorio):'); if (!m || !m.trim()) return; await cambiarAnulada(b.dataset.id, true, m.trim()); }
        else if (b.dataset.acc === 'reactivar') await cambiarAnulada(b.dataset.id, false);
        else if (b.id === 'fp-revisar') {
          const fila = { legajo: p.legajo, fecha: p.fecha, estado: 'revisado', extra50_aprobada_min: Math.max(0, parseInt($('fp-a50').value, 10) || 0), extra100_aprobada_min: Math.max(0, parseInt($('fp-a100').value, 10) || 0), nota: $('fp-nota').value.trim() || null, revisado_por: est.uid, revisado_en: new Date().toISOString() };
          const { data, error } = await sb.from('rrhh_partes_dia').upsert(fila, { onConflict: 'legajo,fecha' }).select(); if (error) throw new Error(error.message);
          est.dias.set(p.id, data[0]); est.abierto = null; $('fi-panel').innerHTML = '';
        } else return;
        recalcular();
      } catch (e) { alert('No se pudo guardar: ' + e.message); }
    });

    /* ---------------- carga del .txt ---------------- */
    const fa = $('fi-archivo');
    if (fa) {
      fa.addEventListener('change', async () => {
        est.lectura = null; $('fi-guardar').disabled = true;
        const todas = [], errores = [];
        for (const f of fa.files) { const r = F.leerTxt(await f.text()); r.fichadas.forEach(x => todas.push({ ...x, lote: f.name })); r.errores.forEach(e => errores.push(f.name + ' línea ' + e.linea)); }
        if (!todas.length) { estado('No encontré fichadas válidas' + (errores.length ? ' (' + errores.length + ' líneas con error)' : '') + '.', 'mal'); return; }
        const fs = todas.map(x => x.fecha).sort(), legs = new Set(todas.map(x => x.legajo));
        est.lectura = todas; $('fi-guardar').disabled = false;
        estado('Leí ' + todas.length + ' fichadas de ' + legs.size + ' personas, del ' + fs[0].split('-').reverse().join('/') + ' al ' + fs[fs.length - 1].split('-').reverse().join('/') + (errores.length ? ' · ' + errores.length + ' líneas con error (se ignoran)' : '') + '. Apretá «Guardar fichadas».', errores.length ? 'av' : 'ok');
      });
      $('fi-guardar').addEventListener('click', async () => {
        if (!est.lectura) return; $('fi-guardar').disabled = true; estado('Guardando…');
        try {
          let nuevas = 0;
          for (let i = 0; i < est.lectura.length; i += 500) {
            const lote = est.lectura.slice(i, i + 500).map(x => ({ legajo: x.legajo, fecha: x.fecha, hora: x.hora, codigo: x.codigo, reloj: x.reloj || 'NEXOF', origen: 'tango', lote: x.lote }));
            const { data, error } = await sb.from('rrhh_fichadas').upsert(lote, { onConflict: 'legajo,fecha,hora,origen', ignoreDuplicates: true }).select('id');
            if (error) throw new Error(error.message); nuevas += (data || []).length;
          }
          estado('Listo: ' + nuevas + ' fichadas nuevas guardadas, ' + (est.lectura.length - nuevas) + ' ya estaban.', 'ok');
          const fs = est.lectura.map(x => x.fecha).sort(); est.lectura = null; fa.value = '';
          $('fi-mes').value = fs[fs.length - 1].slice(0, 7); $('fi-q').value = Number(fs[fs.length - 1].slice(8, 10)) <= 15 ? '1' : '2'; cargar();
        } catch (e) { estado('No pude guardar: ' + e.message, 'mal'); $('fi-guardar').disabled = false; }
      });
    }

    /* ---------------- exportar ---------------- */
    function descargar(nombre, contenido, tipo) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([contenido], { type: tipo })); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    /** Días con las extras NO aprobadas (0 min): en el .txt la salida va como el fin del tramo normal, para que Tango no calcule la extra. La fichada real queda guardada. */
    /** Qué salida lleva el .txt de un día cuando no coincide con la real: extras no aprobadas (0) → fin del horario normal; aprobadas en parte → la salida que deja justo esos minutos. null = va la real. */
    function txtDe(p) {
      if (!p || p.aprob50 == null || p.aprob100) return null;
      const cfg = est.legajos.get(p.legajo) || {}, op = { fecha: p.fecha, horas: p.horas, horario: cfg.horario ? est.horarios.get(cfg.horario) : null, unidad: cfg.unidad || 30, feriado: esFer(p.legajo, p.fecha) };
      return p.aprob50 === 0 ? F.salidaSinExtras(op) : F.salidaParaExtras(op, p.aprob50);
    }
    function salidasAjustadas() {
      const out = new Map();
      for (const p of est.partes) { const r = txtDe(p); if (r) out.set(p.legajo + '|' + p.fecha, { ...r, legajo: p.legajo, fecha: p.fecha }); }
      return out;
    }
    $('fi-txt').addEventListener('click', async () => {
      const ef = est.fichadas.filter(f => !f.anulada).map(f => ({ fecha: f.fecha, hora: f.hora, codigo: f.codigo, reloj: f.reloj, legajo: f.legajo }));
      if (!ef.length) { alert('No hay fichadas en este período.'); return; }
      const aj = salidasAjustadas();
      for (const [k, a] of aj) { const del_dia = ef.filter(f => f.legajo + '|' + f.fecha === k).sort((x, y) => x.hora.localeCompare(y.hora)); if (del_dia.length > 1) del_dia[del_dia.length - 1].hora = a.hora; }
      const parciales = est.partes.filter(p => !aj.has(p.legajo + '|' + p.fecha) && (p.aprob50 != null || p.aprob100 != null) && ((p.aprob50 || 0) + (p.aprob100 || 0)) > 0 && ((p.aprob50 || 0) + (p.aprob100 || 0)) < ((p.pagado['EXTRA 50%'] || 0) + (p.pagado['EXTRA 100%'] || 0)) && !p.marcas.includes('feriado') && ![0, 6].includes(new Date(p.fecha + 'T12:00:00').getDay()));
      const pend = pendientes().filter(p => p.clase === 'revisar').length;
      if (pend && !window.confirm('Hay ' + pend + ' partes por revisar sin resolver. ¿Descargar igual?')) return;
      try {   // previsiones autorizadas (y vacaciones) que todavía no se cargaron en Tango para este período: sin eso Tango marca anomalías
        const PV = root.RRHHPrevisiones, [pd, ph] = rango();
        if (PV) {
          const [av, vac] = await Promise.all([
            sb.from('rrhh_avisos_ausencia').select('id,legajo,fecha,hora_desde,hora_hasta,motivo,tango_cargado_en').eq('estado', 'autorizada').is('tango_cargado_en', null).gte('fecha', pd).lte('fecha', ph),
            sb.from('rrhh_vac_pedidos').select('id,legajo,desde,hasta,dias,novedades_generadas_en').eq('estado', 'aprobado').is('novedades_generadas_en', null).gte('hasta', pd).lte('desde', ph)]);
          if (!av.error && !vac.error) { const aviso = PV.avisoAntesDelTxt(PV.pendientes((av.data || []).map(PV.deAviso).concat((vac.data || []).map(PV.deVacaciones)))); if (aviso && !window.confirm(aviso)) return; }
        }
      } catch (e) { /* si no se pudo consultar, se descarga igual */ }
      const [d, h] = rango(); descargar('fichadas_depuradas_' + d.replace(/-/g, '') + '_' + h.replace(/-/g, '') + '.txt', F.armarTxt(ef), 'text/plain;charset=utf-8');
      if (aj.size || parciales.length) setTimeout(() => alert((aj.size ? 'En ' + aj.size + ' días la salida se ajustó a lo autorizado (fin del horario, o la que deja justo las extras aprobadas); la fichada real queda guardada en la app:\n'
        + [...aj.values()].slice(0, 12).map(a => '· legajo ' + a.legajo + ' · ' + a.fecha.split('-').reverse().slice(0, 2).join('/') + ': ' + a.real + ' → ' + a.hora).join('\n') + (aj.size > 12 ? '\n… y ' + (aj.size - 12) + ' más.' : '') : '')
        + (parciales.length ? (aj.size ? '\n\n' : '') + parciales.length + ' días tienen extras aprobadas solo en parte: en el archivo la salida va como la real, así que Tango va a calcular todas las extras de esos días. Revisalos a mano.' : '')), 300);
    });
    $('fi-xlsx').addEventListener('click', () => {
      if (est.vista === 'calendario') {
        const { fechas, filas } = calendarioFiltrado();
        const aoa = [['Legajo', 'Persona', ...fechas.map(f => { const d = new Date(f + 'T12:00:00'); return DIAS3[d.getDay()] + ' ' + d.getDate(); }), 'Normal (h)', 'Feriado (h)', 'Extra 50 % (h, recibo)', 'Licencias (h)', 'Ausentismo (h)', 'Extra 100 % (h, recibo)', 'Sáb/Dom/Feriado (h, efectivo)']].concat(filas.map(r => [r.legajo, r.persona,
          ...r.celdas.map(x => (x ? [x.c.texto, x.c.extras, x.c.menos].filter(Boolean).join(' ') : '')), r.resumen ? horasTxt(r.resumen.normalMin) : '', horasTxt(r.fer), horasTxt(r.sem50), horasTxt(r.ausJust), horasTxt(r.ausInj), horasTxt(r.sem100), horasTxt(r.efectivo)]));
        const wbc = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wbc, XLSX.utils.aoa_to_sheet(aoa), 'Calendario'); XLSX.writeFile(wbc, 'calendario_fichadas.xlsx'); return;
      }
      const g = est.vista === 'partes' ? est.grid : est.vista === 'extras' ? est.gridEx : est.vista === 'anomalias' ? est.gridAn : est.vista === 'contra' ? est.gridCo : est.gridRes; if (!g) return; let fl = g.filtradas(); const cols = est.columnas;
      // «Partes por día» arranca filtrado en «Solo lo que necesita mi decisión»: ese archivo NO trae los días normales. Se avisa y se ofrece exportar todos.
      if (est.vista === 'partes' && est.filtro !== 'todos' && est.partes.length > filas().length && window.confirm('El filtro «Mostrar» deja ver solo ' + filas().length + ' de ' + est.partes.length + ' partes: los días normales (sin novedades) NO van en el archivo.\n\nAceptar = exportar TODOS los ' + est.partes.length + ' partes del período.\nCancelar = exportar solo los que se ven.')) fl = est.partes.slice();
      const aoa = [cols.map(c => String(c.titulo).replace(/\n/g, ' ')), ...fl.map(f => cols.map(c => { const v = c.texto ? c.texto(f) : f[c.k]; return v == null ? '' : v; }))];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), est.vista === 'partes' ? 'Partes' : est.vista === 'extras' ? 'Extras' : est.vista === 'anomalias' ? 'Anomalias' : est.vista === 'contra' ? 'Contra RRHH' : 'Resumen'); XLSX.writeFile(wb, est.vista === 'contra' ? 'fichadas_contra_RRHH.xlsx' : est.vista === 'partes' ? 'partes_diarios.xlsx' : est.vista === 'extras' ? 'extras.xlsx' : est.vista === 'anomalias' ? 'anomalias.xlsx' : 'resumen_del_periodo.xlsx');
    });
    $('fi-log').addEventListener('click', () => {
      const m = est.partes.filter(p => p.cambios.modificado);
      if (!m.length) { alert('No hay cambios en este período.'); return; }
      const aoa = [['Fecha', 'Legajo', 'Persona', 'Fichadas de Tango (antes)', 'Fichadas ahora', 'Qué cambió']].concat(m.map(p => [p.fecha.split('-').reverse().join('/'), p.legajo, p.persona, p.antesHoras.join(' · ') || 'sin fichadas', p.horas.join(' · ') || 'sin fichadas', p.cambios.lineas.join('\n')]));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Cambios'); XLSX.writeFile(wb, 'registro_de_cambios_fichadas.xlsx');
    });
    ['fi-mes', 'fi-q'].forEach(id => $(id).addEventListener('change', () => { est.abierto = null; $('fi-panel').innerHTML = ''; cargar(); }));
    $('fi-filtro').addEventListener('change', ev => { est.filtro = ev.target.value; if (est.vista === 'partes' && est.grid) est.grid.render(filas()); });
    cargar();
  }

  root.RRHHVistaFichadas = { montar };
})(typeof self !== 'undefined' ? self : this);
