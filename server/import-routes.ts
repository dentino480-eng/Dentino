import {Router} from 'express';
import multer from 'multer';
import {rateLimit} from 'express-rate-limit';
import {fail,HttpError} from './resources.js';
import {vistaPreviaVentas,importarVentas,type Ajustes} from './sales-import.js';
// Importación de ventas desde Excel (solo Administrador). El archivo se procesa en memoria y no se guarda en disco.
export const importRouter=Router();
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1},fileFilter:(_req,file,cb)=>{if(!/\.xlsx$/i.test(file.originalname))return cb(new HttpError(400,'Selecciona un archivo Excel .xlsx'));cb(null,true);}});
importRouter.use((req,_res,next)=>{if(req.session.user!.rol!=='Administrador')fail(403,'Solo un administrador puede importar ventas');next();});
importRouter.use(rateLimit({windowMs:60*1000,limit:30,message:{error:'Demasiadas importaciones. Espera un momento.'}}));
function read(req:import('express').Request){
 const file=req.file||fail(400,'Selecciona el archivo Excel');
 if(file.buffer.subarray(0,2).toString('latin1')!=='PK')fail(400,'El archivo no es un Excel .xlsx válido');
 let ajustes:Ajustes={};
 if(req.body?.ajustes){try{ajustes=JSON.parse(String(req.body.ajustes));}catch{fail(400,'Ajustes inválidos');}}
 if(typeof ajustes!=='object'||ajustes===null||Array.isArray(ajustes))fail(400,'Ajustes inválidos');
 if(ajustes.excluir!==undefined&&(!Array.isArray(ajustes.excluir)||ajustes.excluir.length>10000||!ajustes.excluir.every(n=>Number.isSafeInteger(n))))fail(400,'Ajustes inválidos');
 if(ajustes.fechas!==undefined&&(typeof ajustes.fechas!=='object'||ajustes.fechas===null||Object.keys(ajustes.fechas).length>10000))fail(400,'Ajustes inválidos');
 return {buffer:file.buffer,ajustes};
}
importRouter.post('/ventas/vista-previa',upload.single('archivo'),async(req,res)=>{const {buffer,ajustes}=read(req);res.json(await vistaPreviaVentas(buffer,ajustes));});
importRouter.post('/ventas',upload.single('archivo'),async(req,res)=>{const {buffer,ajustes}=read(req);res.status(201).json(await importarVentas(buffer,ajustes,{id_usuario:req.session.user!.id_usuario,ip:req.ip||null}));});
