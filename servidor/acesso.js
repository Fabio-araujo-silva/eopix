// Regras de quem entra no eopix (decididas com o Fabio em 03/12/2026):
//  - só se entra com Google (login da vitrine fabio-araujo);
//  - só o admin põe e tira gente da allowlist;
//  - quem não está na lista vê "app fechado" e pode pedir acesso;
//  - o admin nunca vê gasto de ninguém: no painel só aparecem e-mails, pedidos e último uso.

/** E-mail comparável: sem espaços e em minúsculas. */
export function normalizarEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function emailValido(email) {
  return EMAIL.test(normalizarEmail(email)) && normalizarEmail(email).length <= 254;
}

/** Admins vêm da variável EOPIX_ADMINS (e-mails separados por vírgula), nunca do banco. */
export function admins(env = process.env) {
  return new Set(String(env.EOPIX_ADMINS ?? '').split(',').map(normalizarEmail).filter(Boolean));
}

export function ehAdmin(email, env = process.env) {
  return admins(env).has(normalizarEmail(email));
}

/**
 * Situação de uma pessoa:
 *  'liberado' → admin ou na allowlist;
 *  'pedido'   → pediu acesso e está esperando;
 *  'fechado'  → nem um nem outro.
 */
export function situacao({ admin, naLista, pediu }) {
  if (admin || naLista) return 'liberado';
  return pediu ? 'pedido' : 'fechado';
}
