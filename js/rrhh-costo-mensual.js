/* ==========================================================================
   RRHH · guardar el costo del mes por legajo en rrhh_costo_mensual (criterio 'v2').
   armarFilas es puro (sin DOM ni base): lo prueban los tests con datos sintéticos.
   guardar(sb, periodo) lee la liquidación del período y el catálogo, arma las filas y las graba con la
   función rrhh_guardar_costo_mensual (SQL 51): upsert por período + legajo y borra los legajos que ya no están.

   Columnas (todo en pesos del mes, sin aguinaldo ni bajas liquidados, que van en sus líneas propias):
     horas_por_tipo   horas del motor por tipo; «trabajada» = horas NORMALES y «extra50» = horas extra, aparte
     horas_pagas      horas de todos los conceptos de hora (como el motor de cálculo)
     costo_4h         HORA ESTÁNDAR: costo empresa de los tipos de hora SIN extras, solo empresa 4H (trabajada
                      normal, vacaciones, feriado, ausencias pagas, pagos fijos, con cargas)
     aguinaldo_prop   1/12 de lo remunerativo sin extras + sus cargas (se SUMA a costo_4h para el costo hora)
     costo_extras     pago de las extras + su parte de cargas (queda afuera de la hora estándar)
     sin_horas        costo 4H sin horas donde repartirse (sueldo de mensualizados, fijos sin horas trabajadas)
     bono_costo       lo de la liquidación OC que es costo (coparticipación, sábados, extras OC): afuera de la hora estándar
     bono_directo     bonos de proyecto (Bono Montaje y similares): directo a proyecto, afuera
     cuesta           costo corriente total = costo_4h + costo_extras + sin_horas + bono_costo (control exacto)
   Costo hora M.O.D. del período = Σ(costo_4h + aguinaldo_prop) / Σ horas_por_tipo.trabajada.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rrhh-calculo.js'), require('./rrhh-costo-hora.js'));
  else root.RRHHCostoMensual = factory(root.RRHHCalculo, root.RRHHCostoHora);
})(typeof self !== 'undefined' ? self : this, function (Calc, H) {
  'use strict';

  const CRITERIO = 'v2';
  const cents = x => Math.round((Number(x) || 0) * 100);
  const r2 = x => Math.round((Number(x) || 0) * 100) / 100;

  /**
   * filas: [{empresa:'4H'|'4H_OC', legajo, tipo_liquidacion, nro_concepto, importe, cantidad}] de UN período.
   * Devuelve { filas: [fila de rrhh_costo_mensual sin periodo], descuadres: [legajo] }.
   */
  function armarFilas(filas, catalogo) {
    const lista = (filas || []).map(f => ({ ...f, legajo: Number(f.legajo) }));
    const A = Calc.calcularPeriodo(lista, catalogo).legajos;
    const E = H.calcular(lista.filter(f => f.empresa === '4H'), catalogo).legajos;   // hora estándar: sin la liquidación OC
    const out = [], descuadres = [];
    for (const leg of Object.keys(A).map(Number).sort((a, b) => a - b)) {
      const a = A[leg], e = E[leg];
      const est = e ? e.estandar : { horas: 0, costo: 0, aguinaldo: 0, extras: { horas: 0, costo: 0 } };
      const horas = Object.assign({}, e ? e.horas : {});   // el motor suma las extras a «trabajada»: acá van separadas
      delete horas.trabajada;
      if (est.horas > 0) horas.trabajada = est.horas;
      if (est.extras.horas > 0) horas.extra50 = est.extras.horas;
      const sinHoras = e ? e.sinHoras : 0;
      const fila = {
        legajo: leg,
        criterio_costo: CRITERIO,
        horas_por_tipo: horas,
        horas_pagas: r2(a.horasPagas),
        haberes: r2(a.haberes),
        no_rem: r2(a.noRem),
        contribuciones: r2(a.contrib),
        cargas: r2(a.cargas),
        neto_acreditado: r2(a.netoAcreditado),
        cobra: r2(a.cobra),
        cuenta_rrhh: r2(a.cuentaRRHH),
        costo_4h: r2(est.costo),
        aguinaldo_prop: r2(est.aguinaldo),
        costo_extras: r2(est.extras.costo),
        sin_horas: r2(sinHoras),
        bono_costo: r2(a.bono),
        bono_directo: r2(a.bonoDirecto),
        cuesta: r2(a.cuesta),
      };
      // Control: la hora estándar + extras + sin horas + OC tiene que dar el costo corriente, al centavo.
      if (cents(fila.costo_4h) + cents(fila.costo_extras) + cents(fila.sin_horas) + cents(fila.bono_costo) !== cents(fila.cuesta)) descuadres.push(leg);
      out.push(fila);
    }
    return { filas: out, descuadres };
  }

  /** Costo hora del conjunto (en pesos): Σ(costo_4h + aguinaldo_prop) / Σ horas normales. null si no hay horas. */
  function costoHora(filasMes, conAguinaldo) {
    let c = 0, h = 0;
    for (const f of filasMes || []) {
      c += Number(f.costo_4h) || 0;
      if (conAguinaldo !== false) c += Number(f.aguinaldo_prop) || 0;
      h += Number((f.horas_por_tipo || {}).trabajada) || 0;
    }
    return h > 0 ? c / h : null;
  }

  async function traerFilas(sb, periodo) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                        // la base entrega máx. 1000 filas por pedido
      const { data, error } = await sb.from('rrhh_liquidacion_filas')
        .select('id,legajo,empresa,tipo_liquidacion,nro_concepto,importe,cantidad').eq('periodo', periodo)
        .order('id').range(desde, desde + 999);
      if (error) throw new Error('liquidación: ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  /**
   * Recalcula y graba el costo del período. Exige Editar «liquidacion» (lo controla la base).
   * Devuelve { legajos, descuadres }. Si el motor marca conceptos sin catalogar o sin tratamiento, NO graba.
   */
  async function guardar(sb, periodo, catalogo) {
    if (!/^\d{4}-\d{2}$/.test(periodo || '')) throw new Error('Período inválido: ' + periodo);
    let cat = catalogo;
    if (!cat) {
      const { data, error } = await sb.from('rrhh_conceptos').select('*');
      if (error) throw new Error('catálogo: ' + error.message);
      cat = data || [];
    }
    let filas = await traerFilas(sb, periodo);
    const EA = typeof globalThis !== "undefined" ? globalThis.RRHHEfectivoApp : null;
    if (EA && EA.desdeApp(periodo)) filas = EA.aplicar(filas, await EA.traer(sb, periodo), periodo);   // desde diciembre 2026 el efectivo lo emite la app
    if (!filas.length) throw new Error('No hay liquidación cargada para ' + periodo + '.');
    const al = Calc.calcularPeriodo(filas, cat).alertas;
    const pend = al.sinCatalogar.length + al.sinTrata.length;
    if (pend) throw new Error('Hay ' + pend + ' conceptos sin catalogar o sin tratamiento: el costo del mes no se guarda hasta definirlos.');
    const r = armarFilas(filas, cat);
    if (r.descuadres.length) throw new Error('El costo no cuadra al centavo en ' + r.descuadres.length + ' legajos: no se guarda. Avisá a sistemas.');
    const { error } = await sb.rpc('rrhh_guardar_costo_mensual', { p_periodo: periodo, p_filas: r.filas });
    if (error) throw new Error(error.message);
    return { legajos: r.filas.length, descuadres: r.descuadres };
  }

  return { armarFilas, costoHora, guardar, CRITERIO };
});
