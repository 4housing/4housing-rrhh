/* ==========================================================================
   RRHH · pantalla «Bonos», con tres solapas: Bono de Producción, Bono de Montaje y Bono de Postventa. En cada una: bonos de proyecto
   (histórico) por bono, por proyecto y por persona, y lo liquidado por mes.
   Se monta con RRHHVistaBonos.montar({ sb, $main, esc, PERM, XLSX, Bonos, Calc, Tabla, titulo, Pedidos, VistaPedidos }).
   En Montaje y Postventa suma la vista «Pedidos» (supervisor → RRHH → conformidad): ver js/rrhh-vista-bonos-pedidos.js.
   El libro (BONOS_AAAA-AAAA.xlsx) se lee en el navegador; solo se envían bonos e importes por legajo (sin nombres de personas).
   Ver: sección «costos». Cargar el libro: Editar en «costos». «Liquidado por mes» además pide Ver en «liquidación».
   ========================================================================== */
(function (root) {
  'use strict';

  const N0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  const num = n => (n == null || Number.isNaN(n) ? '—' : N0.format(n));
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const nombreMes = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? MESES[+m[2] - 1] + ' ' + m[1] : (p || '—'); };

  const ORDEN = { rrhh_conceptos: ['nro_concepto', 'empresa'], rrhh_empleados: ['legajo'], rrhh_bonos: ['num_bono'], rrhh_bonos_persona: ['num_bono', 'legajo'] };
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

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Bonos, Calc, Tabla, titulo, Pedidos, VistaPedidos } = ctx;
    titulo('Bonos', 'Bono de Producción, Bono de Montaje y Bono de Postventa: histórico por bono, proyecto y persona, y lo liquidado por mes');
    const verHist = PERM.ver.has('costos'), verPed = !!(Pedidos && VistaPedidos) && (PERM.ver.has('bonos_carga') || PERM.ver.has('bonos_autoriza'));
    if (!verHist && !verPed) { $main.innerHTML = '<div class="empty">Para ver los bonos hace falta permiso de <b>Ver</b> en «Costos» (histórico) o en «bonos_carga» / «bonos_autoriza» (pedidos). Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = verHist && PERM.editar.has('costos'), verLiq = verHist && PERM.ver.has('liquidacion');
    const est = { solapa: verHist ? 'produccion' : 'montaje', vista: verHist ? 'bono' : 'pedidos', bonos: [], personas: [], empleados: [], catalogo: [], liq: null, archivo: null, lectura: null };

    $main.innerHTML = `
      ${verHist ? `<div class="card" id="bn-carga">
        <div class="card-h"><h3>Cargar el libro de bonos</h3></div>
        <div class="card-b">
          <p class="nota" style="margin-top:0">Elegí <b>BONOS_AAAA-AAAA.xlsx</b>. Se lee en tu navegador (hojas PROYECTOS y PERSONAL) y solo se envían bonos e importes por legajo. Cargarlo de nuevo <b>reemplaza</b> el histórico anterior.</p>
          ${puedeEditar ? '<input type="file" id="bn-archivo" accept=".xlsx,.xls"> <button class="btn" id="bn-importar" type="button" disabled>Importar</button>' : '<div class="est av">Tu usuario puede ver los bonos pero no cargarlos (hace falta Editar en «Costos»).</div>'}
          <div class="est" id="bn-estado" style="margin-top:8px"></div>
        </div>
      </div>` : ''}
      <div class="barra" id="bn-solapas" role="tablist" aria-label="Tipo de bono"></div>
      <div class="barra" id="bn-tabs" role="tablist"></div>
      <div id="bn-alertas"></div>
      <div id="bn-tabla"><div class="empty">Cargando…</div></div>
      <p class="nota" id="bn-nota"></p>`;
    const $ = id => document.getElementById(id);

    async function cargar() {
      $('bn-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        try { est.empleados = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento'); } catch (e) { est.empleados = []; }   // para nombres y departamento en los pedidos
        if (!verHist) { pintarSolapas(); pintarTabs(); pintar(); return; }
        est.bonos = await traerTodo(sb, 'rrhh_bonos', '*');
        est.personas = await traerTodo(sb, 'rrhh_bonos_persona', 'num_bono,legajo,importe');
        if (verLiq) {
          est.catalogo = await traerTodo(sb, 'rrhh_conceptos', '*');
          const nros = est.catalogo.filter(c => c.empresa === '4H_OC' && c.trata === 'directo_proyecto').map(c => c.nro_concepto);
          est.liq = nros.length ? await traerTodo(sb, 'rrhh_liquidacion_filas', 'periodo,empresa,legajo,nro_concepto,importe', q => q.eq('empresa', '4H_OC').in('nro_concepto', nros)) : [];
        }
      } catch (e) { $('bn-tabla').innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '. Si dice que la tabla no existe, falta correr <code>rrhh_05_bonos.sql</code>.</div>'; return; }
      pintarSolapas(); pintarTabs(); pintar();
    }

    const NOTA_SOLAPA = {
      produccion: ' Esta solapa incluye lo «sin discriminar». A futuro: días trabajados (sábado, domingo y feriado) y bono por resultado; se define a medida que se arma.',
      montaje: ' Montaje: adicional por ir a trabajar a un montaje (conceptos 55015, 55016 y 55025 de la liquidación OC).',
      posventa: ' Posventa: adicional por ir a trabajar a un posventa (conceptos 55020 y 55029 de la liquidación OC).',
    };
    const VACIO_SOLAPA = {
      produccion: 'No hay bonos de Producción en el histórico cargado.',
      montaje: 'El histórico del libro no distingue Montaje (todo lo que no dice «Post Venta» entra como «sin discriminar», dentro de Producción). Lo de Montaje se ve en «Liquidado por mes» y, más adelante, en lo que informe el supervisor.',
      posventa: 'No hay bonos de Posventa en el histórico cargado (se reconocen por el nombre: «Post Venta» o «PV»).',
    };
    function pintarSolapas() {
      $('bn-solapas').innerHTML = Bonos.SOLAPAS.filter(([k]) => verHist || k !== 'produccion').map(([k, t]) => '<button type="button" role="tab" aria-selected="' + (est.solapa === k) + '" class="btn' + (est.solapa === k ? '' : ' sec') + '" data-s="' + k + '">' + esc(t) + '</button>').join('');
    }

    function pintarTabs() {
      const hist = verHist ? [['bono', 'Por bono'], ['proyecto', 'Por proyecto'], ['persona', 'Por persona']].concat(verLiq ? [['liq', 'Liquidado por mes']] : []) : [];
      const tabs = hist.concat(verPed && est.solapa !== 'produccion' ? [['pedidos', 'Pedidos']] : []);
      $('bn-tabs').innerHTML = tabs.map(([k, t]) => '<button type="button" class="btn' + (est.vista === k ? '' : ' sec') + '" data-v="' + k + '">' + esc(t) + '</button>').join('') + '<span class="sp"></span>' + (verHist ? '<button type="button" class="btn" id="bn-export">Exportar a Excel</button>' : '');
    }

    let grid = null, columnasActuales = [];
    function armar(id, columnas, opts) {
      columnasActuales = columnas;
      grid = Tabla.crear(Object.assign({ el: $('bn-tabla'), id, columnas, esc }, opts || {}));
    }
    const colTxt = (k, titulo, o) => Object.assign({ k, titulo, cls: 'izq' }, o || {});
    const colNum = (k, titulo, o) => Object.assign({ k, titulo, tipo: 'n', texto: f => num(f[k]) }, o || {});
    const tipoTxt = t => (Bonos.TIPOS[t] || (t === 'mixto' ? 'Varios' : t));

    function pintar() {
      $('bn-alertas').innerHTML = '';
      if (est.vista === 'pedidos') {
        grid = null; $('bn-nota').textContent = '';
        VistaPedidos.montar({ sb, el: $('bn-tabla'), esc, PERM, XLSX, Pedidos, Tabla, tipo: est.solapa, empleados: est.empleados, proyectos: est.bonos.map(b => b.proyecto) });
        return;
      }
      const dat = Bonos.filtrarPorSolapa(est.bonos, est.personas, est.solapa);
      const nombreSolapa = (Bonos.SOLAPAS.find(x => x[0] === est.solapa) || [])[1] || '';
      if (est.vista !== 'liq' && !est.bonos.length) {
        $('bn-tabla').innerHTML = '<div class="empty">Todavía no hay bonos cargados. ' + (puedeEditar ? 'Elegí el libro BONOS arriba y apretá Importar.' : 'Pedile a quien tenga permiso de edición que lo cargue.') + '</div>'; $('bn-nota').textContent = ''; return;
      }
      if (est.vista !== 'liq' && !dat.bonos.length) {
        grid = null; $('bn-tabla').innerHTML = '<div class="empty">' + esc(VACIO_SOLAPA[est.solapa] || '') + '</div>'; $('bn-nota').textContent = ''; return;
      }
      const sfx = '-' + est.solapa;
      if (est.vista === 'bono') {
        const tot = new Map(), cant = new Map();
        for (const p of dat.personas) { tot.set(p.num_bono, (tot.get(p.num_bono) || 0) + Math.round(p.importe * 100)); cant.set(p.num_bono, (cant.get(p.num_bono) || 0) + 1); }
        const filas = dat.bonos.map(b => ({ ...b, personas: cant.get(b.num_bono) || 0, total: (tot.get(b.num_bono) || 0) / 100 }));
        armar('bonos-bono' + sfx, [
          colNum('num_bono', 'N°', { cls: 'izq', texto: f => String(f.num_bono) }), colTxt('nombre', 'Bono', { sticky: true }), colTxt('proyecto', 'Proyecto'),
          colTxt('tipo', 'Tipo', { texto: f => tipoTxt(f.tipo) }), colTxt('etiqueta_periodo', 'Período', { texto: f => f.etiqueta_periodo || '—' }),
          colNum('personas', 'Personas'), colNum('total', 'Total personas'), colNum('monto', 'Monto planilla'), colNum('caja', 'Caja pagada'),
        ], { pie: rows => ['', 'TOTAL · ' + rows.length + ' bonos', '', '', '', '', num(rows.reduce((s, f) => s + f.total, 0)), num(rows.reduce((s, f) => s + (f.monto || 0), 0)), num(rows.reduce((s, f) => s + (f.caja || 0), 0))] });
        grid.render(filas);
        $('bn-nota').textContent = 'Un renglón por bono. «Total personas» es la suma de lo asignado a cada persona; tiene que coincidir con el «Monto planilla». «Sin discriminar»: hasta ahora todo se llamaba Producción; a futuro se discrimina Montaje, Posventa y Producción.';
      } else if (est.vista === 'proyecto') {
        const filas = Bonos.resumenProyectos(dat.bonos, dat.personas);
        armar('bonos-proyecto' + sfx, [
          colTxt('proyecto', 'Proyecto', { sticky: true, min: 200 }), colTxt('tipo', 'Tipo', { texto: f => tipoTxt(f.tipo) }),
          colNum('bonos', 'Bonos'), colNum('personas', 'Personas'), colNum('total', 'Total'), colNum('caja', 'Caja pagada'),
          colTxt('desde', 'Desde', { texto: f => nombreMes(f.desde) , valor: f => f.desde }), colTxt('hasta', 'Hasta', { texto: f => nombreMes(f.hasta), valor: f => f.hasta }),
        ], { pie: rows => ['TOTAL · ' + rows.length + ' proyectos', '', num(rows.reduce((s, f) => s + f.bonos, 0)), '', num(rows.reduce((s, f) => s + f.total, 0)), num(rows.reduce((s, f) => s + f.caja, 0)), '', ''] });
        grid.render(filas);
        $('bn-nota').textContent = 'Los bonos de un mismo proyecto se suman (p. ej. «COMARCA RESTO - 1», «- 2»…). «Personas» cuenta personas distintas.';
      } else if (est.vista === 'persona') {
        const filas = Bonos.detallePersonas(dat.bonos, dat.personas, est.empleados);
        armar('bonos-persona' + sfx, [
          colNum('legajo', 'Legajo', { cls: 'izq', sticky: true, min: 70, texto: f => String(f.legajo) }),
          colTxt('nombre', 'Empleado', { sticky: true, min: 200, texto: f => f.nombre || '(sin padrón)', valor: f => f.nombre || '(sin padrón)' }),
          colTxt('departamento', 'Departamento', { texto: f => f.departamento || '—', valor: f => f.departamento || '' }),
          colTxt('bono', 'Bono'), colTxt('proyecto', 'Proyecto'), colTxt('tipo', 'Tipo', { texto: f => tipoTxt(f.tipo) }), colTxt('etiqueta', 'Período'),
          colNum('importe', 'Importe'),
        ], { pie: rows => ['', 'TOTAL · ' + new Set(rows.map(r => r.legajo)).size + ' personas', '', '', '', '', '', num(rows.reduce((s, f) => s + f.importe, 0))] });
        grid.render(filas);
        $('bn-nota').textContent = 'Una fila por persona y bono. Los nombres y departamentos salen del padrón: si una persona figura «(sin padrón)», falta cargarla.';
      } else {
        const filas = Bonos.liquidadoDeSolapa(Bonos.liquidadoPorMes(est.liq || [], est.catalogo, Calc.tipoBono), est.solapa);
        armar('bonos-liq' + sfx, [
          colTxt('periodo', 'Mes', { sticky: true, min: 150, texto: f => nombreMes(f.periodo), valor: f => f.periodo }),
          colNum('importe', 'Liquidado · ' + nombreSolapa), colNum('personas', 'Personas'),
        ], { pie: rows => ['TOTAL', num(rows.reduce((s, f) => s + f.importe, 0)), ''], vacio: 'No hay nada liquidado en la liquidación OC para ' + nombreSolapa + '.' });
        grid.render(filas);
        $('bn-nota').textContent = 'Lo liquidado en la liquidación OC por conceptos de bono de proyecto, mes por mes, solo de ' + nombreSolapa + '. Todavía no se asigna a proyecto: eso se agrega en el próximo paso, al importar cada mes.';
      }
      $('bn-nota').textContent += NOTA_SOLAPA[est.solapa] || '';
    }

    function exportar() {
      if (!grid) return;
      const filas = grid.filtradas();
      const aoa = [columnasActuales.map(c => c.titulo), ...filas.map(f => columnasActuales.map(c => { const v = c.valor ? c.valor(f) : f[c.k]; return v == null ? '' : v; }))];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Bonos');
      XLSX.writeFile(wb, 'bonos_' + est.solapa + '_' + est.vista + '.xlsx');
    }

    // ---- cargar el libro ----
    async function alElegir(ev) {
      const file = ev.target.files[0], $e = $('bn-estado'), $b = $('bn-importar');
      est.lectura = null; $b.disabled = true;
      if (!file) { $e.className = 'est'; $e.textContent = ''; return; }
      $e.className = 'est'; $e.textContent = 'Leyendo…';
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const hoja = n => { const k = wb.SheetNames.find(x => x.trim().toLowerCase() === n.toLowerCase()); return k ? XLSX.utils.sheet_to_json(wb.Sheets[k], { header: 1, raw: true, defval: null }) : []; };
        const r = Bonos.parseLibro({ PROYECTOS: hoja('PROYECTOS'), PERSONAL: hoja('PERSONAL') });
        if (r.errores.length) { $e.className = 'est mal'; $e.textContent = r.errores.join(' '); return; }
        est.lectura = r; est.archivo = file.name;
        $e.className = 'est ' + (r.advertencias.length ? 'av' : 'ok');
        $e.innerHTML = esc(r.control.bonos + ' bonos · ' + r.control.personas + ' personas · ' + r.control.renglones + ' importes') + (r.advertencias.length ? '<ul class="lista">' + r.advertencias.slice(0, 8).map(a => '<li>' + esc(a) + '</li>').join('') + '</ul>' : '');
        $b.disabled = false;
      } catch (e) { $e.className = 'est mal'; $e.textContent = 'No pude leer el archivo: ' + e.message; }
    }
    async function importar() {
      const $e = $('bn-estado'), $b = $('bn-importar'); if (!est.lectura) return;
      if (!confirm('Esto reemplaza el histórico de bonos cargado hasta ahora. ¿Seguimos?')) return;
      $b.disabled = true; $e.className = 'est'; $e.textContent = 'Importando…';
      const { data, error } = await sb.rpc('rrhh_importar_bonos', { p_bonos: est.lectura.bonos, p_personas: est.lectura.personas });
      if (error) { $e.className = 'est mal'; $e.textContent = 'No se pudo importar: ' + error.message; $b.disabled = false; return; }
      $e.className = 'est ok'; $e.textContent = 'Importado: ' + est.lectura.bonos.length + ' bonos y ' + data + ' importes por persona.';
      await cargar();
    }

    $('bn-solapas').addEventListener('click', ev => {
      const t = ev.target.closest('[data-s]'); if (!t) return;
      est.solapa = t.dataset.s;
      if (est.solapa === 'produccion' && est.vista === 'pedidos') est.vista = 'bono';                     // Producción todavía no tiene pedidos
      if (est.solapa !== 'produccion' && !verHist) est.vista = 'pedidos';
      pintarSolapas(); pintarTabs(); pintar();
    });
    $('bn-tabs').addEventListener('click', ev => {
      const t = ev.target.closest('[data-v]'); if (t) { est.vista = t.dataset.v; pintarTabs(); pintar(); return; }
      if (ev.target.closest('#bn-export')) exportar();
    });
    if (puedeEditar && $('bn-archivo')) { $('bn-archivo').addEventListener('change', alElegir); $('bn-importar').addEventListener('click', importar); }
    await cargar();
  }

  root.RRHHVistaBonos = { montar };
})(typeof window !== 'undefined' ? window : this);
