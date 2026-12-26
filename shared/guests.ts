/** «Pedro Luis Salas Vega» → nombre y apellido. Con cuatro palabras o más, las dos primeras son nombres. */
export function partirNombre(completo:string){
 const palabras=completo.trim().split(/\s+/).filter(Boolean),corte=palabras.length>3?2:1;
 return {nombre:palabras.slice(0,corte).join(' '),apellido:palabras.slice(corte).join(' ')};
}
/** Qué falta hacer con un invitado: ya vino y hay que registrarlo, todavía viene, o no vino y se puede quitar. */
export type EstadoInvitado='registrar'|'por_venir'|'no_vino';
