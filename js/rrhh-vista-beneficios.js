/* ==========================================================================
   RRHH · pantalla «Beneficios»: Combo Hogar, cochera, viáticos, OSDE, monotributo, adicionales y los que se agreguen.
   Sub-solapas: «Resumen» (una fila por persona y una columna por beneficio, con totales) y una por beneficio (Combo Hogar: valor del mes + quién lo usa/bonificado; el resto: quién lo cobra e importe a mano).
   Se monta con RRHHVistaBeneficios.montar({ sb, $main, esc, PERM, XLSX, Ben: RRHHBeneficios, Tabla, titulo }). Sección «costos». Necesita sql/rrhh_52_beneficios.sql.
   El impacto de cada persona (negativo = se le descuenta, positivo = se le paga) alimenta la «Liquidación» de efectivo mensualizados. Un mes sin guardar muestra como propuesta lo del último guardado.
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/'), mmc = m => m.slice(5, 7) + '/' + m.slice(2, 4);
  const num2 = n => (n == null || !isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const ars = n => (n == null || !isFinite(n) ? '' : '$' + num2(n));                   // moneda con dos decimales (el signo negativo va después del $: $-50.000,00)
  /** Lo que se tipea en un campo de importe: «100000», «100.000,50», «100000,5» o «100000.5» → número (o null si está vacío / no se entiende). */
  function aMonto(t) {
    let x = String(t == null ? '' : t).trim().replace(/[$\s]/g, ''); if (x === '') return null;
    if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.'); else if (/^\d+\.\d{1,2}$/.test(x)) { /* punto decimal */ } else x = x.replace(/\./g, '');
    const n = Number(x); return Number.isFinite(n) ? n : null;
  }
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  const nomCorto = n => String(n).replace(/\s+-\s+.*$/, '');                 // «Viáticos - Transporte Público» → «Viáticos»
  const INPUT = 'border:2px solid #1a73e8;border-radius:4px;padding:3px 6px;background:#fff';
  async function traerTodo(sb, tabla, columnas, orden) {
    const out = [];
    for (let d = 0; ; d += 1000) {
      const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select(columnas)).range(d, d + 999); if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Ben: B, Tabla, titulo, Efm: E, grupoFijo } = ctx;
    titulo(grupoFijo === 'ope' ? 'Efectivo operarios' : grupoFijo === 'mens' ? 'Efectivo mensualizados' : 'Beneficios', 'Beneficios ' + (grupoFijo === 'ope' ? 'de operarios' : grupoFijo === 'mens' ? 'de mensualizados' : '') + ': Combo Hogar, cochera, viáticos, OSDE, monotributo y adicionales: quién y cuánto, mes a mes');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los beneficios hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), puede = PERM.editar.has('costos'), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { beneficios: [], valores: [], usos: [], emp: [], escCat: [], mes: mesHoy, res: null, grid: null, sucio: false, sub: 'resumen', soloCon: true, grupo: grupoFijo || 'mens', gr: new Map() };
    $main.innerHTML = '<div id="be-fijo" style="position:sticky;top:0;z-index:15;background:var(--bg,#eceae1);padding-bottom:4px"><div class="barra"><label>Mes <select id="be-mes"></select></label><label>Grupo <select id="be-grupo"><option value="mens">Mensualizados</option><option value="ope">Operarios</option></select></label><span class="sp"></span>'
      + (puede ? '<button type="button" class="btn" id="be-guardar" disabled>Guardar mes</button>' : '') + (puede ? '<button type="button" class="btn sec" id="be-copart" title="Carga Combo Hogar, Justino, Cochera, Viáticos, SAC y Adicionales desde los Excel de Copar">Importar de Copar</button> ' : '') + '<button type="button" class="btn sec" id="be-xlsx">Exportar a Excel</button></div>'
      + '<div class="barra" id="be-tabs" style="margin:6px 0"></div><div class="est" id="be-msg" style="margin:6px 0"></div><div id="be-cab"></div></div><div id="be-copart-c"></div><div id="be-tabla"></div><div id="be-pie"></div>'
      + '<p class="nota">Un mes sin guardar muestra como propuesta lo del último mes guardado; tocá «Guardar mes» para que valga. '
      + '<b>Combo Hogar</b>: un valor por mes y una casilla «Usa» por persona («Bonificado» = lo usa y no lo paga). <b>SAC</b>: tildá a quién le corresponde; se paga el 50% de su copar del mes. '
      + '<b>Los demás</b>: tildá a la persona y escribí su importe. El impacto es lo que se descuenta (−) o se paga (+) en la «Liquidación».</p>';
    const msg = (t, c) => { const e = $('be-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const marcarSucio = v => { est.sucio = v; const b = $('be-guardar'); if (b) b.disabled = !v; if (v) msg('Hay cambios sin guardar en ' + mmy(est.mes) + '.', 'warn'); };

    function meses() {
      const s = new Set([mesHoy, est.mes]); est.valores.forEach(v => s.add(v.periodo));
      for (let i = 0, d = new Date(hoy.getFullYear(), hoy.getMonth(), 1); i < 36; i++, d.setMonth(d.getMonth() - 1)) s.add(d.getFullYear() + '-' + pad(d.getMonth() + 1));
      return [...s].sort().reverse();
    }
    function pintarMeses() { $('be-mes').innerHTML = meses().map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join(''); }
    async function cargar() {
      msg('Cargando…');
      try {
        est.beneficiosTodos = await traerTodo(sb, 'rrhh_beneficio', 'id,nombre,signo,modo,activo,orden', ['orden', 'id']);
        est.valoresTodos = await traerTodo(sb, 'rrhh_beneficio_mes', 'beneficio_id,periodo,valor,grupo', ['periodo', 'beneficio_id']);
        try { est.usosTodos = await traerTodo(sb, 'rrhh_beneficio_uso', 'beneficio_id,periodo,legajo,importe,bonificado,nota', ['periodo', 'beneficio_id', 'legajo']); est.conNota = true; }
        catch (e) { est.conNota = false; est.usosTodos = await traerTodo(sb, 'rrhh_beneficio_uso', 'beneficio_id,periodo,legajo,importe,bonificado', ['periodo', 'beneficio_id', 'legajo']); }   // sin sql/rrhh_93_beneficio_uso_nota.sql todavía
        est.emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo', ['legajo']);
        est.escCat = []; try { est.emp = (await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo,tipo_pago', ['legajo'])).map(e => ({ legajo: e.legajo, nombre: e.nombre, activo: e.activo, categoria: e.categoria_escala || e.categoria_recibo || '', jornalizado: e.tipo_pago === 'jornalizado' })); est.gr = new Map(est.emp.map(e => [Number(e.legajo), e.jornalizado ? 'Operario' : 'Mensualizado'])); est.escCat = await traerTodo(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo']); } catch (e) { /* sin escala: el SAC queda en cero */ }
      } catch (e) { msg('No pude cargar: ' + e.message + ' (¿ya corriste sql/rrhh_52_beneficios.sql y sql/rrhh_82_beneficio_grupo.sql?)', 'mal'); return; }
      est.empTodos = est.emp; if (!est.gr.size) est.gr = new Map(est.emp.map(e => [Number(e.legajo), 'Mensualizado']));
      pintarMeses(); recalcular(); marcarSucio(false); msg('');
    }
    /** Cada grupo (mensualizados / operarios) tiene sus propios beneficios del mes: se recorta todo lo cargado al grupo elegido. */
    function delGrupoDatos() { const g = B.porGrupo({ grupo: est.grupo, valores: est.valoresTodos, usos: est.usosTodos, beneficios: est.beneficiosTodos, gr: est.gr }); est.valores = g.valores; est.usos = g.usos; est.beneficios = g.beneficios; est.legajosGrupo = g.legajos; est.emp = est.empTodos.filter(e => (est.gr.get(Number(e.legajo)) === (est.grupo === 'ope' ? 'Operario' : 'Mensualizado'))); }
    function recalcular() { delGrupoDatos(); est.res = B.armar({ periodo: est.mes, beneficios: est.beneficios, valores: est.valores, usos: est.usos, emp: est.emp, copar: E ? E.coparMes(est.emp, est.escCat, est.mes) : new Map() }); if (est.sub !== 'resumen' && !est.res.beneficios.some(b => String(b.id) === est.sub)) est.sub = 'resumen'; pintar(); }

    /** Historia del beneficio: valor por mes (uniforme) o total pagado por mes (individual), de los meses guardados. */
    function historia(b) {
      const meses = [...new Set(est.valores.filter(v => Number(v.beneficio_id) === b.id).map(v => v.periodo))].sort().slice(-12);
      if (!meses.length) return 'Todavía no hay meses guardados.';
      return meses.map(m => {
        if (b.modo === 'sac') return '<span style="white-space:nowrap;' + (m === est.mes ? 'font-weight:700' : '') + '">' + mmc(m) + ' ' + est.usos.filter(u => Number(u.beneficio_id) === b.id && u.periodo === m).length + ' pers.</span>';
        const v = b.modo === 'individual' ? est.usos.filter(u => Number(u.beneficio_id) === b.id && u.periodo === m).reduce((s, u) => s + Number(u.importe || 0), 0) : Number((est.valores.find(x => Number(x.beneficio_id) === b.id && x.periodo === m) || {}).valor || 0);
        return '<span style="white-space:nowrap;' + (m === est.mes ? 'font-weight:700' : '') + '">' + mmc(m) + ' ' + ars(v) + '</span>';
      }).join(' · ');
    }
    function pintarTabs() {
      const r = est.res, t = [['resumen', 'Resumen']].concat(r.beneficios.map(b => [String(b.id), nomCorto(b.nombre)]));
      $('be-tabs').innerHTML = t.map(x => '<button type="button" class="btn' + (x[0] === est.sub ? '' : ' sec') + '" data-sub="' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join(' ');
    }
    const delGrupo = rows => (est.grupo === 'todos' ? rows : rows.filter(f => est.gr.get(Number(f.legajo)) === (est.grupo === 'ope' ? 'Operario' : 'Mensualizado')));
    const colPersona = () => [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 46, texto: f => String(f.legajo), valor: f => f.legajo },
      { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>', valor: f => f.nombre },
      { k: 'grupo', titulo: 'Grupo', cls: 'izq', min: 56, texto: f => (est.gr.get(Number(f.legajo)) === 'Operario' ? 'Oper.' : est.gr.get(Number(f.legajo)) === 'Mensualizado' ? 'Mens.' : ''), html: f => '<span title="' + esc(est.gr.get(Number(f.legajo)) || 'sin padrón') + '">' + (est.gr.get(Number(f.legajo)) === 'Operario' ? 'Oper.' : est.gr.get(Number(f.legajo)) === 'Mensualizado' ? 'Mens.' : '') + '</span>', valor: f => est.gr.get(Number(f.legajo)) || '' }];

    function pintarResumen() {
      const r = est.res, bs = r.beneficios;
      $('be-cab').innerHTML = '<div class="barra" style="margin:4px 0"><label><input type="checkbox" id="be-solo"' + (est.soloCon ? ' checked' : '') + '> Solo personas con algún beneficio</label></div>'
        + '<div style="font-size:12px;color:#a15c00">' + (bs.some(b => !b.guardado) ? '● ' + esc(mmy(est.mes)) + ' sin guardar' + (bs.find(b => !b.guardado && b.base) ? ' (propuesta de ' + esc(mmy(bs.find(b => !b.guardado && b.base).base)) + ')' : '') + ': tocá «Guardar mes». ' : '')
        + r.avisos.filter(a => !/^Sin guardar para/.test(a)).map(a => '⚠ ' + esc(a)).join(' ') + '</div>';
      const cols = colPersona();
      for (const b of bs) cols.push({ k: 'b' + b.id, titulo: nomCorto(b.nombre).replace(/ /, '\n'), tipo: 'n', min: 98, texto: f => (f.marcas[b.id] ? ars(B.aporte(b, f)) : ''), valor: f => (f.marcas[b.id] ? B.aporte(b, f) : null) });
      cols.push({ k: 'impacto', titulo: 'Impacto', tipo: 'n', min: 100, texto: f => ars(f.impacto), valor: f => f.impacto });
      cols.forEach(c => { c.fijo = true; });
      const filas = delGrupo(est.soloCon ? r.filas.filter(f => bs.some(b => f.marcas[b.id])) : r.filas);
      est.grid = Tabla.crear({ el: $('be-tabla'), id: 'beneficios-resumen-v3', columnas: cols, esc, compacta: true, vacio: 'No hay personas con beneficios en este mes.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : c.k === 'impacto' ? ars(rows.reduce((s, f) => s + f.impacto, 0)) : c.k[0] === 'b' ? ars(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)) : '')) });
      est.grid.render(filas);
    }
    function pintarBeneficio(b) {
      const r = est.res, sac = b.modo === 'sac', uni = b.modo === 'uniforme';
      $('be-cab').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:2"><b>' + esc(b.nombre) + '</b> <span style="color:#5f6368">(' + (b.signo < 0 ? 'se descuenta' : 'se paga a la persona') + ' · ' + (sac ? 'se tilda a quién le corresponde: 50% de su copar del mes' : uni ? 'mismo valor para todos, algunos bonificados' : 'se carga a mano, importe por persona') + ')</span>'
        + (uni ? '<br><b>Valor de ' + esc(mmy(est.mes)) + '</b> <input type="text" inputmode="decimal" data-bv="' + b.id + '" value="' + (b.valor ? num2(b.valor) : '') + '" placeholder="$0,00" style="width:120px;text-align:right;' + INPUT + '"' + (puede ? '' : ' disabled') + '>' : '')
        + (puede ? ' <button type="button" class="btn sec" data-bt="' + b.id + '" data-v="1">Tildar a los filtrados</button> <button type="button" class="btn sec" data-bt="' + b.id + '" data-v="0">Quitar a los filtrados</button>' : '')
        + '<br>Total del mes: <b>' + ars(r.totales.porBeneficio[b.id]) + '</b>' + (b.guardado ? '' : ' <span style="color:#a15c00" title="' + esc(b.base ? 'Propuesta con lo de ' + mmy(b.base) : 'No hay nada de ningún mes anterior') + '">● sin guardar</span>')
        + '<br><span style="color:#5f6368">' + (uni ? 'Valor por mes: ' : sac ? 'SAC por mes (personas tildadas): ' : 'Total pagado por mes: ') + historia(b) + '</span></div></div>';
      const cols = colPersona();
      cols.push({ k: 'usa', titulo: 'Usa', cls: 'izq', min: 48, texto: f => (f.marcas[b.id] ? 'Sí' : 'No'), valor: f => (f.marcas[b.id] ? 1 : 0),
        html: f => '<input type="checkbox" data-bf="' + b.id + '" data-l="' + f.legajo + '"' + (f.marcas[b.id] ? ' checked' : '') + (puede ? '' : ' disabled') + ' title="' + esc(b.nombre) + '">' });
      if (uni) cols.push({ k: 'boni', titulo: 'Boni-\nficado', cls: 'izq', min: 60, texto: f => (f.marcas[b.id] ? (f.bonif[b.id] ? 'Sí' : 'No') : ''), valor: f => (f.bonif[b.id] ? 1 : 0),
        html: f => '<input type="checkbox" data-bb="' + b.id + '" data-l="' + f.legajo + '"' + (f.bonif[b.id] ? ' checked' : '') + (puede ? '' : ' disabled') + ' title="Bonificado: lo usa y no lo paga">' });
      else if (sac) cols.push({ k: 'copar', titulo: 'Copar\ndel mes', tipo: 'n', min: 104, texto: f => (f.copar ? ars(f.copar) : ''), valor: f => f.copar || null });
      else cols.push({ k: 'imp', titulo: 'Importe', tipo: 'n', min: 126, texto: f => (f.marcas[b.id] ? ars(f.importes[b.id]) : ''), valor: f => (f.marcas[b.id] ? f.importes[b.id] : null),
        html: f => (f.marcas[b.id] ? '<input type="text" inputmode="decimal" data-bi="' + b.id + '" data-l="' + f.legajo + '" value="' + (f.importes[b.id] ? num2(f.importes[b.id]) : '') + '" placeholder="$0,00" style="width:112px;text-align:right;' + INPUT + '"' + (puede ? '' : ' disabled') + '>' : '') });
      if (!uni && !sac && est.conNota) cols.push({ k: 'nota', titulo: 'Nota', cls: 'izq', min: 150, texto: f => (f.marcas[b.id] ? (f.notas[b.id] || '') : ''), valor: f => (f.notas[b.id] || ''),
        html: f => (f.marcas[b.id] ? '<input type="text" maxlength="200" data-bn="' + b.id + '" data-l="' + f.legajo + '" value="' + esc(f.notas[b.id] || '') + '" placeholder="(nota)" style="width:140px;' + INPUT + '"' + (puede ? '' : ' disabled') + '>' : '') });
      cols.push({ k: 'aporte', titulo: 'Impacto', tipo: 'n', min: 104, texto: f => (f.marcas[b.id] ? ars(B.aporte(b, f)) : ''), valor: f => (f.marcas[b.id] ? B.aporte(b, f) : null) });
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('be-tabla'), id: 'beneficios-' + b.id + '-v3', columnas: cols, esc, compacta: true, vacio: 'No hay personas en el padrón.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : c.k === 'usa' ? String(rows.filter(f => f.marcas[b.id]).length) : c.k === 'boni' ? String(rows.filter(f => f.bonif[b.id]).length) : c.k === 'copar' ? ars(rows.reduce((s, f) => s + (f.copar || 0), 0)) : (c.k === 'imp' || c.k === 'aporte') ? ars(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)) : '')) });
      est.grid.render(delGrupo(r.filas));
    }
    /** La parte de arriba (menú, mes, solapas y cabecera) queda siempre a la vista: se pega debajo de la barra del título y de las solapas del contenedor; la tabla ocupa el resto de la pantalla. */
    function fijarArriba() {
      const fijo = $('be-fijo'); if (!fijo) return;
      const tb = document.querySelector('.topbar'), em = document.getElementById('em-tabs'), arriba = (tb ? tb.offsetHeight : 0) + (em ? em.offsetHeight + 8 : 0);
      fijo.style.top = arriba + 'px';
      const w = $('be-tabla').querySelector('.tblwrap'); if (w) w.style.maxHeight = 'calc(100vh - ' + (arriba + fijo.offsetHeight + 56) + 'px)';
    }
    window.addEventListener('resize', fijarArriba);
    function pintar() {
      pintarTabs(); const b = est.sub === 'resumen' ? null : est.res.beneficios.find(x => String(x.id) === est.sub);
      if (b) pintarBeneficio(b); else pintarResumen();
      const n = $('be-pie'); if (n) n.innerHTML = ''; fijarArriba();
      const g = $('be-guardar'); if (g) g.disabled = !(est.sucio || est.res.beneficios.some(x => !x.guardado));
      if (puede && est.sub === 'resumen') $('be-pie').innerHTML = '<div class="barra" style="margin:8px 0"><input id="be-nuevo-n" type="text" maxlength="60" placeholder="Nuevo beneficio (ej. Gimnasio)" style="min-width:200px"> <select id="be-nuevo-s"><option value="1">Se paga a la persona</option><option value="-1">Se descuenta a la persona</option></select> <select id="be-nuevo-m"><option value="individual">Importe por persona</option><option value="uniforme">Mismo valor para todos</option></select> <button type="button" class="btn sec" id="be-nuevo-b">Agregar beneficio</button></div>';
    }

    if (grupoFijo) { $('be-grupo').value = grupoFijo; $('be-grupo').closest('label').style.display = 'none'; }      // cada solapa de efectivo trabaja solo su grupo
    $('be-grupo').addEventListener('change', ev => {
      if (est.sucio && !confirm('Hay cambios sin guardar en ' + mmy(est.mes) + '. Si cambiás de grupo se pierden. ¿Seguir?')) { ev.target.value = est.grupo; return; }
      est.grupo = ev.target.value; est.sub = 'resumen'; recalcular(); marcarSucio(false); msg('');
    });
    $('be-mes').addEventListener('change', async ev => {
      if (est.sucio && !confirm('Hay cambios sin guardar en ' + mmy(est.mes) + '. Si cambiás de mes se pierden. ¿Seguir?')) { ev.target.value = est.mes; return; }
      est.mes = ev.target.value; recalcular(); marcarSucio(false); msg('');
    });
    $main.addEventListener('focusin', ev => { if (ev.target.matches && ev.target.matches('input[data-bi],input[data-bv]')) ev.target.select(); });
    $('be-tabs').addEventListener('click', ev => { const t = ev.target.closest('[data-sub]'); if (!t) return; est.sub = t.dataset.sub; pintar(); });
    const tocar = (b, f) => { b.guardado = false; if (f) f.impacto = B.impactoDe(f, est.res.beneficios); else est.res.filas.forEach(x => { x.impacto = B.impactoDe(x, est.res.beneficios); }); est.res.totales = B.totalesDe(est.res.filas, est.res.beneficios); pintar(); marcarSucio(true); };
    $('be-cab').addEventListener('change', ev => {
      if (ev.target.id === 'be-solo') { est.soloCon = ev.target.checked; pintar(); return; }
      const id = ev.target.dataset && ev.target.dataset.bv; if (!id || !puede) return;
      const b = est.res.beneficios.find(x => String(x.id) === id), v = aMonto(ev.target.value);
      if (v == null || v < 0) { ev.target.value = b.valor ? num2(b.valor) : ''; return; }
      b.valor = Math.round(v * 100) / 100; tocar(b, null);
    });
    $('be-cab').addEventListener('click', ev => {
      const t = ev.target.closest && ev.target.closest('[data-bt]'); if (!t || !puede || !est.grid) return;
      const b = est.res.beneficios.find(x => String(x.id) === t.dataset.bt), poner = t.dataset.v === '1';
      for (const f of est.grid.filtradas()) { f.marcas[b.id] = poner; if (!poner) f.bonif[b.id] = false; else if (b.modo === 'individual' && !(f.importes[b.id] > 0)) f.importes[b.id] = B.importeSugerido(est.usos, b.id, f.legajo, est.mes); }
      tocar(b, null);
    });
    $('be-tabla').addEventListener('change', ev => {
      const t = ev.target, d = t.dataset || {}, id = d.bf || d.bb || d.bi || d.bn; if (!id || !puede) return;
      const f = est.res.filas.find(x => String(x.legajo) === d.l), b = est.res.beneficios.find(x => String(x.id) === id); if (!f || !b) return;
      if (d.bn) { f.notas[id] = t.value.trim(); tocar(b, f); return; }
      if (d.bf) { f.marcas[id] = t.checked; if (!t.checked) f.bonif[id] = false; else if (b.modo === 'individual' && !(f.importes[id] > 0)) f.importes[id] = B.importeSugerido(est.usos, b.id, f.legajo, est.mes); }
      else if (d.bb) { f.bonif[id] = t.checked; if (t.checked) f.marcas[id] = true; }
      else { const v = aMonto(t.value); if (v == null || v < 0) { t.value = f.importes[id] ? num2(f.importes[id]) : ''; return; } f.importes[id] = Math.round(v * 100) / 100; f.marcas[id] = true; }
      tocar(b, f);
    });
    if (puede) {
      $('be-guardar').addEventListener('click', async () => {
        const g = B.paraGuardar(est.res, est.mes), ids = g.valores.map(v => v.beneficio_id); if (!ids.length) return;
        msg('Guardando…'); $('be-guardar').disabled = true;
        try {
          let e = (await sb.from('rrhh_beneficio_mes').upsert(g.valores.map(v => Object.assign({}, v, { grupo: est.grupo })), { onConflict: 'beneficio_id,periodo,grupo' })).error; if (e) throw e;
          if (est.legajosGrupo.length) { e = (await sb.from('rrhh_beneficio_uso').delete().eq('periodo', est.mes).in('beneficio_id', ids).in('legajo', est.legajosGrupo)).error; if (e) throw e; }   // solo las personas de este grupo
          for (let i = 0; i < g.usos.length; i += 500) { e = (await sb.from('rrhh_beneficio_uso').insert(g.usos.slice(i, i + 500))).error; if (e) throw e; }
        } catch (e) { msg('No pude guardar: ' + e.message + '. Volvé a tocar «Guardar mes» (los tildes se reescriben completos).', 'mal'); $('be-guardar').disabled = false; return; }
        await cargar(); msg('Guardado ' + mmy(est.mes) + '.', 'ok');
      });
      $('be-copart').addEventListener('click', async () => {
        const c = $('be-copart-c'); if (c.innerHTML) { c.innerHTML = ''; return; }   // segundo clic = cerrar
        if (!root.RRHHVistaBeneficiosCopart || !root.RRHHBeneficiosCopart) { msg('Falta cargar el importador de Copar: recargá la página.', 'mal'); return; }
        await root.RRHHVistaBeneficiosCopart.montar({ sb, $el: c, esc, XLSX, Cop: root.RRHHBeneficiosCopart, alTerminar: cargar }); c.scrollIntoView({ block: 'nearest' });
      });
      $('be-pie').addEventListener('click', async ev => {
        if (!ev.target.closest('#be-nuevo-b')) return;
        const n = $('be-nuevo-n').value.trim(); if (!n) { msg('Escribí el nombre del beneficio.', 'warn'); return; }
        if (est.sucio && !confirm('Hay cambios sin guardar; al agregar el beneficio se pierden. ¿Seguir?')) return;
        const { error } = await sb.from('rrhh_beneficio').insert({ nombre: n, signo: Number($('be-nuevo-s').value), modo: $('be-nuevo-m').value, orden: est.beneficios.length + 1 });
        if (error) { msg('No pude agregarlo: ' + (/duplicate|unique/i.test(error.message) ? 'ya existe un beneficio con ese nombre.' : error.message), 'mal'); return; }
        await cargar(); msg('Beneficio «' + n + '» agregado: tiene su solapa. Poné su valor (o el importe de cada persona) y tildá a quienes lo usan.', 'ok');
      });
    }
    $('be-xlsx').addEventListener('click', () => {
      if (!est.grid) return; const bs = est.res.beneficios, filas = est.grid.filtradas(), b = est.sub === 'resumen' ? null : bs.find(x => String(x.id) === est.sub); let aoa, hoja;
      if (!b) { aoa = [['Legajo', 'Persona'].concat(bs.map(x => x.nombre), ['Impacto $'])].concat(filas.map(f => [f.legajo, f.nombre].concat(bs.map(x => (f.marcas[x.id] ? B.aporte(x, f) : '')), [f.impacto]))); hoja = 'Beneficios'; }
      else { aoa = [['Legajo', 'Persona', 'Usa', b.modo === 'sac' ? 'Copar del mes $' : b.modo === 'individual' ? 'Importe $' : 'Bonificado', 'Impacto $']].concat(filas.map(f => [f.legajo, f.nombre, f.marcas[b.id] ? 'Sí' : 'No', b.modo === 'sac' ? f.copar : b.modo === 'individual' ? (f.marcas[b.id] ? f.importes[b.id] : '') : (f.marcas[b.id] ? (f.bonif[b.id] ? 'Sí' : 'No') : ''), f.marcas[b.id] ? B.aporte(b, f) : ''])); hoja = nomCorto(b.nombre).slice(0, 28); }
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), hoja); XLSX.writeFile(wb, 'beneficios_' + (b ? nomCorto(b.nombre).toLowerCase().replace(/\W+/g, '_') + '_' : '') + est.mes + '.xlsx');
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaBeneficios = api;
})(typeof self !== 'undefined' ? self : this);
