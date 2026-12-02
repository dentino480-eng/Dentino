let csrf='';
/**
 * Pasos que necesitan la autorización de un administrador (anular un pago, descuentos, egresos altos, archivar pacientes):
 * el servidor responde 428 y aquí se pide el PIN del administrador con el diálogo que registra la app (AdminPinDialog).
 * Con el PIN se repite la misma operación en la cabecera X-Admin-Pin. Si el PIN es incorrecto, se vuelve a pedir.
 */
export type AdminPinAsker=(reason:string,error?:string)=>Promise<string|null>;
let askAdminPin:AdminPinAsker|null=null;
export const setAdminPinAsker=(asker:AdminPinAsker|null)=>{askAdminPin=asker;};
async function send(url:string,method:string,body:unknown,adminPin?:string){
 const form=body instanceof FormData;
 const response=await fetch('/api'+url,{method,cache:'no-store',credentials:'same-origin',headers:{...(form?{}:{'Content-Type':'application/json'}),...(method==='GET'?{}:{'X-CSRF-Token':csrf}),...(adminPin?{'X-Admin-Pin':adminPin}:{})},body:body===undefined?undefined:form?body:JSON.stringify(body)});
 return {response,data:await response.json()};
}
export async function api<T=any>(url:string,method='GET',body?:unknown):Promise<T>{
 let {response,data}=await send(url,method,body);
 if(response.status===428&&askAdminPin){
  const reason=String(data.error||'');let error:string|undefined;
  for(;;){
   const pin=await askAdminPin(reason,error);
   if(pin===null)throw Object.assign(new Error('Se canceló la autorización del administrador.'),{status:428});
   ({response,data}=await send(url,method,body,pin));
   if(response.status===403&&/PIN del administrador/.test(String(data.error))){error=data.error;continue;}
   break;
  }
 }
 if(!response.ok)throw Object.assign(new Error(data.error||'No se pudo completar la operación'),{status:response.status});
 if(data.csrf)csrf=data.csrf;
 return data;
}
export const asset=(value:string)=>'/'+value.replace(/^\/?Dentino\//,'').replace(/^\.\.\//,'').replace(/^\//,'');
