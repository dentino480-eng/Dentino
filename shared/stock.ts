export type AvisoInsumo={texto:string;grave:boolean};
/** Avisos de un insumo, del más urgente al menos: los mismos límites que las alertas del inicio. Sin avisos, está bien. */
export function avisosInsumo(i:{stock_actual:number;stock_minimo:number;fecha_vencimiento_proxima?:string|null},hoy:string,fecha:(iso:string)=>string=x=>x):AvisoInsumo[]{
 const out:AvisoInsumo[]=[],stock=Number(i.stock_actual),vence=String(i.fecha_vencimiento_proxima||'').slice(0,10);
 const dias=vence?Math.round((Date.parse(vence)-Date.parse(hoy))/86400000):Infinity;
 if(dias<0)out.push({texto:'Vencido',grave:true});
 if(stock<=0)out.push({texto:'Agotado',grave:true});
 if(dias>=0&&dias<=30)out.push({texto:dias===0?'Vence hoy':'Vence el '+fecha(vence),grave:false});
 if(stock>0&&stock<=Number(i.stock_minimo))out.push({texto:'Comprar',grave:false});
 return out;
}
