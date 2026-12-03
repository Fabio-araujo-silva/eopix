import { useEffect, useState } from 'react';
import { api, ErroApi, type Eu } from '../conta';
import { useCategorias, type Tipo } from '../dados';
import { centavosDigitados, minutosDoCampo, reais } from '../dinheiro';
import { corDoGrupo } from '../cores';

/** Hábitos comuns pra tocar em vez de digitar. Sem hora nem valor: isso só você sabe. */
const SUGERIDOS: { nome: string; grupo: string }[] = [
  { nome: 'Café', grupo: 'alimentacao' },
  { nome: 'Pão de queijo', grupo: 'alimentacao' },
  { nome: 'Almoço fora', grupo: 'alimentacao' },
  { nome: 'Delivery', grupo: 'alimentacao' },
  { nome: 'Sorvete', grupo: 'alimentacao' },
  { nome: 'Doce', grupo: 'alimentacao' },
  { nome: 'Uber/99', grupo: 'transporte' },
  { nome: 'Bar', grupo: 'lazer' },
];
const METAS = [null, 1, 2, 3, 5, 7] as const;
const PASSOS = ['Hábitos', 'Escolha ou essencial', 'Teto do mês', 'Metas'];
const VALIDADE_MS = 7 * 86_400_000;

type HabitoNovo = { nome: string; grupo: string; valor: number; hora: string; meta: number | null };
type Rascunho = { habitos: HabitoNovo[]; teto: number; expira: number };

const chave = (email: string) => `eopix:comecar:${email}`;
function lerRascunho(email: string): Rascunho {
  try {
    const r = JSON.parse(localStorage.getItem(chave(email)) ?? 'null');
    if (r && r.expira > Date.now() && Array.isArray(r.habitos)) return r;
  } catch {}
  return { habitos: [], teto: 0, expira: Date.now() + VALIDADE_MS };
}

const passoDaUrl = () => {
  const n = Number(new URLSearchParams(location.search).get('passo'));
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
};

/**
 * A primeira entrada: hábitos que você já sabe, escolha × essencial, teto do mês e metas.
 * Tudo pulável. O passo fica na URL, então o "voltar" do navegador volta um passo.
 * O rascunho fica no aparelho por 7 dias, preso ao seu e-mail.
 */
