// API do eopix. Toda rota (menos /saude) exige o token do login com Google da vitrine.
//
//   GET  /api/saude
//   GET  /api/eu       → { email, nome, foto, admin, acesso: 'liberado' | 'pedido' | 'fechado' }
//   POST /api/pedir-acesso   → { acesso: 'pedido' }   (quem está fora da lista)
//
// Só admin (nunca mostra gasto de ninguém, só e-mails, pedidos e último uso):
//   GET  /api/admin          → { admins, pessoas: [{ email, nome, adicionado_em, ultimo_acesso }], pedidos: [{ email, nome, pedido_em }] }
//   POST /api/admin/liberar  { email }  → põe na allowlist (e tira da fila de pedidos)
//   POST /api/admin/recusar  { email }  → tira da fila (a pessoa pode pedir de novo)
//   POST /api/admin/remover  { email }  → tira da allowlist (os dados dela ficam, só o acesso some)
import { banco } from './banco.js';
import { usuarioDoPedido } from './verificar-login.mjs';
import { admins, ehAdmin, emailValido, normalizarEmail, situacao } from './acesso.js';

const APP = () => process.env.EOPIX_ORIGEM || 'https://eopix-fabio-araujo.vercel.app';
const BYTES_JSON = 64 * 1024;

export class Erro extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

export function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader('cache-control', 'no-store');
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(corpo));
}

export async function lerJson(req) {
  const partes = [];
  let total = 0;
  for await (const p of req) {
    total += p.length;
    if (total > BYTES_JSON) throw new Erro(413, 'pedido grande demais');
    partes.push(p);
  }
  if (!total) return {};
  try {
    return JSON.parse(Buffer.concat(partes).toString('utf8'));
  } catch {
    throw new Erro(400, 'JSON inválido');
  }
}

/** Quem está pedindo. Cria ou atualiza o registro e devolve a situação de acesso. */
export async function pessoa(req, db) {
  let u;
  try {
    u = await usuarioDoPedido(req.headers.authorization, APP());
  } catch {
    throw new Erro(401, 'entre com o Google');
  }
  const email = normalizarEmail(u.email);
  const r = await db.query(
    `INSERT INTO usuarios (sub, email, nome, foto) VALUES ($1, $2, $3, $4)
     ON CONFLICT (sub) DO UPDATE SET email = EXCLUDED.email, nome = EXCLUDED.nome, foto = EXCLUDED.foto, ultimo_acesso = now()
     RETURNING id`,
    [u.sub, email, u.nome ?? null, u.foto ?? null],
  );
  const [lista, pedido] = await Promise.all([
    db.query('SELECT 1 FROM allowlist WHERE email = $1', [email]),
    db.query('SELECT 1 FROM pedidos_acesso WHERE email = $1', [email]),
  ]);
  const admin = ehAdmin(email);
  return {
    id: r.rows[0].id,
    email,
    nome: u.nome ?? null,
    foto: u.foto ?? null,
    admin,
    acesso: situacao({ admin, naLista: !!lista.rows[0], pediu: !!pedido.rows[0] }),
  };
}

const ROTAS = {
  'GET eu': async (_req, res, _db, eu) => {
    const { id: _id, ...publico } = eu;
    responder(res, 200, publico);
  },
  // Pedir de novo não duplica nem muda a data: o pedido fica na fila uma vez só.
  'POST pedir-acesso': async (_req, res, db, eu) => {
    if (eu.acesso === 'liberado') return responder(res, 200, { acesso: 'liberado' });
    await db.query(
      'INSERT INTO pedidos_acesso (email, nome) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING',
      [eu.email, eu.nome],
    );
    responder(res, 200, { acesso: 'pedido' });
  },

  'GET admin': async (_req, res, db, eu) => {
    exigirAdmin(eu);
    const [pessoas, pedidos] = await Promise.all([
      db.query(
        `SELECT a.email, u.nome, a.adicionado_em, u.ultimo_acesso
           FROM allowlist a LEFT JOIN LATERAL (
             SELECT nome, ultimo_acesso FROM usuarios WHERE email = a.email ORDER BY ultimo_acesso DESC LIMIT 1
           ) u ON true
          ORDER BY a.adicionado_em DESC`,
      ),
      db.query('SELECT email, nome, pedido_em FROM pedidos_acesso ORDER BY pedido_em'),
    ]);
    // quem virou admin depois de pedir não fica parado na fila
    const adm = admins();
    responder(res, 200, { admins: [...adm], pessoas: pessoas.rows, pedidos: pedidos.rows.filter((p) => !adm.has(p.email)) });
  },
  'POST admin/liberar': async (req, res, db, eu) => {
    exigirAdmin(eu);
    const email = await emailDoCorpo(req);
    await db.query('INSERT INTO allowlist (email) VALUES ($1) ON CONFLICT (email) DO NOTHING', [email]);
    await db.query('DELETE FROM pedidos_acesso WHERE email = $1', [email]);
    responder(res, 200, { ok: true });
  },
  'POST admin/recusar': async (req, res, db, eu) => {
    exigirAdmin(eu);
    await db.query('DELETE FROM pedidos_acesso WHERE email = $1', [await emailDoCorpo(req)]);
    responder(res, 200, { ok: true });
  },
  'POST admin/remover': async (req, res, db, eu) => {
    exigirAdmin(eu);
    const email = await emailDoCorpo(req);
    if (ehAdmin(email)) throw new Erro(409, 'admin sai pela variável EOPIX_ADMINS, não por aqui');
    await db.query('DELETE FROM allowlist WHERE email = $1', [email]);
    responder(res, 200, { ok: true });
  },
};

function exigirAdmin(eu) {
  if (!eu.admin) throw new Erro(403, 'só o admin');
}

async function emailDoCorpo(req) {
  const { email } = await lerJson(req);
  if (!emailValido(email)) throw new Erro(400, 'e-mail inválido');
  return normalizarEmail(email);
}

/** Para as rotas do app em si: só quem está liberado passa. */
export function exigirLiberado(eu) {
  if (eu.acesso !== 'liberado') throw new Erro(403, 'o eopix é fechado: peça acesso ao Fabio');
}

export async function tratar(req, res) {
  try {
    const url = new URL(req.url, 'http://local');
    const caminho = (url.searchParams.get('caminho') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
    if (caminho === 'saude') {
      let ok = false;
      try { await (await banco()).query('SELECT 1'); ok = true; } catch {}
      return responder(res, ok ? 200 : 503, { ok, banco: ok });
    }
    const rota = ROTAS[`${req.method} ${caminho}`];
    if (!rota) throw new Erro(404, 'rota');
    const db = await banco();
    const eu = await pessoa(req, db);
    return await rota(req, res, db, eu);
  } catch (e) {
    if (e instanceof Erro) return responder(res, e.status, { erro: e.message });
    console.error(e);
    return responder(res, 500, { erro: 'falha no servidor' });
  }
}
