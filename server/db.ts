import 'dotenv/config';
import pg from 'pg';
/**
 * Capa de datos sobre PostgreSQL (Supabase).
 * El código de la aplicación sigue escribiendo SQL con el estilo que usaba con MySQL
 * (marcadores `?`, `comillas invertidas`, "cadenas" con comillas dobles, INSERT IGNORE, DATE_ADD...).
 * `toPostgres` traduce ese dialecto a PostgreSQL justo antes de ejecutar cada consulta.
 */
const {types}=pg;
// Mismos tipos que devolvía mysql2 con dateStrings y decimalNumbers: fechas como texto y números como Number.
types.setTypeParser(20,v=>Number(v));// bigint (COUNT, SUM)
types.setTypeParser(1700,v=>Number(v));// numeric/decimal
types.setTypeParser(1082,v=>v);// date
types.setTypeParser(1114,v=>v);// timestamp sin zona
types.setTypeParser(1184,v=>v);// timestamp con zona
types.setTypeParser(16,v=>v==='t'?1:0);// boolean -> 1/0, como TINYINT en MySQL
function connectionString(){
 if(process.env.DATABASE_URL)return process.env.DATABASE_URL;
 const user=encodeURIComponent(process.env.DB_USER||'postgres'),password=encodeURIComponent(process.env.DB_PASSWORD||'');
 return `postgres://${user}:${password}@${process.env.DB_HOST||'127.0.0.1'}:${process.env.DB_PORT||5432}/${process.env.DB_NAME||'postgres'}`;
}
// El pool se crea en el primer uso: así las pruebas pueden fijar DATABASE_URL después de importar este módulo.
let current:pg.Pool|undefined;
function getPool(){
 if(!current){const url=connectionString();const local=/@(127\.0\.0\.1|localhost)[:/]/.test(url);
  current=new pg.Pool({connectionString:url,ssl:local||process.env.DB_SSL==='false'?undefined:{rejectUnauthorized:false},max:Number(process.env.DB_POOL_MAX)||(process.env.VERCEL?3:10),idleTimeoutMillis:10000,connectionTimeoutMillis:10000});}
 return current;
}
export const pool=new Proxy({} as pg.Pool,{get(_t,key){const p=getPool();const v=(p as any)[key];return typeof v==='function'?v.bind(p):v;}});
export type DB=pg.Pool|pg.PoolClient;
export type ExecResult={insertId:number;affectedRows:number};

