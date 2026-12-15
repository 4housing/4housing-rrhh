'use strict';
const test = require('node:test'), assert = require('node:assert');
const B = require('../js/rrhh-bono-proyecto.js'), P = require('../js/rrhh-planificacion.js');
// Todos los valores y nombres son INVENTADOS (el repo es público).
const adm = { bruto: 1000000, copar: 500000 }, ope = { jornal: 5000, adicional: 100 };

const LIBRO = { ...B.PARAMS, formula: 'libro' };      // la fórmula del libro de bonos (anterior); hoy manda la de Tango
test('fórmula del libro · valores de un administrativo: neto + copar, 20 % por semana, sábado ×1,5 y domingo ×2 sobre el neto diario', () => {
  const v = B.valores('administrativo', adm, LIBRO);
  assert.strictEqual(v.netoMensual, 1330000); assert.strictEqual(v.semana, 266000);
  assert.ok(Math.abs(v.netoDiario - 60454.5454) < 0.001); assert.strictEqual(v.sabado, 90682); assert.strictEqual(v.domingo, 120910); assert.ok(Math.abs(v.valorHora - 7556.818) < 0.001);
});
test('fórmula del libro · valores de un operario: jornal × 9 + adicional × 8, × 0,83; semana = 25 % del mensual', () => {
  const v = B.valores('operario', ope, LIBRO);
  assert.strictEqual(v.netoDiario, 38014); assert.strictEqual(v.netoMensual, 836308); assert.strictEqual(v.semana, 209077); assert.strictEqual(v.sabado, 57021); assert.strictEqual(v.domingo, 76028);
});
test('los parámetros se pueden cambiar', () => {
  const v = B.valores('administrativo', adm, { ...B.PARAMS, pctSemana: { administrativo: 0.25, operario: 0.25 } }); assert.strictEqual(v.semana, 332500);
});
test('contarDias: de la llegada a la salida, ambas incluidas, separando semana, sábados y domingos; feriados de lunes a viernes', () => {
  assert.deepStrictEqual(B.contarDias('2030-03-04', '2030-03-10', []), { total: 7, semana: 5, sabados: 1, domingos: 1, feriados: 0 });      // lunes a domingo
  assert.strictEqual(B.contarDias('2030-03-04', '2030-03-10', ['2030-03-06']).feriados, 1);
  assert.strictEqual(B.contarDias('2030-03-04', '2030-03-10', ['2030-03-09']).feriados, 0);                                                    // feriado en sábado: no cuenta aparte
  assert.deepStrictEqual(B.contarDias('2030-03-09', '2030-03-10', []), { total: 2, semana: 0, sabados: 1, domingos: 1, feriados: 0 });
  assert.strictEqual(B.contarDias('2030-03-10', '2030-03-04', []).total, 0); assert.strictEqual(B.contarDias(null, '2030-03-04', []).total, 0);
  assert.strictEqual(B.contarDias('2030-03-30', '2030-04-02', []).total, 4);                                                                   // cruza de mes
});
test('fórmula del libro · bonoPersona: semana proporcional, sábados, domingos al valor de sábado, feriados al valor de domingo y horas extra', () => {
  const v = B.valores('administrativo', adm, LIBRO), dias = { semana: 5, sabados: 1, domingos: 1, feriados: 1, horasExtra: 2 };
  const b = B.bonoPersona(dias, v, { finDeSemana: true });
  assert.strictEqual(b.semana, 266000); assert.strictEqual(b.sabados, 181364); assert.strictEqual(b.domingos, 0); assert.strictEqual(b.feriados, 120910); assert.ok(Math.abs(b.extras - 22670.45) < 0.01);
  assert.ok(Math.abs(b.total - 590944.45) < 0.01);
  assert.strictEqual(B.bonoPersona(dias, v, {}).sabados, 90682);                                            // sin «fin de semana»: el domingo no se paga como sábado
  assert.strictEqual(B.bonoPersona(dias, v, { finDeSemana: true, domingoAdicional: true }).domingos, 120910);
  assert.strictEqual(B.bonoPersona({ semana: 3, sabados: 0, domingos: 0, feriados: 0, horasExtra: 0 }, v, {}).semana, 159600);   // 3 de 5 días = 60 %
});
test('fórmula de Tango (la que manda): día de bono, sábado ×1,5, domingo y feriado ×2', () => {
  // administrativo 55015: VALOR = 20 % de (efectivo + bruto × 0,83) por semana; el día vale VALOR ÷ 5
  const semAdm = (adm.bruto * 0.83 + adm.copar) * 0.2, v = B.valores('administrativo', adm);
  assert.ok(Math.abs(v.semana - semAdm) < 1e-6); assert.ok(Math.abs(v.diaBono - semAdm / 5) < 1e-6); assert.ok(Math.abs(v.sabado - semAdm / 5 * 1.5) < 1e-6); assert.ok(Math.abs(v.domingo - semAdm / 5 * 2) < 1e-6);
  assert.ok(Math.abs(v.netoDiario - (adm.bruto * 0.83 + adm.copar) / 22) < 1e-6);                                 // el costo del sueldo de los días no cambia
  const b = B.bonoPersona({ semana: 3, sabados: 1, domingos: 1, feriados: 1, horasExtra: 0 }, v, { domingoAdicional: true });
  assert.ok(Math.abs(b.total - semAdm / 5 * (3 + 1.5 + 2 + 2)) < 1e-6);
  // operario 55025: VALOR = jornal por hora × 9 × 0,83 por día, sin adicional
  const dia = ope.jornal * 9 * 0.83, vo = B.valores('operario', ope);
  assert.ok(Math.abs(vo.diaBono - dia) < 1e-6); assert.ok(Math.abs(B.bonoPersona({ semana: 4, sabados: 2, domingos: 0, feriados: 0 }, vo, {}).total - dia * (4 + 3)) < 1e-6);
});
test('costoPersona: sueldo de los días de semana, día de descanso cada 5 y cargas del 25 % (administrativo) o 50 % (operario)', () => {
  const v = B.valores('administrativo', adm), b = B.bonoPersona({ semana: 10, sabados: 0, domingos: 0, feriados: 0, horasExtra: 0 }, v, {});
  const c = B.costoPersona('administrativo', { semana: 10 }, v, b);
  assert.strictEqual(c.sueldo, 604550); assert.strictEqual(c.descanso, 120910); assert.strictEqual(c.ccss, 181365); assert.strictEqual(c.bono, 532000); assert.strictEqual(c.total, 532000 + 604550 + 120910 + 181365);
  const vo = B.valores('operario', ope), co = B.costoPersona('operario', { semana: 4 }, vo, B.bonoPersona({ semana: 4 }, vo, {}));
  assert.strictEqual(co.descanso, 0); assert.strictEqual(co.ccss, 0.5 * co.sueldo);
});
test('resumen: por grupo, en dólares y contra presupuesto y tercerizado', () => {
  const f = (grupo, total) => ({ grupo, costo: { bono: total / 2, sueldo: total / 2, descanso: 0, ccss: 0, total } });
  const r = B.resumen([f('administrativo', 600), f('operario', 400)], { tipoCambio: 10, presupuestoUsd: 200, tercerizadoUsd: 80 });
  assert.strictEqual(r.total.total, 1000); assert.strictEqual(r.porGrupo.administrativo.total, 600); assert.strictEqual(r.totalUsd, 100);
  assert.deepStrictEqual(r.contraPresupuesto, { diferencia: 100, porcentaje: 0.5 }); assert.strictEqual(r.contraTercerizado.diferencia, -20);                  // tercerizado más barato: la diferencia es negativa
  assert.strictEqual(B.resumen([f('operario', 10)], {}).totalUsd, null); assert.strictEqual(B.resumen([], { tipoCambio: 10, presupuestoUsd: 0 }).contraPresupuesto, null);
});
test('evaluar: promedio ponderado de las cuatro notas; sin todas las notas no hay resultado', () => {
  assert.strictEqual(B.evaluar({ plan: 100, calidad: 100, herramientas: 100, compromiso: 100 }), 1);
  assert.ok(Math.abs(B.evaluar({ plan: 50, calidad: 100, herramientas: 0, compromiso: 100 }) - 0.7) < 1e-9);       // 0,4×50 + 0,4×100 + 0 + 0,1×100 = 70
  assert.ok(Math.abs(B.evaluar({ plan: 100, calidad: 0, herramientas: 100, compromiso: 100 }, { plan: 25, calidad: 25, herramientas: 25, compromiso: 25 }) - 0.75) < 1e-9);
  assert.strictEqual(B.evaluar({ plan: 100, calidad: null, herramientas: 100, compromiso: 100 }), null); assert.strictEqual(B.evaluar({ plan: 101, calidad: 1, herramientas: 1, compromiso: 1 }), null); assert.strictEqual(B.evaluar(null), null);
});

