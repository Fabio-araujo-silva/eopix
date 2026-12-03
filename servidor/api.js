// API do eopix. Toda rota (menos /saude) exige o token do login com Google da vitrine.
//
//   GET  /api/saude
//   GET  /api/eu       → { email, nome, foto, admin, acesso: 'liberado' | 'pedido' | 'fechado' }
//   POST /api/pedir-acesso   → { acesso: 'pedido' }   (quem está fora da lista)
//   PUT  /api/perfil  { tetoEscolhaCentavos?: número | null, comecou?: true }   (só liberado)
//
// Só admin (nunca mostra gasto de ninguém, só e-mails, pedidos e último uso):
//   GET  /api/admin          → { admins, pessoas: [{ email, nome, adicionado_em, ultimo_acesso }], pedidos: [{ email, nome, pedido_em }] }
//   POST /api/admin/liberar  { email }  → põe na allowlist (e tira da fila de pedidos)
//   POST /api/admin/recusar  { email }  → tira da fila (a pessoa pode pedir de novo)
//   POST /api/admin/remover  { email }  → tira da allowlist (os dados dela ficam, só o acesso some)
import { banco } from './banco.js';
import { Erro, casarRota, lerJson, responder } from './http.js';
import { usuarioDoPedido } from './verificar-login.mjs';
import { admins, ehAdmin, emailValido, normalizarEmail, situacao } from './acesso.js';
import { ROTAS_CATEGORIAS } from './categorias.js';
import { ROTAS_LANCAMENTOS, VALOR_MAX } from './lancamentos.js';
import { ROTAS_HABITOS } from './habitos.js';

const APP = () => process.env.EOPIX_ORIGEM || 'https://eopix-fabio-araujo.vercel.app';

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
     RETURNING id, comecou_em, teto_escolha_centavos`,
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
    comecou: !!r.rows[0].comecou_em,
    tetoEscolhaCentavos: r.rows[0].teto_escolha_centavos,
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

  'PUT perfil': async (req, res, db, eu) => {
    exigirLiberado(eu);
    const c = await lerJson(req);
    if ('tetoEscolhaCentavos' in c) {
      const t = c.tetoEscolhaCentavos;
      if (t !== null && (!Number.isInteger(t) || t <= 0 || t > VALOR_MAX)) throw new Erro(400, 'o teto tem que ser maior que zero');
      await db.query('UPDATE usuarios SET teto_escolha_centavos = $1 WHERE id = $2', [t, eu.id]);
    }
    if (c.comecou === true) await db.query('UPDATE usuarios SET comecou_em = coalesce(comecou_em, now()) WHERE id = $1', [eu.id]);
    responder(res, 200, { ok: true });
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

// Rotas do app em si: só quem está liberado na allowlist.
for (const [chave, fn] of Object.entries({ ...ROTAS_CATEGORIAS, ...ROTAS_LANCAMENTOS, ...ROTAS_HABITOS })) {
  ROTAS[chave] = (req, res, db, eu, ...resto) => {
    exigirLiberado(eu);
    return fn(req, res, db, eu, ...resto);
  };
}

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
    const rota = casarRota(ROTAS, req.method, caminho);
    if (!rota) throw new Erro(404, 'rota');
    const db = await banco();
    const eu = await pessoa(req, db);
    return await rota.fn(req, res, db, eu, rota.params, url.searchParams);
  } catch (e) {
    if (e instanceof Erro) return responder(res, e.status, { erro: e.message });
    console.error(e);
    return responder(res, 500, { erro: 'falha no servidor' });
  }
}
