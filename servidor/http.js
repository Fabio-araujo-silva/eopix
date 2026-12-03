// Peças comuns das rotas: erro com status, resposta JSON, leitura do corpo e casamento de rotas.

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

/**
 * Rotas como 'GET lancamentos/:id' ou 'POST lancamentos/:id/restaurar'.
 * Devolve { fn, params } da primeira que casar, ou null.
 */
export function casarRota(rotas, metodo, caminho) {
  const partes = caminho.split('/');
  for (const [chave, fn] of Object.entries(rotas)) {
    const [m, padrao] = chave.split(' ');
    if (m !== metodo) continue;
    const pp = padrao.split('/');
    if (pp.length !== partes.length) continue;
    const params = {};
    if (pp.every((p, i) => (p.startsWith(':') ? ((params[p.slice(1)] = partes[i]), partes[i] !== '') : p === partes[i]))) return { fn, params };
  }
  return null;
}
