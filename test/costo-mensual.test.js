// Tests del guardado de rrhh_costo_mensual (hora estándar) con datos SINTÉTICOS (inventados). node --test test/costo-mensual.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/rrhh-costo-mensual.js');
const H = require('../js/rrhh-costo-hora.js');

const c = (nro, empresa, o) => ({ nro_concepto: nro, empresa, trata: 'costo', es_hora: false, ...o });
const CAT = [
  c('1', '4H', { grupo_sistema: 'Haberes', es_hora: true, tipo_hora: 'trabajada', prorrateo: 'directo' }),
  c('2', '4H', { grupo_sistema: 'Haberes', es_hora: true, tipo_hora: 'extra50', prorrateo: 'directo' }),
  c('3', '4H', { grupo_sistema: 'Haberes', es_hora: true, tipo_hora: 'vacaciones', prorrateo: 'directo' }),
  c('5', '4H', { grupo_sistema: 'Haberes', es_hora: true, tipo_hora: 'enfermedad', prorrateo: 'directo' }),
  c('10', '4H', { grupo_sistema: 'Haberes', prorrateo: 'por_horas_pagas' }),
  c('12', '4H', { grupo_sistema: 'No Remunerativo', prorrateo: 'fijo_mensual' }),
  c('13', '4H', { grupo_sistema: 'Contribuciones', prorrateo: 'cargas' }),
  c('14', '4H', { grupo_sistema: 'Haberes', prorrateo: null }),                        // sin regla (sueldo de mensualizado)
  c('30', '4H', { grupo_sistema: 'Retenciones', trata: 'retencion' }),
  c('20', '4H_OC', { grupo_sistema: 'No Remunerativo', prorrateo: 'fijo_mensual' }),   // coparticipación
  c('21', '4H_OC', { grupo_sistema: 'No Remunerativo', prorrateo: 'directo' }),        // sábado taller
  c('22', '4H_OC', { grupo_sistema: 'No Remunerativo', trata: 'directo_proyecto', descripcion: 'Bono Montaje' }),
  c('23', '4H_OC', { grupo_sistema: 'No Remunerativo', trata: 'cuenta_rrhh' }),
];
const f = (empresa, nro, importe, cantidad, legajo) => ({ empresa, legajo: legajo || 1, tipo_liquidacion: 'Mensual', nro_concepto: nro, importe, cantidad: cantidad || 0 });
const cerca = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol == null ? 0.011 : tol), a + ' ≉ ' + b);
const fila = (filas, leg) => M.armarFilas(filas, CAT).filas.find(x => x.legajo === (leg || 1));

test('hora estándar: sin extras (ni pago ni cargas), sin coparticipación, sábado ni bono; fijos a las horas normales', () => {
  // 100 h normales $1000, 10 h extra $150, 20 h vacaciones $200. Cargas $270 (sobre 1350 remunerativo = 20%). Fijo $100.
  const filas = [f('4H', '1', 1000, 100), f('4H', '2', 150, 10), f('4H', '3', 200, 20), f('4H', '12', 100), f('4H', '13', 270),
                 f('4H_OC', '20', 500), f('4H_OC', '21', 80), f('4H_OC', '22', 300), f('4H_OC', '23', -40), f('4H', '30', -100)];
  const r = fila(filas);
  assert.deepEqual(r.horas_por_tipo, { vacaciones: 20, trabajada: 100, extra50: 10 });
  cerca(r.costo_extras, 150 + 150 * 0.2);
  cerca(r.costo_4h, 1000 + 200 + 1200 * 0.2 + 100);              // normales + vacaciones con cargas + fijo
  cerca(r.aguinaldo_prop, 1200 * 1.2 / 12);                      // remunerativo sin extras + sus cargas, /12
  assert.equal(r.bono_costo, 580);                               // coparticipación + sábado (OC que es costo)
  assert.equal(r.bono_directo, 300);
  assert.equal(r.cuenta_rrhh, -40);
  cerca(r.costo_4h + r.costo_extras + r.sin_horas + r.bono_costo, r.cuesta, 0.001);
  assert.equal(r.criterio_costo, 'v2');
});

test('ausencia paga de todo el mes: su costo entra (sin horas normales); los fijos sin horas quedan «sin horas»', () => {
  const r = fila([f('4H', '5', 1000, 160), f('4H', '13', 200), f('4H', '12', 100)]);
  assert.equal(r.horas_por_tipo.trabajada, undefined);
  cerca(r.costo_4h, 1200);
  cerca(r.aguinaldo_prop, 1200 / 12);
  cerca(r.sin_horas, 100);
});

test('mensualizado (sueldo sin horas + extras): su sueldo no entra a la hora estándar', () => {
  const r = fila([f('4H', '14', 5000), f('4H', '2', 300, 10), f('4H', '13', 1060)]);
  assert.equal(r.costo_4h, 0);
  assert.equal(r.aguinaldo_prop, 0);
  assert.deepEqual(r.horas_por_tipo, { extra50: 10 });
  cerca(r.costo_extras, 300 + 1060 * 300 / 5300);
  cerca(r.sin_horas, 5000 + 1060 * 5000 / 5300);
});

test('costoHora = Σ(costo_4h + aguinaldo_prop) / Σ horas normales, y control al centavo en todos los legajos', () => {
  const filas = [f('4H', '1', 1000, 100, 1), f('4H', '13', 200, 0, 1), f('4H', '1', 3000, 200, 2), f('4H', '13', 600, 0, 2), f('4H', '2', 45.55, 3, 2)];
  const r = M.armarFilas(filas, CAT);
  assert.deepEqual(r.descuadres, []);
  const leg2 = 3000 * (1 + 600 / 3045.55);                      // las extras se llevan su parte de las cargas
  cerca(M.costoHora(r.filas), (1200 * 13 / 12 + leg2 * 13 / 12) / 300, 0.001);
  cerca(M.costoHora(r.filas, false), (1200 + leg2) / 300, 0.001);
  assert.equal(M.costoHora([]), null);
});

test('el motor informa la hora estándar y no reparte los fijos a las extras', () => {
  const r = H.calcular([f('4H', '1', 1000, 100), f('4H', '2', 200, 20), f('4H', '12', 120)], CAT).legajos[1];
  assert.equal(r.estandar.horas, 100);
  assert.equal(r.estandar.extras.horas, 20);
  assert.equal(r.estandar.extras.costo, 200);
  assert.equal(r.estandar.costo, 1120);
  cerca(r.costo.trabajada, 1320);                                // lo que ya informaba: normales + extras + fijos
  assert.equal(r.control, 0);
});
