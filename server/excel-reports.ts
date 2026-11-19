import ExcelJS from 'exceljs';
import type {Response} from 'express';
import {calcularResumenCaja,type ResumenCaja} from './cash-summary.js';
// Generador de reportes Excel. Cada reporte describe sus hojas (columnas y filas) y este módulo las escribe con
// el mismo estilo. Para agregar un reporte: escribe una función que devuelva ReportSpec y regístrala en `excelReports`.
// Los reportes solo leen: son vistas de lo que ya existe en la base (caja_movimientos), nunca una segunda fuente.

export type Cell=string|number|Date|null;
export type Column={header:string;key:string;width?:number;type?:'money'|'date'|'text'|'integer'};
export type SheetRow={values:Record<string,Cell>;kind?:'data'|'subtotal'|'total'};
export type SheetSpec={name:string;title?:string;subtitle?:string;columns:Column[];rows:SheetRow[];empty?:string};
export type ReportSpec={filename:string;sheets:SheetSpec[]};

const MONEY_FORMAT='#,##0.00';
const DATE_FORMAT='dd/mm/yyyy';
const BRAND='FF174E42',SOFT='FFE7F2DF',SUBTOTAL='FFF7F1E3';
// Evita que un texto se interprete como fórmula al abrir el archivo (inyección CSV/Excel).
const safeText=(value:string)=>/^[=+\-@\t\r]/.test(value)?"'"+value:value;
const toDate=(iso:string)=>new Date(iso+'T00:00:00Z');

export function buildWorkbook(spec:ReportSpec){
 const workbook=new ExcelJS.Workbook();workbook.creator='Dentino';workbook.created=new Date();
 for(const sheet of spec.sheets){
  const ws=workbook.addWorksheet(sheet.name);
  let row=1;
  if(sheet.title){ws.getCell(row,1).value=sheet.title;ws.getCell(row,1).font={bold:true,size:14,color:{argb:BRAND}};row++;}
  if(sheet.subtitle){ws.getCell(row,1).value=sheet.subtitle;ws.getCell(row,1).font={italic:true,color:{argb:'FF555555'}};row++;}
  if(sheet.title||sheet.subtitle)row++;
  const headerRow=ws.getRow(row);
  sheet.columns.forEach((c,i)=>{const cell=headerRow.getCell(i+1);cell.value=c.header.toUpperCase();cell.font={bold:true,color:{argb:BRAND}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:SOFT}};cell.alignment={vertical:'middle'};ws.getColumn(i+1).width=c.width??(c.type==='money'?14:c.type==='date'?12:20);});
  ws.views=[{state:'frozen',ySplit:row}];
  row++;
  if(!sheet.rows.length&&sheet.empty){ws.getCell(row,1).value=sheet.empty;ws.getCell(row,1).font={italic:true};}
  for(const data of sheet.rows){
   const r=ws.getRow(row++);
   sheet.columns.forEach((c,i)=>{
    const value=data.values[c.key];const cell=r.getCell(i+1);
    if(value===null||value===undefined)return;
    if(c.type==='money'||c.type==='integer'){cell.value=Number(value);cell.numFmt=c.type==='money'?MONEY_FORMAT:'0';}
    else if(c.type==='date'){cell.value=value instanceof Date?value:typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?toDate(value):value;cell.numFmt=DATE_FORMAT;}
    else cell.value=typeof value==='string'?safeText(value):value;
   });
   if(data.kind==='subtotal'||data.kind==='total')r.eachCell(cell=>{cell.font={bold:true};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:data.kind==='total'?SOFT:SUBTOTAL}};});
  }
 }
 return workbook;
}

export async function sendWorkbook(res:Response,spec:ReportSpec){
 const workbook=buildWorkbook(spec);
 res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 res.setHeader('Content-Disposition',`attachment; filename="${spec.filename}"`);
 res.setHeader('Cache-Control','no-store');
 await workbook.xlsx.write(res);res.end();
}

// ── Informe de ventas diario ─────────────────────────────────────────────────────────────
const LABEL:Record<string,string>={YAPE:'YAPE',EFECTIVO:'EN EFECTIVO'};
const totalHeader=(method:string)=>'TOTAL '+(LABEL[method]||method);
const dmy=(iso:string)=>iso.split('-').reverse().join('/');

