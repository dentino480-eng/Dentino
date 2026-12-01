// Función de Vercel: toda la API (y /uploads) la atiende la misma aplicación Express que en local.
// Usa el servidor compilado por `npm run build` (tsc -p tsconfig.server.json -> dist-server/).
export {default} from '../dist-server/server/app.js';
