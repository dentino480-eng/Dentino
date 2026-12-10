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
const migrations:{version:string;sql:string[]}[]=[
 // COP y horario de atención del personal: días (lista «Lun,Mar,…») y horas de entrada y salida (HH:MM).
 {version:'20261202_horario_personal',sql:[
  'ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS numero_colegiatura varchar(10), ADD COLUMN IF NOT EXISTS dias_atencion varchar(40), ADD COLUMN IF NOT EXISTS hora_entrada varchar(5), ADD COLUMN IF NOT EXISTS hora_salida varchar(5)',
  "DELETE FROM dentino_columns WHERE \"TABLE_NAME\"='usuarios' AND \"COLUMN_NAME\" IN ('numero_colegiatura','dias_atencion','hora_entrada','hora_salida')",
  "INSERT INTO dentino_columns VALUES ('usuarios','numero_colegiatura',18,'varchar','varchar(10)','YES',NULL,'',10),('usuarios','dias_atencion',19,'varchar','varchar(40)','YES',NULL,'',40),('usuarios','hora_entrada',20,'varchar','varchar(5)','YES',NULL,'',5),('usuarios','hora_salida',21,'varchar','varchar(5)','YES',NULL,'',5)",
 ]},
 // Recordatorio de cita por correo: marca el momento en que se encoló, para no repetirlo.
 {version:'20261209_recordatorio_citas',sql:['ALTER TABLE citas ADD COLUMN IF NOT EXISTS recordatorio_enviado timestamp']},
 // El turno (Mañana/Tarde/Noche) lo reemplaza el horario de atención del trabajador: se deja de pedir y de mostrar.
 {version:'20261209_sin_turno',sql:[
  'ALTER TABLE usuarios ALTER COLUMN turno DROP NOT NULL',
  `DELETE FROM dentino_columns WHERE "TABLE_NAME"='usuarios' AND "COLUMN_NAME"='turno'`,
 ]},
 // La fecha de la cita guardaba fecha y hora, pero la hora real vive en la columna `hora`: se queda solo con la fecha.
 {version:'20261209_cita_fecha_date',sql:[
  'ALTER TABLE citas ALTER COLUMN fecha TYPE date USING fecha::date',
  `UPDATE dentino_columns SET "DATA_TYPE"='date',"COLUMN_TYPE"='date' WHERE "TABLE_NAME"='citas' AND "COLUMN_NAME"='fecha'`,
 ]},
];
export async function migrate(){
 const present=await rows("SELECT to_regclass('dentino_migrations') t");
 if(!present[0].t)throw new Error('La base PostgreSQL está vacía. Copia primero la base con: npx tsx scripts/migrar-a-postgres.ts');
 const done=new Set((await rows('SELECT version FROM dentino_migrations')).map(r=>r.version));
 const missing=baseline.filter(v=>!done.has(v));
 if(missing.length)throw new Error('A la base le faltan migraciones de MySQL ('+missing.join(', ')+'). Actualiza la base MySQL con la versión anterior y vuelve a copiarla.');
 for(const m of migrations)if(!done.has(m.version))await transaction(async db=>{for(const sql of m.sql)await db.query(sql);await exec('INSERT INTO dentino_migrations(version) VALUES (?)',[m.version],db);});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){await migrate();console.log('Base al día.');await pool.end();}
