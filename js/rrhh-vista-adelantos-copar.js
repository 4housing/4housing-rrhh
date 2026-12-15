/* ==========================================================================
   RRHH · «Adelantos de Copar» (solapa de «Préstamos»): proyección y registro de las solicitudes de adelanto de coparticipación. Las carga RRHH.
   · Registro: fecha de solicitud, legajo (el nombre sale del padrón), importe, mes de pago (valor adelantado) y descuento en cuotas iguales desde un mes.
   · Proyección: una columna por mes (aunque esté en cero) y solo los legajos que pidieron adelanto: + en el mes de pago, − en cada mes de descuento.
   · La Liquidación toma estos movimientos en la columna «Adelantos de Copar».
   Se monta con RRHHVistaAdelantosCopar.montar({ sb, $main, esc, PERM, XLSX, Tabla, Ade }). Sección «liquidación» (Ver / Editar); necesita sql/rrhh_66_adelantos_copar.sql.
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const ars = n => (n == null || !isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const mon = n => (n == null || !isFinite(n) ? '' : '$ ' + ars(n));
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const mCorto = m => MES[Number(String(m).slice(5, 7)) - 1] + '\n' + String(m).slice(2, 4);
  const mmy = m => String(m).split('-').reverse().join('/');
  const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, A = ctx.Ade || root.RRHHAdelantosCopar;
    const C = Object.assign({ tabla: 'rrhh_adelanto_copar', sql: 'sql/rrhh_66_adelantos_copar.sql', nombre: 'Adelantos de Copar', sub: 'Registro y proyección de las solicitudes de adelanto de coparticipación', idt: 'adelantos-copar', archivo: 'adelantos_copar', sec: 'adelantos de copar' }, ctx.cfg || {});
    if (ctx.titulo) ctx.titulo(C.nombre, C.sub);
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los adelantos de copar hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puede = PERM.editar.has('liquidacion'), $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1), hoyIso = mesHoy + '-' + pad(hoy.getDate());
    const est = { lista: [], nombres: new Map(), gP: null, gR: null, tocoDesde: false };
    $main.innerHTML = (puede ? '<div class="card"><div class="card-b"><div class="barra" style="gap:8px;flex-wrap:wrap;align-items:flex-end">'
        + '<label>Fecha de solicitud <input type="date" id="ad-fecha" value="' + hoyIso + '"></label>'
        + '<label>Legajo <input type="number" id="ad-leg" min="1" step="1" style="width:84px"></label><span id="ad-nom" class="nota" style="margin:0;min-width:130px"></span>'
        + '<label>Importe $ <input type="number" id="ad-imp" min="0" step="0.01" style="width:120px"></label>'
        + '<label>Mes de pago <input type="month" id="ad-pago" value="' + mesHoy + '"></label>'
        + '<label>Cuotas <input type="number" id="ad-cuo" min="1" max="60" step="1" value="1" style="width:64px"></label>'
        + '<label>Descuento desde <input type="month" id="ad-desde" value="' + A.sumaMes(mesHoy, 1) + '"></label>'
        + '<button type="button" class="btn" id="ad-reg">Registrar</button></div>'
        + '<p class="nota" style="margin:6px 0 0">El importe se suma en el mes de pago y se descuenta en cuotas iguales desde el mes indicado (por defecto, el mes siguiente al pago).</p></div></div>' : '')
      + '<div class="est" id="ad-msg" style="margin:8px 0"></div>'
      + '<div class="barra"><b>Proyección por mes</b><span class="sp"></span><button type="button" class="btn sec" id="ad-xlsx">Exportar a Excel</button></div><div id="ad-proy" class="es-centro lq-compu" style="margin-top:6px"></div>'
      + '<h3 style="margin:16px 0 6px;font-size:14px">Solicitudes registradas</h3><div id="ad-reg-t" class="es-centro lq-compu"></div>'
      + '<p class="nota" style="margin-top:8px">En la proyección, <b>+</b> = adelanto pagado en ese mes y <b>−</b> = cuota descontada. «Pendiente» = lo que falta descontar desde el mes actual inclusive. '
      + 'Para corregir una solicitud, borrala y cargala de nuevo.</p>';
    const msg = (t, c) => { const e = $('ad-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    async function cargar() {
      msg('Cargando…');
      const r = await sb.from(C.tabla).select('id,fecha_solicitud,legajo,importe,mes_pago,cuotas,mes_desde').order('fecha_solicitud');
      if (r.error) { msg('No pude leer los adelantos: ' + r.error.message + ' (¿corriste ' + C.sql + '?)', 'mal'); return; }
      est.lista = r.data || [];
      const e = await sb.from('rrhh_empleados').select('legajo,nombre').order('legajo').range(0, 999);
      est.nombres = new Map((e.data || []).map(x => [Number(x.legajo), x.nombre || '']));
      msg(''); pintar();
    }
    function pintar() {
      const p = A.proyeccion(est.lista, est.nombres, mesHoy);
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 38, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 110, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.nombre || 'sin padrón') + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>' },
        ...p.meses.map(m => ({ k: 'm' + m, titulo: mCorto(m), tipo: 'n', min: 92, texto: f => mon(f.porMes[m] || 0), valor: f => f.porMes[m] || 0 })),
        { k: 'pend', titulo: 'Pendiente', tipo: 'n', min: 96, texto: f => mon(f.pendiente), valor: f => f.pendiente }];
      cols.forEach(c => { c.fijo = true; });
      est.gP = Tabla.crear({ el: $('ad-proy'), id: C.idt + '-proy-v1', columnas: cols, esc, compacta: true, vacio: 'Todavía no hay adelantos registrados.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : c.tipo === 'n' && c.k !== 'leg' ? mon(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)) : '')) });
      est.gP.render(p.filas); est.proy = p;
      const rc = [];
      if (puede) rc.push({ k: 'acc', titulo: '', fijo: true, min: 64, anchoMin: 64, texto: () => '', html: f => '<button type="button" class="btn sec" data-borrar="' + esc(f.id) + '" style="padding:1px 6px">Borrar</button>' });
      rc.push({ k: 'fecha', titulo: 'Solicitud', cls: 'izq', min: 76, texto: f => dmy(f.fecha_solicitud), valor: f => String(f.fecha_solicitud) },
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 120, texto: f => corto(est.nombres.get(Number(f.legajo))) || '(sin padrón)' },
        { k: 'imp', titulo: 'Importe', tipo: 'n', min: 104, texto: f => mon(Number(f.importe)), valor: f => Number(f.importe) },
        { k: 'pago', titulo: 'Mes de pago', cls: 'izq', min: 84, texto: f => mmy(f.mes_pago), valor: f => f.mes_pago },
        { k: 'cuo', titulo: 'Cuotas', tipo: 'n', min: 56, texto: f => String(f.cuotas), valor: f => Number(f.cuotas) },
        { k: 'desde', titulo: 'Descuento desde', cls: 'izq', min: 100, texto: f => mmy(f.mes_desde), valor: f => f.mes_desde },
        { k: 'cuota', titulo: 'Cuota', tipo: 'n', min: 100, texto: f => mon(A.r2(Number(f.importe) / Number(f.cuotas))), valor: f => Number(f.importe) / Number(f.cuotas) });
      rc.forEach(c => { c.fijo = true; });
      est.gR = Tabla.crear({ el: $('ad-reg-t'), id: C.idt + '-reg-v1', columnas: rc, esc, compacta: true, vacio: 'Todavía no hay solicitudes registradas.',
        pie: rows => rc.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length : c.k === 'imp' ? mon(rows.reduce((s, f) => s + Number(f.importe), 0)) : '')) });
      est.gR.render(est.lista);
    }
    if (puede) {
      const nomLeg = () => { const l = Number($('ad-leg').value); $('ad-nom').textContent = l ? (est.nombres.get(l) || 'legajo no encontrado en el padrón') : ''; };
      $('ad-leg').addEventListener('input', nomLeg);
      $('ad-pago').addEventListener('change', ev => { if (!est.tocoDesde && ev.target.value) $('ad-desde').value = A.sumaMes(ev.target.value, 1); });
      $('ad-desde').addEventListener('change', () => { est.tocoDesde = true; });
      $('ad-reg').addEventListener('click', async () => {
        const leg = Math.round(Number($('ad-leg').value)), imp = Number($('ad-imp').value), cuo = Math.round(Number($('ad-cuo').value)), pago = $('ad-pago').value, desde = $('ad-desde').value, fecha = $('ad-fecha').value;
        if (!fecha) { msg('Poné la fecha de solicitud.', 'warn'); return; }
        if (!(leg > 0)) { msg('Poné el legajo.', 'warn'); return; }
        if (!est.nombres.has(leg) && !confirm('El legajo ' + leg + ' no figura en el padrón. ¿Registrarlo igual?')) return;
        if (!(imp > 0)) { msg('Poné un importe mayor a cero.', 'warn'); return; }
        if (!pago || !desde) { msg('Poné el mes de pago y el mes desde el que se descuenta.', 'warn'); return; }
        if (!(cuo >= 1 && cuo <= 60)) { msg('Las cuotas van de 1 a 60.', 'warn'); return; }
        if (desde < pago && !confirm('El descuento empieza antes del mes de pago. ¿Es correcto?')) return;
        const r = await sb.from(C.tabla).insert({ fecha_solicitud: fecha, legajo: leg, importe: imp, mes_pago: pago, cuotas: cuo, mes_desde: desde });
        if (r.error) { msg('No se pudo guardar: ' + r.error.message, 'mal'); return; }
        $('ad-leg').value = ''; $('ad-imp').value = ''; nomLeg(); await cargar(); msg('Registrado: legajo ' + leg + ', ' + mon(imp) + ' en ' + cuo + ' cuota(s).', 'ok');
      });
    }
    $main.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-borrar]');
      if (b && puede) {
        const f = est.lista.find(x => String(x.id) === b.dataset.borrar); if (!f) return;
        if (!confirm('¿Borrar el adelanto de ' + mon(Number(f.importe)) + ' del legajo ' + f.legajo + ' (pago ' + mmy(f.mes_pago) + ')? Deja de contar en la Liquidación.')) return;
        const r = await sb.from(C.tabla).delete().eq('id', f.id);
        if (r.error) { msg('No se pudo borrar: ' + r.error.message, 'mal'); return; }
        await cargar(); msg('Borrado.', 'ok'); return;
      }
      if (ev.target.id === 'ad-xlsx') {
        const p = est.proy || { meses: [], filas: [] };
        const a1 = [['Legajo', 'Persona'].concat(p.meses.map(mmy), ['Pendiente'])].concat(p.filas.map(f => [f.legajo, f.nombre].concat(p.meses.map(m => f.porMes[m] || 0), [f.pendiente])));
        const a2 = [['Solicitud', 'Legajo', 'Persona', 'Importe', 'Mes de pago', 'Cuotas', 'Descuento desde']].concat(est.lista.map(f => [String(f.fecha_solicitud).slice(0, 10), f.legajo, est.nombres.get(Number(f.legajo)) || '', Number(f.importe), f.mes_pago, Number(f.cuotas), f.mes_desde]));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a1), 'Proyección'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Solicitudes'); XLSX.writeFile(wb, C.archivo + '.xlsx');
      }
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaAdelantosCopar = api;
})(typeof self !== 'undefined' ? self : this);
