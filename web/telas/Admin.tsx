import { useCallback, useEffect, useState } from 'react';
import { api } from '../conta';

type Painel = {
  admins: string[];
  pessoas: { email: string; nome: string | null; adicionado_em: string; ultimo_acesso: string | null }[];
  pedidos: { email: string; nome: string | null; pedido_em: string }[];
};

const quando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca entrou';

/** Allowlist: só e-mails, pedidos e último uso. Nenhum gasto de ninguém aparece aqui. */
export function Admin() {
  const [painel, setPainel] = useState<Painel | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [novo, setNovo] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(() => {
    api<Painel>('admin').then(setPainel).catch((e) => setFalha(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  async function acao(rota: 'liberar' | 'recusar' | 'remover', email: string) {
    setOcupado(email);
    setFalha(null);
    try {
      await api(`admin/${rota}`, { metodo: 'POST', json: { email } });
      if (rota === 'liberar' && email === novo.trim()) setNovo('');
      carregar();
    } catch (e) {
      setFalha(e instanceof Error ? e.message : 'falhou');
    } finally {
      setOcupado(null);
    }
  }

  return (
    <main className="tela">
      <header className="topo">
        <a className="marca pequena" href="/">eopix</a>
        <span className="apoio">Admin</span>
      </header>
      {falha && <p className="aviso">{falha}</p>}
      {!painel ? (
        !falha && <p className="apoio">Carregando…</p>
      ) : (
        <>
          <section className="bloco">
            <h2>Pedidos de acesso</h2>
            {painel.pedidos.length === 0 && <p className="apoio">Nenhum pedido.</p>}
            {painel.pedidos.map((p) => (
              <div className="linha" key={p.email}>
                <div>
                  <div>{p.nome ?? p.email}</div>
                  <div className="apoio pequeno">{p.email} · pediu {quando(p.pedido_em)}</div>
                </div>
                <div className="acoes">
                  <button className="botao pequeno principal" disabled={ocupado === p.email} onClick={() => acao('liberar', p.email)}>Liberar</button>
                  <button className="botao pequeno" disabled={ocupado === p.email} onClick={() => acao('recusar', p.email)}>Recusar</button>
                </div>
              </div>
            ))}
          </section>

          <section className="bloco">
            <h2>Liberar um e-mail</h2>
            <form className="linha" onSubmit={(e) => { e.preventDefault(); if (novo.trim()) acao('liberar', novo.trim()); }}>
              <input className="campo" type="email" placeholder="amigo@gmail.com" value={novo} onChange={(e) => setNovo(e.target.value)} required />
              <button className="botao pequeno principal" disabled={!!ocupado}>Liberar</button>
            </form>
          </section>

          <section className="bloco">
            <h2>Quem tem acesso</h2>
            {painel.admins.map((email) => (
              <div className="linha" key={`admin-${email}`}>
                <div>
                  <div>{email}</div>
                  <div className="apoio pequeno">admin (pela variável EOPIX_ADMINS)</div>
                </div>
              </div>
            ))}
            {painel.pessoas.map((p) => (
              <div className="linha" key={p.email}>
                <div>
                  <div>{p.nome ?? p.email}</div>
                  <div className="apoio pequeno">{p.email} · último uso: {quando(p.ultimo_acesso)}</div>
                </div>
                <button className="botao pequeno" disabled={ocupado === p.email} onClick={() => acao('remover', p.email)}>Remover</button>
              </div>
            ))}
          </section>
          <p className="apoio pequeno">Daqui não dá pra ver gasto de ninguém. Cada pessoa só enxerga os próprios dados.</p>
        </>
      )}
    </main>
  );
}
