import { useEffect, useState } from 'react';
import { api, ErroApi, login, type Eu } from './conta';
import { Entrar, Fechado } from './telas/Entrada';
import { Admin } from './telas/Admin';
import { Privacidade } from './telas/Privacidade';

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'sem-login' }
  | { tipo: 'falha'; msg: string }
  | { tipo: 'ok'; eu: Eu };

export function App() {
  if (location.pathname === '/privacidade') return <Privacidade />;
  return <Conta />;
}

function Conta() {
  const [estado, setEstado] = useState<Estado>(() => (login.usuario() ? { tipo: 'carregando' } : { tipo: 'sem-login' }));

  useEffect(() => {
    if (estado.tipo !== 'carregando') return;
    api<Eu>('eu')
      .then((eu) => setEstado({ tipo: 'ok', eu }))
      .catch((e) => {
        if (e instanceof ErroApi && e.status === 401) {
          login.sair();
          setEstado({ tipo: 'sem-login' });
        } else setEstado({ tipo: 'falha', msg: e instanceof Error ? e.message : 'falhou' });
      });
  }, [estado.tipo]);

  if (estado.tipo === 'sem-login') return <Entrar />;
  if (estado.tipo === 'carregando') return <main className="tela centro"><p className="apoio">Abrindo…</p></main>;
  if (estado.tipo === 'falha')
    return (
      <main className="tela centro">
        <p>Não consegui falar com o servidor.</p>
        <p className="apoio">{estado.msg}</p>
        <button className="botao" onClick={() => setEstado({ tipo: 'carregando' })}>Tentar de novo</button>
      </main>
    );

  const { eu } = estado;
  if (eu.acesso !== 'liberado') return <Fechado eu={eu} aoPedir={(novo) => setEstado({ tipo: 'ok', eu: novo })} />;
  if (location.pathname === '/admin' && eu.admin) return <Admin />;

  return (
    <main className="tela">
      <header className="topo">
        <span className="marca pequena">eopix</span>
        {eu.admin && <a className="link" href="/admin">Admin</a>}
      </header>
      <p className="apoio">Oi, {eu.nome ?? eu.email}. O + chega na próxima versão.</p>
      <button className="botao" onClick={() => { login.sair(); setEstado({ tipo: 'sem-login' }); }}>Sair</button>
    </main>
  );
}
