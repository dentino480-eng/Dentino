import {rows,exec,pool,transaction} from './db.js';
import {pathToFileURL} from 'node:url';
/**
 * Migraciones de la base PostgreSQL.
 * La estructura inicial se crea copiando la base MySQL con `scripts/migrar-a-postgres.ts`,
 * que también trae el historial de versiones aplicadas en MySQL (tabla dentino_migrations).
 * Los cambios nuevos se agregan a `migrations` como SQL de PostgreSQL. Si agregan columnas
 * que deben aparecer en los formularios, también deben registrarlas en dentino_columns.
 */
const baseline=['20261010_typescript','20261104_mail_queue','20261119_pagos_personal','20261119_pagina_publica','20261119_numero_historia'];
const migrations:{version:string;sql:string[]}[]=[];
export async function migrate(){
 const present=await rows("SELECT to_regclass('dentino_migrations') t");
 if(!present[0].t)throw new Error('La base PostgreSQL está vacía. Copia primero la base con: npx tsx scripts/migrar-a-postgres.ts');
 const done=new Set((await rows('SELECT version FROM dentino_migrations')).map(r=>r.version));
 const missing=baseline.filter(v=>!done.has(v));
 if(missing.length)throw new Error('A la base le faltan migraciones de MySQL ('+missing.join(', ')+'). Actualiza la base MySQL con la versión anterior y vuelve a copiarla.');
 for(const m of migrations)if(!done.has(m.version))await transaction(async db=>{for(const sql of m.sql)await db.query(sql);await exec('INSERT INTO dentino_migrations(version) VALUES (?)',[m.version],db);});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){await migrate();console.log('Base al día.');await pool.end();}
