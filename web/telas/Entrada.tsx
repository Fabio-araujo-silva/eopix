import { useState } from 'react';
import { api, login, type Eu } from '../conta';

/** Sem login: só o Google. */
export function Entrar() {
  const erro = login.erro();
  return (
    <main className="tela centro">
      <h1 className="marca">eopix</h1>
      <p className="apoio">Abra, veja se o pão de queijo da tarde cabe no seu dia e toque no +.</p>
      <button className="botao principal" onClick={() => login.entrar()} disabled={!login.disponivel()}>
        Entrar com Google
      </button>
      {!login.disponivel() && <p className="aviso">O login não carregou. Confira a internet e recarregue.</p>}
      {erro && <p className="aviso">O login não terminou ({erro}). Tente de novo.</p>}
      <a className="link" href="/privacidade">Como seus dados são tratados</a>
    </main>
  );
}

/** Entrou com Google, mas o e-mail não está na lista. */
export function Fechado({ eu, aoPedir }: { eu: Eu; aoPedir: (eu: Eu) => void }) {
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const pediu = eu.acesso === 'pedido';

  async function pedir() {
    setEnviando(true);
    setFalha(null);
    try {
      const r = await api<{ acesso: Eu['acesso'] }>('pedir-acesso', { metodo: 'POST' });
      aoPedir({ ...eu, acesso: r.acesso });
    } catch (e) {
      setFalha(e instanceof Error ? e.message : 'não deu certo');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="tela centro">
      <h1 className="marca">eopix</h1>
      {pediu ? (
        <>
          <p>Pedido enviado.</p>
          <p className="apoio">Assim que o Fabio liberar <b>{eu.email}</b>, é só abrir o app de novo.</p>
        </>
      ) : (
        <>
          <p>O eopix ainda é fechado pra amigos.</p>
          <p className="apoio">Você entrou como <b>{eu.email}</b>. Peça acesso e o Fabio libera.</p>
          <button className="botao principal" onClick={pedir} disabled={enviando}>
            {enviando ? 'Enviando…' : 'Pedir acesso'}
          </button>
          {falha && <p className="aviso">{falha}</p>}
        </>
      )}
      <button className="botao" onClick={() => login.entrar(true)}>Entrar com outra conta</button>
    </main>
  );
}
