// Arranque como servidor normal (local, Wi-Fi de la clínica o un VPS). En Vercel se usa api/index.js.
import app,{closeDueCash} from './app.js';
import {exec,pool} from './db.js';
import {startMailWorker} from './mailer.js';
import {closePastAppointments} from './clinical.js';
await closeDueCash();const dailyCashTimer=setInterval(()=>void closeDueCash(),60000);dailyCashTimer.unref();
// Citas vencidas que nadie cerró: se revisan cada hora (en Vercel lo hace maintenance con el cron diario).
const citasTimer=setInterval(()=>void closePastAppointments().catch(()=>{}),3600000);citasTimer.unref();void closePastAppointments().catch(()=>{});
const server=app.listen(Number(process.env.PORT||3001),process.env.HOST||'127.0.0.1',()=>{
 console.log(`Dentino local: http://127.0.0.1:${process.env.PORT||3001}`);
 if(process.env.HOST==='0.0.0.0'){
  for(const origin of (process.env.ADDITIONAL_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean))console.log(`Compartir por Wi-Fi (otros equipos y celulares): ${origin}`);
  console.log('Los dispositivos deben estar conectados al mismo Wi-Fi. Mantén esta ventana abierta.');
 }
});
const cleanup=setInterval(()=>{void exec('DELETE FROM dentino_sessions WHERE expires<?',[Date.now()]).catch(()=>{});},3600000);cleanup.unref();
startMailWorker();
process.on('SIGTERM',()=>server.close(()=>void pool.end()));
