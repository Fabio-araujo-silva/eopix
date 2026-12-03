// Lançamentos (o "+"). Regras em docs/regras-de-negocio.md (03/12/2026).
//
//   GET    /api/lancamentos?de=AAAA-MM-DD&ate=AAAA-MM-DD   (padrão: o mês atual, no fuso de São Paulo)
//          → { de, ate, lancamentos, totais: { total, escolha, essencial, porGrupo, porCategoria } }
//   PUT    /api/lancamentos/:id   { valorCentavos, descricao, quando, categoriaId? | grupo?, pagamento?, origem? }
//          cria ou edita; o id nasce no aparelho, então reenviar não duplica
//   DELETE /api/lancamentos/:id   some na hora (fica 30 dias guardado pro "desfazer")
//   POST   /api/lancamentos/:id/restaurar
import { Erro, lerJson, responder } from './http.js';
import { grupoExiste, gruposDoUsuario, tipoEfetivo } from './categorias.js';

export const FUSO = 'America/Sao_Paulo';
export const PAGAMENTOS = ['pix', 'debito', 'credito', 'dinheiro'];
export const ORIGENS = ['manual', 'habito']; // 'habito' = o + de 1 toque
export const DESCRICAO_MAX = 70;
export const VALOR_MAX = 100_000_000; // R$ 1 milhão: acima disso é erro de digitação
export const DIAS_GUARDADO = 30;
export const PERIODO_MAX_DIAS = 366;
const FOLGA_FUTURO_MS = 5 * 60_000; // relógio do celular um pouco adiantado
const ID = /^[a-z0-9-]{8,64}$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** AAAA-MM-DD do instante, no fuso de São Paulo. */
export function diaEmSP(instante = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(instante));
}

/** Período pedido, ou o mês atual. Datas em São Paulo, ambas inclusivas. */
export function periodo(de, ate, agora = new Date()) {
  const hoje = diaEmSP(agora);
  const d = de ?? `${hoje.slice(0, 8)}01`;
  const a = ate ?? hoje;
  if (!DIA.test(d) || !DIA.test(a) || Number.isNaN(Date.parse(d)) || Number.isNaN(Date.parse(a))) throw new Erro(400, 'datas no formato AAAA-MM-DD');
  if (d > a) throw new Erro(400, 'o início vem antes do fim');
  if ((Date.parse(a) - Date.parse(d)) / 86_400_000 > PERIODO_MAX_DIAS) throw new Erro(400, 'o período não pode passar de 12 meses');
  return { de: d, ate: a };
}

/** Confere o que veio do aparelho. Não sabe de banco: grupo/categoria são conferidos depois. */
export function validarLancamento(corpo, agora = new Date()) {
  const valor = corpo?.valorCentavos;
  if (!Number.isInteger(valor) || valor <= 0) throw new Erro(400, 'o valor tem que ser maior que zero');
  if (valor > VALOR_MAX) throw new Erro(400, 'valor alto demais');
  const descricao = String(corpo.descricao ?? '').replace(/\s+/g, ' ').trim();
  if (!descricao) throw new Erro(400, 'escreva o que foi');
  if (descricao.length > DESCRICAO_MAX) throw new Erro(400, `descrição com até ${DESCRICAO_MAX} letras`);
  const quando = new Date(corpo.quando);
  if (typeof corpo.quando !== 'string' || Number.isNaN(quando.getTime())) throw new Erro(400, 'data inválida');
  if (quando.getTime() > agora.getTime() + FOLGA_FUTURO_MS) throw new Erro(400, 'a data não pode ser no futuro');
  const pagamento = corpo.pagamento ?? null;
  if (pagamento !== null && !PAGAMENTOS.includes(pagamento)) throw new Erro(400, 'forma de pagamento desconhecida');
  const categoriaId = corpo.categoriaId ?? null;
  if (categoriaId !== null && (!Number.isInteger(categoriaId) || categoriaId <= 0)) throw new Erro(400, 'categoria inválida');
  if (categoriaId === null && !grupoExiste(corpo.grupo)) throw new Erro(400, 'escolha a categoria');
  const origem = corpo.origem ?? 'manual';
  if (!ORIGENS.includes(origem)) throw new Erro(400, 'origem desconhecida');
  return { valorCentavos: valor, descricao, quando, pagamento, categoriaId, grupo: categoriaId === null ? corpo.grupo : null, origem };
}

const publico = (l) => ({
  id: l.id,
  valorCentavos: l.valor_centavos,
  descricao: l.descricao,
  grupo: l.grupo,
  categoriaId: l.categoria_id,
  quando: l.quando,
  pagamento: l.pagamento,
  origem: l.origem,
});

