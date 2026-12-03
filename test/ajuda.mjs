// API de verdade + Postgres em memória (PGlite) + tokens assinados como a vitrine assina.
import http from 'node:http';
import net from 'node:net';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

export const APP = 'https://eopix-fabio-araujo.vercel.app';
const HUB = 'https://fabio-araujo.vercel.app';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export function token(email, { sub = `google:${email}`, aud = APP } = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'EdDSA', typ: 'JWT', kid: 'teste' })}.${b64({ iss: HUB, aud, sub, email, nome: email.split('@')[0], iat: agora, exp: agora + 3600, amr: 'google' })}`;
  return `${corpo}.${sign(null, Buffer.from(corpo), privateKey).toString('base64url')}`;
}

const fetchDeVerdade = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url) === `${HUB}/.well-known/jwks.json`
    ? new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'teste', alg: 'EdDSA' }] }))
    : fetchDeVerdade(url, init);

function portaLivre() {
  return new Promise((ok, erro) => {
    const t = net.createServer().once('error', erro);
    t.listen(0, '127.0.0.1', () => { const { port } = t.address(); t.close(() => ok(port)); });
  });
}

/** Sobe banco em memória + API. Devolve { api, sql, parar }. */
export async function subir({ admins = 'admin@exemplo.com' } = {}) {
  const pglite = await PGlite.create();
  const porta = await portaLivre();
  const socket = new PGLiteSocketServer({ db: pglite, port: porta, maxConnections: 1 });
  await socket.start();
  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`;
  process.env.EOPIX_PG_CONEXOES = '1';
  process.env.EOPIX_ORIGEM = APP;
  process.env.EOPIX_ADMINS = admins;
  const { tratar } = await import('../servidor/api.js');
  const { fecharBanco } = await import('../servidor/banco.js');
  const servidor = http.createServer(tratar);
  await new Promise((ok) => servidor.listen(0, ok));
  const base = `http://127.0.0.1:${servidor.address().port}`;

  async function api(caminho, { metodo = 'GET', tk, json } = {}) {
    const headers = { ...(tk ? { authorization: `Bearer ${tk}` } : {}) };
    let body;
    if (json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
    // como na Vercel: o vercel.json reescreve /api/<x> pra /api/rota?caminho=<x>
    const [rota, busca] = caminho.split('?');
    const r = await fetchDeVerdade(`${base}/api/rota?caminho=${rota}${busca ? `&${busca}` : ''}`, { method: metodo, headers, body });
    return { status: r.status, corpo: await r.json() };
  }

  async function parar() {
    servidor.close();
    await fecharBanco();
    await socket.stop();
    await pglite.close();
  }

  return { api, sql: (q, p) => pglite.query(q, p), parar };
}
