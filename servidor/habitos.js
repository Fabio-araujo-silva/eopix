// Hábitos. Regras em docs/regras-de-negocio.md (03/12/2026).
//
//   GET    /api/habitos           → { habitos: [...], sugestoes: [...] }
//          sugestoes = o que o app percebeu sozinho e ainda não virou hábito nem foi recusado
//   POST   /api/habitos           { nome, grupo?, categoriaId?, horaMinutos?, valorCentavos?, metaSemana?, origem }
//   PATCH  /api/habitos/:id       { horaMinutos?, valorCentavos?, metaSemana?, pausado? }
//   DELETE /api/habitos/:id       encerra (os lançamentos ficam)
//   POST   /api/habitos/recusar   { chave }   "foi só uma vez": não pergunta de novo por 30 dias
//
// Um hábito é de uma categoria sua (chave "c<id>") ou de um grupo fixo (chave "g<grupo>").
// Tudo que é número (hora típica, valor de sempre, vezes na semana) sai dos seus lançamentos;
// o que você informou só vale enquanto não há dado.
import { Erro, lerJson, responder } from './http.js';
import { GRUPOS, grupoExiste, nomeCategoria } from './categorias.js';
import { FUSO, VALOR_MAX, diaEmSP } from './lancamentos.js';

export const JANELA_MIN = 60; // o + de 1 toque aparece de 1 h antes a 1 h depois
export const DETECTAR_DIAS = 14;
export const DETECTAR_VEZES = 3; // em dias diferentes
export const HISTORICO_DIAS = 60;
export const VALOR_ULTIMOS = 10; // o valor de sempre = mediana das últimas 10 vezes
export const RECUSA_DIAS = 30;
export const META_MAX = 21;
const DIA_MS = 86_400_000;
const NOME_GRUPO = new Map(GRUPOS.map((g) => [g.id, g.nome]));

const horaSP = new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Minutos desde a meia-noite, no relógio de São Paulo. */
export function minutosEmSP(instante) {
  const [h, m] = horaSP.format(new Date(instante)).split(':').map(Number);
  return h * 60 + m;
}

/** Distância entre dois horários do dia, dando a volta na meia-noite. */
export function distanciaMin(a, b) {
  const d = Math.abs(a - b) % 1440;
  return Math.min(d, 1440 - d);
}

/** Mediana inteira (centavos, minutos). Nada → null. */
export function mediana(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** AAAA-MM-DD da segunda-feira da semana, em São Paulo (a semana da meta vai de segunda a domingo). */
export function inicioDaSemana(agora = new Date()) {
  const [a, m, d] = diaEmSP(agora).split('-').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d));
  const voltar = (dia.getUTCDay() + 6) % 7; // domingo volta 6
  return new Date(dia.getTime() - voltar * DIA_MS).toISOString().slice(0, 10);
}

export const chaveDe = ({ categoriaId, grupo }) => (categoriaId ? `c${categoriaId}` : `g${grupo}`);

/** O maior grupo de lançamentos a até 1 h um do outro: a "hora do hábito". */
export function agrupamentoNoHorario(lancs) {
  let melhor = [];
  for (const centro of lancs) {
    const c = minutosEmSP(centro.quando);
    const perto = lancs.filter((l) => distanciaMin(minutosEmSP(l.quando), c) <= JANELA_MIN);
    if (perto.length > melhor.length) melhor = perto;
  }
  return melhor;
}

const diasDiferentes = (lancs) => new Set(lancs.map((l) => diaEmSP(l.quando))).size;

/** Hora típica dos lançamentos que caíram juntos (mediana, sem atravessar a meia-noite). */
function horaTipica(perto) {
  return mediana(perto.map((l) => minutosEmSP(l.quando)));
}

/**
 * O que o app percebeu sozinho: a mesma categoria em 3 dias diferentes nas últimas 2 semanas,
 * a até 1 h da mesma hora. `ignorar` = chaves que já são hábito ou foram recusadas.
 * `lancs` = [{ categoriaId, grupo, quando, valorCentavos, descricao }].
 */
