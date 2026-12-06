/* ==========================================================================
   RRHH · pedidos de Bono de Montaje / Postventa (pantalla). Se monta dentro de «Bonos», en las solapas Montaje y Postventa.
   RRHHVistaBonosPedidos.montar({ sb, el, esc, PERM, XLSX, Pedidos, Tabla, tipo, empleados }) donde
     · Pedidos = RRHHBonosPedidos (lógica pura), Tabla = RRHHTabla, tipo = 'montaje' | 'posventa',
     · empleados = [{ legajo, nombre, departamento }] (padrón; sirve para mostrar nombres y proponer el departamento).
   Permisos (la base manda; esto solo evita mostrar lo que no se podría usar):
     · bonos_carga (Editar)    → el supervisor crea, edita y envía SUS pedidos. No ve importes ni sueldos.
     · bonos_autoriza (Ver)    → RRHH ve todos los pedidos con importes. (Editar) → autoriza, rechaza y anula.
   Los cambios de estado y los importes los escribe la base (sql/rrhh_06_bonos_pedidos.sql); acá solo se llaman las funciones.
   ========================================================================== */
(function (root) {
  'use strict';

  const N2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = n => (n == null || Number.isNaN(n) ? '—' : N2.format(n));
  const fmtFecha = s => (s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '—');
  const fmtDia = s => (s ? fmtFecha(String(s).slice(0, 10)) : '—');
  const diasTxt = v => (v ? String(Number(v)).replace('.', ',') : '—');

  async function traer(sb, tabla, columnas, filtrar) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {
      let q = sb.from(tabla).select(columnas); if (filtrar) q = filtrar(q);
      const { data, error } = await q.order('id').range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, el, esc, PERM, XLSX, Pedidos, Tabla, tipo } = ctx;
    const etiquetaTipo = Pedidos.TIPOS[tipo] || tipo;
    const rolCarga = PERM.editar.has('bonos_carga'), rolAutoriza = PERM.editar.has('bonos_autoriza');
    const veImportes = PERM.ver.has('bonos_autoriza');
    if (!PERM.ver.has('bonos_carga') && !veImportes) { el.innerHTML = '<div class="empty">Para ver los pedidos hace falta permiso en «bonos_carga» o «bonos_autoriza». Pedíselo a dirección.</div>'; return; }
    const emp = new Map((ctx.empleados || []).map(e => [Number(e.legajo), e]));
    const nombreDe = l => (emp.get(Number(l)) || {}).nombre || '';
    const est = { pedidos: [], lineas: new Map(), importes: new Map(), params: null, ultimo: new Map(), uid: ctx.uid || null, hist: [] };
    const $ = id => document.getElementById(id);
    el.innerHTML = '<div class="empty">Cargando pedidos…</div>';

    async function cargar() {
      if (!est.uid) { try { const r = await sb.auth.getUser(); est.uid = r && r.data && r.data.user ? r.data.user.id : null; } catch (e) { /* sin usuario: se tratan como ajenos */ } }
      est.pedidos = await traer(sb, 'rrhh_bono_pedidos', '*', q => q.eq('tipo', tipo));
      est.pedidos.sort((a, b) => (a.creado_en < b.creado_en ? 1 : -1));
      est.lineas = new Map(); est.importes = new Map(); est.ultimo = new Map();
      const ids = est.pedidos.map(p => p.id);
      for (let i = 0; i < ids.length; i += 100) {
        const ls = await traer(sb, 'rrhh_bono_pedido_lineas', '*', q => q.in('pedido_id', ids.slice(i, i + 100)));
        for (const l of ls) { if (!est.lineas.has(l.pedido_id)) est.lineas.set(l.pedido_id, []); est.lineas.get(l.pedido_id).push(l); }
      }
      for (const arr of est.lineas.values()) arr.sort((a, b) => a.legajo - b.legajo);
      if (veImportes) {
        const lids = [...est.lineas.values()].flat().map(l => l.id);
        for (let i = 0; i < lids.length; i += 200) {
          const { data, error } = await sb.from('rrhh_bono_pedido_importes').select('*').in('linea_id', lids.slice(i, i + 200));
          if (error) throw new Error('rrhh_bono_pedido_importes: ' + error.message);
          for (const r of data || []) est.importes.set(r.linea_id, r);
        }
        // último dato de RRHH por legajo (de los pedidos autorizados más recientes) para proponerlo al autorizar
        for (const p of est.pedidos.filter(x => x.estado === 'autorizado').sort((a, b) => (a.resuelto_en < b.resuelto_en ? -1 : 1)))
          for (const l of est.lineas.get(p.id) || []) { const r = est.importes.get(l.id); if (r) est.ultimo.set(l.legajo, { departamento: r.departamento, bruto: r.bruto, sueldo: r.sueldo }); }
        const { data: ps } = await sb.from('rrhh_bono_parametros').select('clave,valor');
        est.params = Object.fromEntries((ps || []).map(x => [x.clave, Number(x.valor)]));
      }
    }

    const totalPedido = p => { let t = 0, hay = false; for (const l of est.lineas.get(p.id) || []) { const r = est.importes.get(l.id); if (r) { t += Math.round(Number(r.importe) * 100); hay = true; } } return hay ? t / 100 : null; };

    /* ----------------------------- lista ----------------------------- */
    function pantallaLista(mensaje) {
      el.innerHTML = '<div class="barra">' + (rolCarga ? '<button type="button" class="btn" id="pd-nuevo">Nuevo pedido de ' + esc(etiquetaTipo) + '</button>' : '') + '<span class="sp"></span></div>'
        + (mensaje ? '<div class="est ok" style="margin-bottom:8px">' + esc(mensaje) + '</div>' : '')
        + '<div id="pd-lista"></div><p class="nota">El supervisor carga proyecto, período y días trabajados por persona y lo envía; RRHH completa departamento, BRUTO y sueldo, y autoriza. Al autorizar se genera la conformidad de pago y las novedades para Tango.'
        + (veImportes ? '' : ' Vos no ves importes ni sueldos.') + '</p>';
      const cols = [
        { k: 'conformidad', titulo: 'Conformidad', cls: 'izq', texto: f => Pedidos.numeroConformidad(f.tipo, f.conformidad_nro) || '—', sticky: true, min: 110 },
        { k: 'estado', titulo: 'Estado', cls: 'izq', texto: f => Pedidos.ESTADOS[f.estado] || f.estado },
        { k: 'proyecto', titulo: 'Proyecto', cls: 'izq', min: 220 },
        { k: 'desde', titulo: 'Desde', cls: 'izq', texto: f => fmtFecha(f.desde), valor: f => f.desde },
        { k: 'hasta', titulo: 'Hasta', cls: 'izq', texto: f => fmtFecha(f.hasta), valor: f => f.hasta },
        { k: 'personas', titulo: 'Personas', tipo: 'n', texto: f => String(f.personas) },
      ].concat(veImportes ? [{ k: 'total', titulo: 'Importe total', tipo: 'n', texto: f => num(f.total) }] : [])
        .concat([{ k: 'enviado_en', titulo: 'Enviado', cls: 'izq', texto: f => fmtDia(f.enviado_en), valor: f => f.enviado_en || '' },
                 { k: 'motivo', titulo: 'Motivo (rechazo / anulación)', cls: 'izq', texto: f => f.motivo || '—', min: 200 }]);
      const filas = est.pedidos.map(p => ({ ...p, personas: (est.lineas.get(p.id) || []).length, total: totalPedido(p) }));
      const g = Tabla.crear({ el: $('pd-lista'), id: 'bonos-pedidos-' + tipo, columnas: cols, esc, filaAttrs: f => 'data-id="' + esc(f.id) + '" style="cursor:pointer"',
        vacio: 'Todavía no hay pedidos de ' + etiquetaTipo + '.' + (rolCarga ? ' Armá el primero con «Nuevo pedido».' : '') });
      g.render(filas);
      $('pd-lista').addEventListener('click', ev => { const tr = ev.target.closest('tr[data-id]'); if (tr) pantallaPedido(tr.dataset.id); });
      if (rolCarga) $('pd-nuevo').addEventListener('click', () => pantallaPedido(null));
    }

    /* ----------------------------- pedido ----------------------------- */
    async function pantallaPedido(id, mensaje) {
      const ped = id ? est.pedidos.find(p => p.id === id) : { tipo, proyecto: '', desde: '', hasta: '', observaciones: '', estado: 'borrador', creado_por: est.uid };
      if (!ped) { pantallaLista(); return; }
      const lineas = id ? (est.lineas.get(id) || []).map(l => ({ ...l })) : [];
      const rol = { carga: rolCarga, autoriza: rolAutoriza, esDuenio: !id || (est.uid && ped.creado_por === est.uid) };
      const editable = !id ? rolCarga : Pedidos.puedeAccion(ped.estado, 'editar', rol);
      const puede = a => Pedidos.puedeAccion(ped.estado, a, rol);
      const autorizando = !!id && puede('autorizar');
      const mostrarImportes = veImportes && !!id && (ped.estado === 'autorizado' || ped.estado === 'anulado' || autorizando);
      est.hist = []; if (id) { const { data } = await sb.from('rrhh_bono_pedido_hist').select('estado,en,nota').eq('pedido_id', id).order('en'); est.hist = data || []; }
      const proyectos = [...new Set(est.pedidos.map(p => p.proyecto).concat(ctx.proyectos || []))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));

      const campo = (lbl, html) => '<label style="display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)">' + esc(lbl) + html + '</label>';
      const titulo = id ? (Pedidos.numeroConformidad(ped.tipo, ped.conformidad_nro) ? 'Conformidad ' + Pedidos.numeroConformidad(ped.tipo, ped.conformidad_nro) + ' · ' : '') + 'Pedido de ' + etiquetaTipo : 'Nuevo pedido de ' + etiquetaTipo;
      el.innerHTML = '<div class="barra"><button type="button" class="btn sec" id="pd-volver">← Volver a los pedidos</button><span class="sp"></span></div>'
        + '<div id="pd-msg">' + (mensaje ? '<div class="est ok">' + esc(mensaje) + '</div>' : '') + '</div>'
        + '<div class="card"><div class="card-h"><h3>' + esc(titulo) + '</h3><span class="est ' + (ped.estado === 'autorizado' ? 'ok' : ped.estado === 'rechazado' || ped.estado === 'anulado' ? 'mal' : 'av') + '">' + esc(Pedidos.ESTADOS[ped.estado] || ped.estado) + '</span></div><div class="card-b">'
        + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">'
        + campo('Proyecto', editable ? '<input id="pd-proyecto" list="pd-proyectos" value="' + esc(ped.proyecto) + '" maxlength="120">' : '<b style="color:var(--ink);font-size:13px">' + esc(ped.proyecto) + '</b>')
        + campo('Desde', editable ? '<input type="date" id="pd-desde" value="' + esc(ped.desde) + '">' : '<b style="color:var(--ink);font-size:13px">' + fmtFecha(ped.desde) + '</b>')
        + campo('Hasta', editable ? '<input type="date" id="pd-hasta" value="' + esc(ped.hasta) + '">' : '<b style="color:var(--ink);font-size:13px">' + fmtFecha(ped.hasta) + '</b>')
        + campo('Observaciones', editable ? '<input id="pd-obs" value="' + esc(ped.observaciones || '') + '" maxlength="300">' : '<span style="color:var(--ink);font-size:13px">' + esc(ped.observaciones || '—') + '</span>')
        + '</div><datalist id="pd-proyectos">' + proyectos.map(p => '<option value="' + esc(p) + '"></option>').join('') + '</datalist>'
        + (ped.motivo ? '<div class="est ' + (ped.estado === 'anulado' ? 'mal' : 'av') + '" style="margin-top:10px"><b>' + (ped.estado === 'rechazado' ? 'Motivo del rechazo' : 'Motivo') + ':</b> ' + esc(ped.motivo) + '</div>' : '')
        + '</div></div>'
        + '<div class="card"><div class="card-h"><h3>Personas y días trabajados</h3></div><div class="card-b" id="pd-lineas"></div></div>'
        + (autorizando ? '<div class="card"><div class="card-h"><h3>Datos de RRHH para calcular el bono</h3></div><div class="card-b" id="pd-rrhh"></div></div>' : '')
        + '<div class="barra" id="pd-acciones"></div>'
        + (est.hist.length ? '<p class="nota"><b>Historial:</b> ' + est.hist.map(h => esc((Pedidos.ESTADOS[h.estado] || h.estado) + ' el ' + fmtDia(h.en) + (h.nota ? ' (' + h.nota + ')' : ''))).join(' → ') + '</p>' : '');
      $('pd-volver').addEventListener('click', () => pantallaLista());

      /* --- personas: editable (formulario) o solo lectura (tabla estándar) --- */
      const colsDias = Pedidos.DIAS;
      if (editable) {
        const filaHtml = l => '<tr data-fila><td><input type="number" min="1" step="1" class="pd-leg" value="' + esc(l.legajo == null ? '' : l.legajo) + '" style="width:90px" list="pd-legs"></td>'
          + '<td class="pd-nom" style="min-width:200px">' + esc(nombreDe(l.legajo) || (l.legajo ? '(sin padrón)' : '')) + '</td>'
          + colsDias.map(([k]) => '<td><input type="number" min="0" step="0.5" class="pd-d" data-k="' + k + '" value="' + esc(l[k] ? Number(l[k]) : '') + '" style="width:80px"></td>').join('')
          + '<td><button type="button" class="btn sec pd-quitar" title="Quitar" aria-label="Quitar persona">✕</button></td></tr>';
        $('pd-lineas').innerHTML = '<div style="overflow-x:auto"><table class="tbl" id="pd-tabla-lineas" style="min-width:0"><thead><tr><th>Legajo</th><th>Empleado</th>' + colsDias.map(([, t]) => '<th>' + esc(t) + '</th>').join('') + '<th></th></tr></thead><tbody>'
          + (lineas.length ? lineas : [{}]).map(filaHtml).join('') + '</tbody></table></div>'
          + '<datalist id="pd-legs">' + (ctx.empleados || []).map(e => '<option value="' + esc(e.legajo) + '">' + esc(e.legajo + ' – ' + e.nombre) + '</option>').join('') + '</datalist>'
          + '<div style="margin-top:8px"><button type="button" class="btn sec" id="pd-agregar">+ Agregar persona</button></div>'
          + '<p class="nota">Días enteros o medios días. Sábados, domingos y feriados se cargan aparte de los hábiles (se pagan distinto).</p>';
        const tb = $('pd-tabla-lineas').tBodies[0];
        $('pd-agregar').addEventListener('click', () => { tb.insertAdjacentHTML('beforeend', filaHtml({})); });
        tb.addEventListener('click', ev => { const b = ev.target.closest('.pd-quitar'); if (b) { const tr = b.closest('tr'); if (tb.rows.length > 1) tr.remove(); else tr.querySelectorAll('input').forEach(i => { i.value = ''; }); tr.querySelector('.pd-nom').textContent = ''; } });
        tb.addEventListener('input', ev => { if (ev.target.classList.contains('pd-leg')) { const l = Number(ev.target.value); ev.target.closest('tr').querySelector('.pd-nom').textContent = l ? (nombreDe(l) || '(sin padrón)') : ''; } });
      } else {
        const imp = new Map(lineas.map(l => [l.legajo, est.importes.get(l.id)]));
        const cols = [{ k: 'legajo', titulo: 'Legajo', cls: 'izq', texto: f => String(f.legajo), sticky: true, min: 70 }, { k: 'nombre', titulo: 'Empleado', cls: 'izq', min: 200, texto: f => nombreDe(f.legajo) || '(sin padrón)', valor: f => nombreDe(f.legajo) || '' }]
          .concat(colsDias.map(([k, t]) => ({ k, titulo: t, tipo: 'n', texto: f => diasTxt(f[k]) })))
          .concat(mostrarImportes && ped.estado !== 'enviado' ? [{ k: 'departamento', titulo: 'Departamento', cls: 'izq', texto: f => (imp.get(f.legajo) || {}).departamento || '—', valor: f => (imp.get(f.legajo) || {}).departamento || '' },
                                                              { k: 'importe', titulo: 'Importe', tipo: 'n', texto: f => num((imp.get(f.legajo) || {}).importe == null ? null : Number((imp.get(f.legajo) || {}).importe)), valor: f => (imp.get(f.legajo) || {}).importe == null ? null : Number((imp.get(f.legajo) || {}).importe) }] : []);
        const g = Tabla.crear({ el: $('pd-lineas'), id: 'bonos-pedido-lineas-' + tipo, columnas: cols, esc,
          pie: mostrarImportes && ped.estado !== 'enviado' ? rows => { const c = Array(cols.length).fill(''); c[1] = 'TOTAL · ' + rows.length + ' personas'; c[cols.length - 1] = num(rows.reduce((s, f) => s + Number((imp.get(f.legajo) || {}).importe || 0), 0)); return c; } : undefined });
        g.render(lineas);
      }

      /* --- RRHH: completar departamento, BRUTO y SUELDO con vista previa del importe --- */
      let leerRrhh = null;
      if (autorizando) {
        const filaR = l => {
          const u = est.ultimo.get(l.legajo) || {}, dep0 = Pedidos.departamentoDe((emp.get(l.legajo) || {}).departamento) || u.departamento || '';
          return '<tr data-l="' + esc(l.legajo) + '"><td>' + esc(l.legajo) + '</td><td style="min-width:180px">' + esc(nombreDe(l.legajo) || '(sin padrón)') + '</td>'
            + '<td class="num">' + esc(String(Pedidos.diasPonderados(l, est.params))).replace('.', ',') + '</td>'
            + '<td><select class="pd-dep"><option value="">Elegí…</option><option value="OPE"' + (dep0 === 'OPE' ? ' selected' : '') + '>Operarios</option><option value="ADM"' + (dep0 === 'ADM' ? ' selected' : '') + '>Administración</option></select></td>'
            + '<td><input type="number" min="0" step="0.01" class="pd-bruto" value="' + esc(u.bruto == null ? '' : u.bruto) + '" style="width:130px"></td>'
            + '<td><input type="number" min="0" step="0.01" class="pd-sueldo" value="' + esc(u.sueldo == null ? '' : u.sueldo) + '" style="width:130px"></td>'
            + '<td class="num pd-imp">—</td></tr>';
        };
        $('pd-rrhh').innerHTML = '<div style="overflow-x:auto"><table class="tbl" id="pd-tabla-rrhh" style="min-width:0"><thead><tr><th>Legajo</th><th>Empleado</th><th>Días ponderados</th><th>Departamento</th><th>BRUTO (valor hora en Operarios · mensual en Administración)</th><th>SUELDO (solo Administración)</th><th>Importe</th></tr></thead><tbody>'
          + lineas.map(filaR).join('') + '</tbody><tfoot><tr><td colspan="6" style="text-align:right"><b>TOTAL</b></td><td class="num" id="pd-total"><b>—</b></td></tr></tfoot></table></div>'
          + '<p class="nota">Los datos se proponen del último pedido autorizado de cada persona: revisalos. El importe se calcula con la fórmula de Tango y lo vuelve a calcular la base al autorizar.</p>';
        leerRrhh = () => {
          const datos = {};
          $('pd-tabla-rrhh').tBodies[0].querySelectorAll('tr').forEach(tr => { datos[tr.dataset.l] = { departamento: tr.querySelector('.pd-dep').value, bruto: tr.querySelector('.pd-bruto').value, sueldo: tr.querySelector('.pd-sueldo').value }; });
          return datos;
        };
        const recalcular = () => {
          const datos = leerRrhh(), r = Pedidos.calcularPedido(lineas, datos, est.params);
          $('pd-tabla-rrhh').tBodies[0].querySelectorAll('tr').forEach((tr, i) => {
            const f = r.filas[i], adm = datos[tr.dataset.l].departamento === 'ADM';
            tr.querySelector('.pd-sueldo').disabled = !adm;
            const ok = f.importe != null && !Number.isNaN(Number(datos[tr.dataset.l].bruto)) && datos[tr.dataset.l].bruto !== '' && (!adm || datos[tr.dataset.l].sueldo !== '');
            tr.querySelector('.pd-imp').textContent = ok ? num(f.importe) : '—';
          });
          $('pd-total').innerHTML = '<b>' + num(r.total) + '</b>';
        };
        $('pd-tabla-rrhh').addEventListener('input', recalcular); $('pd-tabla-rrhh').addEventListener('change', recalcular); recalcular();
      }

      /* --- acciones --- */
      const botones = [];
      if (editable) botones.push('<button type="button" class="btn" id="pd-guardar">Guardar borrador</button>', '<button type="button" class="btn" id="pd-enviar">Enviar a RRHH</button>');
      if (id && puede('eliminar')) botones.push('<button type="button" class="btn sec" id="pd-eliminar">Eliminar borrador</button>');
      if (autorizando) botones.push('<button type="button" class="btn" id="pd-autorizar">Autorizar y generar conformidad</button>', '<button type="button" class="btn sec" id="pd-rechazar">Rechazar</button>');
      if (id && ped.estado === 'autorizado' && veImportes) botones.push('<button type="button" class="btn" id="pd-imprimir">Imprimir conformidad</button>', '<button type="button" class="btn" id="pd-tango">Novedades para Tango (Excel)</button>');
      if (id && puede('anular')) botones.push('<button type="button" class="btn sec" id="pd-anular">Anular</button>');
      $('pd-acciones').innerHTML = botones.join('');
      const msg = (t, cls, lista) => { $('pd-msg').innerHTML = '<div class="est ' + cls + '">' + esc(t) + (lista && lista.length ? '<ul class="lista">' + lista.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '</div>'; window.scrollTo({ top: 0, behavior: 'smooth' }); };
      const sinBotones = f => async () => { const bs = [...$('pd-acciones').querySelectorAll('button')]; bs.forEach(b => { b.disabled = true; }); try { await f(); } catch (e) { msg(e.message || String(e), 'mal'); bs.forEach(b => { b.disabled = false; }); } };

      const leerForm = () => ({
        pedido: { tipo, proyecto: $('pd-proyecto').value.trim(), desde: $('pd-desde').value, hasta: $('pd-hasta').value, observaciones: $('pd-obs').value.trim() || null },
        lineas: [...$('pd-tabla-lineas').tBodies[0].rows].map(tr => { const o = { legajo: tr.querySelector('.pd-leg').value === '' ? null : Number(tr.querySelector('.pd-leg').value) }; tr.querySelectorAll('.pd-d').forEach(i => { o[i.dataset.k] = i.value === '' ? 0 : Number(i.value); }); return o; })
          .filter(l => l.legajo != null || Pedidos.DIAS.some(([k]) => l[k])),
      });
      async function guardarForm() {
        const f = leerForm(), v = Pedidos.validarPedido(f.pedido, f.lineas);
        if (v.errores.length) { msg('Revisá el pedido antes de guardarlo:', 'mal', v.errores); return null; }
        let pid = id;
        if (!pid) {
          const { data, error } = await sb.from('rrhh_bono_pedidos').insert(f.pedido).select('id').single();
          if (error) throw new Error('No se pudo crear el pedido: ' + error.message);
          pid = data.id;
        } else {
          const { error } = await sb.from('rrhh_bono_pedidos').update({ proyecto: f.pedido.proyecto, desde: f.pedido.desde, hasta: f.pedido.hasta, observaciones: f.pedido.observaciones }).eq('id', pid);
          if (error) throw new Error('No se pudo guardar el pedido: ' + error.message);
          const d = await sb.from('rrhh_bono_pedido_lineas').delete().eq('pedido_id', pid);
          if (d.error) throw new Error('No se pudieron actualizar las personas: ' + d.error.message);
        }
        const ins = await sb.from('rrhh_bono_pedido_lineas').insert(f.lineas.map(l => ({ pedido_id: pid, legajo: l.legajo, dias_habiles: l.dias_habiles, sabados: l.sabados, domingos: l.domingos, feriados: l.feriados })));
        if (ins.error) throw new Error('No se pudieron guardar las personas: ' + ins.error.message);
        return { pid, avisos: v.avisos };
      }
      if (editable) {
        $('pd-guardar').addEventListener('click', sinBotones(async () => { const r = await guardarForm(); if (!r) { $('pd-acciones').querySelectorAll('button').forEach(b => { b.disabled = false; }); return; } await cargar(); await pantallaPedido(r.pid, 'Borrador guardado.' + (r.avisos.length ? ' Avisos: ' + r.avisos.join(' ') : '')); }));
        $('pd-enviar').addEventListener('click', sinBotones(async () => {
          const r = await guardarForm(); if (!r) { $('pd-acciones').querySelectorAll('button').forEach(b => { b.disabled = false; }); return; }
          if (!confirm('Se envía a RRHH y ya no vas a poder editarlo salvo que lo rechacen. ¿Seguimos?')) { await cargar(); await pantallaPedido(r.pid); return; }
          const { error } = await sb.rpc('rrhh_bono_enviar', { p_pedido: r.pid }); if (error) throw new Error(error.message);
          await cargar(); pantallaLista('Pedido enviado a RRHH.');
        }));
      }
      if (id && puede('eliminar')) $('pd-eliminar').addEventListener('click', sinBotones(async () => {
        if (!confirm('¿Eliminar este borrador?')) { $('pd-acciones').querySelectorAll('button').forEach(b => { b.disabled = false; }); return; }
        const { error } = await sb.from('rrhh_bono_pedidos').delete().eq('id', id); if (error) throw new Error(error.message);
        await cargar(); pantallaLista('Borrador eliminado.');
      }));
      if (autorizando) {
        $('pd-autorizar').addEventListener('click', sinBotones(async () => {
          const datos = leerRrhh(), errs = Pedidos.validarAutorizacion(lineas, datos);
          if (errs.length) { msg('Faltan datos para autorizar:', 'mal', errs); $('pd-acciones').querySelectorAll('button').forEach(b => { b.disabled = false; }); return; }
          const total = Pedidos.calcularPedido(lineas, datos, est.params).total;
          if (!confirm('Se autoriza el pedido por $ ' + num(total) + ' y se genera la conformidad de pago. ¿Seguimos?')) { $('pd-acciones').querySelectorAll('button').forEach(b => { b.disabled = false; }); return; }
          const p_datos = lineas.map(l => { const d = datos[l.legajo]; return { legajo: l.legajo, departamento: d.departamento, bruto: Number(d.bruto), sueldo: d.departamento === 'ADM' ? Number(d.sueldo) : null }; });
          const { data, error } = await sb.rpc('rrhh_bono_autorizar', { p_pedido: id, p_datos });
          if (error) throw new Error(error.message);
          await cargar(); await pantallaPedido(id, 'Autorizado. Conformidad ' + Pedidos.numeroConformidad(tipo, data) + '.');
        }));
        $('pd-rechazar').addEventListener('click', sinBotones(async () => {
          const motivo = prompt('Motivo del rechazo (le llega al supervisor):'); if (!motivo || !motivo.trim()) { $('pd-acciones').querySelectorAll('button').forEach(b => { b.disabled = false; }); return; }
          const { error } = await sb.rpc('rrhh_bono_rechazar', { p_pedido: id, p_motivo: motivo.trim() }); if (error) throw new Error(error.message);
          await cargar(); pantallaLista('Pedido rechazado: vuelve al supervisor.');
        }));
      }
      if (id && puede('anular')) $('pd-anular').addEventListener('click', sinBotones(async () => {
        const motivo = prompt('Motivo de la anulación:'); if (!motivo || !motivo.trim()) { $('pd-acciones').querySelectorAll('button').forEach(b => { b.disabled = false; }); return; }
        const { error } = await sb.rpc('rrhh_bono_anular', { p_pedido: id, p_motivo: motivo.trim() }); if (error) throw new Error(error.message);
        await cargar(); await pantallaPedido(id, 'Pedido anulado.');
      }));
      if (id && ped.estado === 'autorizado' && veImportes) {
        const filasImp = () => lineas.map(l => { const r = est.importes.get(l.id) || {}; return { legajo: l.legajo, departamento: r.departamento || null, importe: r.importe == null ? null : Number(r.importe) }; });
        $('pd-imprimir').addEventListener('click', () => imprimirConformidad(Pedidos.conformidad(ped, lineas, filasImp())));
        $('pd-tango').addEventListener('click', () => {
          const rows = Pedidos.novedadesTango(ped, lineas).map(r => ({ ...r, Fecha: new Date(r.Fecha + 'T12:00:00') }));
          const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows, { header: ['Fecha', 'Número de legajo', 'Código de novedad', 'Cantidad', 'Valor', 'Observaciones', 'Eliminar'], cellDates: true }), 'Novedades registradas');
          XLSX.writeFile(wb, 'novedades_tango_' + Pedidos.numeroConformidad(tipo, ped.conformidad_nro) + '.xlsx', { cellDates: true });
        });
      }
    }

    function imprimirConformidad(c) {
      const w = window.open('', '_blank'); if (!w) { alert('El navegador bloqueó la ventana de impresión: habilitá las ventanas emergentes para este sitio.'); return; }
      const filas = c.filas.map(f => '<tr><td>' + esc(f.legajo) + '</td><td>' + esc(nombreDe(f.legajo)) + '</td><td class="n">' + diasTxt(f.dias_habiles) + '</td><td class="n">' + diasTxt(f.sabados) + '</td><td class="n">' + diasTxt(f.domingos) + '</td><td class="n">' + diasTxt(f.feriados) + '</td><td class="n">' + num(f.importe) + '</td></tr>').join('');
      w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Conformidad ' + esc(c.numero) + '</title><style>body{font:13px Arial,sans-serif;margin:32px;color:#222}h1{font-size:20px;margin:0 0 4px}table{border-collapse:collapse;width:100%;margin:16px 0}th,td{border:1px solid #999;padding:5px 8px;text-align:left}th{background:#eee}td.n,th.n{text-align:right}.f{display:flex;gap:40px;margin-top:70px}.f div{flex:1;border-top:1px solid #222;padding-top:4px;text-align:center}.t td{font-weight:bold}</style></head><body>'
        + '<h1>Conformidad de pago · Bono de ' + esc(c.tipo) + '</h1><div>N° <b>' + esc(c.numero) + '</b></div>'
        + '<p>Proyecto: <b>' + esc(c.proyecto) + '</b><br>Período: ' + fmtFecha(c.desde) + ' al ' + fmtFecha(c.hasta) + ' · ' + c.personas + ' persona(s)</p>'
        + '<table><thead><tr><th>Legajo</th><th>Empleado</th><th class="n">Hábiles</th><th class="n">Sábados</th><th class="n">Domingos</th><th class="n">Feriados</th><th class="n">Importe</th></tr></thead><tbody>' + filas
        + '<tr class="t"><td colspan="6" style="text-align:right">TOTAL</td><td class="n">' + num(c.total) + '</td></tr></tbody></table>'
        + '<p>Se presta conformidad al pago de los bonos detallados, calculados con la fórmula vigente.</p>'
        + '<div class="f"><div>Supervisor</div><div>RRHH</div><div>Dirección</div></div></body></html>');
      w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
    }

    try { await cargar(); pantallaLista(); }
    catch (e) { el.innerHTML = '<div class="empty">No pude cargar los pedidos: ' + esc(e.message) + '. Si dice que la tabla no existe, falta correr <code>rrhh_06_bonos_pedidos.sql</code>.</div>'; }
  }

  root.RRHHVistaBonosPedidos = { montar };
})(typeof window !== 'undefined' ? window : this);
