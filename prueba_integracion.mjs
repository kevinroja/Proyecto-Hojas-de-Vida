import { readFileSync } from 'node:fs'; import initSqlJs from 'sql.js';
import { leerLibro } from '/home/claude/hv/src/lector/leerLibro.js';
import { construirModelo } from '/home/claude/hv/src/dominio/modelo.js';
import { construirTodas } from '/home/claude/hv/src/acta/construirActa.js';
import { valoresDeActa } from '/home/claude/hv/src/acta/mapaPlantilla.js';
import { hojasDelInventario } from '/home/claude/hv/src/fuente/cargar.js';
import * as T from '/home/claude/hv/src/tecnico/index.js';
const b=f=>new Uint8Array(readFileSync(f));
const SQL=await initSqlJs(); const db=T.adaptarSqlJs(new SQL.Database()); T.crearEsquema(db);
T.guardarImportacion(db,T.planificarImportacion(T.leerArchivoReferencias(b('/mnt/user-data/uploads/Referencias_computadores.xlsx'),leerLibro)));
const modelo=construirModelo(leerLibro(b('/mnt/project/GCOE_IT_STOCK_INVENTORY.xlsx'),hojasDelInventario()));
const r=construirTodas(modelo,{tecnico:T.crearResolutorTecnico(db)});
console.log(r.resumen);
const c={};for(const a of r.actas){const k=a.advertencias.map(x=>x.codigo).filter(x=>/REF|TEC/.test(x)).join()||'ok';c[k]=(c[k]||0)+1}
console.log(c);
const a=r.actas.find(a=>a.tecnico?.referencia==='HP ProBook 440'); console.log(a.computador, a.tecnico);
console.log(valoresDeActa(a).filter(v=>/^(E13|J13|O13|J14|E14|E16|D19)$/.test(v.celda)).map(v=>v.celda+'='+v.valor).join(' | '));
