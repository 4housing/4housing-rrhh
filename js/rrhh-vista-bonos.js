/* ==========================================================================
   RRHH · pantalla «Bonos»: bonos de proyecto (histórico) por bono, por proyecto y por persona, y lo liquidado por mes.
   Se monta con RRHHVistaBonos.montar({ sb, $main, esc, PERM, XLSX, Bonos, Calc, Tabla, titulo }).
   El libro (BONOS_AAAA-AAAA.xlsx) se lee en el navegador; solo se envían bonos e importes por legajo (sin nombres de personas).
   Ver: sección «costos». Cargar el libro: Editar en «costos». «Liquidado por mes» además pide Ver en «liquidación».
   ========================================================================== */
(function (root) {
  'use strict';

  const N0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  const num = n => (n == null || Number.isNaN(n) ? '—' : N0.format(n));
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const nombreMes = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? MESES[+m[2] - 1] + ' ' + m[1] : (p || '—'); };

  const ORDEN = { rrhh_bonos_mes: ['num_bono', 'mes'], rrhh_conceptos: ['nro_concepto', 'empresa'], rrhh_empleados: ['legajo'], rrhh_bonos: ['num_bono'], rrhh_bonos_persona: ['num_bono', 'legajo'] };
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
    titulo('Bonos (histórico y pedidos)', 'Todos los bonos en un solo lugar: el histórico pagado y los pedidos de Montaje y Postventa, por bono, proyecto y persona, y lo liquidado por mes. Los bonos nuevos se calculan en «Bonos de proyecto»');
    const verHist = PERM.ver.has('costos'), verPed = !!(Pedidos && VistaPedidos) && (PERM.ver.has('bonos_carga') || PERM.ver.has('bonos_autoriza'));
    if (!verHist && !verPed) { $main.innerHTML = '<div class="empty">Para ver los bonos hace falta permiso de <b>Ver</b> en «Costos» (histórico) o en «bonos_carga» / «bonos_autoriza» (pedidos de Montaje y Postventa). Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = verHist && PERM.editar.has('costos'), verLiq = verHist && PERM.ver.has('liquidacion');
    const est = { vista: verHist ? 'bono' : 'pedidos', tipoPed: 'montaje', bonos: [], personas: [], empleados: [], catalogo: [], liq: null, archivo: null, lectura: null };

    $main.innerHTML = `
      ${verHist ? `<div class="card" id="bn-carga">
        <div class="card-h"><h3>Cargar el libro de bonos</h3></div>
        <div class="card-b">
          <p class="nota" style="margin-top:0">Elegí <b>BONOS_AAAA-AAAA.xlsx</b>. Se lee en tu navegador (hojas PROYECTOS y PERSONAL) y solo se envían bonos e importes por legajo. Cargarlo de nuevo <b>reemplaza</b> el histórico anterior.</p>
          ${puedeEditar ? '<input type="file" id="bn-archivo" accept=".xlsx,.xls"> <button class="btn" id="bn-importar" type="button" disabled>Importar</button>' : '<div class="est av">Tu usuario puede ver los bonos pero no cargarlos (hace falta Editar en «Costos»).</div>'}
          <div class="est" id="bn-estado" style="margin-top:8px"></div>
        </div>
      </div>` : ''}
      <div class="barra" id="bn-tabs" role="tablist"></div>
      <div id="bn-alertas"></div>
      <div id="bn-tabla"><div class="empty">Cargando…</div></div>
      <p class="nota" id="bn-nota"></p>`;
    const $ = id => document.getElementById(id);

    async function cargar() {
      $('bn-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        try { est.empleados = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento'); } catch (e) { est.empleados = []; }   // nombres en los pedidos
        if (!verHist) { pintarTabs(); pintar(); return; }
        est.bonos = await traerTodo(sb, 'rrhh_bonos', '*');
        try { est.personas = await traerTodo(sb, 'rrhh_bonos_persona', 'num_bono,legajo,importe,concepto'); est.hayConcepto = true; }
        catch (e) { est.personas = await traerTodo(sb, 'rrhh_bonos_persona', 'num_bono,legajo,importe'); est.hayConcepto = false; }      // sin rrhh_85: no hay columna «concepto»
        est.filasPed = [];
        if (verPed) {                                              // los pedidos se muestran junto al histórico (solo lectura: no suman a ningún costo)
          try {
            const pedidos = await traerTodo(sb, 'rrhh_bono_pedidos', 'id,tipo,proyecto,desde,hasta,estado,conformidad_nro'), lineas = await traerTodo(sb, 'rrhh_bono_pedido_lineas', 'id,pedido_id');
            let importes = null; try { importes = await traerTodo(sb, 'rrhh_bono_pedido_importes', 'linea_id,importe'); } catch (e) { importes = null; }
            est.filasPed = Bonos.filasPedidos(pedidos, lineas, importes);
          } catch (e) { est.filasPed = []; }
        }
        est.bonosMes = []; try { est.bonosMes = await traerTodo(sb, 'rrhh_bonos_mes', 'num_bono,mes,monto'); } catch (e) { /* sin rrhh_21: cada bono va en el último mes de su período */ }
        est.empleados = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento');
        try { est.dicBonos = (await traerTodo(sb, 'rrhh_conceptos', '*')).filter(c => c.empresa === '4H_OC' && c.trata === 'directo_proyecto').map(c => ({ nro: String(c.nro_concepto), desc: c.descripcion || '' })).sort((a, b) => a.nro.localeCompare(b.nro)); } catch (e) { est.dicBonos = []; }   // diccionario: los conceptos de bono salen del catálogo de Tango
        if (verLiq) {
          est.catalogo = await traerTodo(sb, 'rrhh_conceptos', '*');
          try { const rp = await sb.from('rrhh_periodos').select('periodo'); est.periodosImp = (rp.data || []).map(x => x.periodo); } catch (e) { est.periodosImp = []; }
          const nros = est.catalogo.filter(c => c.empresa === '4H_OC' && c.trata === 'directo_proyecto').map(c => c.nro_concepto);
          est.liq = nros.length ? await traerTodo(sb, 'rrhh_liquidacion_filas', 'periodo,empresa,legajo,nro_concepto,importe', q => q.eq('empresa', '4H_OC').in('nro_concepto', nros)) : [];
        }
      } catch (e) { $('bn-tabla').innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '. Si dice que la tabla no existe, falta correr <code>rrhh_05_bonos.sql</code>.</div>'; return; }
      pintarTabs(); pintar();
    }

    function pintarTabs() {
      const tabs = (verHist ? [['bono', 'Por bono'], ['proyecto', 'Por proyecto'], ['persona', 'Por persona'], ['mes', 'Por mes']] : []).concat(verPed ? [['pedidos', 'Pedidos Montaje / Postventa']] : []);
      $('bn-tabs').innerHTML = tabs.map(([k, t]) => '<button type="button" class="btn' + (est.vista === k ? '' : ' sec') + '" data-v="' + k + '">' + esc(t) + '</button>').join('') + '<span class="sp"></span>' + (est.vista === 'pedidos' ? '' : '<button type="button" class="btn" id="bn-export">Exportar a Excel</button>');
    }

    let grid = null, columnasActuales = [];
    function armar(id, columnas, opts) {
      columnasActuales = columnas;
      grid = Tabla.crear(Object.assign({ el: $('bn-tabla'), id, columnas, esc }, opts || {}));
    }
    const colTxt = (k, titulo, o) => Object.assign({ k, titulo, cls: 'izq' }, o || {});
    const colNum = (k, titulo, o) => Object.assign({ k, titulo, tipo: 'n', texto: f => num(f[k]) }, o || {});
    const tipoTxt = t => (Bonos.TIPOS[t] || (t === 'mixto' ? 'Varios' : t));

    /** Aviso de bonos «sin discriminar» (con el botón para pasarlos a Montaje) más un mensaje opcional. */
    function avisosTipo(extra) {
      const pend = est.bonos.filter(b => b.tipo === 'sin_discriminar').length;
      $('bn-alertas').innerHTML = (pend && puedeEditar ? '<div class="est av">Hay ' + pend + ' bonos «sin discriminar» en la base. <button type="button" class="btn-mini" id="bn-a-montaje">Pasarlos a Montaje</button></div>' : '') + (extra || '');
    }
    function pintar() {
      $('bn-alertas').innerHTML = '';
      if (est.vista === 'pedidos') {
        grid = null; $('bn-nota').textContent = '';
        $('bn-tabla').innerHTML = '<div class="barra"><label>Tipo de bono: <select id="bn-tipoped"><option value="montaje">Montaje</option><option value="posventa">Postventa</option></select></label></div><div id="bn-ped"></div>';
        $('bn-tipoped').value = est.tipoPed;
        const montarPed = () => VistaPedidos.montar({ sb, el: $('bn-ped'), esc, PERM, XLSX, Pedidos, Tabla, tipo: est.tipoPed, empleados: est.empleados, proyectos: est.bonos.map(b => b.proyecto) });
        $('bn-tipoped').addEventListener('change', e => { est.tipoPed = e.target.value; montarPed(); });
        montarPed();
        return;
      }
      if (est.vista !== 'mes' && !est.bonos.length) {
        $('bn-tabla').innerHTML = '<div class="empty">Todavía no hay bonos cargados. ' + (puedeEditar ? 'Elegí el libro BONOS arriba y apretá Importar.' : 'Pedile a quien tenga permiso de edición que lo cargue.') + '</div>'; $('bn-nota').textContent = ''; return;
      }
      if (est.vista === 'bono') {
        const tot = new Map(), cant = new Map();
        for (const p of est.personas) { tot.set(p.num_bono, (tot.get(p.num_bono) || 0) + Math.round(p.importe * 100)); cant.set(p.num_bono, (cant.get(p.num_bono) || 0) + 1); }
        const hayMarca = est.bonos.some(b => 'pagado_fuera_tango' in b), hayNota = est.bonos.some(b => 'caja_nota' in b);      // sin rrhh_85 / rrhh_86 esas columnas no existen
        const filas = est.bonos.map(b => { const total = (tot.get(b.num_bono) || 0) / 100; return { ...b, personas: cant.get(b.num_bono) || 0, total, difCaja: b.caja == null ? null : Math.round((total - Number(b.caja)) * 100) / 100, estadoTxt: 'Pagado', origenBase: b.origen, origen: 'historico' }; }).concat(est.filasPed || []);
        armar('bonos-bono', [
          colNum('num_bono', 'N°', { cls: 'izq', texto: f => (f.num_bono == null ? '' : String(f.num_bono)), valor: f => (f.num_bono == null ? 1e9 : f.num_bono) }), colTxt('nombre', 'Bono', { sticky: true }), colTxt('proyecto', 'Proyecto'), colTxt('estadoTxt', 'Estado', { min: 90 }), colTxt('pagadoPor', 'Pagado por', { min: 124, texto: f => (f.origen === 'pedido' ? '—' : f.pagado_fuera_tango ? 'Fuera de Tango' : 'Tango'), html: f => (f.origen === 'pedido' ? '—' : puedeEditar && hayMarca ? '<select data-pft="' + f.num_bono + '" style="width:100%;box-sizing:border-box"><option value="1"' + (f.pagado_fuera_tango ? ' selected' : '') + '>Fuera de Tango</option><option value="0"' + (f.pagado_fuera_tango ? '' : ' selected') + '>Tango</option></select>' : esc(f.pagado_fuera_tango ? 'Fuera de Tango' : 'Tango')) }),
          colTxt('tipo', 'Tipo', { min: 120, texto: f => tipoTxt(f.tipo), html: f => (puedeEditar && f.num_bono != null ? '<select data-tipo="' + f.num_bono + '" style="width:100%;box-sizing:border-box">' + ['montaje', 'posventa', 'produccion'].map(k => '<option value="' + k + '"' + ((f.tipo === k || (k === 'montaje' && f.tipo === 'sin_discriminar')) ? ' selected' : '') + '>' + esc(Bonos.TIPOS[k]) + '</option>').join('') + '</select>' : esc(tipoTxt(f.tipo))) }), colTxt('etiqueta_periodo', 'Período', { texto: f => f.etiqueta_periodo || '—' }),
          colNum('personas', 'Personas'), colNum('total', 'Total personas'), colNum('monto', 'Monto planilla'),
          colNum('caja', 'Caja pagada', { min: 118, html: f => (f.origen !== 'pedido' && puedeEditar ? '<input type="text" inputmode="decimal" data-caja="' + f.num_bono + '" value="' + esc(f.caja == null ? '' : Number(f.caja).toLocaleString('es-AR', { maximumFractionDigits: 2 })) + '" style="width:104px;text-align:right" aria-label="Caja pagada del bono ' + f.num_bono + '">' : esc(num(f.caja))) }),
          colNum('difCaja', 'Dif. con\ncaja', { texto: f => (f.difCaja == null ? '—' : num(f.difCaja)), valor: f => f.difCaja || 0 }),
        ].concat(hayNota ? [colTxt('caja_nota', 'Nota de caja', { min: 200, texto: f => f.caja_nota || '', html: f => (f.origen !== 'pedido' && puedeEditar ? '<input type="text" data-cajanota="' + f.num_bono + '" value="' + esc(f.caja_nota || '') + '" maxlength="300" style="width:100%;box-sizing:border-box" aria-label="Nota de caja del bono ' + f.num_bono + '">' : esc(f.caja_nota || '')) })] : []),
        { pie: rows => { const h = rows.filter(f => f.origen !== 'pedido'); return ['', 'TOTAL · ' + h.length + ' bonos pagados' + (rows.length > h.length ? ' (+ ' + (rows.length - h.length) + ' pedidos)' : ''), '', '', '', '', '', '', num(h.reduce((s, f) => s + f.total, 0)), num(h.reduce((s, f) => s + (f.monto || 0), 0)), num(h.reduce((s, f) => s + (f.caja || 0), 0)), num(h.reduce((s, f) => s + (f.difCaja || 0), 0))].concat(hayNota ? [''] : []); } });
        grid.render(filas);
        $('bn-nota').textContent = 'Un renglón por bono. «Total personas» es la suma de lo asignado a cada persona; tiene que coincidir con el «Monto planilla». Lo que no se pudo clasificar figura como Montaje: el tipo de cada bono se cambia desde el desplegable de la columna «Tipo». «Fuera de Tango» = se liquidó y pagó aparte de Tango (no está en las conciliaciones mensuales); se cambia desde el desplegable. «Caja pagada» es lo que salió de la caja: se puede corregir a mano (se guarda al salir del campo) y «Dif. con caja» = total personas − caja; en «Nota de caja» anotá el porqué (p. ej. pagos en dos etapas, o una parte liquidada por Tango). Los renglones «pedido» son los de Montaje y Postventa: se muestran acá para verlo todo junto, pero todavía no suman al costo ni a lo cobrado por persona.';
        avisosTipo();
      } else if (est.vista === 'proyecto') {
        const filas = Bonos.resumenProyectos(est.bonos, est.personas);
        armar('bonos-proyecto', [
          colTxt('proyecto', 'Proyecto', { sticky: true, min: 200 }), colTxt('tipo', 'Tipo', { texto: f => tipoTxt(f.tipo) }),
          colNum('bonos', 'Bonos'), colNum('personas', 'Personas'), colNum('total', 'Total'), colNum('caja', 'Caja pagada'),
          colTxt('desde', 'Desde', { texto: f => nombreMes(f.desde) , valor: f => f.desde }), colTxt('hasta', 'Hasta', { texto: f => nombreMes(f.hasta), valor: f => f.hasta }),
        ], { pie: rows => ['TOTAL · ' + rows.length + ' proyectos', '', num(rows.reduce((s, f) => s + f.bonos, 0)), '', num(rows.reduce((s, f) => s + f.total, 0)), num(rows.reduce((s, f) => s + f.caja, 0)), '', ''] });
        grid.render(filas);
        $('bn-nota').textContent = 'Los bonos de un mismo proyecto se suman (p. ej. «COMARCA RESTO - 1», «- 2»…). «Personas» cuenta personas distintas.';
      } else if (est.vista === 'persona') {
        const det = new Map(Bonos.detallePersonas(est.bonos, est.personas, est.empleados).map(r => [r.num_bono + '|' + r.legajo, r])), conc = new Map(est.personas.map(p => [p.num_bono + '|' + p.legajo, p.concepto]));
        const filas = root.RRHHIngresos.repartirPorMes(est.bonos, est.personas, est.bonosMes).map(x => Object.assign({}, det.get(x.num_bono + '|' + x.legajo), { mes: x.mes, importe: x.importe, concepto: conc.get(x.num_bono + '|' + x.legajo) == null ? '' : conc.get(x.num_bono + '|' + x.legajo) }));   // una fila por persona, bono y mes de pago
        armar('bonos-persona-v2', [
          colNum('legajo', 'Legajo', { cls: 'izq', sticky: true, min: 70, texto: f => String(f.legajo) }),
          colTxt('nombre', 'Empleado', { sticky: true, min: 200, texto: f => f.nombre || '(sin padrón)', valor: f => f.nombre || '(sin padrón)' }),
          colTxt('departamento', 'Departamento', { texto: f => f.departamento || '—', valor: f => f.departamento || '' }),
          colTxt('bono', 'Bono'), colTxt('proyecto', 'Proyecto'), colTxt('tipo', 'Tipo', { texto: f => tipoTxt(f.tipo) }), colTxt('etiqueta', 'Período'),
          colTxt('mes', 'Mes de pago', { texto: f => (f.mes ? nombreMes(f.mes) : '—'), valor: f => f.mes || '' }),
          colNum('importe', 'Importe'),
          colTxt('concepto', 'Concepto\nTango', { min: 84, texto: f => String(f.concepto == null ? '' : f.concepto), html: f => { const v = String(f.concepto == null ? '' : f.concepto), dic = est.dicBonos || []; if (!(puedeEditar && est.hayConcepto)) return esc(v);
            if (!dic.length) return '<input type="text" inputmode="numeric" data-conc="' + f.num_bono + '|' + f.legajo + '" value="' + esc(v) + '" style="width:70px" aria-label="Concepto de Tango pagado">';
            return '<select data-conc="' + f.num_bono + '|' + f.legajo + '" style="width:84px" aria-label="Concepto de Tango pagado" title="' + esc((dic.find(c => c.nro === v) || {}).desc || 'Elegí el concepto de Tango con que se pagó') + '"><option value="">—</option>' + (v && !dic.some(c => c.nro === v) ? '<option selected>' + esc(v) + '</option>' : '')
              + dic.map(c => '<option value="' + esc(c.nro) + '"' + (c.nro === v ? ' selected' : '') + '>' + esc(c.nro + ' · ' + c.desc) + '</option>').join('') + '</select>'; } }),
        ], { pie: rows => ['', 'TOTAL · ' + new Set(rows.map(r => r.legajo)).size + ' personas', '', '', '', '', '', '', num(rows.reduce((s, f) => s + f.importe, 0)), ''] });
        grid.render(filas);
        $('bn-nota').textContent = 'Una fila por persona, bono y mes de pago: es el mes contable de «Resumen bonos», el mismo en que figura cobrado en «Ingresos por persona» y «Costo por mes». Los nombres y departamentos salen del padrón: si una persona figura «(sin padrón)», falta cargarla.';
      } else {
        const Ing = root.RRHHIngresos, tipoDe = new Map(est.bonos.map(b => [b.num_bono, b.tipo === 'sin_discriminar' ? 'montaje' : b.tipo]));
        const m = new Map(), get = k => { let x = m.get(k); if (!x) m.set(k, x = { periodo: k, montaje: 0, posventa: 0, produccion: 0, personas: new Set(), liquidado: null, personasLiq: 0 }); return x; };
        for (const r of Ing.repartirPorMes(est.bonos, est.personas, est.bonosMes)) { const x = get(r.mes || '(sin mes)'); x[tipoDe.get(r.num_bono) || 'montaje'] += Math.round(r.importe * 100); x.personas.add(r.legajo); }
        if (verLiq) {
          (est.periodosImp || []).forEach(p => { get(p).liquidado = 0; });             // mes con liquidación importada: si no trae bonos, lo liquidado es cero
          Bonos.liquidadoPorMes(est.liq || [], est.catalogo, Calc.tipoBono).forEach(l => { const x = get(l.periodo); x.liquidado = Math.round(l.total * 100); x.personasLiq = l.personas; });
        }
        const filas = [...m.values()].sort((a, b) => a.periodo.localeCompare(b.periodo)).map(x => {
          const hist = x.montaje + x.posventa + x.produccion;
          return { periodo: x.periodo, montaje: x.montaje / 100, posventa: x.posventa / 100, produccion: x.produccion / 100, hist: hist / 100, personas: x.personas.size,
                   liquidado: x.liquidado == null ? null : x.liquidado / 100, dif: x.liquidado == null ? null : (hist - x.liquidado) / 100 };
        });
        const sumaN = (rows, k) => rows.reduce((s, f) => s + (f[k] || 0), 0);
        armar('bonos-mes-v2', [
          colTxt('periodo', 'Mes', { sticky: true, min: 110, texto: f => (f.periodo === '(sin mes)' ? f.periodo : nombreMes(f.periodo)), valor: f => f.periodo }),
          colNum('montaje', 'Montaje\n(histórico)'), colNum('posventa', 'Posventa\n(histórico)'), colNum('produccion', 'Producción\n(histórico)'), colNum('hist', 'Total\nhistórico'),
        ].concat(verLiq ? [colNum('liquidado', 'Liquidado\n(Delta)', { texto: f => (f.liquidado == null ? '—' : num(f.liquidado)) }),
          colNum('dif', 'Diferencia', { texto: f => (f.dif == null ? '—' : (f.dif > 0 ? '+' : '') + num(f.dif)) })] : []).concat([colNum('personas', 'Personas')]),
          { pie: rows => ['TOTAL', num(sumaN(rows, 'montaje')), num(sumaN(rows, 'posventa')), num(sumaN(rows, 'produccion')), num(sumaN(rows, 'hist'))].concat(verLiq ? [num(sumaN(rows, 'liquidado')), num(sumaN(rows.filter(f => f.dif != null), 'dif'))] : []).concat(['']) });
        grid.render(filas);
        const conMes = new Set((est.bonosMes || []).map(x => x.num_bono)), sin = est.bonos.filter(b => !conMes.has(b.num_bono)).length;
        $('bn-nota').textContent = '«Histórico» = los bonos cargados del libro, en el mes contable de «Resumen bonos» (un bono en dos meses se reparte en proporción); el tipo es el de «Por bono» y lo sin clasificar cuenta como Montaje. '
          + (verLiq ? '«Liquidado» = lo que Delta liquidó ese mes en los conceptos de bono de proyecto (liquidación OC); «—» = el mes todavía no se importó. Diferencia = histórico − liquidado: una diferencia no siempre es un error (redondeos, préstamos, o bonos que Delta liquida con otros conceptos, como «Sábado Taller» y «Horas extras al 50%»). ' : '')
          + (!(est.bonosMes || []).length ? 'Todavía no hay meses contables cargados (falta rrhh_21_bonos_mes.sql y su carga): cada bono va en el último mes de su período. ' : sin ? sin + ' bonos no tienen mes contable y van en el último mes de su período. ' : '');
      }
    }

    function exportar() {
      if (!grid) return;
      const filas = grid.filtradas();
      const aoa = [columnasActuales.map(c => c.titulo), ...filas.map(f => columnasActuales.map(c => { const v = c.valor ? c.valor(f) : f[c.k]; return v == null ? '' : v; }))];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Bonos');
      XLSX.writeFile(wb, 'bonos_' + est.vista + '.xlsx');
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

    $('bn-tabla').addEventListener('change', async ev => {   // «Pagado por», caja pagada y nota de caja de un bono (se guardan al cambiar / salir del campo)
      const t = ev.target, d = t.dataset || {}; if (!puedeEditar || (d.pft == null && d.caja == null && d.cajanota == null)) return;
      const n = Number(d.pft != null ? d.pft : d.caja != null ? d.caja : d.cajanota), b = est.bonos.find(x => x.num_bono === n); if (!b) return;
      let cambio;
      if (d.pft != null) cambio = { pagado_fuera_tango: t.value === '1' };
      else if (d.cajanota != null) cambio = { caja_nota: t.value.trim() || null };
      else {
        const txt = t.value.trim(), v = txt === '' ? null : Number(txt.replace(/\./g, '').replace(',', '.'));
        if (v !== null && !Number.isFinite(v)) { avisosTipo('<div class="est mal">La caja pagada tiene que ser un importe (por ejemplo 6.182.000).</div>'); return; }
        cambio = { caja: v };
      }
      const { error } = await sb.from('rrhh_bonos').update(cambio).eq('num_bono', n);
      if (error) { avisosTipo('<div class="est mal">No pude guardar el bono ' + n + ': ' + esc(error.message) + '. Si dice que falta una columna, corré sql/rrhh_85 y sql/rrhh_86.</div>'); return; }
      Object.assign(b, cambio);
      if (d.pft == null) pintar();                                // recalcula la diferencia y el total
      avisosTipo('<div class="est ok">Bono ' + n + ' guardado.</div>');
    });
    $('bn-tabla').addEventListener('change', async ev => {   // concepto de Tango pagado por persona y bono (se guarda al salir del campo)
      const c = ev.target; if (!c.dataset || !c.dataset.conc || !puedeEditar) return;
      const [nb, lg] = c.dataset.conc.split('|').map(Number), txt = c.value.trim();
      if (txt !== '' && !/^\d{1,6}$/.test(txt)) { avisosTipo('<div class="est mal">El concepto tiene que ser un número de Tango (por ejemplo 55015).</div>'); return; }
      const { error } = await sb.from('rrhh_bonos_persona').update({ concepto: txt === '' ? null : Number(txt) }).eq('num_bono', nb).eq('legajo', lg);
      if (error) { avisosTipo('<div class="est mal">No pude guardar el concepto: ' + esc(error.message) + '. ¿Corriste sql/rrhh_85_bonos_pagado_fuera_tango.sql?</div>'); return; }
      est.personas.forEach(p => { if (p.num_bono === nb && p.legajo === lg) p.concepto = txt === '' ? null : Number(txt); });
      avisosTipo('<div class="est ok">Concepto guardado (bono ' + nb + ', legajo ' + lg + ').</div>');
    });
    $('bn-tabla').addEventListener('change', async ev => {   // cambio del tipo de un bono desde el desplegable
      const t = ev.target; if (!t.dataset || !t.dataset.tipo || !puedeEditar) return; const n = Number(t.dataset.tipo), b = est.bonos.find(x => x.num_bono === n); if (!b) return;
      const { error } = await sb.from('rrhh_bonos').update({ tipo: t.value }).eq('num_bono', n);
      if (error) { t.value = b.tipo === 'sin_discriminar' ? 'montaje' : b.tipo; avisosTipo('<div class="est mal">No pude guardar el tipo: ' + esc(error.message) + '</div>'); return; }
      b.tipo = t.value; avisosTipo('<div class="est ok">Tipo del bono ' + n + ' guardado: ' + esc(Bonos.TIPOS[t.value]) + '.</div>');
    });
    $('bn-alertas').addEventListener('click', async ev => {
      if (!ev.target || ev.target.id !== 'bn-a-montaje' || !puedeEditar) return;
      const { error } = await sb.from('rrhh_bonos').update({ tipo: 'montaje' }).eq('tipo', 'sin_discriminar');
      if (error) { avisosTipo('<div class="est mal">No pude actualizar: ' + esc(error.message) + '</div>'); return; }
      est.bonos.forEach(b => { if (b.tipo === 'sin_discriminar') b.tipo = 'montaje'; }); pintar(); avisosTipo('<div class="est ok">Los bonos sin discriminar pasaron a Montaje.</div>');
    });
    $('bn-tabs').addEventListener('click', ev => {
      const t = ev.target.closest('[data-v]'); if (t) { est.vista = t.dataset.v; pintarTabs(); pintar(); return; }
      if (ev.target.closest('#bn-export')) exportar();
    });
    if (puedeEditar) { $('bn-archivo').addEventListener('change', alElegir); $('bn-importar').addEventListener('click', importar); }
    await cargar();
  }

  root.RRHHVistaBonos = { montar };
})(typeof window !== 'undefined' ? window : this);
