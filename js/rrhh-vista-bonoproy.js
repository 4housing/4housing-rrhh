/* ==========================================================================
   RRHH · pantalla «Bonos de proyecto»: precálculo del bono y del costo de un montaje a partir de la planilla que manda producción.
   Pestañas: Precálculos (planilla → cuánto cuesta, en pesos y USD, contra presupuesto y tercerizado) y Escalas (lo que cobra cada persona, lo carga RRHH).
   Se monta con RRHHVistaBonoProy.montar({ sb, $main, esc, PERM, XLSX, Bono, Plan, Tabla, titulo }). Necesita sql/rrhh_11_bonos_proyecto.sql. Sección «costos».
   Los importes no se guardan: se calculan acá con las escalas vigentes. Nada de esto toca Delta.
   ========================================================================== */
(function (root) {
  'use strict';
  const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
  const ars = n => (n == null || !isFinite(n) ? '' : Math.round(n).toLocaleString('es-AR'));
  const usd = n => (n == null || !isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }));
  const pct = n => (n == null ? '' : (n * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' %');
  const num = x => { if (x === '' || x == null) return null; const n = Number(String(x).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : NaN; };
  const numPlano = x => { if (x === '' || x == null) return null; const n = Number(String(x).replace(',', '.')); return isFinite(n) ? n : NaN; };
  /** «Apellido, Nombre» → «Apellido, Nom.» (el completo va en el cursor). */
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  async function traerTodo(sb, tabla, columnas, orden) {
    const out = [];
    for (let d = 0; ; d += 1000) {
      const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select(columnas)).range(d, d + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  const ESC_COLS = ['legajo', 'grupo', 'bruto', 'copar', 'jornal', 'adicional'];

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Bono: B, Plan: P, Tabla, titulo } = ctx, H = ctx.Hist || root.RRHHEscalasHist, PR = ctx.Proyectos || root.RRHHProyectos, modo = ctx.modo || 'bonos';
    if (modo === 'escalas') titulo('Escalas individuales', 'Excepciones: personas que cobran distinto de la escala de su categoría'); else titulo('Bonos de proyecto', 'Precálculo del bono y el costo de un montaje');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los bonos de proyecto hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('costos');
    const est = { tab: modo === 'escalas' ? 'esc' : 'pre', verTodas: false, proy: { lista: [], error: null }, empleados: [], nombres: new Map(), escalas: new Map(), escCat: [], emp: new Map(), lecCat: null, catTango: [], leCat: null, adic: [], leAac: null, bonos: [], personas: [], feriados: new Set(), sel: null, grid: null };
    const $ = id => document.getElementById(id);
    $main.innerHTML = `
      <div class="barra">${modo === 'escalas' ? '' : '<button type="button" class="btn" data-tab="pre">Precálculos</button> <button type="button" class="btn sec" data-tab="eva">Evaluación</button>'}</div>
      <div class="est" id="bp-msg" style="margin:8px 0"></div><div id="bp-form"></div><div id="bp-res"></div><div id="bp-tabla"></div>`;
    const msg = (t, c) => { const e = $('bp-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    async function cargar() {
      try {
        if (!est.uid && sb.auth && sb.auth.getUser) { const u = await sb.auth.getUser(); est.uid = u && u.data && u.data.user ? u.data.user.id : null; }
        const [emp, esca, bonos, pers, fer] = await Promise.all([traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento,activo,categoria,categoria_escala,categoria_recibo', ['legajo']).catch(() => traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento,activo,categoria,categoria_escala', ['legajo'])).catch(() => traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento,activo', ['legajo'])), traerTodo(sb, 'rrhh_escalas', '*', ['legajo']),
          traerTodo(sb, 'rrhh_bonoproy', '*', ['creado_en']), traerTodo(sb, 'rrhh_bonoproy_persona', '*', ['bono_id', 'legajo']), traerTodo(sb, 'rrhh_feriados', 'fecha', ['fecha']).catch(() => [])]);
        est.escCat = await traerTodo(sb, 'rrhh_escala_categoria', '*', ['grupo', 'categoria', 'periodo']).catch(() => []); if (PR && !est.proyCargado) { est.proy = await PR.cargar(sb); est.proyCargado = true; }
        est.catTango = await traerTodo(sb, 'rrhh_categorias_tango', '*', ['empresa', 'codigo']).catch(() => []); est.adic = await traerTodo(sb, 'rrhh_adicional_hora', '*', ['categoria', 'periodo']).catch(() => []); est.emp = new Map(emp.map(e => [e.legajo, e]));
        Object.assign(est, { empleados: emp, nombres: new Map(emp.map(e => [e.legajo, e.nombre])), escalas: new Map(esca.map(e => [e.legajo, e])), bonos: bonos.reverse(), personas: pers, feriados: new Set(fer.map(f => f.fecha)) });
        if (est.sel && !bonos.some(b => b.id === est.sel)) est.sel = null;
      } catch (e) { $('bp-tabla').innerHTML = '<div class="empty">No pude cargar: ' + esc(e.message) + '<br>¿Se corrió <code>sql/rrhh_11_bonos_proyecto.sql</code> en Supabase?</div>'; return; }
      pintar();
    }

    /* ---------------- cálculo ---------------- */
    const bonoSel = () => est.bonos.find(b => b.id === est.sel);
    /** Escala de una persona: la individual (rrhh_escalas) si existe; si no, la de su categoría vigente en el mes de la llegada. */
    function escalaDe(legajo, llegada) {
      const ind = est.escalas.get(legajo); if (ind) return { e: ind, fuente: 'individual' };
      return escalaCat(legajo, llegada);
    }
    /** Solo la escala de la categoría (ignora la individual). La categoría es la de la escala; si no tiene, la de recibo. */
    function escalaCat(legajo, llegada) {
      const emp = est.emp.get(legajo), cat = emp && (emp.categoria_escala || emp.categoria_recibo); if (!cat || !H) return null; const per = String(llegada).slice(0, 7);
      const a = H.vigente(est.escCat, 'administrativo', cat, per);
      if (a) return { e: { grupo: 'administrativo', bruto: Number(a.sueldo_recibo) / B.PARAMS.neto, copar: Number(a.copar) || 0 }, fuente: 'categoría ' + cat + ' (' + a.periodo + ')' };
      const o = H.vigente(est.escCat, 'operario', cat, per);
      if (o) { const ad = H.vigenteAdicional(est.adic, cat, per); return { e: { grupo: 'operario', jornal: Number(o.valor_hora), adicional: ad ? Number(ad.adicional_hora) : 0 }, fuente: 'categoría ' + cat + ' (' + o.periodo + ')' + (ad ? ' + adicional ' + ad.periodo : ''), sinAdicional: !ad }; }
      return null;
    }
    /** Porcentaje de ajuste del bono (0 a 100; 100 = sin ajuste). Sin la columna (falta sql/rrhh_87) vale 100. */
    const pctAjuste = b => { const n = Number(b && b.ajuste_pct); return b && b.ajuste_pct != null && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100; };
    /** Estado del precálculo. Sin las columnas de sql/rrhh_88 no hay aprobación ni cierre: todo queda como «precálculo». */
    const hayCierre = b => !!b && 'aprobado_en' in b, estadoDe = b => (hayCierre(b) && B.ESTADOS[b.estado] ? b.estado : 'precalculo');
    function filasDe(b, o) {
      const fer = new Set([...est.feriados, ...(b.feriados || [])]), flags = { finDeSemana: b.fin_de_semana, domingoAdicional: b.domingo_adicional }, aj = pctAjuste(b) / 100;
      const usarReal = !(o && o.previsto) && estadoDe(b) !== 'precalculo';      // aprobado o cerrado: quien ya tiene los días reales confirmados se calcula con esos
      return est.personas.filter(p => p.bono_id === b.id).map(p => {
        const fd = B.fechasDe(p, usarReal), r0 = escalaDe(p.legajo, fd.llegada), e = r0 && r0.e, dias = { ...B.contarDias(fd.llegada, fd.salida, fer), horasExtra: fd.horasExtra };
        const f = { legajo: p.legajo, persona: est.nombres.get(p.legajo) || '(sin padrón)', llegada: fd.llegada, salida: fd.salida, real: fd.real, dias, sinBono: p.sin_bono, obs: p.obs, sinEscala: !e, grupo: e ? e.grupo : 'administrativo', fuente: r0 ? r0.fuente : '', sinAdicional: !!(r0 && r0.sinAdicional) };
        if (e) {
          const v = B.valores(e.grupo, e), bo = B.bonoPersona(dias, v, flags), calc = p.sin_bono ? 0 : bo.total, bo2 = { ...bo, total: calc * aj };      // el ajuste (porcentaje para entrar en el presupuesto de bono) se aplica al bono de todos
          f.bonoCalc = calc; f.bono = bo2; f.sinSueldo = e.grupo !== 'operario' && b.sueldo_adm === false; f.costo = B.costoPersona(e.grupo, dias, v, bo2, null, { sinSueldo: f.sinSueldo });
        } else { f.bonoCalc = 0; f.bono = { total: 0 }; f.costo = { bono: 0, sueldo: 0, descanso: 0, ccss: 0, total: 0 }; }
        return f;
      });
    }

    /* ---------------- precálculos ---------------- */
    function pintarForm() {
      const b = bonoSel();
      const opts = est.bonos.map(x => '<option value="' + x.id + '"' + (x.id === est.sel ? ' selected' : '') + '>' + esc(x.nombre) + '</option>').join('');
      let h = `<div class="barra"><label>Precálculo<select id="bp-sel"><option value="">— elegir —</option>${opts}</select></label>`
        + (puedeEditar ? ' <button type="button" class="btn sec" id="bp-nuevo">Nuevo precálculo (a mano o con Excel)</button> <a href="#" id="bp-modelo" class="btn-mini">Descargar modelo vacío</a>' : '') + '</div>';
      if (est.nuevo && puedeEditar) h += `<div class="card"><div class="card-h"><h3>Nuevo precálculo</h3></div><div class="card-b"><div class="barra">
          <label>Proyecto<input id="n-proy" list="dl-proy" autocomplete="off" placeholder="Buscá IF o PL…" size="26"></label><label>Nombre (si lo dejás vacío, el del proyecto)<input id="n-nombre" placeholder="p. ej. Montaje Obra X"></label><label>Tipo<select id="n-tipo"><option value="montaje">Montaje</option><option value="posventa">Posventa</option><option value="produccion">Producción</option><option value="otro">Otro</option></select></label>
          <label>Planilla (Excel, opcional)<input type="file" id="n-file" accept=".xlsx,.xls"></label><button type="button" class="btn" id="n-ok">Crear</button> <button type="button" class="btn sec" id="n-no">Cancelar</button></div><p class="nota" style="margin:6px 0 0">Sin planilla se crea vacío y cargás las personas a mano, una por una, con sus fechas de viaje y regreso. Con planilla se leen todas juntas.</p></div></div>`;
      const eb = estadoDe(b), fch = x => { const d = x ? new Date(x) : null; return d && !isNaN(d) ? d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; };
      if (b) h += `<div class="card"><div class="card-h"><h3>${esc(b.nombre)}${hayCierre(b) ? ' <span class="est ' + (eb === 'precalculo' ? 'av' : 'ok') + '" style="font-size:12px;font-weight:normal;margin-left:8px">' + esc(B.ESTADOS[eb]) + (eb !== 'precalculo' && b.aprobado_en ? ' · aprobado el ' + fch(b.aprobado_en) : '') + (eb === 'cerrado' && b.cerrado_en ? ' · cerrado el ' + fch(b.cerrado_en) : '') + '</span>' : ''}</h3></div><div class="card-b"><div class="barra">
          <label>Proyecto<input id="b-proy" list="dl-proy" autocomplete="off" size="26" value="${esc(b.proyecto || '')}"></label>
          <label>T. de cambio ($/USD)<input id="b-tc" size="9" value="${b.tipo_cambio == null ? '' : String(b.tipo_cambio).replace('.', ',')}"></label>${puedeEditar ? '<button type="button" class="btn-mini" id="b-tcc" title="Promedio del dólar blue en Compras entre la primera llegada y la última salida">Tomar de Compras</button>' : ''}
          <label>Presupuesto (USD)<input id="b-pre" size="9" value="${b.presupuesto_usd == null ? '' : String(b.presupuesto_usd).replace('.', ',')}"></label>
<label>Tercerizado (USD)<input id="b-ter" size="9" value="${b.tercerizado_usd == null ? '' : String(b.tercerizado_usd).replace('.', ',')}"></label>
          ${'ajuste_pct' in b ? `<label title="Lo que el PM tiene en el costeo del proyecto para bonos (sin pasajes ni viáticos)">Presupuesto de bono (USD)<input id="b-preb" size="9" value="${b.presupuesto_bono_usd == null ? '' : String(b.presupuesto_bono_usd).replace('.', ',')}"></label>
          <label title="Porcentaje del bono calculado que se paga. 100 = completo.">Ajuste del bono (%)<input id="b-aj" size="5" inputmode="decimal" value="${String(pctAjuste(b)).replace('.', ',')}"></label>${puedeEditar ? '<button type="button" class="btn-mini" id="b-ajmax" title="Pone el mayor porcentaje con el que el bono entra en el presupuesto de bono">Usar el máximo que entra</button>' : ''}` : ''}
          <label style="flex-direction:row;gap:5px;align-items:center"><input type="checkbox" id="b-fds"${b.fin_de_semana ? ' checked' : ''}> Fin de semana (domingo como sábado, ×1,5)</label>
          <label style="flex-direction:row;gap:5px;align-items:center"><input type="checkbox" id="b-dom"${b.domingo_adicional ? ' checked' : ''}> Domingo adicional (×2, como Tango)</label>
          ${'sueldo_adm' in b ? `<label style="flex-direction:row;gap:5px;align-items:center" title="Tildado: el costo suma el sueldo (recibo + coparticipación), el descanso y las cargas de los administrativos. Destildado: de los administrativos se cuenta solo el bono, porque siguen trabajando igual acá o allá. Los operarios se cuentan siempre."><input type="checkbox" id="b-sadm"${b.sueldo_adm === false ? '' : ' checked'}> Contemplar sueldo de administrativos</label>` : ''}
          ${puedeEditar ? '<button type="button" class="btn" id="b-guardar">Guardar</button> <button type="button" class="btn sec" id="b-borrar">Borrar precálculo</button>' : ''}</div>
          ${puedeEditar && eb === 'precalculo' ? `<div class="barra" style="margin-top:10px;border-top:1px solid #e3e0d6;padding-top:10px"><b style="align-self:center">Persona a mano</b>
            <label>Persona<select id="p-leg"><option value="">— elegir —</option>${est.empleados.filter(e => e.activo !== false).slice().sort((a, c) => String(a.nombre).localeCompare(String(c.nombre))).map(e => '<option value="' + e.legajo + '">' + esc(e.nombre + ' (' + e.legajo + ')') + '</option>').join('')}</select></label>
            <label>Viaje (llegada)<input type="date" id="p-lle"></label><label>Inicio en obra<input type="date" id="p-ini"></label><label>Fin en obra<input type="date" id="p-fin"></label><label>Regreso (salida)<input type="date" id="p-sal"></label>
            <label>Hs extra<input id="p-he" size="5" inputmode="decimal"></label><label>Observaciones<input id="p-obs" size="18" maxlength="200"></label>
            <button type="button" class="btn" id="p-ok">Agregar / actualizar</button></div>
            <p class="nota" style="margin:6px 0 0">Los sábados, domingos y feriados se cuentan solos entre el viaje y el regreso (con los feriados cargados). Si la persona ya está en el precálculo, se actualizan sus fechas. Para corregir a alguien, tocá «Editar» en su fila.</p>` : ''}
          <p class="nota" style="margin:6px 0 0"><b>Cómo se calcula el bono (fórmulas de Tango):</b> administrativos (55015/55020): el día vale el 20 % de (efectivo + bruto × 0,83) ÷ 5 · operarios (55025/55029): el día vale jornal por hora × 9 × 0,83, sin adicional · sábado × 1,5 · domingo y feriado × 2. Los domingos solo se pagan si tildás una de las dos casillas de domingo.</p>
          ${hayCierre(b) && puedeEditar ? (eb === 'precalculo' ? `<div class="barra" style="margin-top:10px;border-top:1px solid #e3e0d6;padding-top:10px"><b style="align-self:center">Aprobación</b><label>Nota (obligatoria si supera el presupuesto de bono)<input id="a-nota" size="40" maxlength="300"></label><button type="button" class="btn" id="a-aprobar">Aprobar</button></div><p class="nota" style="margin:6px 0 0">Al aprobar, la planificación queda fija y se habilita la carga de los días reales para el cierre.</p>`
            : eb === 'aprobado' ? `<div class="barra" style="margin-top:10px;border-top:1px solid #e3e0d6;padding-top:10px"><b style="align-self:center">Cierre: días reales</b>
              <label>Persona<select id="r-leg"><option value="">— elegir —</option>${est.personas.filter(p => p.bono_id === b.id).map(p => '<option value="' + p.legajo + '">' + esc((est.nombres.get(p.legajo) || '(sin padrón)') + ' (' + p.legajo + ')' + (p.real_llegada && p.real_salida ? ' ✓' : '')) + '</option>').join('')}</select></label>
              <label>Viaje real<input type="date" id="r-lle"></label><label>Regreso real<input type="date" id="r-sal"></label><label>Hs extra reales<input id="r-he" size="5" inputmode="decimal"></label>
              <button type="button" class="btn" id="r-ok">Guardar días reales</button> <button type="button" class="btn sec" id="r-copiar" title="A quienes todavía no tienen días reales les pone los previstos">Fue como estaba previsto (los que faltan)</button>
              <button type="button" class="btn" id="r-cerrar">Cerrar montaje</button> <button type="button" class="btn sec" id="a-volver">Volver a precálculo</button></div>
              <p class="nota" style="margin:6px 0 0">${b.aprobado_nota ? 'Nota de aprobación: ' + esc(b.aprobado_nota) + '. ' : ''}Lo confirma el supervisor, sin depender de las fichadas. A medida que cargás los días reales el bono y el costo se recalculan con ellos; para cerrar tienen que estar todos (${B.pendientesCierre(est.personas.filter(p => p.bono_id === b.id)).length} sin confirmar).</p>`
            : `<div class="barra" style="margin-top:10px;border-top:1px solid #e3e0d6;padding-top:10px"><b style="align-self:center">Montaje cerrado</b>${!('emitido_num_bono' in b) ? '<button type="button" class="btn sec" id="r-reabrir">Reabrir para corregir días</button>'
              : b.emitido_num_bono ? '<span style="align-self:center">Emitido al histórico como bono N.º ' + esc(b.emitido_num_bono) + (b.emitido_en ? ' el ' + fch(b.emitido_en) : '') + '</span> <button type="button" class="btn sec" id="e-anular" title="Borra el bono del histórico; el montaje queda cerrado y se puede volver a emitir">Anular emisión</button>'
              : '<label>Mes en que se paga<input type="month" id="e-mes"></label><label>Tipo y concepto de Tango<select id="e-tc">' + Object.keys(B.CONCEPTOS_TANGO).map(t => B.CONCEPTOS_TANGO[t].administrativo.map(c => '<option value="' + t + ':' + c + '">' + ({ montaje: 'Montaje', posventa: 'Postventa', produccion: 'Producción' }[t] || t) + ' · adm. ' + c + ' · oper. ' + B.CONCEPTOS_TANGO[t].operario[0] + '</option>').join('')).join('') + '</select></label><label>Pagado por<select id="e-pft"><option value="0">Tango</option><option value="1">Fuera de Tango</option></select></label><button type="button" class="btn" id="e-emitir">Emitir al histórico</button> <button type="button" class="btn sec" id="r-reabrir">Reabrir para corregir días</button>'}</div>${b.aprobado_nota ? '<p class="nota" style="margin:6px 0 0">Nota de aprobación: ' + esc(b.aprobado_nota) + '.</p>' : ''}`) : ''}</div></div>`;
      if (PR) h += PR.datalist('dl-proy', PR.filtrar(est.proy.lista)) + (est.proy.error ? '<div class="est av" style="margin-top:6px">No pude leer la lista de proyectos (' + esc(est.proy.error) + '). ¿Se corrió sql/rrhh_16_proyectos_y_presentismo.sql? Mientras tanto podés escribir el proyecto a mano.</div>' : '');
      $('bp-form').innerHTML = h;
    }

    function pintarPre() {
      pintarForm(); const b = bonoSel();
      if (!b) { $('bp-res').innerHTML = ''; $('bp-tabla').innerHTML = '<div class="empty">Elegí un precálculo o creá uno nuevo (a mano, o con la planilla que manda producción).</div>'; return; }
      const filas = filasDe(b), r = B.resumen(filas, { tipoCambio: b.tipo_cambio, presupuestoUsd: b.presupuesto_usd, tercerizadoUsd: b.tercerizado_usd });
      const bonoCalc = filas.reduce((s, f) => s + (f.bonoCalc || 0), 0), ap = 'ajuste_pct' in b ? B.ajustePresupuesto(bonoCalc, b.presupuesto_bono_usd, b.tipo_cambio, pctAjuste(b)) : null; est.ajuste = ap;
      const lineaAj = !('ajuste_pct' in b) ? '' : '<br><b>Presupuesto de bono:</b> ' + (ap ? 'bono calculado $ ' + ars(ap.bonoCalculado) + (pctAjuste(b) < 100 ? ' · con ajuste del ' + pct(pctAjuste(b) / 100) + ' → $ ' + ars(ap.bonoAjustado) : '') + ' · presupuesto $ ' + ars(ap.presupuestoPesos)
        + ' · ' + (ap.entra ? '<span style="color:#2e6b3a">entra, quedan ' + usd(Math.abs(ap.diferenciaUsd)) + ' USD</span>' : '<span style="color:#a12a2a"><b>se pasa ' + usd(Math.abs(ap.diferenciaUsd)) + ' USD</b> · para entrar habría que pagar como máximo el ' + pct(ap.pctMaximo / 100) + ' del bono</span>')
        : '<i>cargá el presupuesto de bono (USD) y el tipo de cambio para comparar</i>' + (pctAjuste(b) < 100 ? ' · ajuste aplicado: ' + pct(pctAjuste(b) / 100) : ''));
      const falta = filas.filter(f => f.sinEscala);
      const cmp = (c, t) => (c ? '<b>' + t + ':</b> ' + (c.diferencia >= 0 ? 'queda ' : 'se pasa ') + usd(Math.abs(c.diferencia)) + ' USD (' + pct(Math.abs(c.porcentaje)) + ')' : '');
      $('bp-res').innerHTML = `<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7">
        <b>Cobran las personas (bono):</b> $ ${ars(r.total.bono)} · es lo que se le informa a cada una, en la columna «Cobra (bono)»<br>
        <b>Costo para la empresa:</b> $ ${ars(r.total.total)}${r.totalUsd != null ? ' · USD ' + usd(r.totalUsd) : ' · <i>cargá el tipo de cambio para ver USD</i>'}
        (bono $ ${ars(r.total.bono)} · sueldo de los días $ ${ars(r.total.sueldo)} · descanso, 1 día cada 5, $ ${ars(r.total.descanso)} · cargas $ ${ars(r.total.ccss)})<br>
        Administrativos $ ${ars(r.porGrupo.administrativo.total)}${b.sueldo_adm === false ? ' <i>(solo bono: no se contempla su sueldo)</i>' : ''} · Operarios $ ${ars(r.porGrupo.operario.total)}<br>
        ${(() => { if (estadoDe(b) === 'precalculo' || !filas.some(f => f.real)) return ''; const rp = B.resumen(filasDe(b, { previsto: true }), {}); return '<b>Previsto al aprobar:</b> cobraban $ ' + ars(rp.total.bono) + ' · costo $ ' + ars(rp.total.total) + ' → <b>con los días reales:</b> cobran $ ' + ars(r.total.bono) + ' · costo $ ' + ars(r.total.total) + ' (' + filas.filter(f => f.real).length + ' de ' + filas.length + ' personas confirmadas)<br>'; })()}${cmp(r.contraPresupuesto, 'Contra presupuesto')}${r.contraPresupuesto && r.contraTercerizado ? ' · ' : ''}${cmp(r.contraTercerizado, 'Contra tercerizado')}${lineaAj}
        ${falta.length ? '<br><span style="color:#a15c00">⚠ ' + falta.length + ' persona(s) sin escala (cuentan como $ 0): ' + esc(falta.map(f => f.legajo).join(', ')) + '. Asignales una categoría en «Escalas salariales» o cargales una escala individual.</span>' : ''}${filas.some(f => f.sinAdicional) ? '<br><span style="color:#a15c00">⚠ ' + filas.filter(f => f.sinAdicional).length + ' operario(s) con escala por categoría: el adicional por hora se toma como 0 porque no hay adicional cargado para su categoría (Escalas salariales, paso 4).</span>' : ''}</div></div>`;
      const cols = (puedeEditar ? [{ k: 'acc', titulo: '', cls: 'izq', min: 104, anchoMin: 104, texto: () => '', html: f => (estadoDe(b) === 'cerrado' ? '' : '<button type="button" class="btn-mini" data-pedit="' + f.legajo + '">' + (estadoDe(b) === 'aprobado' ? 'Días reales' : 'Editar') + '</button>' + (estadoDe(b) === 'precalculo' ? ' <button type="button" class="btn-mini" data-pquitar="' + f.legajo + '" title="Quitar del precálculo">✕</button>' : '')) }] : []).concat([
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 88, texto: f => corto(f.persona), html: f => '<span title="' + esc(f.legajo + ' · ' + f.persona + ' · ' + (f.grupo === 'operario' ? 'operario' : 'administrativo') + (f.fuente ? ' · escala: ' + f.fuente : '') + (f.obs ? ' — ' + f.obs : '')) + '">' + esc(corto(f.persona)) + (f.sinEscala ? ' ⚠' : '') + '</span>', valor: f => f.persona },
        { k: 'per', titulo: 'Período', cls: 'izq', min: 96, texto: f => dmy(f.llegada).slice(0, 5) + '-' + dmy(f.salida).slice(0, 5) + (f.real ? ' ✓' : ''), html: f => '<span title="' + (f.real ? 'Días reales confirmados en el cierre' : estadoDe(b) === 'precalculo' ? 'Fechas previstas' : 'Fechas previstas: todavía sin días reales') + '">' + esc(dmy(f.llegada).slice(0, 5) + '-' + dmy(f.salida).slice(0, 5)) + (f.real ? ' ✓' : '') + '</span>', valor: f => f.llegada },
        { k: 'se', titulo: 'Días\nsem.', tipo: 'n', min: 52, texto: f => String(f.dias.semana), valor: f => f.dias.semana }, { k: 'sb', titulo: 'Sába-\ndos', tipo: 'n', min: 52, texto: f => String(f.dias.sabados), valor: f => f.dias.sabados },
        { k: 'dm', titulo: 'Do-\nmingos', tipo: 'n', min: 52, texto: f => String(f.dias.domingos), valor: f => f.dias.domingos }, { k: 'fe', titulo: 'Feria-\ndos', tipo: 'n', min: 52, texto: f => String(f.dias.feriados), valor: f => f.dias.feriados },
        { k: 'he', titulo: 'Hs\nextra', tipo: 'n', min: 52, texto: f => String(f.dias.horasExtra), valor: f => f.dias.horasExtra },
        { k: 'bono', titulo: 'Cobra\n(bono)', tipo: 'n', min: 70, texto: f => ars(f.bono.total), valor: f => f.bono.total }, { k: 'sue', titulo: 'Sueldo\ndías', tipo: 'n', min: 70, texto: f => ars(f.costo.sueldo), valor: f => f.costo.sueldo },
        { k: 'des', titulo: 'Des-\ncanso', tipo: 'n', min: 66, texto: f => ars(f.costo.descanso), valor: f => f.costo.descanso },
        { k: 'car', titulo: 'Car-\ngas', tipo: 'n', min: 66, texto: f => ars(f.costo.ccss), valor: f => f.costo.ccss }, { k: 'tot', titulo: 'Costo\nempresa', tipo: 'n', min: 74, texto: f => ars(f.costo.total), valor: f => f.costo.total },
        { k: 'sb2', titulo: 'Sin\nbono', cls: 'izq', min: 46, texto: f => (f.sinBono ? 'Sí' : ''), html: f => '<input type="checkbox" data-sinbono="' + f.legajo + '"' + (f.sinBono ? ' checked' : '') + (puedeEditar ? '' : ' disabled') + '>' }]);
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('bp-tabla'), id: 'bonoproy-pre-v1', columnas: cols, esc, compacta: true, fijo: true, filaAttrs: f => (f.sinEscala ? 'style="background:#fbf6e6"' : ''),
        pie: rows => (puedeEditar ? [''] : []).concat(['', 'TOTAL · ' + rows.length + ' pers.', '', String(rows.reduce((s, f) => s + f.dias.semana, 0)), String(rows.reduce((s, f) => s + f.dias.sabados, 0)), String(rows.reduce((s, f) => s + f.dias.domingos, 0)), String(rows.reduce((s, f) => s + f.dias.feriados, 0)), String(rows.reduce((s, f) => s + f.dias.horasExtra, 0)),
          ars(rows.reduce((s, f) => s + f.bono.total, 0)), ars(rows.reduce((s, f) => s + f.costo.sueldo, 0)), ars(rows.reduce((s, f) => s + f.costo.descanso, 0)), ars(rows.reduce((s, f) => s + f.costo.ccss, 0)), ars(rows.reduce((s, f) => s + f.costo.total, 0)), '']) });
      est.grid.render(filas);
    }


    /* ---------------- evaluación al volver ---------------- */
    const CRIT = [['plan', 'Planifi-\ncación', 'Cumplimiento de planificación'], ['calidad', 'Cali-\ndad', 'Calidad del trabajo ejecutado'], ['herramientas', 'Herra-\nmientas', 'Cuidado de herramientas y recursos'], ['compromiso', 'Compro-\nmiso', 'Compromiso profesional, trabajo colaborativo y cuidado del entorno']];
    const pesosDe = b => ({ plan: Number(b.peso_plan), calidad: Number(b.peso_calidad), herramientas: Number(b.peso_herramientas), compromiso: Number(b.peso_compromiso) });
    function pintarEva() {
      const opts = est.bonos.map(x => '<option value="' + x.id + '"' + (x.id === est.sel ? ' selected' : '') + '>' + esc(x.nombre) + '</option>').join(''), b = bonoSel();
      let h = '<div class="barra"><label>Precálculo<select id="bp-sel"><option value="">— elegir —</option>' + opts + '</select></label></div>'
        + '<div class="est av">Supuesto a confirmar con RRHH: cada criterio se califica de 0 a 100 y el bono a pagar es el calculado × el promedio ponderado. Una nota por persona. Si no hay nota en los cuatro criterios, la persona figura «sin evaluar».</div>';
      if (b) { const w = pesosDe(b); h += '<div class="card"><div class="card-b"><div class="barra"><b>Pesos (%)</b>' + CRIT.map(c => '<label title="' + esc(c[2]) + '">' + c[1].replace('-\n', '') + '<input id="w-' + c[0] + '" size="3" value="' + w[c[0]] + '"' + (puedeEditar ? '' : ' disabled') + '></label>').join('')
        + (puedeEditar ? '<button type="button" class="btn" id="w-ok">Guardar pesos</button>' : '') + '</div></div></div>'; }
      $('bp-form').innerHTML = h;
      if (!b) { $('bp-res').innerHTML = ''; $('bp-tabla').innerHTML = '<div class="empty">Elegí el precálculo del proyecto a evaluar.</div>'; return; }
      const w = pesosDe(b), filas = filasDe(b).map(f => { const p = est.personas.find(x => x.bono_id === b.id && x.legajo === f.legajo), notas = { plan: p.eval_plan, calidad: p.eval_calidad, herramientas: p.eval_herramientas, compromiso: p.eval_compromiso }, pc = B.evaluar(notas, w);
        return { ...f, notas, eobs: p.eval_obs || '', pc, apagar: pc == null ? null : f.bono.total * pc }; });
      const ev = filas.filter(f => f.pc != null), tot = filas.reduce((s, f) => s + f.bono.total, 0), pag = ev.reduce((s, f) => s + f.apagar, 0);
      $('bp-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>Evaluadas:</b> ' + ev.length + ' de ' + filas.length + ' · <b>Bono calculado:</b> $ ' + ars(tot) + ' · <b>Bono a pagar (solo evaluadas):</b> $ ' + ars(pag)
        + (ev.length < filas.length ? '<br><span style="color:#a15c00">⚠ Faltan evaluar ' + (filas.length - ev.length) + ' persona(s); su bono todavía no se considera a pagar.</span>' : '') + '</div></div>';
      const inp = (f, k) => '<input type="text" inputmode="decimal" size="3" style="width:42px;text-align:right" data-eva="' + f.legajo + ':' + k + '" value="' + (f.notas[k] == null ? '' : String(f.notas[k]).replace('.', ',')) + '"' + (puedeEditar ? '' : ' disabled') + '>';
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo }, { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 92, texto: f => corto(f.persona), html: f => '<span title="' + esc(f.legajo + ' · ' + f.persona) + '">' + esc(corto(f.persona)) + '</span>', valor: f => f.persona },
        { k: 'bono', titulo: 'Bono\ncalc.', tipo: 'n', min: 74, texto: f => ars(f.bono.total), valor: f => f.bono.total },
        ...CRIT.map(c => ({ k: c[0], titulo: c[1], cls: 'izq', min: 56, texto: f => (f.notas[c[0]] == null ? '' : String(f.notas[c[0]])), html: f => inp(f, c[0]), valor: f => (f.notas[c[0]] == null ? -1 : Number(f.notas[c[0]])) })),
        { k: 'pc', titulo: '%', tipo: 'n', min: 52, texto: f => (f.pc == null ? '—' : pct(f.pc)), valor: f => (f.pc == null ? -1 : f.pc) },
        { k: 'pag', titulo: 'A\npagar', tipo: 'n', min: 78, texto: f => (f.apagar == null ? '' : ars(f.apagar)), valor: f => (f.apagar == null ? 0 : f.apagar) },
        { k: 'obs', titulo: 'Obser-\nvaciones', cls: 'izq', min: 120, texto: f => f.eobs, html: f => '<input type="text" style="width:112px" data-evaobs="' + f.legajo + '" value="' + esc(f.eobs) + '"' + (puedeEditar ? '' : ' disabled') + '>' }];
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('bp-tabla'), id: 'bonoproy-eva-v1', columnas: cols, esc, compacta: true, fijo: true, filaAttrs: f => (f.pc == null ? 'style="background:#fbf6e6"' : ''),
        pie: rows => ['', 'TOTAL · ' + rows.length + ' pers.', ars(rows.reduce((s, f) => s + f.bono.total, 0)), '', '', '', '', '', ars(rows.reduce((s, f) => s + (f.apagar || 0), 0)), ''] });
      est.grid.render(filas);
    }
    async function guardarEval(legajo, cambios) {
      const { error } = await sb.from('rrhh_bonoproy_persona').update({ ...cambios, eval_por: est.uid || null, eval_en: new Date().toISOString() }).eq('bono_id', est.sel).eq('legajo', legajo);
      if (error) return msg('No pude guardar: ' + error.message, 'er');
      const p = est.personas.find(x => x.bono_id === est.sel && x.legajo === legajo); if (p) Object.assign(p, cambios); pintarEva(); msg('');
    }
    async function guardarPesos() {
      const w = {}; for (const c of CRIT) w[c[0]] = numPlano($('w-' + c[0]).value);
      if (Object.values(w).some(x => x == null || Number.isNaN(x) || x < 0)) return msg('Los pesos tienen que ser números de 0 en adelante.', 'er');
      const suma = Object.values(w).reduce((a, x) => a + x, 0); if (Math.abs(suma - 100) > 1e-9) return msg('Los pesos suman ' + suma + ' y tienen que sumar 100.', 'er');
      const { error } = await sb.from('rrhh_bonoproy').update({ peso_plan: w.plan, peso_calidad: w.calidad, peso_herramientas: w.herramientas, peso_compromiso: w.compromiso }).eq('id', est.sel);
      if (error) return msg('No pude guardar: ' + error.message, 'er'); await cargar(); msg('Pesos guardados.', 'ok');
    }

    /* ---------------- categorías: histórico de sueldos por categoría y mes + categoría de cada persona ---------------- */
    const permConfig = PERM.editar.has('config');
    const catsEscala = () => [...new Set(est.escCat.map(f => f.categoria))].sort();
    function pintarCat() {
      $('bp-form').innerHTML = (puedeEditar ? `<div class="card"><div class="card-h"><h3>1 · Catálogo de categorías de Tango</h3></div><div class="card-b"><div class="barra">
          <label>Excel de categorías<input type="file" id="c-cat" accept=".xlsx,.xls"></label>
          <label>Empresa del archivo<select id="c-cat-emp"><option value="auto">Según el nombre de la hoja</option><option value="4H">4H · 4Commerce</option><option value="4H_OC">4H OC · Órdenes de compra</option></select></label><button type="button" class="btn" id="c-cat-ok" disabled>Guardar catálogo</button></div>
          <p class="nota" style="margin:6px 0 0">Sirve el Excel «Traducción de categorías» (hojas «4commerce» y «4commerce Ordenes de compra») o el export de <b>Categorías</b> de Tango de una empresa: en ese caso elegí la empresa. Hace falta que tenga las columnas Código, Descripción, Unidad de expresión y Sueldo.</p>
          <div class="est" id="c-cat-est" style="margin:8px 0">${est.catTango.length ? 'Catálogo cargado: ' + est.catTango.length + ' categorías.' : 'Todavía no hay catálogo: cargalo primero, así los Excel de sueldos se traducen a la categoría de Tango.'}</div></div></div>` : '')
        + (puedeEditar ? `<div class="card"><div class="card-h"><h3>2 · Cargar el histórico de sueldos</h3></div><div class="card-b"><div class="barra">
          <label>Excel de sueldos (administrativos «SUE Adm.» o UOM «Valor Diario»)<input type="file" id="c-file" accept=".xlsx,.xls"></label></div>
          <div class="est" id="c-prev" style="margin:8px 0"></div><div class="barra" id="c-acc" hidden><label style="flex-direction:row;gap:5px;align-items:center"><input type="checkbox" id="c-sosp"> Incluir también las filas sospechosas</label><button type="button" class="btn" id="c-ok">Importar</button></div>
          <p class="nota" style="margin-bottom:0">Se leen en el navegador; solo se guardan categoría, mes, sueldo de recibo, copar, IPC y valor por hora. Los meses futuros se ignoran. Volver a importar actualiza los meses que ya estaban.
          Administrativos: «Sueldo Recibo» es el neto del recibo. UOM: valor por hora de la paritaria.</p></div></div>` : '<div class="est av">Tu usuario puede ver las categorías pero no cargarlas.</div>')
        + (puedeEditar ? `<div class="card"><div class="card-h"><h3>Actualizar un mes</h3></div><div class="card-b"><div class="barra">
          <label>Grupo<select id="u-grupo"><option value="administrativo">Administrativos</option><option value="operario">UOM</option></select></label>
          <label>Mes nuevo<input type="month" id="u-mes"></label><label>Aumento (%)<input id="u-pct" size="6" inputmode="decimal" placeholder="p. ej. 5"></label><button type="button" class="btn-mini" id="u-ipc" title="Calcula el IPC acumulado de los 3 meses anteriores con los índices de Compras. Podés cambiar el % antes de calcular.">Proponer IPC trimestral</button>
          <label>Se calcula sobre<select id="u-base"><option value="ant">El mes anterior</option><option value="mes">Un mes base</option></select></label><label id="u-base-l" hidden>Mes base<input type="month" id="u-mesbase"></label>
          <label>Redondear a<input id="u-red" size="6" value="1000" inputmode="decimal"></label><button type="button" class="btn" id="u-calc">Calcular</button></div>
          <div class="est" id="u-msg" style="margin:8px 0"></div><div id="u-prev"></div>
          <p class="nota" style="margin-bottom:0">Administrativos: el % (IPC acumulado del trimestre, a revisar con RRHH) se aplica al sueldo de recibo y a la copar. UOM: el % de la paritaria se aplica al valor hora, sobre el mes anterior o sobre un mes base según lo que determine el sindicato; el adicional y el presentismo se heredan y se pueden corregir. Siempre ves la propuesta antes de guardar.</p></div></div>` : '')
        + `<div class="card"><div class="card-h"><h3>3 · Categoría de cada persona</h3></div><div class="card-b"><div class="barra">${permConfig ? '<label>Leer las categorías de Tango del «Resumen de conceptos liquidados» (Excel)<input type="file" id="c-res" accept=".xlsx,.xls"></label>' : '<span class="nota">Para completar categorías hace falta permiso de Editar en «Config».</span>'}</div>
          <div class="est" id="c-res-est" style="margin:8px 0"></div></div></div>`
        + (puedeEditar ? `<div class="card"><div class="card-h"><h3>4 · Adicional por hora de operarios (AACFA = «A cuenta F.Aum» en Tango)</h3></div><div class="card-b"><div class="barra">
          <label>Libro de bonos (hoja «AACFA»)<input type="file" id="c-aac" accept=".xlsx,.xls"></label><button type="button" class="btn" id="c-aac-ok" disabled>Importar</button></div>
          <div class="est" id="c-aac-est" style="margin:8px 0"></div>
          <div class="barra"><label>O a mano: categoría<select id="c-aac-cat">${[...new Set(est.escCat.filter(f => f.grupo === 'operario').map(f => f.categoria))].sort().map(c => '<option>' + esc(c) + '</option>').join('')}</select></label>
            <label>Desde el mes<input type="month" id="c-aac-mes" value="${new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0')}"></label><label>Adicional por hora<input id="c-aac-val" size="8" inputmode="decimal"></label><button type="button" class="btn sec" id="c-aac-add">Agregar</button></div>
          <p class="nota" style="margin-bottom:0">En el libro, el sueldo diario bruto de un operario es <b>valor hora × 9 + adicional × 8</b>. El adicional depende de la categoría y vale desde el mes en que se carga hasta que se cargue otro más nuevo.</p></div></div>` : '');
      $('bp-res').innerHTML = '';
      const cats = catsEscala(), filasH = est.escCat.map(f => ({ ...f }));
      const colsH = [{ k: 'g', titulo: 'Grupo', cls: 'izq', min: 56, texto: f => (f.grupo === 'operario' ? 'Operario' : 'Adm.') }, { k: 'cat', titulo: 'Categoría', cls: 'izq', sticky: true, min: 150, texto: f => f.categoria },
        { k: 'per', titulo: 'Mes', cls: 'izq', min: 60, texto: f => f.periodo.split('-').reverse().join('/'), valor: f => f.periodo },
        { k: 'sue', titulo: 'Sueldo\nrecibo', tipo: 'n', min: 84, texto: f => (f.sueldo_recibo == null ? '' : ars(Number(f.sueldo_recibo))), valor: f => Number(f.sueldo_recibo) || 0 }, { k: 'cop', titulo: 'Copar', tipo: 'n', min: 80, texto: f => (f.copar == null ? '' : ars(Number(f.copar))), valor: f => Number(f.copar) || 0 },
        { k: 'vh', titulo: 'Valor\nhora', tipo: 'n', min: 74, texto: f => (f.valor_hora == null ? '' : Number(f.valor_hora).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), valor: f => Number(f.valor_hora) || 0 },
        { k: 'pre', titulo: 'Presen-\ntismo', tipo: 'n', min: 74, texto: f => (f.presentismo == null ? '' : ars(Number(f.presentismo))), valor: f => Number(f.presentismo) || 0 },
        { k: 'ipc', titulo: 'IPC', tipo: 'n', min: 56, texto: f => (f.ipc == null ? '' : pct(Number(f.ipc))), valor: f => Number(f.ipc) || 0 }];
      colsH.forEach(c => { c.fijo = true; });
      const pers = est.empleados.filter(e => e.activo !== false).map(e => ({ legajo: e.legajo, persona: e.nombre, tango: e.categoria || '', escala: e.categoria_escala || '' }));
      const sel = f => '<select data-catesc="' + f.legajo + '" style="max-width:150px"' + (permConfig ? '' : ' disabled') + '><option value="">— sin categoría —</option>' + cats.map(c => '<option' + (c === f.escala ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + (f.escala && !cats.includes(f.escala) ? '<option selected>' + esc(f.escala) + '</option>' : '') + '</select>';
      const colsP = [{ k: 'leg', titulo: 'Legajo', tipo: 'n', cls: 'izq', sticky: true, min: 54, texto: f => String(f.legajo), valor: f => f.legajo }, { k: 'persona', titulo: 'Persona', cls: 'izq', min: 120, texto: f => corto(f.persona), html: f => '<span title="' + esc(f.persona) + '">' + esc(corto(f.persona)) + '</span>', valor: f => f.persona },
        { k: 'tango', titulo: 'Categoría\nen Tango', cls: 'izq', min: 150, texto: f => f.tango }, { k: 'escala', titulo: 'Categoría de la escala', cls: 'izq', min: 170, texto: f => f.escala || '(sin categoría)', html: sel, valor: f => f.escala }];
      colsP.forEach(c => { c.fijo = true; });
      $('bp-tabla').innerHTML = '<h3 style="margin:6px 0">Valor en Tango contra la escala vigente</h3><div id="c-tc"></div><div style="height:14px"></div><h3 style="margin:6px 0">Personas</h3><div id="c-tp"></div><div style="height:14px"></div><h3 style="margin:6px 0">Adicional por hora de operarios</h3><div id="c-ta"></div><div style="height:14px"></div><h3 style="margin:6px 0">Histórico por categoría y mes</h3><div id="c-th"></div>';
      const hoyD = new Date(), perHoy = hoyD.getFullYear() + '-' + String(hoyD.getMonth() + 1).padStart(2, '0'), ctl = H.controlTango(est.catTango, est.escCat, perHoy, B.PARAMS.neto).filter(x => x.estado !== 'no_aplica'), EST = { ok: 'Coincide', tango_atrasado: 'Tango atrasado', tango_adelantado: 'Tango adelantado', sin_escala: 'Sin escala cargada' };
      const fm = (x, u) => (x == null ? '' : u === 'horario' ? Number(x).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ars(Number(x)));
      const colsC = [{ k: 'emp', titulo: 'Empresa', cls: 'izq', min: 50, texto: f => (f.empresa === '4H_OC' ? '4H OC' : '4H') }, { k: 'cod', titulo: 'Código', cls: 'izq', sticky: true, min: 72, texto: f => f.codigo }, { k: 'desc', titulo: 'Descripción', cls: 'izq', min: 150, texto: f => f.descripcion },
        { k: 'que', titulo: 'Qué es', cls: 'izq', min: 74, texto: f => (f.unidad === 'horario' ? 'Valor hora' : f.empresa === '4H' ? 'Bruto' : 'Copar') }, { k: 'tg', titulo: 'En\nTango', tipo: 'n', min: 78, texto: f => fm(f.tango, f.unidad), valor: f => f.tango || 0 },
        { k: 'es', titulo: 'Escala\nvigente', tipo: 'n', min: 78, texto: f => fm(f.escala, f.unidad), valor: f => f.escala || 0 }, { k: 'df', titulo: 'Diferencia', tipo: 'n', min: 78, texto: f => fm(f.diferencia, f.unidad), valor: f => f.diferencia || 0 },
        { k: 'st', titulo: 'Estado', cls: 'izq', min: 116, texto: f => EST[f.estado] }];
      colsC.forEach(c => { c.fijo = true; });
      est.gridC = Tabla.crear({ el: $('c-tc'), id: 'bonoproy-cat-control-v1', columnas: colsC, esc, compacta: true, filaAttrs: f => (f.estado === 'ok' ? '' : 'style="background:#fbf6e6"'), vacio: 'Cargá el catálogo de Tango y las escalas para ver el control.' }); est.gridC.render(ctl);
      est.gridP = Tabla.crear({ el: $('c-tp'), id: 'bonoproy-cat-personas-v1', columnas: colsP, esc, compacta: true, filaAttrs: f => (f.escala ? '' : 'style="background:#fbf6e6"'), pie: rows => ['TOTAL', rows.length + ' personas', '', rows.filter(f => !f.escala).length + ' sin categoría'] }); est.gridP.render(pers);
      const colsA = [{ k: 'cat', titulo: 'Categoría', cls: 'izq', sticky: true, min: 90, texto: f => f.categoria }, { k: 'per', titulo: 'Desde', cls: 'izq', min: 70, texto: f => f.periodo.split('-').reverse().join('/'), valor: f => f.periodo },
        { k: 'ad', titulo: 'Adicional\npor hora', tipo: 'n', min: 90, texto: f => Number(f.adicional_hora).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), valor: f => Number(f.adicional_hora) }]; colsA.forEach(c => { c.fijo = true; });
      est.gridA = Tabla.crear({ el: $('c-ta'), id: 'bonoproy-cat-adicional-v1', columnas: colsA, esc, compacta: true, vacio: 'Todavía no hay adicional por hora cargado: los operarios con escala por categoría lo toman como 0.' }); est.gridA.render(est.adic.map(f => ({ ...f })));
      est.gridH = Tabla.crear({ el: $('c-th'), id: 'bonoproy-cat-historico-v1', columnas: colsH, esc, compacta: true, vacio: 'Todavía no hay escalas por categoría. Cargá el Excel de sueldos.' }); est.gridH.render(filasH);
    }
    function matrizHoja(wb, n) { return XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, range: 'A1:CZ400' }); }


    async function leerAacfaArchivo(file) {
      const $e = $('c-aac-est'); est.leAac = null; $('c-aac-ok').disabled = true; $e.className = 'est'; $e.textContent = 'Leyendo…';
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 300 }); let r = null;
        const orden = [...wb.SheetNames].sort((a, b) => (/aacfa/i.test(b) ? 1 : 0) - (/aacfa/i.test(a) ? 1 : 0));
        for (const n of orden) { const x = H.leerAacfa(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, range: 'A1:Z300' })); if (!x.errores.length) { r = x; break; } }
        if (!r) { $e.className = 'est mal'; $e.textContent = 'No encontré la hoja «AACFA» con las columnas Periodo, Código y AACFA.'; return; }
        est.leAac = r.filas; const per = [...new Set(r.filas.map(f => f.periodo))].sort();
        $e.className = 'est ' + (r.avisos.length ? 'av' : 'ok'); $e.textContent = r.filas.length + ' valores · ' + new Set(r.filas.map(f => f.categoria)).size + ' categorías · ' + (per.length > 1 ? per[0] + ' a ' + per[per.length - 1] : 'mes ' + per[0]) + '. ' + r.avisos.slice(0, 3).join(' ') + (per.length === 1 ? ' Vale desde ese mes hasta que cargues uno más nuevo.' : ''); $('c-aac-ok').disabled = false;
      } catch (e) { $e.className = 'est mal'; $e.textContent = 'No pude leer el Excel: ' + e.message; }
    }
    async function guardarAdicional(filas) {
      try { for (let i = 0; i < filas.length; i += 200) { const { error } = await sb.from('rrhh_adicional_hora').upsert(filas.slice(i, i + 200).map(f => ({ categoria: f.categoria, periodo: f.periodo, adicional_hora: f.adicional_hora, actualizado_en: new Date().toISOString() })), { onConflict: 'categoria,periodo' }); if (error) throw new Error(error.message); } }
      catch (e) { return msg('No pude guardar el adicional: ' + e.message + ' ¿Se corrió sql/rrhh_15_adicional_operarios.sql?', 'er'); }
      est.leAac = null; await cargar(); msg(filas.length + ' valor(es) de adicional guardados.', 'ok');
    }
    function agregarAdicional() {
      const cat = $('c-aac-cat').value, mes = $('c-aac-mes').value, v = numPlano($('c-aac-val').value);
      if (!cat) return msg('Primero cargá las escalas UOM para tener categorías de operarios.', 'er'); if (!/^\d{4}-\d{2}$/.test(mes)) return msg('Elegí el mes.', 'er'); if (v == null || Number.isNaN(v) || v < 0) return msg('El adicional tiene que ser un número de 0 en adelante.', 'er');
      guardarAdicional([{ categoria: cat, periodo: mes, adicional_hora: v }]);
    }

    /* ---------------- actualizar un mes ---------------- */

    async function proponerIpc() {
      const $m = $('u-msg'), mes = $('u-mes').value; if (!/^\d{4}-\d{2}$/.test(mes)) { $m.className = 'est mal'; $m.textContent = 'Primero elegí el mes nuevo.'; return; }
      $m.className = 'est'; $m.textContent = 'Leyendo el IPC de Compras…';
      const { data, error } = await sb.rpc('rrhh_ipc_indice');
      if (error) { $m.className = 'est mal'; $m.textContent = 'No pude leer el IPC de Compras (' + error.message + '). ¿Se corrió sql/rrhh_17_ipc_indice.sql? Podés escribir el % a mano.'; return; }
      const r = H.ipcTrimestral(data || [], mes), fm = x => x.split('-').reverse().join('/');
      if (!r) { $m.className = 'est av'; $m.textContent = 'Compras todavía no tiene los índices necesarios para ' + fm(mes) + ' (hacen falta ' + fm(H.mesAnterior(H.mesAnterior(H.mesAnterior(H.mesAnterior(mes))))) + ' y ' + fm(H.mesAnterior(mes)) + '). Escribí el % a mano.'; return; }
      $('u-pct').value = (Math.round(r.pct * 10000) / 100).toString().replace('.', ','); $m.className = 'est ok';
      $m.textContent = 'IPC acumulado de ' + fm(r.desde) + ' a ' + fm(r.hasta) + ': ' + $('u-pct').value + ' % (índice ' + fm(r.hasta) + ' ÷ índice ' + fm(H.mesAnterior(r.desde)) + '). Es una propuesta: podés cambiar el % y apretar Calcular.';
    }
    function calcularMes() {
      const grupo = $('u-grupo').value, mes = $('u-mes').value, pctTxt = $('u-pct').value.trim(), pct = pctTxt === '' ? 0 : numPlano(pctTxt), base = $('u-base').value, mesBase = $('u-mesbase').value, unidad = numPlano($('u-red').value), $m = $('u-msg');
      if (!/^\d{4}-\d{2}$/.test(mes)) { $m.className = 'est mal'; $m.textContent = 'Elegí el mes nuevo.'; return; } if (Number.isNaN(pct) || pct < 0) { $m.className = 'est mal'; $m.textContent = 'El aumento tiene que ser un número de 0 en adelante.'; return; }
      if (base === 'mes' && !/^\d{4}-\d{2}$/.test(mesBase)) { $m.className = 'est mal'; $m.textContent = 'Elegí el mes base.'; return; } if (!(unidad > 0)) { $m.className = 'est mal'; $m.textContent = 'El redondeo tiene que ser mayor que 0.'; return; }
      const r = H.proponerMes({ grupo, escCat: est.escCat, adic: est.adic, mes, pct: pct / 100, base, mesBase, unidad });
      if (!r.filas.length) { $m.className = 'est mal'; $m.textContent = 'No hay valores cargados en ' + r.fuente + ' para este grupo. Cargá primero el histórico (paso 2).'; $('u-prev').innerHTML = ''; return; }
      est.upd = { grupo, mes, pct, filas: r.filas.map(f => ({ ...f })) }; const yaEsta = est.escCat.some(f => f.grupo === grupo && f.periodo === mes);
      $m.className = 'est ' + (r.sinFuente.length || yaEsta ? 'av' : 'ok'); $m.textContent = 'Propuesta de ' + mes.split('-').reverse().join('/') + ' sobre ' + r.fuente.split('-').reverse().join('/') + ' (+' + pct + ' %). Podés corregir cualquier valor antes de guardar.' + (yaEsta ? ' Ese mes ya tiene valores: se reemplazan.' : '') + (r.sinFuente.length ? ' Sin valor en el mes de partida: ' + r.sinFuente.join(', ') + '.' : '');
      const inp = (i, k, v, an) => '<input type="text" inputmode="decimal" style="width:' + (an || 84) + 'px;text-align:right" data-upd="' + i + ':' + k + '" value="' + (v == null ? '' : String(v).replace('.', ',')) + '">';
      const cols = grupo === 'operario'
        ? [{ k: 'cat', titulo: 'Categoría', cls: 'izq', sticky: true, min: 110, texto: f => f.categoria }, { k: 'ant', titulo: 'Valor hora\nanterior', tipo: 'n', min: 90, texto: f => Number(f.anterior).toLocaleString('es-AR', { minimumFractionDigits: 2 }) }, { k: 'nue', titulo: 'Valor hora\nnuevo', tipo: 'n', min: 100, texto: f => f.valor_hora, html: f => inp(est.upd.filas.indexOf(f), 'valor_hora', f.valor_hora, 90) },
          { k: 'adi', titulo: 'Adicional\npor hora', tipo: 'n', min: 92, texto: f => f.adicional, html: f => inp(est.upd.filas.indexOf(f), 'adicional', f.adicional, 76) }, { k: 'pre', titulo: 'Presentismo', tipo: 'n', min: 104, texto: f => f.presentismo, html: f => inp(est.upd.filas.indexOf(f), 'presentismo', f.presentismo, 90) }]
        : [{ k: 'cat', titulo: 'Categoría', cls: 'izq', sticky: true, min: 110, texto: f => f.categoria }, { k: 'as', titulo: 'Sueldo recibo\nanterior', tipo: 'n', min: 104, texto: f => ars(f.anteriorSueldo) }, { k: 'ns', titulo: 'Sueldo recibo\nnuevo', tipo: 'n', min: 116, texto: f => f.sueldo_recibo, html: f => inp(est.upd.filas.indexOf(f), 'sueldo_recibo', f.sueldo_recibo, 100) },
          { k: 'ac', titulo: 'Copar\nanterior', tipo: 'n', min: 90, texto: f => ars(f.anteriorCopar) }, { k: 'nc', titulo: 'Copar\nnuevo', tipo: 'n', min: 100, texto: f => f.copar, html: f => inp(est.upd.filas.indexOf(f), 'copar', f.copar, 90) }];
      cols.forEach(c => { c.fijo = true; });
      $('u-prev').innerHTML = '<div id="u-tabla"></div><div class="barra" style="margin-top:8px"><button type="button" class="btn" id="u-guardar">Guardar el mes</button></div>';
      est.gridU = Tabla.crear({ el: $('u-tabla'), id: 'escalas-actualizar-' + grupo + '-v1', columnas: cols, esc, compacta: true }); est.gridU.render(est.upd.filas);
    }
    async function guardarMes() {
      const u = est.upd; if (!u) return; const $m = $('u-msg'), val = x => (x == null || x === '' ? null : x);
      for (const f of u.filas) for (const k of ['sueldo_recibo', 'copar', 'valor_hora', 'adicional', 'presentismo']) if (k in f && f[k] != null && (!Number.isFinite(Number(f[k])) || Number(f[k]) < 0)) { $m.className = 'est mal'; $m.textContent = 'Hay un valor que no es un número (' + f.categoria + ').'; return; }
      if (!window.confirm('Se guardan los valores de ' + u.mes.split('-').reverse().join('/') + ' para ' + u.filas.length + ' categorías (si ese mes ya existía, se reemplaza). ¿Seguir?')) return; $('u-guardar').disabled = true;
      const now = new Date().toISOString();
      const filas = u.filas.map(f => u.grupo === 'operario' ? { grupo: 'operario', categoria: f.categoria, periodo: u.mes, valor_hora: Number(f.valor_hora), presentismo: val(f.presentismo) == null ? null : Number(f.presentismo), ipc: u.pct / 100, actualizado_en: now }
        : { grupo: 'administrativo', categoria: f.categoria, periodo: u.mes, sueldo_recibo: Number(f.sueldo_recibo), copar: Number(f.copar), ipc: u.pct / 100, actualizado_en: now });
      const adic = u.grupo === 'operario' ? u.filas.filter(f => f.adicional != null && f.adicional !== '').filter(f => { const v = H.vigenteAdicional(est.adic, f.categoria, u.mes); return !v || Number(v.adicional_hora) !== Number(f.adicional); }).map(f => ({ categoria: f.categoria, periodo: u.mes, adicional_hora: Number(f.adicional), actualizado_en: now })) : [];
      try { const a = await sb.from('rrhh_escala_categoria').upsert(filas, { onConflict: 'grupo,categoria,periodo' }); if (a.error) throw new Error(a.error.message); if (adic.length) { const b = await sb.from('rrhh_adicional_hora').upsert(adic, { onConflict: 'categoria,periodo' }); if (b.error) throw new Error(b.error.message); } }
      catch (e) { $('u-guardar').disabled = false; $m.className = 'est mal'; $m.textContent = 'No pude guardar: ' + e.message + ' ¿Se corrieron sql/rrhh_13 y rrhh_16?'; return; }
      est.upd = null; await cargar(); msg('Mes ' + u.mes.split('-').reverse().join('/') + ' guardado (' + filas.length + ' categorías' + (adic.length ? ', ' + adic.length + ' adicionales' : '') + ').', 'ok');
    }
    async function leerCatalogo(file) {
      est.catFile = file; const $e = $('c-cat-est'); est.leCat = null; $('c-cat-ok').disabled = true; $e.className = 'est'; $e.textContent = 'Leyendo…';
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 600 }), filas = [], avisos = [], forzada = $('c-cat-emp').value, sinEmpresa = [];
        for (const n of wb.SheetNames) {
          const emp = forzada !== 'auto' ? forzada : /orden/i.test(n) ? '4H_OC' : /commerce|4h/i.test(n) ? '4H' : null;
          const r = H.leerCatalogoTango(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, range: 'A1:N200' })); if (r.errores.length) continue;   // hojas de ayuda o de metadatos
          if (!emp) { sinEmpresa.push(n); continue; } filas.push(...r.filas.map(f => ({ ...f, empresa: emp })));
        }
        if (!filas.length && sinEmpresa.length) { $e.className = 'est mal'; $e.textContent = 'Encontré las categorías en la hoja «' + sinEmpresa[0] + '», pero no sé de qué empresa son. Elegí la empresa del archivo en el selector y volvé a subirlo.'; return; }
        if (!filas.length) { $e.className = 'est mal'; $e.textContent = 'No encontré hojas con el formato esperado. ' + avisos.join(' '); return; }
        est.leCat = filas; $e.className = 'est ' + (avisos.length ? 'av' : 'ok'); $e.textContent = filas.length + ' categorías (' + filas.filter(f => f.empresa === '4H').length + ' en 4H y ' + filas.filter(f => f.empresa === '4H_OC').length + ' en 4H OC). ' + avisos.join(' '); $('c-cat-ok').disabled = false;
      } catch (e) { $e.className = 'est mal'; $e.textContent = 'No pude leer el Excel: ' + e.message; }
    }
    async function guardarCatalogo() {
      const f = est.leCat; if (!f) return; $('c-cat-ok').disabled = true;
      try { for (let i = 0; i < f.length; i += 200) { const { error } = await sb.from('rrhh_categorias_tango').upsert(f.slice(i, i + 200).map(x => ({ empresa: x.empresa, codigo: x.codigo, descripcion: x.descripcion, convenio: x.convenio, unidad: x.unidad, valor: x.valor, referencia: x.referencia, actualizado_en: new Date().toISOString() })), { onConflict: 'empresa,codigo' }); if (error) throw new Error(error.message); } }
      catch (e) { $('c-cat-ok').disabled = false; return msg('No pude guardar el catálogo: ' + e.message + ' ¿Se corrió sql/rrhh_14_categorias_tango.sql?', 'er'); }
      est.leCat = null; await cargar(); msg(f.length + ' categorías guardadas.', 'ok');
    }
    async function leerSueldos(file) {
      const $p = $('c-prev'); est.lecCat = null; $('c-acc').hidden = true; $p.className = 'est'; $p.textContent = 'Leyendo…';
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 400 }), hoy = new Date(), hoyP = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0'); let res = null, hoja = '';
        for (const n of wb.SheetNames) { const m = matrizHoja(wb, n), r = H.leerAdmin(m, hoyP); if (!r.errores.length) { res = r; hoja = n; break; } const u = H.leerUom(m, hoyP); if (!u.errores.length) { res = u; hoja = n; break; } }
        if (!res) { $p.className = 'est mal'; $p.textContent = 'No encontré la hoja «SUE Adm.» ni «Valor Diario» con el formato esperado.'; return; }
        if (!est.catTango.length) { $p.className = 'est mal'; $p.textContent = 'Primero cargá el catálogo de categorías de Tango (paso 1): hace falta para traducir las categorías.'; return; }
        res = H.traducir(res, est.catTango);
        est.lecCat = res; const cats = new Set(res.filas.map(f => f.categoria)), pers = res.filas.map(f => f.periodo).sort(), sosp = res.sospechosas;
        $p.className = 'est ' + (sosp.length || res.avisos.length ? 'av' : 'ok');
        $p.innerHTML = esc('Hoja «' + hoja + '»: ' + res.filas.length + ' valores · ' + cats.size + ' categorías · ' + (pers[0] || '') + ' a ' + (pers[pers.length - 1] || '') + (res.ignoradasFuturas ? ' · ' + res.ignoradasFuturas + ' de meses futuros ignorados' : '') + '.')
          + (res.sinTraduccion.length ? '<br><b>Sin traducción a Tango (no se cargan):</b> ' + esc(res.sinTraduccion.join(', ')) + '.' : '') + (sosp.length ? '<br><b>Sospechosas (no se cargan salvo que lo marques):</b><ul class="lista">' + sosp.slice(0, 8).map(x => '<li>' + esc(x.categoria + ' ' + x.periodo + ': ' + x.motivo) + '</li>').join('') + (sosp.length > 8 ? '<li>… y ' + (sosp.length - 8) + ' más</li>' : '') + '</ul>' : '')
          + (res.avisos.length ? '<ul class="lista">' + res.avisos.slice(0, 5).map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '');
        $('c-acc').hidden = false;
      } catch (e) { $p.className = 'est mal'; $p.textContent = 'No pude leer el Excel: ' + e.message; }
    }
    async function importarSueldos() {
      const r = est.lecCat; if (!r) return; const incl = $('c-sosp').checked, filas = r.filas.filter(f => incl || !f.sospechosa).map(f => ({ grupo: f.grupo, categoria: f.categoria, periodo: f.periodo, sueldo_recibo: f.sueldo_recibo == null ? null : f.sueldo_recibo, copar: f.copar == null ? null : f.copar, valor_hora: f.valor_hora == null ? null : f.valor_hora, ipc: f.ipc == null ? null : f.ipc, actualizado_en: new Date().toISOString() }));
      if (!window.confirm('Se cargan ' + filas.length + ' valores (los meses que ya estaban se actualizan). ¿Seguir?')) return; $('c-ok').disabled = true;
      try { for (let i = 0; i < filas.length; i += 200) { const { error } = await sb.from('rrhh_escala_categoria').upsert(filas.slice(i, i + 200), { onConflict: 'grupo,categoria,periodo' }); if (error) throw new Error(error.message); } }
      catch (e) { $('c-ok').disabled = false; return msg('No pude guardar: ' + e.message + ' ¿Se corrió sql/rrhh_13_escalas_categoria.sql?', 'er'); }
      est.lecCat = null; await cargar(); msg(filas.length + ' valores cargados.', 'ok');
    }
    async function leerCategoriasTango(file) {
      const $e = $('c-res-est'); $e.className = 'est'; $e.textContent = 'Leyendo…';
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 600 }), nrm = c => String(c == null ? '' : c).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); let m = null, ix = null;
        for (const n of wb.SheetNames) { const x = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, range: 'A1:AB400' }), h = x[0] || [], l = h.findIndex(c => nrm(c) === 'legajo'), c = h.findIndex(c => nrm(c) === 'categoria'); if (l >= 0 && c >= 0) { m = x; ix = { l, c }; break; } }
        if (!m) { $e.className = 'est mal'; $e.textContent = 'No encontré una hoja con las columnas «Legajo» y «Categoría».'; return; }
        const por = new Map(); for (const r of m.slice(1)) { const l = Number(r[ix.l]), c = r[ix.c] == null ? '' : String(r[ix.c]).trim(); if (Number.isInteger(l) && c && !por.has(l)) por.set(l, c); }
        let n = 0, deducidas = 0, sinPadron = 0;
        for (const [l, c] of por) {
          const e = est.emp.get(l); if (!e) { sinPadron++; continue; } const e0 = H.categoriaEscalaDeTango(c, est.catTango), cambios = { categoria: c }; if (e0 && !e.categoria_escala && catsEscala().includes(e0)) { cambios.categoria_escala = e0; deducidas++; }
          const { error } = await sb.from('rrhh_empleados').update(cambios).eq('legajo', l); if (error) throw new Error(error.message); n++;
        }
        await cargar(); est.tab = 'cat'; pintar();
        $('c-res-est').className = 'est ' + (sinPadron ? 'av' : 'ok'); $('c-res-est').textContent = n + ' personas con categoría de Tango; ' + deducidas + ' con categoría de escala deducida (administrativos). Las demás quedan sin categoría de escala: asignalas en la tabla.' + (sinPadron ? ' ' + sinPadron + ' legajos no están en el padrón.' : '');
      } catch (e) { $e.className = 'est mal'; $e.textContent = 'No pude leer o guardar: ' + e.message + ' ¿Se corrió sql/rrhh_13_escalas_categoria.sql?'; }
    }

    /* ---------------- escalas individuales ---------------- */
    function pintarEsc() {
      const opts = est.empleados.filter(e => e.activo !== false).map(e => '<option value="' + e.legajo + '">' + esc(e.legajo + ' · ' + e.nombre) + '</option>').join('');
      $('bp-form').innerHTML = (puedeEditar ? `<div class="card" id="e-card"><div class="card-h"><h3>Cargar o corregir la escala de una persona</h3></div><div class="card-b">
          <p class="nota" style="margin-top:0">Normalmente cada persona cobra según <b>la escala de su categoría</b> (pantalla Escalas). Acá se cargan solo las <b>excepciones</b>: si una persona tiene una escala individual, para el bono de proyecto se usa esa y no la de su categoría. Para volver a la de la categoría, usá la ✕ de su fila.</p>
          <div class="barra">
          <label>Persona<select id="e-leg"><option value="">— elegir —</option>${opts}</select></label>
          <label>Grupo<select id="e-grupo"><option value="administrativo">Administrativo</option><option value="operario">Operario</option></select></label>
          <label class="e-adm">Bruto mensual<input id="e-bruto" size="10"></label><label class="e-adm">Coparticipación<input id="e-copar" size="9"></label>
          <label class="e-op" style="display:none">Jornal (hora)<input id="e-jornal" size="9"></label><label class="e-op" style="display:none">Adicional (hora)<input id="e-adic" size="9"></label>
          <button type="button" class="btn" id="e-ok">Guardar</button></div>
          <div class="est" id="e-hint" style="margin-top:6px" hidden></div>
          <div class="barra" style="margin-top:6px"><label>O desde Excel (columnas: Legajo, Grupo, Bruto, Copar, Jornal, Adicional)<input type="file" id="e-file" accept=".xlsx,.xls"></label> <a href="#" id="e-modelo" class="btn-mini">Descargar modelo</a></div></div></div>`
        : '<div class="est av">Tu usuario puede ver las escalas pero no cargarlas.</div>');
      const per = new Date().toISOString().slice(0, 7), peso = n => (n == null || !isFinite(n) ? '' : '$' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      // una fila por persona: la escala de su categoría al lado de la individual, para ver de un vistazo cuál se usa y cuánto difieren
      const filas = est.empleados.filter(e => est.verTodas ? e.activo !== false || est.escalas.has(e.legajo) : est.escalas.has(e.legajo)).map(e => {
        const ind = est.escalas.get(e.legajo) || null, c = escalaCat(e.legajo, per), ce = c && c.e, grupo = ind ? ind.grupo : (ce ? ce.grupo : '');
        const v1 = x => x ? (x.grupo === 'operario' ? Number(x.jornal) : Number(x.bruto)) : null, v2 = x => x ? (x.grupo === 'operario' ? Number(x.adicional) : Number(x.copar)) : null;
        const ci = ind ? v1(ind) : null, cc = ce ? v1(ce) : null;
        return { legajo: e.legajo, persona: e.nombre || '(sin padrón)', cat: e.categoria_escala || e.categoria_recibo || '', activo: e.activo !== false, grupo, aplica: ind ? 'Individual' : (ce ? 'Categoría' : 'Sin escala'), c1: cc, c2: ce ? v2(ce) : null, i1: ci, i2: ind ? v2(ind) : null, dif: ci != null && cc ? ci / cc - 1 : null, actualizado_en: ind ? ind.actualizado_en : null, tiene: !!ind };
      });
      const sinNada = est.empleados.filter(e => e.activo !== false && !est.escalas.has(e.legajo) && !escalaCat(e.legajo, per)).length;
      $('bp-res').innerHTML = '<div class="barra"><label>Mostrar<select id="e-ver"><option value="0"' + (est.verTodas ? '' : ' selected') + '>Solo personas con escala individual</option><option value="1"' + (est.verTodas ? ' selected' : '') + '>Todas las personas activas</option></select></label></div>'
        + '<div class="nota" style="margin:2px 0 8px"><b>Cómo leerlo:</b> «Escala de su categoría» es lo que le corresponde por su categoría de recibo (mes ' + per.replace('-', '') + ': bruto o jornal, y copar o adicional por hora). «Escala individual» es la excepción cargada para esa persona. <b>Aplica</b> dice cuál se usa. «Dif.» es cuánto se aparta la individual de la de su categoría.'
        + (sinNada ? ' <b>' + sinNada + '</b> personas activas no tienen ni categoría con escala ni escala individual.' : '') + '</div>';
      const num2 = (k, t, g, a, cls) => ({ k, titulo: t, tipo: 'n', grupo: g, grupoCls: a, cls: cls || a, min: 92, fijo: true, texto: f => peso(f[k]), valor: f => (f[k] == null ? null : f[k]) });
      const cols = [
        { k: 'acc', titulo: '', cls: 'izq', min: 96, texto: () => '', html: f => (puedeEditar ? '<button type="button" class="btn-mini" data-edit="' + f.legajo + '">' + (f.tiene ? 'Editar' : 'Cargar') + '</button>' + (f.tiene ? ' <button type="button" class="btn-mini" data-quitar="' + f.legajo + '" title="Quitar la escala individual: vuelve a usarse la de su categoría" aria-label="Quitar escala individual">✕</button>' : '') : '') },
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 118, texto: f => corto(f.persona), html: f => '<span title="' + esc(f.persona) + '">' + esc(corto(f.persona)) + '</span>', valor: f => f.persona },
        { k: 'cat', titulo: 'Categoría\n(recibo)', cls: 'izq', min: 82, texto: f => f.cat, valor: f => f.cat },
        { k: 'g', titulo: 'Grupo', cls: 'izq', min: 74, texto: f => (f.grupo === 'operario' ? 'Operario' : f.grupo ? 'Administrativo' : ''), valor: f => f.grupo },
        { k: 'aplica', titulo: 'Aplica', cls: 'izq', min: 82, texto: f => f.aplica, valor: f => f.aplica },
        num2('c1', 'Bruto o\njornal', 'Escala de su categoría', 'mesa'), num2('c2', 'Copar o\nadicional', 'Escala de su categoría', 'mesa', 'mesa'),
        num2('i1', 'Bruto o\njornal', 'Escala individual', 'mesb'), num2('i2', 'Copar o\nadicional', 'Escala individual', 'mesb', 'mesb'),
        { k: 'dif', titulo: 'Dif.', tipo: 'n', min: 62, fijo: true, texto: f => (f.dif == null ? '' : (f.dif >= 0 ? '+' : '') + (f.dif * 100).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'), valor: f => f.dif },
        { k: 'vd', titulo: 'Actualiz.', cls: 'izq', min: 74, texto: f => (f.actualizado_en ? dmy(f.actualizado_en).slice(0, 5) + '/' + String(f.actualizado_en).slice(2, 4) : ''), valor: f => f.actualizado_en || '' }];
      cols.forEach(c => { c.fijo = true; });
      $('bp-tabla').classList.add('es-centro');
      est.grid = Tabla.crear({ el: $('bp-tabla'), id: 'bonoproy-esc-v2', columnas: cols, esc, compacta: true, fijo: true, pie: rows => ['', 'TOTAL', rows.length + ' personas'].concat(cols.slice(3).map(() => '')), vacio: est.verTodas ? 'No hay personas.' : 'Todavía no hay escalas individuales: cada persona usa la escala de su categoría. Cargá una excepción con el formulario de arriba.' });
      est.grid.render(filas);
    }

    function pintar() { document.querySelectorAll('[data-tab]').forEach(b => { b.className = 'btn' + (b.dataset.tab === est.tab ? '' : ' sec'); }); if (est.tab === 'pre') pintarPre(); else if (est.tab === 'eva') pintarEva(); else if (est.tab === 'cat') pintarCat(); else pintarEsc(); }

    /* ---------------- acciones ---------------- */
    const leerExcel = async file => { const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); return wb; };
    const hojaMatriz = (wb, nombre) => { const n = wb.SheetNames.find(s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === nombre) || wb.SheetNames[0]; return XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }); };

    async function crearNuevo() {
      const proyTxt = $('n-proy').value.trim(), pOk = PR && proyTxt ? PR.valido(proyTxt, est.proy.lista) : null;
      if (proyTxt && est.proy.lista.length && !pOk) return msg('Elegí el proyecto de la lista (escribí el código, por ejemplo PL0030, y elegí la opción).', 'er');
      const proyecto = pOk ? pOk.nombre : proyTxt, nombre = $('n-nombre').value.trim() || proyecto, f = $('n-file').files[0];
      if (!nombre) return msg('Elegí el proyecto o escribí un nombre para el precálculo.', 'er');
      let lec = { filas: [], avisos: [], errores: [] };                // sin planilla: se crea vacío y las personas se cargan a mano
      if (f) { msg('Leyendo la planilla…'); try { lec = P.leer(hojaMatriz(await leerExcel(f), 'planificacion'), est.nombres); } catch (e) { return msg('No pude leer el Excel: ' + e.message, 'er'); } }
      if (lec.errores.length) return msg('La planilla tiene errores, corregilos y volvé a subirla: ' + lec.errores.join(' · '), 'er');
      const { data: b, error } = await sb.from('rrhh_bonoproy').insert({ nombre, proyecto: proyecto || null, tipo: $('n-tipo').value }).select().single();
      if (error) return msg('No pude guardar: ' + error.message, 'er');
      const { error: e2 } = !lec.filas.length ? { error: null } : await sb.from('rrhh_bonoproy_persona').insert(lec.filas.map(x => ({ bono_id: b.id, legajo: x.legajo, llegada: x.llegada, inicio: x.inicio, fin: x.fin, salida: x.salida, horas_extra: x.horasExtra, obs: x.obs || null })));
      if (e2) { await sb.from('rrhh_bonoproy').delete().eq('id', b.id); return msg('No pude guardar las personas: ' + e2.message, 'er'); }
      est.nuevo = false; est.sel = b.id; await cargar(); msg(!f ? 'Precálculo creado. Cargá las personas a mano, abajo.' : lec.filas.length + ' personas cargadas.' + (lec.avisos.length ? ' Avisos: ' + lec.avisos.join(' · ') : ''), lec.avisos.length ? 'av' : 'ok');
    }
    /** Agrega (o actualiza) una persona cargada a mano en el precálculo elegido. */
    async function guardarPersona() {
      const b = bonoSel(); if (!b || !puedeEditar) return;
      const r = P.validarPersona({ legajo: $('p-leg').value, llegada: $('p-lle').value, inicio: $('p-ini').value, fin: $('p-fin').value, salida: $('p-sal').value, horasExtra: $('p-he').value, obs: $('p-obs').value }, est.nombres);
      if (r.error) return msg(r.error, 'er');
      const x = r.fila, { error } = await sb.from('rrhh_bonoproy_persona').upsert({ bono_id: b.id, legajo: x.legajo, llegada: x.llegada, inicio: x.inicio, fin: x.fin, salida: x.salida, horas_extra: x.horasExtra, obs: x.obs }, { onConflict: 'bono_id,legajo' });
      if (error) return msg('No pude guardar la persona: ' + error.message, 'er');
      await cargar(); msg((est.nombres.get(x.legajo) || x.legajo) + ' guardado.' + (r.aviso ? ' Aviso: ' + r.aviso : ''), r.aviso ? 'av' : 'ok');
    }
    /* ---- aprobación y cierre ---- */
    async function cambiarEstado(cambios, okMsg) {
      const { error } = await sb.from('rrhh_bonoproy').update(cambios).eq('id', est.sel);
      if (error) return msg('No pude guardar: ' + error.message + '. ¿Corriste sql/rrhh_88_bonoproy_aprobacion_cierre.sql?', 'er');
      await cargar(); msg(okMsg, 'ok');
    }
    async function aprobar() {
      const b = bonoSel(); if (!b || !puedeEditar) return;
      const nota = $('a-nota').value.trim(), v = B.validarAprobacion(est.ajuste, nota, est.personas.filter(p => p.bono_id === b.id).length);
      if (v.error) return msg(v.error, 'er');
      if (!confirm('¿Aprobar «' + b.nombre + '»?' + (v.fueraDePresupuesto ? ' Supera el presupuesto de bono; queda registrada tu nota.' : '') + ' La planificación queda fija.')) return;
      return cambiarEstado({ estado: 'aprobado', aprobado_por: est.uid || null, aprobado_en: new Date().toISOString(), aprobado_nota: nota || null }, 'Aprobado. Al volver del montaje cargá los días reales para cerrarlo.');
    }
    async function guardarReal() {
      const l = Number($('r-leg').value); if (!l) return msg('Elegí la persona.', 'er');
      const v = B.validarReal({ llegada: $('r-lle').value, salida: $('r-sal').value, horasExtra: $('r-he').value }); if (v.error) return msg(v.error, 'er');
      const { error } = await sb.from('rrhh_bonoproy_persona').update(v).eq('bono_id', est.sel).eq('legajo', l);
      if (error) return msg('No pude guardar los días reales: ' + error.message, 'er');
      await cargar(); msg('Días reales de ' + (est.nombres.get(l) || l) + ' guardados.', 'ok');
    }
    async function copiarPrevisto() {
      const falta = est.personas.filter(p => p.bono_id === est.sel && (!p.real_llegada || !p.real_salida)); if (!falta.length) return msg('Todas las personas ya tienen sus días reales.', 'ok');
      if (!confirm('A ' + falta.length + ' persona(s) sin días reales se les van a poner los previstos. ¿Seguimos?')) return;
      for (const p of falta) { const { error } = await sb.from('rrhh_bonoproy_persona').update({ real_llegada: p.llegada, real_salida: p.salida, real_horas_extra: Number(p.horas_extra) || 0 }).eq('bono_id', est.sel).eq('legajo', p.legajo); if (error) return msg('No pude guardar: ' + error.message, 'er'); }
      await cargar(); msg('Listo: ' + falta.length + ' persona(s) con los días previstos como reales.', 'ok');
    }
    async function cerrar() {
      const pend = B.pendientesCierre(est.personas.filter(p => p.bono_id === est.sel));
      if (pend.length) return msg('Faltan los días reales de ' + pend.length + ' persona(s): ' + pend.map(l => est.nombres.get(l) || l).join(', ') + '.', 'er');
      if (!confirm('¿Cerrar el montaje con estos días reales?')) return;
      return cambiarEstado({ estado: 'cerrado', cerrado_por: est.uid || null, cerrado_en: new Date().toISOString() }, 'Montaje cerrado con los días reales.');
    }
    /* ---- emisión al histórico de bonos ---- */
    async function emitir() {
      const b = bonoSel(); if (!b || !puedeEditar || estadoDe(b) !== 'cerrado' || b.emitido_num_bono) return;
      const w = pesosDe(b), tc = String($('e-tc').value).split(':'); let evaluadas = 0;
      const filas = filasDe(b).map(f => { const p = est.personas.find(x => x.bono_id === b.id && x.legajo === f.legajo), pc = B.evaluar({ plan: p.eval_plan, calidad: p.eval_calidad, herramientas: p.eval_herramientas, compromiso: p.eval_compromiso }, w);
        if (pc != null && f.bono.total > 0) evaluadas++; return { legajo: f.legajo, grupo: f.grupo, importe: pc == null ? f.bono.total : f.bono.total * pc }; });
      let num; try { num = (await traerTodo(sb, 'rrhh_bonos', 'num_bono', ['num_bono'])).reduce((m, x) => Math.max(m, Number(x.num_bono) || 0), 0) + 1; } catch (e) { return msg('No pude leer el histórico de bonos: ' + e.message, 'er'); }
      const em = B.armarEmision({ numBono: num, nombre: b.nombre, proyecto: b.proyecto, tipo: tc[0], mes: $('e-mes').value, conceptoAdm: tc[1], fuera: $('e-pft').value === '1', filas });
      if (em.error) return msg(em.error, 'er');
      if (!confirm('Se va a emitir el bono N.º ' + num + ' en ' + em.bono.periodo_hasta + ': ' + em.personas.length + ' persona(s), $ ' + ars(em.bono.monto) + '.\n' + (evaluadas ? evaluadas + ' con evaluación (cobran bono × evaluación); ' + (em.personas.length - evaluadas) + ' sin evaluar (cobran el bono completo).' : 'Nadie tiene evaluación cargada: cobran el bono completo.') + '\n¿Seguimos?')) return;
      let r = await sb.from('rrhh_bonos').insert(em.bono); if (r.error) return msg('No pude emitir: ' + r.error.message, 'er');
      const deshacer = () => sb.from('rrhh_bonos').delete().eq('num_bono', num);
      r = await sb.from('rrhh_bonos_persona').insert(em.personas); if (r.error) { await deshacer(); return msg('No pude emitir (no quedó nada cargado): ' + r.error.message, 'er'); }
      r = await sb.from('rrhh_bonoproy').update({ emitido_num_bono: num, emitido_en: new Date().toISOString(), emitido_por: est.uid || null }).eq('id', b.id); if (r.error) { await deshacer(); return msg('No pude emitir (no quedó nada cargado): ' + r.error.message, 'er'); }
      await cargar(); msg('Emitido: bono N.º ' + num + ' en el histórico, ' + em.personas.length + ' persona(s), $ ' + ars(em.bono.monto) + '.', 'ok');
    }
    async function anularEmision() {
      const b = bonoSel(); if (!b || !puedeEditar || !b.emitido_num_bono) return;
      if (!confirm('¿Anular la emisión? Se borra el bono N.º ' + b.emitido_num_bono + ' del histórico (deja de contar en lo que cobró cada persona).')) return;
      let r = await sb.from('rrhh_bonos').delete().eq('num_bono', b.emitido_num_bono); if (r.error) return msg('No pude anular: ' + r.error.message, 'er');
      r = await sb.from('rrhh_bonoproy').update({ emitido_num_bono: null, emitido_en: null, emitido_por: null }).eq('id', b.id); if (r.error) return msg('Borré el bono del histórico pero no pude desmarcar el montaje: ' + r.error.message, 'er');
      await cargar(); msg('Emisión anulada. El montaje sigue cerrado y se puede volver a emitir.', 'ok');
    }
    async function guardarBono() {
      const b = bonoSel(), tc = numPlano($('b-tc').value), pre = numPlano($('b-pre').value), ter = numPlano($('b-ter').value);
      const conAj = !!$('b-aj'), preb = conAj ? numPlano($('b-preb').value) : null, aj = conAj ? numPlano($('b-aj').value) : null;
      if ([tc, pre, ter, preb, aj].some(x => Number.isNaN(x))) return msg('Revisá los números: usá solo cifras y coma o punto decimal.', 'er');
      if (conAj && aj != null && (aj < 0 || aj > 100)) return msg('El ajuste del bono va de 0 a 100 (100 = se paga completo).', 'er');
      const proyTxt = $('b-proy').value.trim(), pOk = PR && proyTxt ? PR.valido(proyTxt, est.proy.lista) : null;
      if (proyTxt && est.proy.lista.length && !pOk) return msg('Elegí el proyecto de la lista.', 'er');
      const { error } = await sb.from('rrhh_bonoproy').update({ proyecto: (pOk ? pOk.nombre : proyTxt) || null, tipo_cambio: tc, presupuesto_usd: pre, tercerizado_usd: ter, fin_de_semana: $('b-fds').checked, domingo_adicional: $('b-dom').checked, ...(conAj ? { presupuesto_bono_usd: preb, ajuste_pct: aj == null ? 100 : aj } : {}), ...($('b-sadm') ? { sueldo_adm: $('b-sadm').checked } : {}) }).eq('id', b.id);
      if (error) return msg('No pude guardar: ' + error.message, 'er'); await cargar(); msg('Guardado.', 'ok');
    }
    async function tomarTc() {
      const b = bonoSel(), ps = est.personas.filter(p => p.bono_id === b.id); if (!ps.length) return;
      const desde = ps.map(p => p.llegada).sort()[0], hasta = ps.map(p => p.salida).sort().slice(-1)[0];
      msg('Consultando Compras…');
      const { data, error } = await sb.rpc('rrhh_tc_blue_promedio', { p_desde: desde, p_hasta: hasta });
      if (error) return msg('No pude leer el tipo de cambio: ' + error.message + ' (podés cargarlo a mano).', 'er');
      if (!data || !data.promedio) return msg('Compras no tiene dólar blue diario entre ' + dmy(desde) + ' y ' + dmy(hasta) + '. Cargalo a mano.', 'av');
      $('b-tc').value = String(data.promedio).replace('.', ','); msg('Promedio del dólar blue de ' + data.dias + ' días (' + dmy(data.desde) + ' a ' + dmy(data.hasta) + '). Revisalo y apretá Guardar.', 'ok');
    }
    async function guardarEscala(r) {
      const { error } = await sb.from('rrhh_escalas').upsert(r.map(x => ({ ...x, actualizado_en: new Date().toISOString() })), { onConflict: 'legajo' });
      if (error) return msg('No pude guardar: ' + error.message, 'er'); await cargar(); msg(r.length + ' escala(s) guardada(s).', 'ok');
    }
    function escalaDelForm() {
      const legajo = Number($('e-leg').value), grupo = $('e-grupo').value; if (!legajo) return msg('Elegí la persona de la lista.', 'er');
      const v = grupo === 'operario' ? { bruto: null, copar: null, jornal: numPlano($('e-jornal').value), adicional: numPlano($('e-adic').value) } : { bruto: numPlano($('e-bruto').value), copar: numPlano($('e-copar').value), jornal: null, adicional: null };
      const need = grupo === 'operario' ? [v.jornal, v.adicional] : [v.bruto, v.copar];
      if (need.some(x => x == null || Number.isNaN(x) || x < 0)) return msg('Completá los dos importes del grupo elegido (en cero si no corresponde).', 'er');
      guardarEscala([{ legajo, grupo, ...v }]);
    }
    async function escalasDeExcel(f) {
      let m; try { m = hojaMatriz(await leerExcel(f), 'escalas'); } catch (e) { return msg('No pude leer el Excel: ' + e.message, 'er'); }
      const h = m.findIndex(r => (r || []).some(c => String(c || '').toLowerCase().trim() === 'legajo')); if (h < 0) return msg('No encontré la columna «Legajo».', 'er');
      const idx = {}; m[h].forEach((c, i) => { const k = String(c || '').toLowerCase().trim(); if (ESC_COLS.includes(k)) idx[k] = i; });
      const out = [], err = [];
      m.slice(h + 1).forEach((r, i) => {
        if (!r || r.every(c => c == null || c === '')) return; const l = Number(r[idx.legajo]), g = String(r[idx.grupo] || '').toLowerCase().startsWith('op') ? 'operario' : String(r[idx.grupo] || '').toLowerCase().startsWith('ad') ? 'administrativo' : null;
        if (!est.nombres.has(l)) return err.push('fila ' + (h + i + 2) + ': legajo ' + (r[idx.legajo] || '?') + ' no está en el padrón'); if (!g) return err.push('fila ' + (h + i + 2) + ': el grupo debe ser Administrativo u Operario');
        const x = k => (idx[k] != null ? numPlano(r[idx[k]]) : null), v = g === 'operario' ? { bruto: null, copar: null, jornal: x('jornal'), adicional: x('adicional') } : { bruto: x('bruto'), copar: x('copar'), jornal: null, adicional: null };
        if (Object.values(v).some(z => Number.isNaN(z))) return err.push('fila ' + (h + i + 2) + ': hay un importe que no es un número'); out.push({ legajo: l, grupo: g, ...v });
      });
      if (err.length) return msg('Corregí el Excel y volvé a subirlo: ' + err.join(' · '), 'er'); if (!out.length) return msg('El Excel no tiene filas.', 'er');
      guardarEscala(out);
    }
    function descargar(nombre, filas) { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), nombre === 'escalas' ? 'Escalas' : 'Planificación'); XLSX.writeFile(wb, nombre === 'escalas' ? 'Modelo_Escalas.xlsx' : 'Modelo_Planificacion.xlsx'); }

    $main.onclick = async ev => {
      const t = ev.target.closest('[data-tab],button,a'); if (!t || !$main.contains(t)) return;
      if (t.dataset.tab) { est.tab = t.dataset.tab; est.nuevo = false; msg(''); return pintar(); }
      if (t.dataset.quitar) { const l = Number(t.dataset.quitar); if (!puedeEditar || !confirm('¿Quitar la escala individual de ' + (est.nombres.get(l) || l) + '? Va a volver a usarse la escala de su categoría.')) return; const { error } = await sb.from('rrhh_escalas').delete().eq('legajo', l); if (error) return msg('No pude quitarla: ' + error.message, 'er'); await cargar(); return msg('Escala individual quitada: se usa la de su categoría.', 'ok'); }
      if (t.dataset.edit) { const l = Number(t.dataset.edit), e = est.escalas.get(l) || { legajo: l, grupo: (escalaCat(l, new Date().toISOString().slice(0, 7)) || { e: {} }).e.grupo || 'administrativo' }; $('e-leg').value = e.legajo; $('e-grupo').value = e.grupo; $('e-grupo').dispatchEvent(new Event('change', { bubbles: true })); $('e-leg').dispatchEvent(new Event('change', { bubbles: true })); const card = $('e-card'); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        $('e-bruto').value = e.bruto == null ? '' : e.bruto; $('e-copar').value = e.copar == null ? '' : e.copar; $('e-jornal').value = e.jornal == null ? '' : e.jornal; $('e-adic').value = e.adicional == null ? '' : e.adicional; return; }
      if (t.id === 'bp-nuevo') { est.nuevo = true; return pintarForm(); } if (t.id === 'n-no') { est.nuevo = false; return pintarForm(); } if (t.id === 'n-ok') return crearNuevo();
      if (t.id === 'p-ok') return guardarPersona();
      if (t.id === 'e-emitir') return emitir(); if (t.id === 'e-anular') return anularEmision();
      if (t.id === 'a-aprobar') return aprobar(); if (t.id === 'r-ok') return guardarReal(); if (t.id === 'r-copiar') return copiarPrevisto(); if (t.id === 'r-cerrar') return cerrar();
      if (t.id === 'a-volver') { if (!confirm('¿Volver a precálculo? Se puede corregir la planificación y hay que aprobar de nuevo. Los días reales ya cargados no se borran.')) return; return cambiarEstado({ estado: 'precalculo' }, 'Volvió a precálculo.'); }
      if (t.id === 'r-reabrir') { if (!confirm('¿Reabrir el montaje para corregir los días reales?')) return; return cambiarEstado({ estado: 'aprobado', cerrado_por: null, cerrado_en: null }, 'Reabierto: corregí los días reales y volvé a cerrarlo.'); }
      if (t.dataset.pedit && $('r-leg')) { const p = est.personas.find(x => x.bono_id === est.sel && x.legajo === Number(t.dataset.pedit)); if (!p) return; $('r-leg').value = String(p.legajo); $('r-lle').value = String(p.real_llegada || p.llegada || '').slice(0, 10); $('r-sal').value = String(p.real_salida || p.salida || '').slice(0, 10); $('r-he').value = String(p.real_horas_extra != null ? p.real_horas_extra : (p.horas_extra || '')).replace('.', ','); $('r-leg').scrollIntoView({ block: 'center' }); return msg('Confirmá o corregí los días reales de ' + (est.nombres.get(p.legajo) || p.legajo) + ' y apretá «Guardar días reales».'); }
      if (t.dataset.pedit) { const p = est.personas.find(x => x.bono_id === est.sel && x.legajo === Number(t.dataset.pedit)); if (!p || !$('p-leg')) return; $('p-leg').value = String(p.legajo); $('p-lle').value = String(p.llegada || '').slice(0, 10); $('p-ini').value = String(p.inicio || '').slice(0, 10); $('p-fin').value = String(p.fin || '').slice(0, 10); $('p-sal').value = String(p.salida || '').slice(0, 10); $('p-he').value = p.horas_extra == null ? '' : String(p.horas_extra).replace('.', ','); $('p-obs').value = p.obs || ''; $('p-leg').scrollIntoView({ block: 'center' }); return msg('Corregí los datos de ' + (est.nombres.get(p.legajo) || p.legajo) + ' y apretá «Agregar / actualizar».'); }
      if (t.dataset.pquitar) { const l = Number(t.dataset.pquitar); if (!puedeEditar || !confirm('¿Quitar a ' + (est.nombres.get(l) || l) + ' de este precálculo?')) return; const { error } = await sb.from('rrhh_bonoproy_persona').delete().eq('bono_id', est.sel).eq('legajo', l); if (error) return msg('No pude quitar: ' + error.message, 'er'); await cargar(); return msg('Quitado.', 'ok'); }
      if (t.id === 'b-ajmax') { if (!est.ajuste) return msg('Para calcular el máximo cargá y guardá primero el presupuesto de bono (USD) y el tipo de cambio.', 'er'); $('b-aj').value = String(est.ajuste.pctMaximo).replace('.', ','); return msg('Ajuste propuesto: ' + String(est.ajuste.pctMaximo).replace('.', ',') + ' %. Apretá «Guardar» para aplicarlo.', 'av'); }
      if (t.id === 'b-guardar') return guardarBono(); if (t.id === 'b-tcc') return tomarTc();
      if (t.id === 'b-borrar') { if (!confirm('¿Borrar este precálculo y su planilla? No se puede deshacer.')) return; const { error } = await sb.from('rrhh_bonoproy').delete().eq('id', est.sel); if (error) return msg('No pude borrar: ' + error.message, 'er'); est.sel = null; await cargar(); return msg('Borrado.', 'ok'); }
      if (t.id === 'e-ok') return escalaDelForm(); if (t.id === 'w-ok') return guardarPesos(); if (t.id === 'c-ok') return importarSueldos(); if (t.id === 'c-cat-ok') return guardarCatalogo(); if (t.id === 'c-aac-ok') return est.leAac && guardarAdicional(est.leAac); if (t.id === 'c-aac-add') return agregarAdicional(); if (t.id === 'u-calc') return calcularMes(); if (t.id === 'u-ipc') return proponerIpc(); if (t.id === 'u-guardar') return guardarMes();
      if (t.id === 'bp-modelo') { ev.preventDefault(); return descargar('plan', [['Persona', 'Llegada', 'Inicio en obra', 'Fin en obra', 'Salida', 'Horas extra estimadas', 'Observaciones']]); }
      if (t.id === 'e-modelo') { ev.preventDefault(); return descargar('escalas', [ESC_COLS.map(c => c[0].toUpperCase() + c.slice(1))]); }
    };
    $main.onchange = async ev => {
      const t = ev.target;
      if (t.id === 'bp-sel') { est.sel = t.value || null; msg(''); return est.tab === 'eva' ? pintarEva() : pintarPre(); }
      if (t.dataset && t.dataset.eva && puedeEditar) {
        const [l, k] = t.dataset.eva.split(':'), v = numPlano(t.value);
        if (Number.isNaN(v) || (v != null && (v < 0 || v > 100))) { msg('La nota va de 0 a 100.', 'er'); return pintarEva(); }
        return guardarEval(Number(l), { ['eval_' + k]: v });
      }
      if (t.dataset && t.dataset.evaobs && puedeEditar) return guardarEval(Number(t.dataset.evaobs), { eval_obs: t.value.trim() || null });
      if (t.id === 'e-ver') { est.verTodas = t.value === '1'; return pintarEsc(); }
      if (t.id === 'e-leg') {   // al elegir una persona se muestra qué escala le corresponde por su categoría
        const h = $('e-hint'), l = Number(t.value), c = l ? escalaCat(l, new Date().toISOString().slice(0, 7)) : null, w = n => (n == null || !isFinite(n) ? '—' : '$' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        if (!h) return; if (!l) { h.hidden = true; return; } const emp = est.emp.get(l), cat = emp && (emp.categoria_escala || emp.categoria_recibo);
        h.hidden = false; h.className = 'est' + (c ? '' : ' av');
        h.textContent = c ? 'Su categoría ' + cat + ' (' + c.fuente + '): ' + (c.e.grupo === 'operario' ? 'jornal ' + w(c.e.jornal) + ' · adicional ' + w(c.e.adicional) : 'bruto ' + w(c.e.bruto) + ' · copar ' + w(c.e.copar)) + '.' + (est.escalas.has(l) ? ' Hoy se usa la individual cargada abajo.' : ' Hoy se usa esa escala.')
          : (cat ? 'Su categoría ' + cat + ' no tiene escala cargada en la pantalla Escalas.' : 'Esta persona no tiene categoría asignada (se asigna en Categorías).') + (est.escalas.has(l) ? ' Hoy se usa la individual.' : ' Sin escala individual no se puede calcular su bono.');
        return;
      }
      if (t.id === 'e-grupo') { const op = t.value === 'operario'; document.querySelectorAll('.e-adm').forEach(e => { e.style.display = op ? 'none' : ''; }); document.querySelectorAll('.e-op').forEach(e => { e.style.display = op ? '' : 'none'; }); return; }
      if (t.id === 'e-file' && t.files[0]) return escalasDeExcel(t.files[0]);
      if (t.id === 'c-file' && t.files[0]) return leerSueldos(t.files[0]);
      if (t.id === 'c-cat' && t.files[0]) return leerCatalogo(t.files[0]);
      if (t.id === 'c-cat-emp' && est.catFile) return leerCatalogo(est.catFile);   // al elegir la empresa se vuelve a leer el archivo ya elegido
      if (t.id === 'u-grupo') { $('u-red').value = t.value === 'operario' ? '0,01' : '1000'; $('u-prev').innerHTML = ''; $('u-msg').textContent = ''; est.upd = null; return; }
      if (t.id === 'u-base') { $('u-base-l').hidden = t.value !== 'mes'; return; }
      if (t.dataset && t.dataset.upd && est.upd) { const [i, k] = t.dataset.upd.split(':'), v = t.value.trim() === '' ? null : numPlano(t.value); est.upd.filas[Number(i)][k] = v; if (Number.isNaN(v)) { msg('Ese valor no es un número.', 'er'); } return; }
      if (t.id === 'c-aac' && t.files[0]) return leerAacfaArchivo(t.files[0]);
      if (t.id === 'c-res' && t.files[0]) return leerCategoriasTango(t.files[0]);
      if (t.dataset && t.dataset.catesc && permConfig) { const { error } = await sb.from('rrhh_empleados').update({ categoria_escala: t.value || null }).eq('legajo', Number(t.dataset.catesc)); if (error) return msg('No pude guardar: ' + error.message, 'er'); const e = est.emp.get(Number(t.dataset.catesc)); if (e) e.categoria_escala = t.value || null; msg('Categoría guardada.', 'ok'); return; }
      if (t.dataset && t.dataset.sinbono && puedeEditar) {
        const { error } = await sb.from('rrhh_bonoproy_persona').update({ sin_bono: t.checked }).eq('bono_id', est.sel).eq('legajo', Number(t.dataset.sinbono));
        if (error) { t.checked = !t.checked; return msg('No pude guardar: ' + error.message, 'er'); }
        const p = est.personas.find(x => x.bono_id === est.sel && x.legajo === Number(t.dataset.sinbono)); if (p) p.sin_bono = t.checked; pintarPre();
      }
    };
    await cargar();
  }
  root.RRHHVistaBonoProy = { montar };
})(typeof self !== 'undefined' ? self : this);
