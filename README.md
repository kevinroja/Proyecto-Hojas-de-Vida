# Hojas de vida / actas de entrega de equipos TI (GCOE IT)

Herramienta local que lee el inventario Excel, cruza personas con sus activos y
(en fases siguientes) genera el Acta de Entrega GTI-FR-002 en PDF y Excel.
**Todo se procesa en el equipo; no hay servidores ni servicios externos.**

## Estado: Fase 1 (modelo de datos, lectura y reporte de calidad)

```
src/
  dominio/config.js      Hojas y columnas del inventario (único lugar a tocar si el Excel cambia)
  dominio/normalizar.js  Limpieza de ids, seriales, correos, estados (funciones puras)
  dominio/modelo.js      Persona, Activo, Asignación; equipos por persona; computador principal
  lector/leerLibro.js    Lectura del .xlsx con SheetJS (valores calculados, errores de fórmula aparte)
  calidad/reporteCalidad.js  Reglas R01–R14 de calidad de datos
fuente/                  Origen del inventario: archivo local o carpeta sincronizada (SharePoint/OneDrive)
scripts/reporte.js       CLI: genera salida/reporte_calidad.xlsx y .json
tests/                   pruebas (node:test). Las unitarias usan datos sintéticos en memoria
```

## Uso

```bash
npm install
node scripts/reporte.js ruta/GCOE_IT_STOCK_INVENTORY.xlsx   # reporte de calidad
npm test                                                     # pruebas unitarias
HV_INVENTARIO=ruta/GCOE_IT_STOCK_INVENTORY.xlsx npm test     # + prueba contra el inventario real
```

## Reglas de negocio vigentes

- Un acta por persona; el `Activo` del encabezado es el del computador (si hay varios, el de compra más reciente: **regla provisional**).
- Solo se usan Computer, Monitor, Docking, KIT y Headset. Memory, Charger, Celular, HDMI y Other se omiten.
- Computador y monitor: una fila por activo. Docking y Headset: Sí/No con cantidad. Kit: la referencia (`Sub_Item`) o No.
- Códigos genéricos (`Office_*`) y códigos que no existen en Staff_control: se excluyen de las actas y se reportan.
- El valor a descontar se ignora por ahora.
- Activo fijo: se usa el de GCoE y, si no hay, el de Gallagher. "Pendiente Activo" se trata como activo **pendiente**: no se imprime ni identifica al equipo, se pasa al siguiente activo y, si no hay otro, se emite la advertencia `ACTIVO_PENDIENTE` (regla de calidad R15). "Sin activo" (R05) es un caso distinto.

## Origen del inventario (src/fuente/)

El inventario puede leerse de dos fuentes intercambiables que entregan los mismos bytes al lector:

- **Carpeta sincronizada (preferida):** la biblioteca de SharePoint se sincroniza con OneDrive y la herramienta abre
  el archivo con la File System Access API de Edge. El permiso se concede una vez; el navegador puede volver a
  solicitarlo en cada sesión (basta un clic en "Actualizar"). El archivo debe estar en "Mantener siempre en este dispositivo".
- **Archivo local (respaldo):** selección manual del `.xlsx`; se usa si el navegador no ofrece la API.

Garantías:

- Solo lectura: no se escribe en el archivo ni se guardan copias de los datos.
- En IndexedDB se guarda únicamente el identificador (handle) y el nombre del archivo, nunca datos de empleados.
- La carga vigente y el resumen de cambios (equipos y personas nuevos, retirados o reasignados) viven solo en memoria.
- Antes de aceptar una carga se validan hojas y columnas (según `dominio/config.js`); una carga inválida no reemplaza la vigente.
- Errores con código: `PERMISO_DENEGADO`, `ARCHIVO_EN_LA_NUBE`, `ARCHIVO_BLOQUEADO`, `ARCHIVO_INCOMPLETO`,
  `ARCHIVO_NO_ENCONTRADO`, `ARCHIVO_ILEGIBLE`, `ESTRUCTURA_INVALIDA`, `SELECCION_CANCELADA`.

Verificación manual pendiente (Fase 5): comportamiento de `showOpenFilePicker` e IndexedDB con la página abierta desde
disco (`file://`) en un equipo corporativo y posibles restricciones de política de TI.

## Datos técnicos de los equipos (src/tecnico/)

Procesador, velocidad, núcleos, bus, RAM, almacenamiento y software salen de una base SQLite (`datos/referencias.db`)
que **no contiene datos de personas**. Esta capa ya incluye:

- `normalizadores.js`: formas canónicas (`512 GB`, `1 TB`, `1,70 GHz`, `Windows 11`, `macOS`) y lectura de los datos que vienen en el nombre del equipo.
- `referencias.js`: referencia estándar por tabla de alias y regla del serial `5CD` (con sus excepciones).
- `importador.js` + `lectorReferencias.js`: convierten `Referencias_computadores.xlsx` en un plan de datos; un equipo solo guarda como propio lo que difiere del catálogo.
- `valores.js`: valor efectivo = dato del equipo > catálogo de su referencia > vacío, con su origen. La RAM "típica sin verificar" no se imprime salvo que se active en `config`.
- `esquema.js` y `repositorio.js`: esquema con restricciones y triggers, importación idempotente y atómica. **Lo editado a mano (origen "Edición manual") nunca lo pisa una reimportación.**
- Identidad de un equipo: serial + Sub_Item original (el activo fijo no sirve: hay "Pendiente Activo" repetidos).

Pruebas de la base de datos: usan `node:sqlite` (Node 22 o superior) y se saltan si no está disponible.
Prueba con el archivo de control real: `HV_REFERENCIAS=ruta\Referencias_computadores.xlsx npm test`.

## Privacidad

`datos/`, `salida/`, `*.xlsx`, `*.db` y `estado.json` están en `.gitignore`: nunca se versionan datos de empleados.

## Pendiente (próximas fases)

Datos de hardware/software (procesador, SO, etc.) en SQLite · generación del acta (PDF y Excel) ·
interfaz y control de estado · empaquetado portable para Edge · manual de uso.