/** Construye el informe con los datos del servicio de caja (no recalcula nada por su cuenta). */
export function ventasDiariasSpec(resumen:ResumenCaja,desde:string,hasta:string):ReportSpec{
 const ingresos=resumen.movimientos.filter(m=>m.tipo==='Ingreso');
 const egresos=resumen.movimientos.filter(m=>m.tipo==='Egreso');
 // YAPE y EFECTIVO siempre; TARJETA, TRANSFERENCIA (u otro) solo si hubo cobros con ese medio en el rango.
 const metodos=[...new Set(['YAPE','EFECTIVO',...Object.keys(resumen.ingresos_por_metodo)])];
 const range=`Del ${dmy(desde)} al ${dmy(hasta)}`;

 const salesRows:SheetRow[]=[];
 for(const dia of resumen.dias){
  const cobros=ingresos.filter(m=>m.fecha===dia.fecha);
  if(!cobros.length)continue;
  for(const m of cobros)salesRows.push({values:{fecha:m.fecha,hora:m.hora,medio:m.metodo,paciente:m.paciente||m.descripcion||'—',monto:m.monto+m.descuento,total:m.monto}});
  salesRows.push({kind:'subtotal',values:{paciente:'SUBTOTAL '+dmy(dia.fecha),total:dia.ingresos,...Object.fromEntries(metodos.map(k=>['t_'+k,dia.ingresos_por_metodo[k]??0]))}});
 }
 const salesColumns:Column[]=[
  {header:'FECHA',key:'fecha',type:'date'},{header:'HORA',key:'hora',width:8},{header:'MEDIO DE PAGO',key:'medio',width:16},{header:'PACIENTE',key:'paciente',width:32},
  {header:'MONTO',key:'monto',type:'money'},{header:'TOTAL',key:'total',type:'money'},
  ...metodos.map(k=>({header:totalHeader(k),key:'t_'+k,type:'money' as const,width:18}))
 ];

 const summaryRows:SheetRow[]=resumen.dias.filter(d=>d.cobros>0).map(d=>({values:{fecha:d.fecha,cobros:d.cobros,...Object.fromEntries(metodos.map(k=>['t_'+k,d.ingresos_por_metodo[k]??0])),total:d.ingresos}}));
 if(summaryRows.length)summaryRows.push({kind:'total',values:{fecha:'TOTAL',cobros:ingresos.length,...Object.fromEntries(metodos.map(k=>['t_'+k,resumen.ingresos_por_metodo[k]??0])),total:resumen.ingresos}});

 const expenseRows:SheetRow[]=egresos.map(m=>({values:{fecha:m.fecha,hora:m.hora,categoria:m.categoria||'Sin categoría',descripcion:m.descripcion||'—',medio:m.metodo,monto:m.monto}}));
 if(expenseRows.length)expenseRows.push({kind:'total',values:{descripcion:'TOTAL EGRESOS',monto:resumen.egresos}});

 return {filename:`informe-ventas-${desde}_${hasta}.xlsx`,sheets:[
  {name:'Datos de ventas',title:'VENTAS CAJA DENTAL DENTINO',subtitle:range,columns:salesColumns,rows:salesRows,empty:'No hay cobros en este rango.'},
  {name:'Informe de ventas',title:'INFORME DE VENTAS POR DÍA',subtitle:range,columns:[{header:'FECHA',key:'fecha',type:'date'},{header:'N.º DE COBROS',key:'cobros',type:'integer',width:14},...metodos.map(k=>({header:totalHeader(k),key:'t_'+k,type:'money' as const,width:18})),{header:'TOTAL GENERAL',key:'total',type:'money',width:16}],rows:summaryRows,empty:'No hay cobros en este rango.'},
  {name:'Egresos',title:'EGRESOS DE CAJA',subtitle:range,columns:[{header:'FECHA',key:'fecha',type:'date'},{header:'HORA',key:'hora',width:8},{header:'CATEGORÍA',key:'categoria',width:22},{header:'DESCRIPCIÓN',key:'descripcion',width:44},{header:'MEDIO DE PAGO',key:'medio',width:16},{header:'MONTO',key:'monto',type:'money'}],rows:expenseRows,empty:'No hay egresos en este rango.'}
 ]};
}

export async function ventasDiarias(desde:string,hasta:string){return ventasDiariasSpec(await calcularResumenCaja({desde,hasta}),desde,hasta);}

/** Reportes Excel disponibles en GET /api/reportes/{nombre}.xlsx?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (solo lectura). */
export const excelReports:Record<string,{roles:string[];build:(desde:string,hasta:string)=>Promise<ReportSpec>}>={
 'ventas-diarias':{roles:['Administrador'],build:ventasDiarias}
};
