import { useEffect, useState } from 'react';
import { api, ErroApi, login, type Eu } from './conta';
import { Entrar, Fechado } from './telas/Entrada';
import { Admin } from './telas/Admin';
import { Privacidade } from './telas/Privacidade';
import { Inicio } from './telas/Inicio';
import { TelaCategorias } from './telas/TelaCategorias';
import { Comecar } from './telas/Comecar';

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
  if (location.pathname === '/categorias') return <TelaCategorias />;
  if (!eu.comecou || location.pathname === '/comecar') {
    if (location.pathname !== '/comecar') history.replaceState(null, '', '/comecar');
    return <Comecar eu={eu} aoConcluir={(teto) => setEstado({ tipo: 'ok', eu: { ...eu, comecou: true, tetoEscolhaCentavos: teto ?? eu.tetoEscolhaCentavos } })} />;
  }

  return <Inicio eu={eu} aoSair={() => { login.sair(); setEstado({ tipo: 'sem-login' }); }} />;
}
