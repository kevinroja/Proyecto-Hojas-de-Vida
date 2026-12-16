import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planificarImportacion, unificarReferencia } from '../src/tecnico/importador.js';
import { filasSinteticas } from './util/filasReferencias.js';

const plan = planificarImportacion(filasSinteticas());
const ref = (nombre) => plan.referencias.find((r) => r.nombre === nombre);
const eq = (serial) => plan.equipos.find((e) => e.serial === serial);
const cola = (tipo) => plan.cola.filter((c) => c.tipo === tipo);

test('unificar referencias finales: Mac sin tamaño ni "16\"" -> Apple MacBook Pro; otros por definir se conservan', () => {
  assert.deepEqual(unificarReferencia('Apple MacBook Pro 16"'), { referencia: 'Apple MacBook Pro', porDefinir: null });
  assert.deepEqual(unificarReferencia('POR DEFINIR (MacBook Pro sin tamaño)'), { referencia: 'Apple MacBook Pro', porDefinir: null });
  assert.deepEqual(unificarReferencia('POR DEFINIR (sin marca ni modelo)'), { referencia: null, porDefinir: 'sin marca ni modelo' });
  assert.deepEqual(unificarReferencia('HP EliteBook 8 14"'), { referencia: 'HP EliteBook 8 14"', porDefinir: null });
  assert.deepEqual(unificarReferencia(null), { referencia: null, porDefinir: 'sin referencia' });
});

test('referencias: valores normalizados del catálogo, sistema operativo corto y valor inválido avisado', () => {
  const p = ref('HP ProBook 440');
  assert.deepEqual([p.procesador, p.velocidad_ghz, p.nucleos, p.bus_mhz, p.almacenamiento, p.tecnologia, p.sistema_operativo],
    ['Core i7', 1.7, 10, 3200, '512 GB', 'SSD', 'Windows 11']);
  const th = ref('Lenovo ThinkPad L14');
  assert.equal(th.velocidad_ghz, null);
  assert.deepEqual(plan.advertencias.map((a) => [a.hoja, a.campo]), [['Catalogo', 'velocidad_ghz']]);
});

test('Mac pospuesto: el procesador del catálogo no se hereda y queda en la nota', () => {
  const mac = ref('Apple MacBook Pro');
  assert.equal(mac.procesador, null);
  assert.match(mac.nota, /M4 Pro/);
  assert.equal(mac.sistema_operativo, 'macOS');
});

test('referencias sin catálogo: se crean vacías y se piden a revisión', () => {
  const e8 = ref('HP EliteBook 8 14"');
  assert.equal(e8.sinCatalogo, true);
  assert.equal(e8.marca, 'HP');
  assert.equal(e8.procesador, null);
  assert.deepEqual(cola('referencia_sin_catalogo').map((c) => c.clave), ['HP EliteBook 8 14"']);
});

test('alias deducidos de las filas "Por referencia", con Mac unificado', () => {
  const porClave = Object.fromEntries(plan.alias.map((a) => [a.clave, a.referencia ?? `por definir: ${a.porDefinir}`]));
  assert.deepEqual(porClave, {
    hpprobook440g10: 'HP ProBook 440',
    hpelitebook840g11: 'HP EliteBook 840',
    macbookpro16: 'Apple MacBook Pro',
    macbookpro: 'Apple MacBook Pro',
    equipoportatil: 'por definir: sin marca ni modelo',
    hpelitebook8g1i14: 'HP EliteBook 8 14"',
  });
});

test('equipos: solo se guarda como propio lo que difiere del catálogo', () => {
  const p1 = eq('5CD0000001');
  assert.equal(p1.ram_gb, 16);
  assert.deepEqual([p1.procesador, p1.velocidad_ghz, p1.nucleos, p1.bus_mhz, p1.almacenamiento, p1.tecnologia, p1.sistema_operativo],
    [null, null, null, null, null, null, null]);
  assert.equal(p1.origenes.ram_gb.origen, 'Típico del modelo (sin verificar)');
  const mac = eq('MAC0000001');
  assert.deepEqual([mac.procesador, mac.almacenamiento, mac.ram_gb, mac.sistema_operativo, mac.tecnologia], ['Apple M5 Max', '2 TB', 128, null, null]);
  assert.equal(mac.nota_tecnica, 'Chip del nombre del inventario.');
});

test('regla 5CD reproducida: el EliteBook mal categorizado queda como ProBook sin discrepancias', () => {
  assert.equal(eq('5CD0000003').referencia, 'HP ProBook 440');
  assert.match(eq('5CD0000003').origenes.referencia.origen, /Serial 5CD/);
  assert.equal(eq('ABC0000002').referencia, 'HP EliteBook 840');
  assert.deepEqual(plan.discrepancias, []);
});

test('Mac sin tamaño ya tiene referencia; el equipo sin marca ni modelo va a la cola', () => {
  assert.equal(eq('MAC0000002').referencia, 'Apple MacBook Pro');
  assert.equal(eq('PORT0000006').referencia, null);
  assert.deepEqual(cola('referencia_por_definir').map((c) => [c.valor_original, c.motivo]), [['Equipo Portatil', 'sin marca ni modelo']]);
});

test('activo fijo: "Pendiente Activo" es pendiente (no se guarda como activo); "0" y vacío, sin activo', () => {
  assert.deepEqual([eq('ABC0000002').activo_fijo, eq('ABC0000002').activo_pendiente], [null, true]);
  assert.deepEqual([eq('MAC0000002').activo_fijo, eq('MAC0000002').activo_pendiente], [null, false]);
  assert.deepEqual([eq('PORT0000006').activo_fijo, eq('PORT0000006').activo_pendiente], [null, false]);
  assert.deepEqual([eq('5CD0000001').activo_fijo, eq('5CD0000001').activo_pendiente], ['GCoE-1', false]);
});

test('cola de revisión: serial repetido, equipo duplicado y equipo sin serial', () => {
  assert.deepEqual(cola('serial_repetido').map((c) => c.clave), ['DUP0000008|hpprobook440g10']);
  assert.equal(cola('equipo_duplicado').length, 1);
  assert.equal(cola('equipo_sin_serial').length, 1);
  assert.equal(plan.equipos.length, 8); // 10 filas: 1 duplicada y 1 sin serial
});

test('estadísticas del plan', () => {
  assert.deepEqual(plan.estadisticas, {
    referencias: 6, referenciasSinCatalogo: 1, alias: 6, equipos: 8, equiposConRamPropia: 5, equiposSinReferencia: 1,
    equiposConActivoPendiente: 1, equiposSinActivo: 2, cola: 5, advertencias: 1, discrepancias: 0,
  });
});

test('si el archivo de control contradice la regla, prevalece el archivo y queda anotado', () => {
  const f = filasSinteticas();
  f.equipos.push({ ...f.equipos[1], Serial: 'ELB0000009' }); // otro EliteBook "Por referencia": conserva el alias
  f.equipos[1]['Referencia estándar final'] = 'HP ProBook 440'; // el archivo dice otra cosa para este EliteBook
  f.equipos[1]['Regla aplicada'] = 'Verificado a mano';
  const p = planificarImportacion(f);
  assert.equal(p.equipos.find((e) => e.serial === 'ABC0000002').referencia, 'HP ProBook 440');
  assert.equal(p.discrepancias.length, 1);
  assert.equal(p.equipos.find((e) => e.serial === 'ABC0000002').origenes.referencia.origen, 'Verificado a mano');
});
