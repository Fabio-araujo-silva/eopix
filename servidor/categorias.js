// Grupos fixos + categorias próprias (decidido em 03/12/2026, docs/regras-de-negocio.md).
//
//   GET    /api/categorias          → { grupos, categorias }
//   POST   /api/categorias          { grupo, nome, tipo? } → { categoria }
//   PATCH  /api/categorias/:id      { nome?, grupo?, tipo? (null = igual ao grupo) }
//   DELETE /api/categorias/:id      (os lançamentos dela ficam no grupo)
//   PUT    /api/grupos/:id          { tipo }  → troca escolha/essencial do grupo, só pra você
import { Erro, lerJson, responder } from './http.js';

/** 'escolha' entra na mesada do dia; 'essencial' fica de fora. */
export const TIPOS = ['escolha', 'essencial'];

export const GRUPOS = [
  { id: 'alimentacao', nome: 'Alimentação', tipo: 'escolha' },
  { id: 'mercado', nome: 'Mercado', tipo: 'essencial' },
  { id: 'transporte', nome: 'Transporte', tipo: 'essencial' },
  { id: 'casa', nome: 'Casa e contas', tipo: 'essencial' },
  { id: 'saude', nome: 'Saúde', tipo: 'essencial' },
  { id: 'educacao', nome: 'Educação', tipo: 'essencial' },
  { id: 'assinaturas', nome: 'Assinaturas', tipo: 'essencial' },
  { id: 'servicos', nome: 'Serviços', tipo: 'essencial' },
  { id: 'lazer', nome: 'Lazer', tipo: 'escolha' },
  { id: 'compras', nome: 'Compras', tipo: 'escolha' },
  { id: 'viagem', nome: 'Viagem', tipo: 'escolha' },
  { id: 'outros', nome: 'Outros', tipo: 'escolha' },
];
const PORID = new Map(GRUPOS.map((g) => [g.id, g]));

export const grupoExiste = (id) => PORID.has(id);

export const NOME_MAX = 40;
export function nomeCategoria(nome) {
  const n = String(nome ?? '').replace(/\s+/g, ' ').trim();
  if (!n) throw new Erro(400, 'dê um nome pra categoria');
  if (n.length > NOME_MAX) throw new Erro(400, `nome com até ${NOME_MAX} letras`);
  return n;
}

function tipoValido(tipo, { podeNulo = false } = {}) {
  if (podeNulo && tipo === null) return null;
  if (!TIPOS.includes(tipo)) throw new Erro(400, "tipo é 'escolha' ou 'essencial'");
  return tipo;
}

/** Tipo que vale: o da categoria, senão o do grupo (com a troca da pessoa), senão o padrão. */
export function tipoEfetivo({ tipoCategoria, tipoGrupoUsuario, grupo }) {
  return tipoCategoria ?? tipoGrupoUsuario ?? PORID.get(grupo)?.tipo ?? 'escolha';
}

export async function gruposDoUsuario(db, uid) {
  const r = await db.query('SELECT grupo, tipo FROM grupos_usuario WHERE usuario_id = $1', [uid]);
  return new Map(r.rows.map((g) => [g.grupo, g.tipo]));
}

async function listar(db, uid) {
  const [trocas, cats, pagamentos] = await Promise.all([
    gruposDoUsuario(db, uid),
    db.query('SELECT id, grupo, nome, tipo FROM categorias WHERE usuario_id = $1 AND apagada_em IS NULL ORDER BY lower(nome)', [uid]),
    // última forma de pagamento usada em cada categoria (e em cada grupo, pra lançamento sem categoria)
    db.query(
      `SELECT DISTINCT ON (chave) chave, pagamento FROM (
         SELECT coalesce('c' || categoria_id, 'g' || grupo) AS chave, pagamento, quando
           FROM lancamentos WHERE usuario_id = $1 AND apagado_em IS NULL AND pagamento IS NOT NULL
       ) x ORDER BY chave, quando DESC`,
      [uid],
    ),
  ]);
  const ultimo = new Map(pagamentos.rows.map((p) => [p.chave, p.pagamento]));
  return {
    grupos: GRUPOS.map((g) => ({
      id: g.id,
      nome: g.nome,
      tipoPadrao: g.tipo,
      tipo: trocas.get(g.id) ?? g.tipo,
      ultimoPagamento: ultimo.get(`g${g.id}`) ?? null,
    })),
    categorias: cats.rows.map((c) => ({
      id: c.id,
      grupo: c.grupo,
      nome: c.nome,
      tipoProprio: c.tipo,
      tipo: tipoEfetivo({ tipoCategoria: c.tipo, tipoGrupoUsuario: trocas.get(c.grupo), grupo: c.grupo }),
      ultimoPagamento: ultimo.get(`c${c.id}`) ?? null,
    })),
  };
}

