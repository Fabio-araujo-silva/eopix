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
