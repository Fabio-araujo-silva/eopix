// Postgres (Neon em produção; PGlite em memória no desenvolvimento e nos testes).
// A migração roda sozinha na primeira consulta e só cria o que falta.
import pg from 'pg';

pg.types.setTypeParser(20, (v) => Number(v)); // BIGINT/COUNT(*) como número

export const MIGRACAO = `
CREATE TABLE IF NOT EXISTS usuarios (
  id SERIAL PRIMARY KEY,
  sub TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  nome TEXT,
  foto TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_acesso TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS usuarios_email ON usuarios(email);

-- Quem pode usar o app. Só o admin mexe aqui.
CREATE TABLE IF NOT EXISTS allowlist (
  email TEXT PRIMARY KEY,
  adicionado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Quem entrou com Google, não estava na lista e tocou em "pedir acesso".
CREATE TABLE IF NOT EXISTS pedidos_acesso (
  email TEXT PRIMARY KEY,
  nome TEXT,
  pedido_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Troca de escolha/essencial de um grupo fixo, só pra essa pessoa.
CREATE TABLE IF NOT EXISTS grupos_usuario (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  grupo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('escolha', 'essencial')),
  PRIMARY KEY (usuario_id, grupo)
);

-- Categorias próprias, dentro de um grupo fixo. tipo NULL = igual ao do grupo.
CREATE TABLE IF NOT EXISTS categorias (
  id SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  grupo TEXT NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT CHECK (tipo IN ('escolha', 'essencial')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  apagada_em TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS categorias_nome ON categorias(usuario_id, lower(nome)) WHERE apagada_em IS NULL;

-- Cada gasto. O id nasce no aparelho: reenviar não duplica.
CREATE TABLE IF NOT EXISTS lancamentos (
  id TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos > 0),
  descricao TEXT NOT NULL,
  grupo TEXT NOT NULL,
  categoria_id INTEGER REFERENCES categorias(id),
  quando TIMESTAMPTZ NOT NULL,
  pagamento TEXT CHECK (pagamento IN ('pix', 'debito', 'credito', 'dinheiro')),
  origem TEXT NOT NULL DEFAULT 'manual',
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  apagado_em TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS lancamentos_usuario_quando ON lancamentos(usuario_id, quando DESC);

-- Primeira entrada e teto do mês pra gasto de escolha (NULL = ainda não sei).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS comecou_em TIMESTAMPTZ;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS teto_escolha_centavos BIGINT CHECK (teto_escolha_centavos > 0);

-- Hábitos: de uma categoria sua ou de um grupo fixo. Hora e valor informados valem até haver dado.
CREATE TABLE IF NOT EXISTS habitos (
  id SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  grupo TEXT NOT NULL,
  categoria_id INTEGER REFERENCES categorias(id),
  hora_minutos SMALLINT CHECK (hora_minutos BETWEEN 0 AND 1439),
  valor_centavos BIGINT CHECK (valor_centavos > 0),
  meta_semana SMALLINT CHECK (meta_semana BETWEEN 1 AND 21),
  origem TEXT NOT NULL CHECK (origem IN ('detectado', 'cadastrado')),
  pausado_em TIMESTAMPTZ,
  encerrado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS habitos_chave ON habitos(usuario_id, (coalesce('c' || categoria_id, 'g' || grupo))) WHERE encerrado_em IS NULL;

-- "Foi só uma vez": o app não pergunta de novo por um tempo.
CREATE TABLE IF NOT EXISTS habitos_recusados (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  chave TEXT NOT NULL,
  recusado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, chave)
);
`;

let pool = null;
let pronto = null;

export function banco() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada');
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.EOPIX_PG_CONEXOES) || 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: /sslmode=disable/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: true },
  });
  pronto ??= migrar(pool).catch((e) => { pronto = null; throw e; });
  return pronto.then(() => pool);
}

// Duas funções da Vercel acordando juntas não migram ao mesmo tempo.
const TRAVA_MIGRACAO = 7_310_001;
async function migrar(p) {
  const c = await p.connect();
  try {
    await c.query('SELECT pg_advisory_lock($1)', [TRAVA_MIGRACAO]);
    await c.query(MIGRACAO);
  } finally {
    await c.query('SELECT pg_advisory_unlock($1)', [TRAVA_MIGRACAO]).catch(() => {});
    c.release();
  }
}

/** Fecha o pool (testes e servidor local). */
export async function fecharBanco() {
  const p = pool;
  pool = null;
  pronto = null;
  await p?.end().catch(() => {});
}