function idNumerico(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new Erro(404, 'categoria não encontrada');
  return n;
}

const nomeRepetido = (e) => e?.code === '23505';

export const ROTAS_CATEGORIAS = {
  'GET categorias': async (_req, res, db, eu) => responder(res, 200, await listar(db, eu.id)),

  'POST categorias': async (req, res, db, eu) => {
    const corpo = await lerJson(req);
    if (!grupoExiste(corpo.grupo)) throw new Erro(400, 'grupo desconhecido');
    const nome = nomeCategoria(corpo.nome);
    const tipo = corpo.tipo === undefined ? null : tipoValido(corpo.tipo, { podeNulo: true });
    try {
      const r = await db.query(
        'INSERT INTO categorias (usuario_id, grupo, nome, tipo) VALUES ($1, $2, $3, $4) RETURNING id',
        [eu.id, corpo.grupo, nome, tipo],
      );
      const lista = await listar(db, eu.id);
      responder(res, 201, { categoria: lista.categorias.find((c) => c.id === r.rows[0].id) });
    } catch (e) {
      if (nomeRepetido(e)) throw new Erro(409, `você já tem a categoria "${nome}"`);
      throw e;
    }
  },

  'PATCH categorias/:id': async (req, res, db, eu, { id }) => {
    const cid = idNumerico(id);
    const corpo = await lerJson(req);
    const sets = [];
    const valores = [cid, eu.id];
    if (corpo.nome !== undefined) { valores.push(nomeCategoria(corpo.nome)); sets.push(`nome = $${valores.length}`); }
    if (corpo.grupo !== undefined) {
      if (!grupoExiste(corpo.grupo)) throw new Erro(400, 'grupo desconhecido');
      valores.push(corpo.grupo); sets.push(`grupo = $${valores.length}`);
    }
    if (corpo.tipo !== undefined) { valores.push(tipoValido(corpo.tipo, { podeNulo: true })); sets.push(`tipo = $${valores.length}`); }
    if (!sets.length) throw new Erro(400, 'nada pra mudar');
    try {
      const r = await db.query(
        `UPDATE categorias SET ${sets.join(', ')} WHERE id = $1 AND usuario_id = $2 AND apagada_em IS NULL RETURNING id, grupo`,
        valores,
      );
      if (!r.rows[0]) throw new Erro(404, 'categoria não encontrada');
      // mudou de grupo: os lançamentos dela vão junto
      if (corpo.grupo !== undefined) {
        await db.query('UPDATE lancamentos SET grupo = $3, atualizado_em = now() WHERE categoria_id = $1 AND usuario_id = $2', [cid, eu.id, corpo.grupo]);
      }
    } catch (e) {
      if (nomeRepetido(e)) throw new Erro(409, 'já existe uma categoria com esse nome');
      throw e;
    }
    const lista = await listar(db, eu.id);
    responder(res, 200, { categoria: lista.categorias.find((c) => c.id === cid) });
  },

  'DELETE categorias/:id': async (_req, res, db, eu, { id }) => {
    const cid = idNumerico(id);
    const r = await db.query(
      'UPDATE categorias SET apagada_em = now() WHERE id = $1 AND usuario_id = $2 AND apagada_em IS NULL RETURNING id',
      [cid, eu.id],
    );
    if (!r.rows[0]) throw new Erro(404, 'categoria não encontrada');
    // os lançamentos ficam no grupo; nada some
    await db.query('UPDATE lancamentos SET categoria_id = NULL, atualizado_em = now() WHERE categoria_id = $1 AND usuario_id = $2', [cid, eu.id]);
    responder(res, 200, { ok: true });
  },

  'PUT grupos/:id': async (req, res, db, eu, { id }) => {
    if (!grupoExiste(id)) throw new Erro(404, 'grupo desconhecido');
    const tipo = tipoValido((await lerJson(req)).tipo);
    if (tipo === PORID.get(id).tipo) {
      await db.query('DELETE FROM grupos_usuario WHERE usuario_id = $1 AND grupo = $2', [eu.id, id]);
    } else {
      await db.query(
        `INSERT INTO grupos_usuario (usuario_id, grupo, tipo) VALUES ($1, $2, $3)
         ON CONFLICT (usuario_id, grupo) DO UPDATE SET tipo = EXCLUDED.tipo`,
        [eu.id, id, tipo],
      );
    }
    responder(res, 200, { ok: true });
  },
};