export function Comecar({ eu, aoConcluir }: { eu: Eu; aoConcluir: (teto: number | null) => void }) {
  const [passo, setPasso] = useState(passoDaUrl);
  const [r, setR] = useState(() => lerRascunho(eu.email));
  const [outro, setOutro] = useState<{ nome: string; grupo: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const cats = useCategorias();

  useEffect(() => { localStorage.setItem(chave(eu.email), JSON.stringify(r)); }, [r, eu.email]);
  useEffect(() => {
    const voltar = () => setPasso(passoDaUrl());
    addEventListener('popstate', voltar);
    return () => removeEventListener('popstate', voltar);
  }, []);

  function irPara(n: number) {
    history.pushState(null, '', `/comecar?passo=${n}`);
    setPasso(n);
    scrollTo({ top: 0 });
  }

  const mudar = (fn: (r: Rascunho) => Rascunho) => setR((x) => fn({ ...x, habitos: [...x.habitos] }));
  const tem = (nome: string) => r.habitos.some((h) => h.nome.toLowerCase() === nome.toLowerCase());
  function alternar(nome: string, grupo: string) {
    mudar((x) => ({ ...x, habitos: tem(nome) ? x.habitos.filter((h) => h.nome.toLowerCase() !== nome.toLowerCase()) : [...x.habitos, { nome, grupo, valor: 0, hora: '', meta: null }] }));
  }
  const editar = (i: number, p: Partial<HabitoNovo>) => mudar((x) => { x.habitos[i] = { ...x.habitos[i], ...p }; return x; });

  async function tipoDoGrupo(grupo: string, tipo: Tipo) {
    setFalha(null);
    try { await api(`grupos/${grupo}`, { metodo: 'PUT', json: { tipo } }); await cats.recarregar(); }
    catch (e) { setFalha(e instanceof Error ? e.message : 'não deu'); }
  }

  async function concluir(pularTudo = false) {
    setEnviando(true);
    setFalha(null);
    try {
      if (!pularTudo) {
        for (const h of r.habitos) {
          try {
            await api('habitos', {
              metodo: 'POST',
              json: { nome: h.nome, grupo: h.grupo, origem: 'cadastrado', valorCentavos: h.valor || null, horaMinutos: minutosDoCampo(h.hora), metaSemana: h.meta },
            });
          } catch (e) {
            if (!(e instanceof ErroApi && e.status === 409)) throw e; // já existia: tudo bem
          }
        }
      }
      const teto = !pularTudo && r.teto > 0 ? r.teto : null;
      await api('perfil', { metodo: 'PUT', json: { comecou: true, ...(teto ? { tetoEscolhaCentavos: teto } : {}) } });
      localStorage.removeItem(chave(eu.email));
      history.replaceState(null, '', '/');
      aoConcluir(teto);
    } catch (e) {
      setFalha(e instanceof Error ? e.message : 'não salvou');
      setEnviando(false);
    }
  }

  const primeiroNome = eu.nome?.split(' ')[0];

  if (passo === 0) {
    return (
      <main className="tela centro comecar">
        <h1 className="marca entra">eopix</h1>
        <p className="titulo-grande entra" style={{ animationDelay: '60ms' }}>Oi{primeiroNome ? `, ${primeiroNome}` : ''}. Vamos montar o seu dia em 1 minuto.</p>
        <ol className="destaques">
          <li className="entra" style={{ animationDelay: '120ms' }}><b>Anote em 1 toque.</b> Perto da hora do seu café, o botão já está lá.</li>
          <li className="entra" style={{ animationDelay: '170ms' }}><b>Veja se cabe no dia.</b> Escolha e essencial ficam separados.</li>
          <li className="entra" style={{ animationDelay: '220ms' }}><b>Sugestão, nunca bronca.</b> E nenhum número inventado: tudo sai do que você lança.</li>
        </ol>
        <button className="botao principal" onClick={() => irPara(1)}>Começar</button>
        <button className="link-botao centralizado" disabled={enviando} onClick={() => concluir(true)}>Pular e ir direto pro app</button>
        {falha && <p className="aviso">{falha}</p>}
      </main>
    );
  }

  if (passo === 5) {
    return (
      <main className="tela centro comecar">
        <p className="titulo-grande entra">Tudo pronto.</p>
        <ul className="resumo-final entra" style={{ animationDelay: '80ms' }}>
          <li>{r.habitos.length ? `${r.habitos.length} hábito${r.habitos.length > 1 ? 's' : ''}: ${r.habitos.map((h) => h.nome).join(', ')}` : 'Nenhum hábito ainda: o eopix percebe sozinho quando algo se repetir.'}</li>
          <li>{r.teto ? `Teto de escolha: ${reais(r.teto)} por mês` : 'Sem teto do mês por enquanto.'}</li>
        </ul>
        <button className="botao principal" disabled={enviando} onClick={() => concluir()}>{enviando ? 'Montando seu dia…' : 'Ir pro início'}</button>
        {falha && <p className="aviso">{falha} <button className="link-botao" onClick={() => concluir()}>Tentar de novo</button></p>}
      </main>
    );
  }

  const proximo = () => irPara(passo + 1);
  return (
    <main className="tela comecar com-rodape">
      <div className="passos" aria-label={`Passo ${passo} de ${PASSOS.length}: ${PASSOS[passo - 1]}`}>
        {PASSOS.map((p, i) => <span key={p} className={i < passo ? 'feito' : ''} />)}
      </div>

      {passo === 1 && (
        <section className="entra" key="p1">
          <p className="titulo-grande">Que gastos se repetem no seu dia?</p>
          <p className="apoio">Toque nos que você já sabe que tem. Hora e valor são opcionais: com o tempo o eopix aprende pelos seus lançamentos.</p>
          <div className="chips espaco">
            {SUGERIDOS.map((s) => (
              <button key={s.nome} className={`chip ${tem(s.nome) ? 'ativo' : ''}`} onClick={() => alternar(s.nome, s.grupo)} aria-pressed={tem(s.nome)}>{s.nome}</button>
            ))}
            {r.habitos.filter((h) => !SUGERIDOS.some((s) => s.nome === h.nome)).map((h) => (
              <button key={h.nome} className="chip ativo" onClick={() => alternar(h.nome, h.grupo)} aria-pressed>{h.nome}</button>
            ))}
            <button className="chip tracejado" onClick={() => setOutro({ nome: '', grupo: 'alimentacao' })}>+ Outro</button>
          </div>
          {outro && (
            <form className="nova-cat" onSubmit={(e) => { e.preventDefault(); const n = outro.nome.replace(/\s+/g, ' ').trim(); if (n && !tem(n)) alternar(n, outro.grupo); setOutro(null); }}>
              <input className="campo" autoFocus maxLength={40} placeholder="Ex.: Açaí" value={outro.nome} onChange={(e) => setOutro({ ...outro, nome: e.target.value })} aria-label="Nome do hábito" />
              <select className="campo" value={outro.grupo} onChange={(e) => setOutro({ ...outro, grupo: e.target.value })} aria-label="Grupo">
                {cats.dados?.grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
              </select>
              <div className="acoes"><button className="botao pequeno principal">Adicionar</button><button type="button" className="botao pequeno" onClick={() => setOutro(null)}>Cancelar</button></div>
            </form>
          )}
          {r.habitos.map((h, i) => (
            <div className="habito-novo" key={h.nome}>
              <span className="ponto" style={{ background: corDoGrupo(h.grupo) }} />
              <b>{h.nome}</b>
              <label>
                <span className="rotulo">Costuma ser às</span>
                <input className="campo" type="time" value={h.hora} onChange={(e) => editar(i, { hora: e.target.value })} />
              </label>
              <label>
                <span className="rotulo">Custa uns</span>
                <input className="campo" inputMode="numeric" placeholder="R$ 0,00" value={h.valor ? reais(h.valor) : ''} onChange={(e) => editar(i, { valor: centavosDigitados(e.target.value) })} />
              </label>
            </div>
          ))}
        </section>
      )}

      {passo === 2 && (
        <section className="entra" key="p2">
          <p className="titulo-grande">O que é escolha e o que é essencial?</p>
          <p className="apoio">Só gasto de <b>escolha</b> entra na conta de "cabe no dia". Você decide; o eopix só usa isso pra sugerir.</p>
          {!cats.dados ? <p className="apoio">Carregando…</p> : cats.dados.grupos.map((g) => (
            <div className="linha" key={g.id}>
              <span><span className="ponto" style={{ background: corDoGrupo(g.id) }} /> {g.nome}</span>
              <div className="alternar" role="group" aria-label={`Tipo de ${g.nome}`}>
                {(['escolha', 'essencial'] as Tipo[]).map((t) => (
                  <button key={t} className={`chip ${g.tipo === t ? 'ativo' : ''}`} aria-pressed={g.tipo === t} onClick={() => g.tipo !== t && tipoDoGrupo(g.id, t)}>{t === 'escolha' ? 'Escolha' : 'Essencial'}</button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {passo === 3 && (
        <section className="entra" key="p3">
          <p className="titulo-grande">Quanto você quer gastar com escolhas no mês?</p>
          <p className="apoio">Café, lanche, lazer, compras… O eopix usa esse teto pra dizer se o pão de queijo cabe no dia. Se não sabe ainda, pule: ele nunca chuta um número por você.</p>
          <input className="valor espaco" inputMode="numeric" placeholder="R$ 0,00" aria-label="Teto do mês" value={r.teto ? reais(r.teto) : ''} onChange={(e) => mudar((x) => ({ ...x, teto: centavosDigitados(e.target.value) }))} />
        </section>
      )}

      {passo === 4 && (
        <section className="entra" key="p4">
          <p className="titulo-grande">Quantas vezes por semana está bom?</p>
          <p className="apoio">Uma meta por hábito, se quiser. Passar dela não vira bronca: o eopix só te mostra.</p>
          {r.habitos.length === 0 && <p className="apoio vazio">Você não marcou hábitos. Tudo bem: quando o eopix perceber um, ele pergunta.</p>}
          {r.habitos.map((h, i) => (
            <div className="bloco" key={h.nome}>
              <div className="rotulo">{h.nome}</div>
              <div className="chips">
                {METAS.map((m) => (
                  <button key={String(m)} className={`chip ${h.meta === m ? 'ativo' : ''}`} aria-pressed={h.meta === m} onClick={() => editar(i, { meta: m })}>{m === null ? 'Sem meta' : m === 7 ? 'Todo dia' : `${m}× na semana`}</button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {falha && <p className="aviso">{falha}</p>}
      <footer className="rodape">
        <button className="link-botao" onClick={() => history.back()}>Voltar</button>
        <button className="botao principal" onClick={proximo}>
          {passo === 3 && !r.teto ? 'Ainda não sei' : passo === 1 && !r.habitos.length ? 'Pular' : 'Continuar'}
        </button>
      </footer>
    </main>
  );
}
