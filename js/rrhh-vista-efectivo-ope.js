/* ==========================================================================
   RRHH · «Efectivo operarios»: lo que se paga en efectivo a los jornaleros en el mes. Dos solapas:
     · Coparticipación → la pantalla «Copar operarios» (RRHHVistaCopar), sin cambios, ahora adentro de este contenedor.
     · Liquidación     → por persona: copar + sábados + domingos/feriados + horas extra 50 % + beneficios + bono de proyecto + adelantos de copar, redondeado al millar siguiente
                         (cálculo en js/rrhh-efectivo-ope.js; fórmulas y supuestos en el encabezado de ese archivo).
   De dónde sale cada dato de la Liquidación:
     · copar: el mes GUARDADO en Coparticipación (tipo de cambio, ajuste y proyección de facturación) × coeficiente de cada categoría. Si el mes no está guardado, figura en $ 0.
     · días de sábado, domingo y feriado y horas extra: de las novedades importadas de Tango (4H_OC: SABADO, FERIADO, HRSEX1) si el mes las tiene; si no, de lo aprobado en Fichadas (días) y de las novedades cargadas en la app (horas).
     · valor hora: escala de operarios por categoría (Bonos de proyecto › Categorías) · medio jornal: marca rrhh_empleados.medio_jornal (sql/rrhh_69) · bono, beneficios y adelantos: iguales a mensualizados.
   Se monta con RRHHVistaEfectivoOpe.montar({ sb, $main, esc, PERM, XLSX, Tabla, titulo, Copar, Persona, Efo, Ben, Be, Ade }). Sección «costos».
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const mon = n => (n == null || !isFinite(n) ? '' : '$ ' + ars(n));
  const cnt = x => String(Math.round(x * 100) / 100).replace('.', ',');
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
  const nomCortoBen = n => String(n).replace(/\s+-\s+.*$/, '').replace(/^Monotributo$/, 'Mono-\ntributo').replace(/^Adicionales$/, 'Adicio-\nnales').replace(/ /, '\n');
  const ESTADOS = { ok: ['Coincide', '#d9f0de', '#1e6b32', 'Igual a lo que liquidó Tango'], dif: ['Difiere', '#fff1c2', '#8a6a00', 'Distinto de lo que liquidó Tango'], sinescala: ['Sin valor hora', '#f8d7d4', '#a5271f', 'No tiene escala de operarios para su categoría'], sintango: ['Sin Tango', '#eceff1', '#5f6368', 'No hay liquidación de Tango de ese mes para comparar'] };

  /** Neuquén tiene su propio análisis (solapa NQN): no se mezcla con los operarios. Se reconoce por el grupo de la persona (Legajos → Editar, o el de su categoría). */
  let esNqn = () => false;
  /** Categoría para el valor hora: la del RECIBO de Tango (es con la que Tango valoriza sábados y feriados: figura en la escala de operarios) si existe en esa escala; si no la de efectivo; si no, la categoría de escala asignada a la persona. */
  function catValor(e, esc) { const hay = c => c && (esc || []).some(f => f.grupo === 'operario' && String(f.categoria).trim() === c), rec = String(e.categoria_recibo || '').trim(), ef = String(e.categoria_efectivo || '').trim(); return hay(rec) ? rec : hay(ef) ? ef : e.categoria; }
  async function liquidacion(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, O = ctx.Efo || root.RRHHEfectivoOpe, C = ctx.Copar || root.RRHHCopar, PE = ctx.Persona || root.RRHHPersona, B = ctx.Ben || root.RRHHBeneficios, Be = ctx.Be || root.RRHHBonoExtra, Ade = ctx.Ade || root.RRHHAdelantosCopar;
    esNqn = e => !!PE && PE.grupoDe(e, est.coparDatos && est.coparDatos.cats) === 'operario_nqn';
    if (ctx.titulo) ctx.titulo('Efectivo operarios', 'Liquidación del efectivo del mes de los jornaleros: copar, sábados, feriados, horas extra y beneficios');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver la liquidación en efectivo hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { emp: [], esc: [], lotes: [], ben: null, mes: mesHoy, res: null, grid: null, cierres: null, origen: '', neutro: true };
    $main.innerHTML = '<div class="barra"><label>Mes <select id="lo-mes"></select></label><span id="lo-cierre" style="align-self:center"></span><label style="align-self:center" title="Un adelanto de copar que se pagó y se descontó en el mismo mes queda en cero: no se descuenta de «A pagar» y a «Tango» se le suma de vuelta el descuento (concepto 55041)."><input type="checkbox" id="lo-neutro" checked> Adelantos del mes neutros</label><span class="sp"></span><button type="button" class="btn sec" id="lo-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="lo-msg" style="margin:8px 0"></div><div id="lo-res"></div><div id="lo-tabla" class="es-centro lq-compu"></div>'
      + '<p class="nota"><b>A pagar</b> = copar de operarios (el mes guardado en la solapa Coparticipación) + sábados + domingos y feriados + horas extra 50 % + beneficios + bono de proyecto + adelantos de copar, redondeado <b>hacia arriba al millar siguiente</b> (a verificar contra Tango). '
      + 'Valor hora = escala de operarios de la categoría. <b>Sábado</b> = valor hora × 9 × 1,5 por día · <b>domingo y feriado</b> = valor hora × 9 × 2 por día · <b>feriado de medio jornal</b> = valor hora × 5 × 2 · <b>hora extra 50 %</b> = valor hora × 1,5 por hora. '
      + 'Los días se cuentan enteros; las horas extra son una novedad aparte. Montaje y postventa todavía no se valorizan. Los adelantos se registran en Préstamos › Adelantos de Copar. Con «Adelantos del mes neutros» tildado (por defecto) un adelanto pagado y descontado en el mismo mes no se descuenta de «A pagar» y a «Tango» se le suma de vuelta el 55041: se compara lo devengado contra lo devengado. «Tango» = lo que liquidó Tango en efectivo (conceptos desde 55000) a cada persona; si el resumen importado suma más de una liquidación del mes (ej.: «Feriado 9 y 11» además de «Operativos»), la diferencia incluye lo ya pagado en las otras. Solo para ver por pantalla.</p>';
    const msg = (t, c) => { const e = $('lo-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const rango = m => { const [y, mm] = m.split('-').map(Number); return [m + '-01', m + '-' + pad(new Date(y, mm, 0).getDate())]; };
    const cerrado = m => !!(est.cierres && est.cierres.has(m));
    function pintarMeses() {
      const ult = Array.from({ length: 24 }, (_, k) => { const x = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1); return x.getFullYear() + '-' + pad(x.getMonth() + 1); });
      const ms = [...new Set([...ult, ...est.lotes.map(l => l.periodo), ...((est.coparDatos && est.coparDatos.meses) || []).map(x => x.mes)])].filter(m => m <= mesHoy).sort().reverse();
      $('lo-mes').innerHTML = ms.map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + (cerrado(m) ? ' 🔒' : '') + '</option>').join('');
    }
    async function cargar() {
      msg('Cargando…');
      try {
        est.emp = (await traerTodo(sb, 'rrhh_empleados', '*', ['legajo'])).map(e => ({ ...e, categoria: e.categoria_escala || e.categoria_recibo || '', jornalizado: e.tipo_pago === 'jornalizado' }));
        est.esc = await traerTodo(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,valor_hora', ['grupo', 'categoria', 'periodo'], { grupo: 'operario' });
        est.lotes = await traerTodo(sb, 'rrhh_lotes', 'periodo,empresa,tipo', ['periodo', 'empresa', 'tipo']).catch(() => []);
        est.ben = { beneficios: await traerTodo(sb, 'rrhh_beneficio', 'id,nombre,signo,modo,activo,orden', ['orden', 'id']), valores: (await traerTodo(sb, 'rrhh_beneficio_mes', 'beneficio_id,periodo,valor,grupo', ['periodo', 'beneficio_id'])).filter(v => v.grupo === 'ope'),
          usos: await traerTodo(sb, 'rrhh_beneficio_uso', 'beneficio_id,periodo,legajo,importe,bonificado', ['periodo', 'beneficio_id', 'legajo']) };
        est.pagosBono = null;
        if (Be) { try { est.pagosBono = Be.pagos({ bonos: await traerTodo(sb, 'rrhh_bono_extra', 'id,nombre,activo', ['id']), hitos: await traerTodo(sb, 'rrhh_bono_extra_hito', 'bono_id,nro,descripcion,referencia,periodo,porcentaje', ['bono_id', 'nro']),
          personas: await traerTodo(sb, 'rrhh_bono_extra_persona', 'bono_id,legajo,base', ['bono_id', 'legajo']), ajustes: await traerTodo(sb, 'rrhh_bono_extra_ajuste', 'bono_id,nro,legajo,importe', ['bono_id', 'nro', 'legajo']) }); } catch (e) { est.pagosBono = null; } }
        est.adelantos = null; if (Ade) { const ar = await sb.from('rrhh_adelanto_copar').select('legajo,importe,mes_pago,cuotas,mes_desde').order('id'); if (!ar.error) est.adelantos = ar.data || []; }
        est.cierres = null; try { const c = await sb.from('rrhh_liquidacion_cierre').select('periodo,cerrado_en'); if (!c.error) est.cierres = new Map((c.data || []).map(x => [x.periodo, x.cerrado_en])); } catch (e) { est.cierres = null; }
        est.coparDatos = { base: await traerTodo(sb, 'rrhh_copar_base', '*', ['mes', 'proyecto', 'concepto']).catch(() => []), meses: await traerTodo(sb, 'rrhh_copar_mes', '*', ['mes']).catch(() => []), coef: await traerTodo(sb, 'rrhh_copar_coef', '*', ['categoria']).catch(() => []), cats: PE ? await PE.cargarCategorias(sb) : { catalogo: [], mix: [] } };
      } catch (e) { msg('No pude cargar: ' + e.message, 'mal'); return; }
      const conOC = est.lotes.filter(l => l.empresa === '4H_OC' && (l.tipo === 'liquidacion' || l.tipo === 'resumen')).map(l => l.periodo).sort();
      est.mes = conOC.length ? conOC[conOC.length - 1] : mesHoy; pintarMeses(); await cargarMes();
    }
    async function cargarMes() {
      msg('Calculando ' + mmy(est.mes) + '…'); const avisos = [], [d, h] = rango(est.mes);
      try {
        const ini = est.mes + '-01', fin = est.mes + '-31';
        const emp = est.emp.filter(e => e.jornalizado && !esNqn(e) && !((e.fecha_egreso && String(e.fecha_egreso).slice(0, 10) < ini) || ((e.ultima_alta || e.alta_tango) && String(e.ultima_alta || e.alta_tango).slice(0, 10) > fin)));
        const set = new Set(emp.map(e => Number(e.legajo)));
        // copar: el mes guardado en Coparticipación
        const cd = est.coparDatos, m = cd.meses.find(x => x.mes === est.mes), coefs = Object.fromEntries(cd.coef.map(c => [c.categoria, Number(c.coef)])), cf = new Set(Object.keys(coefs).map(C.clave));
        const descCat = new Map(cd.cats.catalogo.map(c => [String(c.codigo).toUpperCase(), c.descripcion])), personas = [];
        let sinCopar = new Set(); try { const na = await sb.from('rrhh_copar_no_aplica').select('legajo'); if (!na.error) sinCopar = new Set((na.data || []).map(x => Number(x.legajo))); } catch (e) { /* sin la tabla (sql 68): todos con copar */ }
        try { const sm = await sb.from('rrhh_copar_sin_mes').select('legajo').eq('mes', est.mes); if (!sm.error) (sm.data || []).forEach(x => sinCopar.add(Number(x.legajo))); } catch (e) { /* sin la tabla (sql 72) */ }
        for (const e of emp) { if (sinCopar.has(Number(e.legajo))) continue; const dsc = e.categoria_efectivo ? descCat.get(String(e.categoria_efectivo).toUpperCase()) : null; if (dsc && cf.has(C.clave(dsc))) personas.push({ legajo: e.legajo, categoria: dsc }); }
        const copar = new Map();
        if (!m || m.tc == null) avisos.push('Coparticipación de ' + mmy(est.mes) + ': el mes no está guardado con tipo de cambio (solapa Coparticipación › Guardar el mes). El copar figura en $ 0.');
        else { const rc = C.calcular({ filas: cd.base, mes: est.mes, estado: m.estado || 'liquida', tc: Number(m.tc), ajusteUsd: Number(m.ajuste_usd) || 0, coefs, personas }); rc.filas.forEach(f => { if (f.importe > 0.004) copar.set(Number(f.legajo), f.importe); }); if (m.estado === 'impago') avisos.push('Coparticipación de ' + mmy(est.mes) + ' está marcada como impaga: no se liquida.'); }
        // días de sábado/domingo/feriado y horas extra
        const nov = await traerTodo(sb, 'rrhh_novedades', 'legajo,cod_novedad,cantidad', ['legajo'], { periodo: est.mes, empresa: '4H_OC' }).catch(() => []);
        const dias = new Map(), horas = new Map(), sumar = (mp, l, k, n) => { const o = mp.get(l) || {}; o[k] = (o[k] || 0) + n; mp.set(l, o); };
        const novDias = nov.filter(n => ['SABADO', 'FERIADO'].includes(String(n.cod_novedad).toUpperCase()) && set.has(Number(n.legajo)));
        if (novDias.length) { est.origen = 'Días: novedades importadas de Tango (4H_OC)'; novDias.forEach(n => sumar(dias, Number(n.legajo), String(n.cod_novedad).toUpperCase() === 'SABADO' ? 'sabado' : 'feriado', Number(n.cantidad))); }
        else {
          est.origen = 'Días: aprobados en Fichadas (no hay novedades de Tango de este mes)';
          const partes = (await traerTodo(sb, 'rrhh_partes_dia', 'legajo,fecha,estado,extra50_aprobada_min,extra100_aprobada_min', ['fecha', 'legajo']).catch(() => [])).filter(p => p.fecha >= d && p.fecha <= h && p.estado === 'revisado' && set.has(Number(p.legajo)) && (p.extra50_aprobada_min || 0) + (p.extra100_aprobada_min || 0) > 0);
          const fer = new Set((await traerTodo(sb, 'rrhh_feriados', 'fecha', ['fecha']).catch(() => [])).map(f => f.fecha));
          partes.forEach(p => { const g = new Date(p.fecha + 'T12:00:00').getDay(); if (fer.has(p.fecha) || g === 0) sumar(dias, Number(p.legajo), 'feriado', 1); else if (g === 6) sumar(dias, Number(p.legajo), 'sabado', 1); });
        }
        const novHe = nov.filter(n => String(n.cod_novedad).toUpperCase() === 'HRSEX1' && set.has(Number(n.legajo)));
        if (novHe.length) novHe.forEach(n => horas.set(Number(n.legajo), (horas.get(Number(n.legajo)) || 0) + Number(n.cantidad)));
        else (await traerTodo(sb, 'rrhh_novedades_carga', 'legajo,fecha,codigo,cantidad,empresa', ['fecha', 'legajo']).catch(() => [])).filter(n => n.empresa === '4H_OC' && String(n.codigo).toUpperCase() === 'HRSEX1' && n.fecha >= d && n.fecha <= h && set.has(Number(n.legajo))).forEach(n => horas.set(Number(n.legajo), (horas.get(Number(n.legajo)) || 0) + Number(n.cantidad)));
        // beneficios del mes (solo los guardados), bono y adelantos
        const guardados = new Set(est.ben.valores.filter(v => v.periodo === est.mes).map(v => Number(v.beneficio_id)));
        const empSet = new Set(emp.map(e => Number(e.legajo)));          // los beneficios de personas de otro grupo (mensualizados) no entran en esta solapa
        const esAdelB = b => /^adelantos? de copar/i.test(String(b.nombre || '').trim());
        const bensTodos = est.ben.beneficios.filter(b => b.activo !== false && guardados.has(Number(b.id))), bens = est.neutro ? bensTodos.filter(b => !esAdelB(b)) : bensTodos, faltan = est.ben.beneficios.filter(b => b.activo !== false && !guardados.has(Number(b.id)));
        const benef = new Map(), benefDet = new Map();
        if (bens.length && B) { const r = B.armar({ periodo: est.mes, beneficios: bens, valores: est.ben.valores, usos: est.ben.usos.filter(u => empSet.has(Number(u.legajo))), emp, copar }); for (const f of r.filas) { if (Math.abs(f.impacto) > 0.004) benef.set(Number(f.legajo), f.impacto); const dd = {}; for (const b of r.beneficios) if (f.marcas[b.id]) dd[b.id] = B.aporte(b, f); if (Object.keys(dd).length) benefDet.set(Number(f.legajo), dd); } }
        if (faltan.length) avisos.push('Beneficios sin guardar en ' + mmy(est.mes) + ': ' + faltan.map(b => b.nombre).join(', ') + ' (no se cuentan).');
        const bonos = est.pagosBono ? Be.mapaMes(est.pagosBono, est.mes) : new Map(); let adel = est.adelantos ? Ade.mapaMes(est.adelantos, est.mes) : new Map();
        if (est.neutro) {            // adelantos del mes neutros: no se descuentan de «A pagar»; se avisa cuánto queda afuera por si no era del mismo mes
          let nAd = 0, sAd = 0; const sumar = (l, v) => { if (Math.abs(v) > 0.004) { nAd++; sAd += v; } };
          for (const [l, v] of adel) sumar(l, v);
          const bAd = bensTodos.filter(esAdelB); if (bAd.length && B) { const rr = B.armar({ periodo: est.mes, beneficios: bAd, valores: est.ben.valores, usos: est.ben.usos.filter(u => empSet.has(Number(u.legajo))), emp, copar }); for (const f of rr.filas) sumar(f.legajo, f.impacto); }
          if (nAd) avisos.push('Adelantos de copar del mes que NO se descuentan de «A pagar» (neutros): ' + nAd + ' persona(s), ' + mon(sAd) + '. Si alguno no se pagó en este mismo mes, destildá «Adelantos del mes neutros».');
          adel = new Map();
        }
        // «Tango»: lo liquidado en efectivo (4H_OC, conceptos desde 55000) a cada jornalero. Se muestra si el mes tiene liquidación importada (se mira por las filas, no por el registro del lote).
        let tango = null;
        { const tf = (await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,nro_concepto,importe', ['id'], { periodo: est.mes, empresa: '4H_OC' })).filter(f => Number(f.nro_concepto) >= 55000 && set.has(Number(f.legajo)));
          if (tf.length) { tango = new Map(); for (const f of tf) { tango.set(Number(f.legajo), (tango.get(Number(f.legajo)) || 0) + Number(f.importe || 0)); } } }
        const soloSet = mp => { for (const l of [...mp.keys()]) if (!set.has(Number(l))) mp.delete(l); return mp; };
        est.res = O.calcular({ periodo: est.mes, emp: emp.map(e => ({ legajo: e.legajo, nombre: e.nombre, categoria: catValor(e, est.esc), activo: e.activo })), esc: est.esc, copar, dias, horas, medio: new Set(emp.filter(e => e.medio_jornal).map(e => Number(e.legajo))), benef, benefDet, bonos: soloSet(bonos), adelantos: soloSet(adel), tango });
        est.res.benCols = est.ben.beneficios.filter(b => b.activo !== false).map(b => ({ id: Number(b.id), nombre: b.nombre, modo: b.modo }));
        est.res.avisos = avisos.concat(est.res.avisos);
        if (PERM.editar.has('costos') && root.RRHHConciliacion && est.res.filas.length) root.RRHHConciliacion.guardarFoto(sb, { periodo: est.mes, grupo: 'ope', personas: est.res.filas.length, totalApp: est.res.totales.total, totalTango: est.res.filas.some(f => f.tango != null) ? est.res.totales.tango : null });
        if (PERM.editar.has('costos') && root.RRHHEfectivoApp && !cerrado(est.mes)) { const bn = new Map(est.ben.beneficios.map(b => [Number(b.id), b.nombre])); root.RRHHEfectivoApp.guardar(sb, { periodo: est.mes, grupo: 'ope', filas: est.res.filas.map(f => root.RRHHEfectivoApp.deFila('ope', f, bn)) }); }
        // dias/horas llegan como { sabado, feriado } y Map(horas) → el cálculo los lee con esos nombres
      } catch (e) { msg('No pude calcular ' + mmy(est.mes) + ': ' + e.message, 'mal'); return; }
      pintar();
    }
    function pintar() {
      const r = est.res, t = r.totales, hayTango = r.filas.some(f => f.tango != null), cuenta = k => r.filas.filter(f => f.estado === k).length;
      msg('', ''); const w = $('lo-cierre'); if (w) w.innerHTML = est.cierres ? (cerrado(est.mes) ? '<span style="background:#e8f0e0;color:#3d5a1f;padding:2px 8px;border-radius:4px;font-weight:600" title="Se cierra y se reabre desde Efectivo mensualizados › Liquidación">🔒 Cerrada</span>' : '<span style="color:#6b6b6b">Abierta</span>') : '';
      $('lo-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · ' + r.filas.length + ' persona(s) · <span style="color:#6b6b6b">' + esc(est.origen) + '</span><br>'
        + '<b>Copar:</b> ' + mon(t.copar) + ' · <b>Sábados:</b> ' + mon(t.sabado) + ' · <b>Dom. y feriados:</b> ' + mon(t.feriado) + ' · <b>Horas extra:</b> ' + mon(t.extra) + ' · <b>Beneficios:</b> ' + mon(t.benef) + (t.bono ? ' · <b>Bono proyecto:</b> ' + mon(t.bono) : '') + (t.adelantos ? ' · <b>Adelantos:</b> ' + mon(t.adelantos) : '') + ' · <b>Redondeo:</b> ' + mon(t.redondeo)
        + '<br><b>Total a pagar en efectivo: ' + mon(t.total) + '</b>' + (hayTango ? ' · Tango liquidó: ' + mon(t.tango) + ' · Diferencia: ' + mon(t.total - t.tango) + ' (coinciden ' + cuenta('ok') + ', difieren ' + cuenta('dif') + ', sin valor hora ' + cuenta('sinescala') + ')' : '')
        + r.avisos.map(a => '<br><span style="color:#a15c00">⚠ ' + esc(a) + '</span>').join('') + '</div></div>';
      const num = (k, tit, f, min) => ({ k, titulo: tit, tipo: 'n', min: min || 90, texto: x => mon(f(x) || 0), valor: x => f(x) || 0 });
      const cc = (k, tit, f) => ({ k, titulo: tit, tipo: 'n', min: 56, texto: x => cnt(f(x) || 0), valor: x => f(x) || 0 });
      const esSac = b => b.modo === 'sac', esAdel = b => /^adelantos? de copar/i.test(String(b.nombre || '').trim()), adelBen = r.benCols.find(esAdel), n0 = v => Number(v) || 0;
      const usadas = r.benCols.filter(b => r.filas.some(f => Math.abs(n0(f.ben[b.id])) > 0.004));
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 38, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 100, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón') + (f.categoria ? ' · ' + f.categoria : '') + (f.medio ? ' · medio jornal' : '')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + (f.medio ? ' ½' : '') + '</span>', valor: f => f.nombre || '' },
        num('vh', 'Valor\nhora', f => f.valorHora, 84), num('copar', 'Copar', f => f.copar, 90),
        cc('ds', 'Sáb.', f => f.cant.sabado), num('sab', '$ Sáb.', f => f.sabado, 90), cc('df', 'Fer.', f => f.cant.feriado), num('fer', '$ Fer.', f => f.feriado, 90), cc('dh', 'Hrs\nExtra', f => f.cant.horas), num('ext', '$ Hrs\nExtra', f => f.extra, 90),
        ...usadas.filter(b => !esSac(b) && !esAdel(b)).map(b => num('b' + b.id, nomCortoBen(b.nombre), f => f.ben[b.id], 80)),
        ...(t.bono ? [num('bono', 'Bono\nproyecto', f => f.bono, 80)] : []),
        ...usadas.filter(esSac).map(b => num('b' + b.id, nomCortoBen(b.nombre), f => f.ben[b.id], 80)),
        ...((usadas.some(esAdel) || t.adelantos) ? [num('bad', 'Adelantos\nde Copar', f => (adelBen ? n0(f.ben[adelBen.id]) : 0) + n0(f.adelantos), 80)] : []),
        { k: 'total', titulo: 'A pagar', tipo: 'n', min: 90, texto: f => mon(f.total), html: f => '<b title="Subtotal ' + mon(f.subtotal) + ' + redondeo ' + mon(f.redondeo) + '">' + mon(f.total) + '</b>', valor: f => f.total }];
      if (hayTango) cols.push(num('tango', 'Tango', f => f.tango, 90), num('dif', 'Dife-\nrencia', f => f.dif, 90));
      if (hayTango) cols.push({ k: 'estado', titulo: 'Estado', cls: 'izq', min: 68, texto: f => ESTADOS[f.estado][0], html: f => { const c = ESTADOS[f.estado]; return '<span title="' + esc(c[3]) + '" style="background:' + c[1] + ';color:' + c[2] + ';padding:1px 6px;border-radius:4px;font-weight:600">' + esc(c[0]) + '</span>'; } });
      cols.forEach(c => { c.fijo = true; });
      const cv = document.createElement('canvas').getContext('2d'), fam = getComputedStyle(document.body).fontFamily || 'sans-serif';
      const sumas = { copar: 'copar', sab: 'sabado', fer: 'feriado', ext: 'extra', total: 'total', tango: 'tango', dif: 'dif', bono: 'bono' };
      for (const c of cols) {
        if (c.tipo !== 'n' || c.k === 'leg') continue;
        const sk = c.k[0] === 'b' && c.k !== 'bono' ? rows => rows.reduce((a, f) => a + (c.valor(f) || 0), 0) : sumas[c.k] ? rows => rows.reduce((a, f) => a + (f[sumas[c.k]] || 0), 0) : null;
        cv.font = '400 11px ' + fam; let wd = Math.max(...r.filas.map(f => cv.measureText(c.texto(f)).width), 0);
        if (sk) { cv.font = '700 11px ' + fam; wd = Math.max(wd, cv.measureText(mon(sk(r.filas))).width); }
        cv.font = '700 11px ' + fam; wd = Math.max(wd, ...String(c.titulo).split('\n').map(x => cv.measureText(x).width + 30));
        c.min = Math.max(c.min, Math.ceil(wd) + 12);
      }
      const suma = (rows, k) => mon(rows.reduce((s, f) => s + (f[k] || 0), 0));
      est.grid = Tabla.crear({ el: $('lo-tabla'), id: 'efectivo-ope-v1', columnas: cols, esc, compacta: true, vacio: 'No hay jornaleros con valor hora ni movimientos en este mes.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : sumas[c.k] ? suma(rows, sumas[c.k]) : c.k === 'ds' ? cnt(rows.reduce((s, f) => s + f.cant.sabado, 0)) : c.k === 'df' ? cnt(rows.reduce((s, f) => s + f.cant.feriado, 0)) : c.k === 'dh' ? cnt(rows.reduce((s, f) => s + f.cant.horas, 0)) : c.k[0] === 'b' && c.k !== 'bono' ? mon(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)) : '')) });
      est.grid.render(r.filas);
    }
    $('lo-mes').addEventListener('change', async ev => { est.mes = ev.target.value; await cargarMes(); });
    $('lo-neutro').addEventListener('change', async ev => { est.neutro = ev.target.checked; await cargarMes(); });
    $('lo-xlsx').addEventListener('click', () => {
      if (!est.res) return;
      const aoa = [['Legajo', 'Persona', 'Categoría', 'Valor hora', 'Copar', 'Sábados (días)', 'Sábados $', 'Feriados (días)', 'Feriados $', 'Horas extra', 'Horas extra $', 'Beneficios', 'Bono proyecto', 'Adelantos', 'Subtotal', 'Redondeo', 'A pagar', 'Tango', 'Diferencia', 'Estado']]
        .concat(est.grid.filtradas().map(f => [f.legajo, f.nombre, f.categoria, f.valorHora, f.copar, f.cant.sabado, f.sabado, f.cant.feriado, f.feriado, f.cant.horas, f.extra, f.benef, f.bono, f.adelantos, f.subtotal, f.redondeo, f.total, f.tango, f.dif, ESTADOS[f.estado][0]]));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Efectivo operarios'); XLSX.writeFile(wb, 'efectivo_operarios_' + est.mes + '.xlsx');
    });
    await cargar();
  }

  /* ---------------- contenedor con las solapas ---------------- */
  const RECUERDO = { tab: null };
  function montar(ctx) {
    const { $main, PERM } = ctx;
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver el efectivo de operarios hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const TABS = [['copar', 'Coparticipación'], ['beneficios', 'Beneficios'], ['liquidacion', 'Liquidación']];
    $main.innerHTML = '<div class="barra" id="eo-tabs" style="margin-bottom:8px">' + TABS.map(t => '<button type="button" class="btn sec" data-eo="' + t[0] + '">' + t[1] + '</button>').join(' ') + '</div><div id="eo-cuerpo"></div>';
    function abrir(tab) {
      RECUERDO.tab = tab;
      document.querySelectorAll('[data-eo]').forEach(b => b.classList.toggle('sec', b.dataset.eo !== tab));
      const viejo = document.getElementById('eo-cuerpo'), nuevo = document.createElement('div'); nuevo.id = 'eo-cuerpo'; viejo.replaceWith(nuevo);
      const c = { ...ctx, $main: nuevo };
      if (tab === 'copar') root.RRHHVistaCopar.montar(c); else if (tab === 'beneficios') root.RRHHVistaBeneficios.montar({ ...c, Ben: ctx.Ben, grupoFijo: 'ope' }); else liquidacion(c);
    }
    document.getElementById('eo-tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-eo]'); if (b) abrir(b.dataset.eo); });
    abrir(TABS.some(t => t[0] === RECUERDO.tab) ? RECUERDO.tab : 'copar');
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaEfectivoOpe = api;
})(typeof self !== 'undefined' ? self : this);