/* ---- lectura de la planilla de producción ---- */
const padron = new Map([[114, 'Apellido Uno, Nombre Uno'], [125, 'Apellido Dos, Nombre Dos'], [1001, 'Apellido Tres, Nombre Tres']]);
const enc = ['Persona', 'Llegada', 'Inicio en obra', 'Fin en obra', 'Salida', 'Horas extra estimadas', 'Observaciones'];
test('planificación: fechas como serie de Excel, texto o ISO; la persona viene de la lista', () => {
  assert.strictEqual(P.serialAIso(46121), '2026-04-09'); assert.strictEqual(P.aIso(46121), '2026-04-09'); assert.strictEqual(P.aIso('09/04/2026'), '2026-04-09'); assert.strictEqual(P.aIso('2026-04-09'), '2026-04-09');
  assert.strictEqual(P.aIso('31/02/2026'), null); assert.strictEqual(P.aIso('x'), null);
  const r = P.leer([['Proyecto de prueba'], enc, ['114 · Apellido Uno, Nombre Uno', 46121, 46122, 46146, 46147, '2,5', ' montaje'], [], ['125 - Apellido Dos', '10/04/2026', '', '', '11/04/2026']], padron);
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 2);
  assert.deepStrictEqual(r.filas[0], { fila: 3, legajo: 114, nombre: 'Apellido Uno, Nombre Uno', llegada: '2026-04-09', inicio: '2026-04-10', fin: '2026-05-04', salida: '2026-05-05', horasExtra: 2.5, obs: 'montaje' });
  assert.strictEqual(r.filas[1].llegada, '2026-04-10'); assert.strictEqual(r.filas[1].inicio, null);
});
test('planificación: también se acepta una columna Legajo', () => {
  const r = P.leer([['Legajo', 'Llegada', 'Salida'], [114, 46121, 46130], ['1001', 46121, 46130]], padron);
  assert.deepStrictEqual(r.filas.map(f => f.legajo), [114, 1001]); assert.deepStrictEqual(r.errores, []);
});
test('planificación: errores y avisos claros', () => {
  const r = P.leer([enc, ['', 46121, '', '', 46130], ['999 · Otra persona', 46121, '', '', 46130], ['114 · A', '', '', '', 46130], ['114 · A', 46130, '', '', 46121], ['125 · B', 46121, 46150, 46140, 46160],
    ['125 · B', 46121, '', '', 46130], ['114 · A', 46121, '', '', 46130, 'abc']], padron);
  assert.strictEqual(r.errores.length, 6); assert.ok(/elegir la persona/.test(r.errores[0])); assert.ok(/no figura en el padrón/.test(r.errores[1])); assert.ok(/llegada o la salida/.test(r.errores[2])); assert.ok(/anterior a la llegada/.test(r.errores[3]));
  assert.ok(/ya está en la fila/.test(r.errores[4])); assert.ok(/horas extra/.test(r.errores[5])); assert.ok(r.avisos.some(a => /no están en orden/.test(a)));
  assert.ok(P.leer([['x', 'y']], padron).errores[0].includes('encabezados')); assert.ok(P.leer([enc], padron).errores[0].includes('no tiene personas'));
});
