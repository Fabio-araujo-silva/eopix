import { useState } from 'react';
import { api } from '../conta';
import { habitosDeAgora, type Categorias, type Habito, type Sugestao } from '../dados';
import { campoDeMinutos, centavosDigitados, horaDeMinutos, minutosDoCampo, reais } from '../dinheiro';
import { corDoGrupo } from '../cores';

const METAS = [null, 1, 2, 3, 5, 7] as const;
const metaTexto = (m: number) => (m === 7 ? 'todo dia' : `${m}× na semana`);

/** "costuma ser às 16h · R$ 8,50" — só o que veio dos dados ou do que você informou. */
export function descreverHabito(h: Habito) {
  const partes = [];
  partes.push(h.horaMinutos !== null ? `costuma ser às ${horaDeMinutos(h.horaMinutos)}` : 'sem horário ainda');
  if (h.valorCentavos !== null) partes.push(reais(h.valorCentavos));
  return partes.join(' · ');
}

/** Os botões de 1 toque dos hábitos cuja hora está perto (1 h antes a 1 h depois). */
export function AgoraHabitos({ habitos, ocupados, aoTocar }: { habitos: Habito[]; ocupados: Set<number>; aoTocar: (h: Habito) => void }) {
  const agora = habitosDeAgora(habitos);
  if (!agora.length) return null;
  return (
    <section className="bloco">
      <h2>Agora</h2>
      <div className="um-toque">
        {agora.map((h) => (
          <button key={h.id} className="toque entra" disabled={ocupados.has(h.id)} onClick={() => aoTocar(h)}>
            <span className="toque-mais" aria-hidden>+</span>
            <span className="toque-texto">
              <b>{h.nome}</b>
              <span className="apoio pequeno">
                {h.valorCentavos !== null ? reais(h.valorCentavos) : 'digitar o valor'}
                {h.hojeVezes > 0 ? ` · já anotado hoje${h.hojeVezes > 1 ? ` (${h.hojeVezes}×)` : ''}` : ''}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** "Percebi um hábito": o app pergunta uma vez; "foi só uma vez" cala por 30 dias. */
export function SugestaoHabito({ s, aoResponder }: { s: Sugestao; aoResponder: (aceitou: boolean) => Promise<void> }) {
  const [enviando, setEnviando] = useState(false);
  const responder = async (sim: boolean) => { setEnviando(true); try { await aoResponder(sim); } finally { setEnviando(false); } };
  return (
    <section className="cartao sugestao entra" style={{ animationDelay: '1s' }} aria-live="polite">
      <div className="rotulo">Percebi um hábito</div>
      <p className="sugestao-texto">
        <b>{s.nome}</b>: {s.vezes} dias nas últimas 2 semanas, perto das {horaDeMinutos(s.horaMinutos)}, {reais(s.valorCentavos)} de sempre.
      </p>
      <div className="acoes">
        <button className="botao pequeno principal" disabled={enviando} onClick={() => responder(true)}>É hábito</button>
        <button className="botao pequeno" disabled={enviando} onClick={() => responder(false)}>Foi só uma vez</button>
      </div>
    </section>
  );
}

export function ListaHabitos({ habitos, aoAbrir, aoNovo }: { habitos: Habito[]; aoAbrir: (h: Habito) => void; aoNovo: () => void }) {
  return (
    <section className="bloco">
      <div className="titulo-secao">
        <h2>Seus hábitos</h2>
        <button className="link-botao pequeno" onClick={aoNovo}>+ Novo</button>
      </div>
      {habitos.length === 0 && (
        <p className="apoio pequeno">Nenhum ainda. Quando a mesma categoria aparecer em 3 dias de 2 semanas, perto da mesma hora, o eopix te pergunta.</p>
      )}
      {habitos.map((h) => {
        const prog = h.metaSemana ? Math.min(1, h.vezesSemana / h.metaSemana) : null;
        return (
          <button key={h.id} className={`item habito ${h.pausado ? 'pausado' : ''}`} onClick={() => aoAbrir(h)}>
            <span className="ponto" style={{ background: corDoGrupo(h.grupo) }} />
            <span className="item-texto">
              <span>{h.nome}{h.pausado ? ' · pausado' : ''}</span>
              <span className="apoio pequeno">{descreverHabito(h)}</span>
            </span>
            <span className="meta">
              {h.metaSemana ? (
                <>
                  <span className="pequeno">{h.vezesSemana} de {h.metaSemana}</span>
                  <span className="barra" aria-hidden><span style={{ width: `${prog! * 100}%` }} /></span>
                </>
              ) : (
                <span className="apoio pequeno">{h.vezesSemana}× na semana</span>
              )}
            </span>
          </button>
        );
      })}
    </section>
  );
}

type Edicao = { meta: number | null; hora: string; valor: number };

/** Detalhe de um hábito (ou um novo): meta, hora e valor informados, pausar e encerrar. */
export function FolhaHabito({ h, cats, aoMudar, aoFechar }: { h: Habito | null; cats: Categorias; aoMudar: () => Promise<unknown>; aoFechar: () => void }) {
  const [e, setE] = useState<Edicao>({ meta: h?.metaSemana ?? null, hora: campoDeMinutos(h?.horaInformada ?? null), valor: h?.valorInformado ?? 0 });
  const [novo, setNovo] = useState({ nome: '', grupo: 'alimentacao' });
  const [encerrar, setEncerrar] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function fazer(fn: () => Promise<unknown>) {
    setSalvando(true);
    setFalha(null);
    try { await fn(); await aoMudar(); aoFechar(); }
    catch (x) { setFalha(x instanceof Error ? x.message : 'não deu'); setSalvando(false); }
  }
  const campos = { metaSemana: e.meta, horaMinutos: minutosDoCampo(e.hora), valorCentavos: e.valor || null };
  const salvar = () => fazer(() => h
    ? api(`habitos/${h.id}`, { metodo: 'PATCH', json: campos })
    : api('habitos', { metodo: 'POST', json: { ...campos, nome: novo.nome, grupo: novo.grupo, origem: 'cadastrado' } }));

  return (
    <div className="veu" onClick={aoFechar}>
      <div className="folha" role="dialog" aria-modal aria-label={h ? h.nome : 'Novo hábito'} onClick={(x) => x.stopPropagation()}>
        <div className="folha-topo">
          <b>{h ? h.nome : 'Novo hábito'}</b>
          <button className="link-botao" onClick={aoFechar}>Fechar</button>
        </div>
        {h?.origem === 'detectado' && <span className="selo">percebido pelo eopix</span>}

        {!h && (
          <>
            <input className="campo" autoFocus maxLength={40} placeholder="Ex.: Pão de queijo" value={novo.nome} onChange={(x) => setNovo({ ...novo, nome: x.target.value })} aria-label="Nome" />
            <select className="campo" value={novo.grupo} onChange={(x) => setNovo({ ...novo, grupo: x.target.value })} aria-label="Grupo">
              {cats.grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
            </select>
          </>
        )}

        <div className="rotulo">Meta da semana (opcional)</div>
        <div className="chips">
          {METAS.map((m) => (
            <button key={String(m)} className={`chip ${e.meta === m ? 'ativo' : ''}`} aria-pressed={e.meta === m} onClick={() => setE({ ...e, meta: m })}>{m === null ? 'Sem meta' : metaTexto(m)}</button>
          ))}
        </div>

        <label>
          <span className="rotulo">Costuma ser às</span>
          <input className="campo" type="time" value={e.hora} onChange={(x) => setE({ ...e, hora: x.target.value })} />
        </label>
        {h?.horaDosDados && h.horaMinutos !== null && <p className="apoio pequeno">Pelos seus lançamentos, é às {horaDeMinutos(h.horaMinutos)}: isso vale mais que o que você escreveu.</p>}

        <label>
          <span className="rotulo">Custa uns</span>
          <input className="campo" inputMode="numeric" placeholder="R$ 0,00" value={e.valor ? reais(e.valor) : ''} onChange={(x) => setE({ ...e, valor: centavosDigitados(x.target.value) })} />
        </label>
        {h?.valorDosDados && h.valorCentavos !== null && <p className="apoio pequeno">O valor de sempre vem das suas últimas vezes: {reais(h.valorCentavos)}.</p>}

        {falha && <p className="aviso">{falha}</p>}
        <button className="botao principal" disabled={salvando || (!h && !novo.nome.trim())} onClick={salvar}>Salvar</button>

        {h && (
          <div className="acoes espaco">
            <button className="botao pequeno" disabled={salvando} onClick={() => fazer(() => api(`habitos/${h.id}`, { metodo: 'PATCH', json: { pausado: !h.pausado } }))}>
              {h.pausado ? 'Reativar' : 'Pausar'}
            </button>
            {!encerrar && <button className="botao pequeno perigo" onClick={() => setEncerrar(true)}>Encerrar</button>}
          </div>
        )}
        {h && encerrar && (
          <div className="nova-cat">
            <p className="apoio pequeno">O botão de 1 toque some e o eopix para de acompanhar esse hábito. Tudo o que você já lançou continua no histórico.</p>
            <div className="acoes">
              <button className="botao pequeno perigo" disabled={salvando} onClick={() => fazer(() => api(`habitos/${h.id}`, { metodo: 'DELETE' }))}>Encerrar hábito</button>
              <button className="botao pequeno" onClick={() => setEncerrar(false)}>Cancelar</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