/** Traduce el dialecto MySQL que usa la aplicación a PostgreSQL. Exportada para las pruebas. */
export function toPostgres(sql:string,params:unknown[]=[]):{text:string;values:unknown[]}{
 const literals:string[]=[];
 let code='';
 for(let i=0;i<sql.length;i++){
  const ch=sql[i];
  if(ch==="'"||ch==='"'||ch==='`'){
   let j=i+1,body='';
   while(j<sql.length){if(sql[j]===ch){if(sql[j+1]===ch){body+=ch;j+=2;continue;}break;}if(sql[j]==='\\'&&ch!=='`'&&j+1<sql.length){body+=sql[j+1];j+=2;continue;}body+=sql[j++];}
   // `identificador` -> "identificador"; 'texto' y "texto" (cadenas en MySQL) -> 'texto'
   literals.push(ch==='`'?'"'+body.replaceAll('"','""')+'"':"'"+body.replaceAll("'","''")+"'");
   code+=`\u0000${literals.length-1}\u0000`;i=j;continue;
  }
  code+=ch;
 }
 let ignore=false;
 code=code.replace(/\bINSERT\s+IGNORE\s+INTO\b/gi,()=>{ignore=true;return 'INSERT INTO';});
 code=code.replace(/\b(NOT\s+)?LIKE\b/gi,(_m,not)=>(not?'NOT ':'')+'ILIKE');
 code=code.replace(/\bDATE_(ADD|SUB)\(([^,()]+(?:\([^()]*\))?),\s*INTERVAL\s+(\?|\d+)\s+(SECOND|MINUTE|HOUR|DAY|MONTH|YEAR)\)/gi,(_m,op,expr,n,unit)=>`((${expr.trim()})::timestamp ${op.toUpperCase()==='ADD'?'+':'-'} ${n==='?'?'?::int':n} * INTERVAL '1 ${unit.toLowerCase()}')`);
 code=code.replace(/\bAS\s+UNSIGNED\b/gi,'AS BIGINT');
 if(ignore){const at=code.search(/\bRETURNING\b/i);code=at<0?code+' ON CONFLICT DO NOTHING':code.slice(0,at)+'ON CONFLICT DO NOTHING '+code.slice(at);}
 const values:unknown[]=[];let p=0;
 code=code.replace(/\?/g,()=>{
  const v=params[p++];
  if(Array.isArray(v)){if(!v.length)return 'NULL';return v.map(x=>{values.push(x);return '$'+values.length;}).join(',');}
  values.push(v===undefined?null:v);return '$'+values.length;
 });
 const text=code.replace(/\u0000(\d+)\u0000/g,(_m,n)=>literals[Number(n)]);
 return {text,values};
}
/** Expresión SQL sin tildes ni eñes, para que «rios» encuentre a «Ríos» (MySQL ya lo hacía; PostgreSQL no). Se aplica a los dos lados del LIKE. */
export const sinTildes=(expr:string)=>`translate(${expr},'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ','aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc')`;
// Códigos de error de PostgreSQL -> códigos de MySQL que ya maneja la aplicación.
const errorCodes:Record<string,string>={'23505':'ER_DUP_ENTRY','23503':'ER_ROW_IS_REFERENCED_2','22001':'ER_DATA_TOO_LONG','23502':'ER_BAD_NULL_ERROR','23514':'ER_CHECK_CONSTRAINT_VIOLATED','40P01':'ER_LOCK_DEADLOCK','40001':'ER_LOCK_DEADLOCK'};
async function run(sql:string,params:unknown[],db:DB){
 const {text,values}=toPostgres(sql,params);
 try{return await db.query(text,values);}
 catch(e:any){if(e&&typeof e.code==='string'&&errorCodes[e.code]){e.pgCode=e.code;e.code=e.code==='23503'&&/insert|update/i.test(text.trim().slice(0,6))?'ER_NO_REFERENCED_ROW_2':errorCodes[e.code];}throw e;}
}
export async function rows(sql:string,params:unknown[]=[],db:DB=pool):Promise<any[]>{return (await run(sql,params,db)).rows;}
const primaryKeys=new Map<string,string|null>();
async function primaryKey(table:string,db:DB){
 if(!primaryKeys.has(table)){const r=await db.query("SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=to_regclass($1) AND i.indisprimary LIMIT 1",[table]);primaryKeys.set(table,r.rows[0]?.attname??null);}
 return primaryKeys.get(table)!;
}
/** Ejecuta INSERT/UPDATE/DELETE. Devuelve insertId (clave del registro creado) y affectedRows, como mysql2. */
export async function exec(sql:string,params:any[]=[],db:DB=pool):Promise<ExecResult>{
 const insert=/^\s*INSERT\s+(?:IGNORE\s+)?INTO\s+[`"]?([A-Za-z0-9_]+)/i.exec(sql);
 if(insert&&!/\bRETURNING\b/i.test(sql)){
  const pk=await primaryKey(insert[1],db);
  const result=await run(pk?`${sql} RETURNING \`${pk}\``:sql,params,db);
  return {insertId:pk&&result.rows[0]?Number(result.rows[0][pk])||0:0,affectedRows:result.rowCount??0};
 }
 const result=await run(sql,params,db);
 return {insertId:0,affectedRows:result.rowCount??0};
}
export async function transaction<T>(fn:(db:pg.PoolClient)=>Promise<T>):Promise<T>{const db=await pool.connect();try{await db.query('BEGIN');const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}}
export const quote=(s:string)=>'`'+s.replaceAll('`','``')+'`';
