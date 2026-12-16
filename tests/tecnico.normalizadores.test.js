import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarAlmacenamiento, normalizarVelocidad, normalizarNucleos, normalizarBus, normalizarRam,
  normalizarTecnologia, normalizarSistemaOperativo, normalizarCampo, formatearVelocidad, formatearBus,
  formatearRam, familiaProcesador, datosDelNombre, datosDeColumnaRam,
} from '../src/tecnico/normalizadores.js';

const v = (r) => r.valor;
const err = (r) => r.error;

test('almacenamiento: forma canónica "512 GB" / "1 TB", decimales con coma; lo demás es error', () => {
  assert.equal(v(normalizarAlmacenamiento('512gb')), '512 GB');
  assert.equal(v(normalizarAlmacenamiento(' 1 tb ')), '1 TB');
  assert.equal(v(normalizarAlmacenamiento('1.5tb')), '1,5 TB');
  for (const malo of ['512', '0 GB', 'SSD 512', '512 MB']) assert.match(err(normalizarAlmacenamiento(malo)), /Almacenamiento no válido/);
  assert.deepEqual(normalizarAlmacenamiento(null), { valor: null, error: null });
  assert.deepEqual(normalizarAlmacenamiento('  '), { valor: null, error: null });
});

test('velocidad: GHz como número; acepta coma, punto y sufijo; rechaza MHz y rangos absurdos', () => {
  assert.equal(v(normalizarVelocidad('1,70')), 1.7);
  assert.equal(v(normalizarVelocidad('1.7 GHz')), 1.7);
  assert.equal(v(normalizarVelocidad(2.2)), 2.2);
  assert.equal(v(normalizarVelocidad('2,30')), 2.3);
  assert.match(err(normalizarVelocidad('2200 MHz')), /no válida/);
  assert.match(err(normalizarVelocidad('12')), /fuera de rango/);
  assert.match(err(normalizarVelocidad('rápido')), /no válida/);
  assert.equal(v(normalizarVelocidad(null)), null);
});

test('núcleos, bus y RAM: enteros con rango y unidad opcional', () => {
  assert.equal(v(normalizarNucleos('10')), 10);
  assert.equal(v(normalizarNucleos(8)), 8);
  assert.match(err(normalizarNucleos('0')), /fuera de rango/);
  assert.equal(v(normalizarBus('3200 MHz')), 3200);
  assert.equal(v(normalizarBus(8533)), 8533);
  assert.match(err(normalizarBus('50')), /fuera de rango/);
  assert.equal(v(normalizarRam('16GB')), 16);
  assert.equal(v(normalizarRam('16 G')), 16);
  assert.equal(v(normalizarRam(32)), 32);
  assert.match(err(normalizarRam('2 TB')), /no válido/);
  assert.match(err(normalizarRam('0')), /fuera de rango/);
});

test('tecnología: solo SSD o HDD', () => {
  assert.equal(v(normalizarTecnologia('ssd')), 'SSD');
  assert.equal(v(normalizarTecnologia(' HDD ')), 'HDD');
  assert.match(err(normalizarTecnologia('NVMe')), /SSD o HDD/);
});

test('sistema operativo: forma corta (Windows 11, macOS); otros textos se conservan', () => {
  assert.equal(v(normalizarSistemaOperativo('Windows 11 Enterprise')), 'Windows 11');
  assert.equal(v(normalizarSistemaOperativo('Windows 11 Pro')), 'Windows 11');
  assert.equal(v(normalizarSistemaOperativo('windows 10 home')), 'Windows 10');
  assert.equal(v(normalizarSistemaOperativo('Mac OS X')), 'macOS');
  assert.equal(v(normalizarSistemaOperativo('macOS')), 'macOS');
  assert.equal(v(normalizarSistemaOperativo('Ubuntu 24.04')), 'Ubuntu 24.04');
  assert.equal(v(normalizarSistemaOperativo(null)), null);
});

test('normalizarCampo despacha por nombre y rechaza campos desconocidos', () => {
  assert.equal(v(normalizarCampo('bus_mhz', '3200')), 3200);
  assert.equal(v(normalizarCampo('procesador', ' Core   i7 ')), 'Core i7');
  assert.match(err(normalizarCampo('otros', 'x'.repeat(200))), /demasiado largo/);
  assert.throws(() => normalizarCampo('color', 'rojo'), /desconocido/);
});

test('formato de impresión con unidades y coma decimal', () => {
  assert.equal(formatearVelocidad(1.7), '1,70 GHz');
  assert.equal(formatearVelocidad(2.3), '2,30 GHz');
  assert.equal(formatearBus(3200), '3200 MHz');
  assert.equal(formatearRam(16), '16 GB');
  assert.equal(formatearRam(null), null);
});

test('familia del procesador a partir de textos del inventario', () => {
  assert.equal(familiaProcesador('Intel® Core™ Ultra 7 265U vPro'), 'Core Ultra 7');
  assert.equal(familiaProcesador('Intel Core i7-1355U'), 'Core i7');
  assert.equal(familiaProcesador('Portatil Lenovo ThinkPad L14 G6 U7 16G 512G 11P'), 'Core Ultra 7');
  assert.equal(familiaProcesador('16-inch MacBook Pro: Apple M5 Max'), 'Apple M5 Max');
  assert.equal(familiaProcesador('MacBook Pro M5 Pro'), 'Apple M5 Pro');
  assert.equal(familiaProcesador('HPProbook440G10'), null);
});

test('datos dentro del nombre del equipo: RAM, disco, SO y procesador', () => {
  assert.deepEqual(datosDelNombre('Portatil Lenovo ThinkPad L14 G6 U7 16G 512G 11P'),
    { ram_gb: 16, almacenamiento: '512 GB', sistema_operativo: 'Windows 11', procesador: 'Core Ultra 7' });
  assert.deepEqual(datosDelNombre('L14 G6 U7 16G'), { ram_gb: 16, procesador: 'Core Ultra 7' });
  assert.deepEqual(datosDelNombre('Lenovo ThinkPad L14 G6 512G'), { almacenamiento: '512 GB' });
  assert.deepEqual(datosDelNombre('HPProbook440G10'), {});
  assert.deepEqual(datosDelNombre('MacBook Pro 16'), {});
  assert.equal(datosDelNombre('MacBook Pro M5 Max').procesador, 'Apple M5 Max');
});

test('datos de la columna RAM del inventario: RAM, disco y tecnología', () => {
  assert.deepEqual(datosDeColumnaRam('32GB RAM SSD 1TB'), { ram_gb: 32, almacenamiento: '1 TB', tecnologia: 'SSD' });
  assert.deepEqual(datosDeColumnaRam('GPU, 128GB, 2TB SSD - Space Black'), { ram_gb: 128, almacenamiento: '2 TB', tecnologia: 'SSD' });
  assert.deepEqual(datosDeColumnaRam('16GB'), { ram_gb: 16 });
  assert.deepEqual(datosDeColumnaRam('16GB 512GB SSD'), { ram_gb: 16, almacenamiento: '512 GB', tecnologia: 'SSD' });
  assert.deepEqual(datosDeColumnaRam('1TB'), { almacenamiento: '1 TB' });
  assert.deepEqual(datosDeColumnaRam(''), {});
});
