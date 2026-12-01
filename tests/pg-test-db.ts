/**
 * Base PostgreSQL aislada para las pruebas, creada desde server/schema.sql.
 * TEST_DATABASE_URL apunta al servidor de pruebas (por defecto, el contenedor local de Docker):
 *   docker run -d --name dentino-pg -e POSTGRES_PASSWORD=dentino_local -p 127.0.0.1:5433:5432 postgres:17
 * La conexión que devuelve imita a mysql2 (query/execute devuelven [resultado]) para que las pruebas
 * puedan seguir escribiendo SQL con el mismo estilo que la aplicación.
 */
import fs from 'node:fs';
import pg from 'pg';
import {toPostgres} from '../server/db.js';
const serverUrl=process.env.TEST_DATABASE_URL||'postgres://postgres:dentino_local@127.0.0.1:5433/postgres';
export const urlFor=(name:string)=>{const u=new URL(serverUrl);u.pathname='/'+name;return u.toString();};
export type TestConnection={query(sql:string,params?:any[]):Promise<[any[]]>;execute(sql:string,params?:any[]):Promise<[{insertId:number;affectedRows:number}]>;beginTransaction():Promise<void>;commit():Promise<void>;rollback():Promise<void>;end():Promise<void>};
export async function connect(url:string):Promise<TestConnection>{
 const client=new pg.Client({connectionString:url});await client.connect();await client.query("SET TIME ZONE 'America/Lima'");
 const pks=new Map<string,string|null>();
 const pk=async(table:string)=>{if(!pks.has(table))pks.set(table,(await client.query("SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=to_regclass($1) AND i.indisprimary LIMIT 1",[table])).rows[0]?.attname??null);return pks.get(table)!;};
 return {
  async query(sql,params=[]){const {text,values}=toPostgres(sql,params);return [(await client.query(text,values)).rows];},
  async execute(sql,params=[]){
   const insert=/^\s*INSERT\s+(?:IGNORE\s+)?INTO\s+[`"]?([A-Za-z0-9_]+)/i.exec(sql);const key=insert?await pk(insert[1]):null;
   const {text,values}=toPostgres(key?`${sql} RETURNING \`${key}\``:sql,params);const r=await client.query(text,values);
   // Las pruebas insertan con ids explícitos: se adelanta la secuencia como hace AUTO_INCREMENT en MySQL.
   if(insert&&key)await client.query(`SELECT setval(pg_get_serial_sequence($1,$2),GREATEST((SELECT COALESCE(MAX("${key}"),0) FROM "${insert[1]}"),1))`,[insert[1],key]).catch(()=>{});
   return [{insertId:key&&r.rows[0]?Number(r.rows[0][key]):0,affectedRows:r.rowCount??0}];
  },
  async beginTransaction(){await client.query('BEGIN');},async commit(){await client.query('COMMIT');},async rollback(){await client.query('ROLLBACK');},
  async end(){await client.end();}
 };
}
/** Crea una base vacía con la estructura de Dentino y devuelve su URL y una conexión. */
export async function createTestDatabase(name:string){
 const admin=new pg.Client({connectionString:serverUrl});await admin.connect();
 await admin.query(`DROP DATABASE IF EXISTS "${name}"`);await admin.query(`CREATE DATABASE "${name}"`);await admin.end();
 const url=urlFor(name);
 const setup=new pg.Client({connectionString:url});await setup.connect();
 await setup.query(`ALTER DATABASE "${name}" SET timezone TO 'America/Lima'`);
 await setup.query(fs.readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));await setup.end();
 const db=await connect(url);
 return {url,db,async drop(){await db.end().catch(()=>{});const a=new pg.Client({connectionString:serverUrl});await a.connect();await a.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);await a.end();}};
}
