// Desenvolvimento: npm run dev → http://localhost:5270
//
// Sobe a API (porta 5271) e o Vite (5270, que repassa /api). Sem DATABASE_URL o
// banco é um PGlite gravado em .dados/ (fora do git), então não precisa de Neon.
// O login com Google funciona em localhost: a vitrine aceita voltar pra cá.
// Admins locais: EOPIX_ADMINS no .env (ver .env.exemplo).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
try { process.loadEnvFile(`${RAIZ}.env`); } catch {}

const PORTA = Number(process.env.PORTA) || 5270;
const PORTA_API = Number(process.env.PORTA_API) || 5271;
process.env.EOPIX_ORIGEM ??= `http://localhost:${PORTA}`;

let paraBanco = async () => {};
if (!process.env.DATABASE_URL) {
  const { PGlite } = await import('@electric-sql/pglite');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const pglite = await PGlite.create(`${RAIZ}.dados`);
  const portaPg = PORTA_API + 1;
  const socket = new PGLiteSocketServer({ db: pglite, port: portaPg, maxConnections: 1 });
  await socket.start();
  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${portaPg}/postgres?sslmode=disable`;
  process.env.EOPIX_PG_CONEXOES = '1';
  paraBanco = async () => { await socket.stop(); await pglite.close(); };
  console.log('banco local: PGlite em .dados/');
}

const { tratar } = await import('../servidor/api.js');
const api = http.createServer(tratar).listen(PORTA_API, () => console.log(`api em http://localhost:${PORTA_API}`));

const vite = spawn(process.execPath, [`${RAIZ}node_modules/vite/bin/vite.js`], {
  cwd: RAIZ,
  stdio: 'inherit',
  env: { ...process.env, PORTA: String(PORTA), PORTA_API: String(PORTA_API) },
});

async function sair() {
  vite.kill();
  api.close();
  await paraBanco();
  process.exit(0);
}
process.on('SIGINT', sair);
process.on('SIGTERM', sair);
vite.on('exit', sair);
