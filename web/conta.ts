// Login com Google da vitrine (window.FaLogin vem de fabio-araujo.vercel.app/login.js)
// e as chamadas pra nossa API com o token.

type FaUsuario = { email: string; nome?: string; foto?: string; sub: string };
type FaLoginApi = {
  erro: string | null;
  usuario(): FaUsuario | null;
  entrar(op?: { trocar?: boolean }): void;
  sair(op?: { tudo?: boolean }): void;
  fetch(url: string, init?: RequestInit): Promise<Response>;
};

declare global {
  interface Window { FaLogin?: FaLoginApi }
}

export type Acesso = 'liberado' | 'pedido' | 'fechado';
export type Eu = {
  email: string;
  nome: string | null;
  foto: string | null;
  admin: boolean;
  acesso: Acesso;
  /** já passou pela primeira entrada (ou pulou) */
  comecou: boolean;
  /** quanto quer gastar de escolha no mês; null = ainda não sabe */
  tetoEscolhaCentavos: number | null;
};

export const login = {
  disponivel: () => !!window.FaLogin,
  erro: () => window.FaLogin?.erro ?? null,
  usuario: () => window.FaLogin?.usuario() ?? null,
  entrar: (trocar = false) => window.FaLogin?.entrar({ trocar }),
  sair: () => window.FaLogin?.sair(),
};

export class ErroApi extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

export async function api<T>(caminho: string, init?: { metodo?: string; json?: unknown }): Promise<T> {
  if (!window.FaLogin) throw new ErroApi(0, 'o login da vitrine não carregou');
  const r = await window.FaLogin.fetch(`/api/${caminho}`, {
    method: init?.metodo ?? 'GET',
    headers: init?.json !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : undefined,
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, corpo.erro ?? `erro ${r.status}`);
  return corpo as T;
}
