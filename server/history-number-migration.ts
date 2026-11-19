import {exec,rows} from './db.js';
// Número de historia clínica del paciente (el que la clínica ya usa en sus fichas en papel y en Excel).
// Aditiva: columna nueva opcional e índice para buscarla; no modifica registros existentes.
export async function migrateHistoryNumber(){
 const version='20261119_numero_historia';
 if((await rows('SELECT 1 FROM dentino_migrations WHERE version=?',[version])).length)return;
 if(!(await rows('SELECT 1 FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME="pacientes" AND COLUMN_NAME="numero_historia"')).length)
  await exec('ALTER TABLE pacientes ADD COLUMN numero_historia VARCHAR(20) NULL AFTER id_paciente');
 if(!(await rows('SELECT 1 FROM information_schema.statistics WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME="pacientes" AND INDEX_NAME="idx_pacientes_historia"')).length)
  await exec('CREATE INDEX idx_pacientes_historia ON pacientes (numero_historia)');
 await exec('INSERT INTO dentino_migrations(version) VALUES (?)',[version]);
}