export function detectar(lancs, agora = new Date(), ignorar = new Set()) {
  const desde = agora.getTime() - DETECTAR_DIAS * DIA_MS;
  const porChave = new Map();
  for (const l of lancs) {
    if (new Date(l.quando).getTime() < desde) continue;
    const k = chaveDe(l);
    if (ignorar.has(k)) continue;
    porChave.set(k, [...(porChave.get(k) ?? []), l]);
  }
  const achados = [];
  for (const [chave, ls] of porChave) {
    if (diasDiferentes(ls) < DETECTAR_VEZES) continue;
    const perto = agrupamentoNoHorario(ls);
    if (diasDiferentes(perto) < DETECTAR_VEZES) continue;
    achados.push({
      chave,
      categoriaId: ls[0].categoriaId ?? null,
      grupo: ls[0].grupo,
      vezes: diasDiferentes(perto),
      horaMinutos: horaTipica(perto),
      valorCentavos: mediana(perto.map((l) => l.valorCentavos)),
      descricao: maisComum(perto.map((l) => l.descricao)),
    });
  }
  return achados.sort((a, b) => b.vezes - a.vezes);
}

function maisComum(textos) {
  const n = new Map();
  for (const t of textos) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Os números de um hábito. `lancs` = os da chave dele nos últimos 60 dias, do mais novo ao mais velho.
 * Com 3+ vezes, a hora sai dos dados; o valor sai dos dados desde a primeira vez.
 */
export function resumoHabito(h, lancs, agora = new Date()) {
  const perto = lancs.length >= DETECTAR_VEZES ? agrupamentoNoHorario(lancs) : [];
  const horaMinutos = perto.length >= DETECTAR_VEZES ? horaTipica(perto) : (h.horaMinutos ?? null);
  const valorCentavos = lancs.length ? mediana(lancs.slice(0, VALOR_ULTIMOS).map((l) => l.valorCentavos)) : (h.valorCentavos ?? null);
  const semana = inicioDaSemana(agora);
  const hoje = diaEmSP(agora);
  const agoraMin = minutosEmSP(agora);
  // positivo = a hora já passou; o + de 1 toque prefere o que já passou no empate
  const atraso = horaMinutos === null ? null : ((agoraMin - horaMinutos + 2160) % 1440) - 720;
  return {
    horaMinutos,
    horaDosDados: perto.length >= DETECTAR_VEZES,
    valorCentavos,
    valorDosDados: lancs.length > 0,
    vezesSemana: lancs.filter((l) => diaEmSP(l.quando) >= semana).length,
    hojeVezes: lancs.filter((l) => diaEmSP(l.quando) === hoje).length,
    atrasoMin: atraso,
    naJanela: !h.pausado && atraso !== null && Math.abs(atraso) <= JANELA_MIN,
    ultimoEm: lancs[0]?.quando ?? null,
  };
}

// ---- validação ----

function horaValida(v) {
  if (v === null) return null;
  if (!Number.isInteger(v) || v < 0 || v > 1439) throw new Erro(400, 'horário inválido');
  return v;
}
function valorValido(v) {
  if (v === null) return null;
  if (!Number.isInteger(v) || v <= 0 || v > VALOR_MAX) throw new Erro(400, 'o valor tem que ser maior que zero');
  return v;
}
function metaValida(v) {
  if (v === null) return null;
  if (!Number.isInteger(v) || v < 1 || v > META_MAX) throw new Erro(400, `meta de 1 a ${META_MAX} vezes por semana`);
  return v;
}

// ---- banco ----

const camel = (l) => ({ categoriaId: l.categoria_id, grupo: l.grupo, quando: l.quando, valorCentavos: l.valor_centavos, descricao: l.descricao });

async function carregar(db, uid) {
  const [hs, ls, rec] = await Promise.all([
    db.query(
      `SELECT h.id, h.nome, h.grupo, h.categoria_id, h.hora_minutos, h.valor_centavos, h.meta_semana, h.origem,
              h.pausado_em, c.nome AS cat_nome, c.grupo AS cat_grupo, c.apagada_em AS cat_apagada
         FROM habitos h LEFT JOIN categorias c ON c.id = h.categoria_id
        WHERE h.usuario_id = $1 AND h.encerrado_em IS NULL
        ORDER BY h.criado_em`,
      [uid],
    ),
    db.query(
      `SELECT categoria_id, grupo, quando, valor_centavos, descricao FROM lancamentos
        WHERE usuario_id = $1 AND apagado_em IS NULL AND quando >= now() - interval '${HISTORICO_DIAS} days'
        ORDER BY quando DESC`,
      [uid],
    ),
    db.query(`SELECT chave FROM habitos_recusados WHERE usuario_id = $1 AND recusado_em > now() - interval '${RECUSA_DIAS} days'`, [uid]),
  ]);
  return { habitos: hs.rows, lancs: ls.rows.map(camel), recusados: rec.rows.map((r) => r.chave) };
}

export async function listarHabitos(db, uid, agora = new Date()) {
  const { habitos, lancs, recusados } = await carregar(db, uid);
  const porChave = new Map();
  for (const l of lancs) porChave.set(chaveDe(l), [...(porChave.get(chaveDe(l)) ?? []), l]);
  const lista = habitos.map((h) => {
    // categoria apagada: o hábito continua no grupo
    const categoriaId = h.categoria_id && !h.cat_apagada ? h.categoria_id : null;
    const grupo = categoriaId ? h.cat_grupo : h.grupo;
    const chave = chaveDe({ categoriaId: h.categoria_id, grupo });
    const base = { horaMinutos: h.hora_minutos, valorCentavos: h.valor_centavos, pausado: !!h.pausado_em };
    return {
      id: h.id,
      chave,
      nome: (categoriaId && h.cat_nome) || h.nome,
      grupo,
      categoriaId,
      origem: h.origem,
      metaSemana: h.meta_semana,
      pausado: !!h.pausado_em,
      horaInformada: h.hora_minutos,
      valorInformado: h.valor_centavos,
      ...resumoHabito(base, porChave.get(chave) ?? [], agora),
    };
  });
  const ignorar = new Set([...lista.map((h) => h.chave), ...recusados]);
  const cats = new Map(
    (await db.query('SELECT id, nome FROM categorias WHERE usuario_id = $1 AND apagada_em IS NULL', [uid])).rows.map((c) => [c.id, c.nome]),
  );
  const sugestoes = detectar(lancs, agora, ignorar).map((s) => ({
    ...s,
    nome: (s.categoriaId && cats.get(s.categoriaId)) || s.descricao || NOME_GRUPO.get(s.grupo),
  }));
  return { habitos: lista, sugestoes };
}

async function doUsuario(db, uid, id) {
  if (!/^\d{1,9}$/.test(id)) throw new Erro(404, 'hábito não encontrado');
  const r = await db.query('SELECT id FROM habitos WHERE id = $1 AND usuario_id = $2 AND encerrado_em IS NULL', [Number(id), uid]);
  if (!r.rows[0]) throw new Erro(404, 'hábito não encontrado');
  return Number(id);
}

export const ROTAS_HABITOS = {
  'GET habitos': async (_req, res, db, eu) => {
    responder(res, 200, await listarHabitos(db, eu.id));
  },

  'POST habitos': async (req, res, db, eu) => {
    const c = await lerJson(req);
    const origem = c.origem === 'detectado' ? 'detectado' : 'cadastrado';
    const horaMinutos = horaValida(c.horaMinutos ?? null);
    const valorCentavos = valorValido(c.valorCentavos ?? null);
    const metaSemana = metaValida(c.metaSemana ?? null);
    let categoriaId = c.categoriaId ?? null;
    let grupo = c.grupo ?? null;
    let nome;
    if (categoriaId !== null) {
      if (!Number.isInteger(categoriaId)) throw new Erro(400, 'categoria inválida');
      const r = await db.query('SELECT nome, grupo FROM categorias WHERE id = $1 AND usuario_id = $2 AND apagada_em IS NULL', [categoriaId, eu.id]);
      if (!r.rows[0]) throw new Erro(400, 'categoria não encontrada');
      ({ nome, grupo } = r.rows[0]);
    } else {
      if (!grupoExiste(grupo)) throw new Erro(400, 'escolha o grupo');
      if (origem === 'cadastrado') {
        // "Pão de queijo" vira (ou reaproveita) uma categoria sua: é ela que o + usa
        nome = nomeCategoria(c.nome);
        const achou = await db.query('SELECT id, grupo FROM categorias WHERE usuario_id = $1 AND lower(nome) = lower($2) AND apagada_em IS NULL', [eu.id, nome]);
        if (achou.rows[0]) ({ id: categoriaId, grupo } = achou.rows[0]);
        else categoriaId = (await db.query('INSERT INTO categorias (usuario_id, grupo, nome) VALUES ($1, $2, $3) RETURNING id', [eu.id, grupo, nome])).rows[0].id;
      } else {
        nome = nomeCategoria(c.nome ?? NOME_GRUPO.get(grupo));
      }
    }
    const r = await db.query(
      `INSERT INTO habitos (usuario_id, nome, grupo, categoria_id, hora_minutos, valor_centavos, meta_semana, origem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT DO NOTHING RETURNING id`,
      [eu.id, nome, grupo, categoriaId, horaMinutos, valorCentavos, metaSemana, origem],
    );
    if (!r.rows[0]) throw new Erro(409, 'esse hábito já existe');
    await db.query('DELETE FROM habitos_recusados WHERE usuario_id = $1 AND chave = $2', [eu.id, chaveDe({ categoriaId, grupo })]);
    responder(res, 201, { id: r.rows[0].id });
  },

  'PATCH habitos/:id': async (req, res, db, eu, { id }) => {
    const hid = await doUsuario(db, eu.id, id);
    const c = await lerJson(req);
    const sets = [];
    const vals = [];
    const por = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    if ('horaMinutos' in c) por('hora_minutos', horaValida(c.horaMinutos));
    if ('valorCentavos' in c) por('valor_centavos', valorValido(c.valorCentavos));
    if ('metaSemana' in c) por('meta_semana', metaValida(c.metaSemana));
    if ('pausado' in c) sets.push(c.pausado ? 'pausado_em = coalesce(pausado_em, now())' : 'pausado_em = NULL');
    if (!sets.length) throw new Erro(400, 'nada pra mudar');
    vals.push(hid);
    await db.query(`UPDATE habitos SET ${sets.join(', ')}, atualizado_em = now() WHERE id = $${vals.length}`, vals);
    responder(res, 200, { ok: true });
  },

  'DELETE habitos/:id': async (_req, res, db, eu, { id }) => {
    const hid = await doUsuario(db, eu.id, id);
    await db.query('UPDATE habitos SET encerrado_em = now(), atualizado_em = now() WHERE id = $1', [hid]);
    responder(res, 200, { ok: true });
  },

  'POST habitos/recusar': async (req, res, db, eu) => {
    const { chave } = await lerJson(req);
    if (typeof chave !== 'string' || !/^(c\d{1,9}|g[a-z]{2,20})$/.test(chave)) throw new Erro(400, 'chave inválida');
    await db.query(
      `INSERT INTO habitos_recusados (usuario_id, chave) VALUES ($1, $2)
       ON CONFLICT (usuario_id, chave) DO UPDATE SET recusado_em = now()`,
      [eu.id, chave],
    );
    responder(res, 200, { ok: true, perguntaDeNovoEmDias: RECUSA_DIAS });
  },
};