function idValido(id) {
  if (!ID.test(id)) throw new Erro(404, 'lançamento não encontrado');
  return id;
}

export const ROTAS_LANCAMENTOS = {
  'GET lancamentos': async (_req, res, db, eu, _p, busca) => {
    const { de, ate } = periodo(busca.get('de') ?? undefined, busca.get('ate') ?? undefined);
    // o que passou dos 30 dias na "lixeira" some de vez
    await db.query(`DELETE FROM lancamentos WHERE usuario_id = $1 AND apagado_em < now() - interval '${DIAS_GUARDADO} days'`, [eu.id]);
    const [r, trocas, cats] = await Promise.all([
      db.query(
        `SELECT id, valor_centavos, descricao, grupo, categoria_id, quando, pagamento, origem
           FROM lancamentos
          WHERE usuario_id = $1 AND apagado_em IS NULL
            AND quando >= ($2::date)::timestamp AT TIME ZONE '${FUSO}'
            AND quando < ($3::date + 1)::timestamp AT TIME ZONE '${FUSO}'
          ORDER BY quando DESC, criado_em DESC`,
        [eu.id, de, ate],
      ),
      gruposDoUsuario(db, eu.id),
      db.query('SELECT id, tipo FROM categorias WHERE usuario_id = $1', [eu.id]),
    ]);
    const tipoCat = new Map(cats.rows.map((c) => [c.id, c.tipo]));
    const totais = { total: 0, escolha: 0, essencial: 0, porGrupo: {}, porCategoria: {} };
    for (const l of r.rows) {
      const v = l.valor_centavos;
      totais.total += v;
      totais[tipoEfetivo({ tipoCategoria: tipoCat.get(l.categoria_id), tipoGrupoUsuario: trocas.get(l.grupo), grupo: l.grupo })] += v;
      totais.porGrupo[l.grupo] = (totais.porGrupo[l.grupo] ?? 0) + v;
      if (l.categoria_id) totais.porCategoria[l.categoria_id] = (totais.porCategoria[l.categoria_id] ?? 0) + v;
    }
    responder(res, 200, { de, ate, lancamentos: r.rows.map(publico), totais });
  },

  'PUT lancamentos/:id': async (req, res, db, eu, { id }) => {
    idValido(id);
    const l = validarLancamento(await lerJson(req));
    let grupo = l.grupo;
    if (l.categoriaId !== null) {
      const c = await db.query('SELECT grupo FROM categorias WHERE id = $1 AND usuario_id = $2 AND apagada_em IS NULL', [l.categoriaId, eu.id]);
      if (!c.rows[0]) throw new Erro(400, 'categoria não encontrada');
      grupo = c.rows[0].grupo;
    }
    const r = await db.query(
      `INSERT INTO lancamentos (id, usuario_id, valor_centavos, descricao, grupo, categoria_id, quando, pagamento, origem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET valor_centavos = EXCLUDED.valor_centavos, descricao = EXCLUDED.descricao,
         grupo = EXCLUDED.grupo, categoria_id = EXCLUDED.categoria_id, quando = EXCLUDED.quando,
         pagamento = EXCLUDED.pagamento, atualizado_em = now()
       WHERE lancamentos.usuario_id = EXCLUDED.usuario_id
       RETURNING id, valor_centavos, descricao, grupo, categoria_id, quando, pagamento, origem`,
      [id, eu.id, l.valorCentavos, l.descricao, grupo, l.categoriaId, l.quando, l.pagamento, l.origem],
    );
    if (!r.rows[0]) throw new Erro(404, 'lançamento não encontrado');
    responder(res, 200, { lancamento: publico(r.rows[0]) });
  },

  'DELETE lancamentos/:id': async (_req, res, db, eu, { id }) => {
    idValido(id);
    const r = await db.query(
      'UPDATE lancamentos SET apagado_em = now() WHERE id = $1 AND usuario_id = $2 AND apagado_em IS NULL RETURNING id',
      [id, eu.id],
    );
    if (!r.rows[0]) throw new Erro(404, 'lançamento não encontrado');
    responder(res, 200, { ok: true, guardadoPorDias: DIAS_GUARDADO });
  },

  'POST lancamentos/:id/restaurar': async (_req, res, db, eu, { id }) => {
    idValido(id);
    const r = await db.query(
      'UPDATE lancamentos SET apagado_em = NULL WHERE id = $1 AND usuario_id = $2 AND apagado_em IS NOT NULL RETURNING id',
      [id, eu.id],
    );
    if (!r.rows[0]) throw new Erro(404, 'não dá mais pra desfazer');
    responder(res, 200, { ok: true });
  },
};
