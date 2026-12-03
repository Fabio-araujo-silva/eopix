import { useMemo, useRef, useState } from 'react';
import type { Eu } from '../conta';
import { api } from '../conta';
import { PAGAMENTOS, somar, useCategorias, useHabitos, useLancamentos, type Habito, type Lancamento, type Tipo } from '../dados';
import { diaSP, hora, nomeDoDia, reais, saudacao } from '../dinheiro';
import { corDoGrupo } from '../cores';
import { Lancar } from './Lancar';
import { AgoraHabitos, FolhaHabito, ListaHabitos, SugestaoHabito } from './Habitos';

const NOME_PAGAMENTO = new Map(PAGAMENTOS.map((p) => [p.id, p.nome]));
const DESFAZER_MS = 5000;
const TRAVA_TOQUE_MS = 800; // toque nervoso não grava dois pães de queijo

type Preencher = { descricao: string; categoriaId: number | null; grupo: string; valorCentavos?: number | null };

export function Inicio({ eu, aoSair }: { eu: Eu; aoSair: () => void }) {
  const cats = useCategorias();
  const lanc = useLancamentos();
  const hab = useHabitos();
  const [folha, setFolha] = useState<{ editar?: Lancamento; preencher?: Preencher } | null>(null);
  const [folhaHabito, setFolhaHabito] = useState<{ h: Habito | null } | null>(null);
  const [ocupados, setOcupados] = useState<Set<number>>(new Set());
  const trava = useRef(new Set<number>()); // síncrona: dois toques no mesmo quadro não passam
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => Promise<void> } | null>(null);
  const relogio = useRef<number | undefined>(undefined);

  function avisar(texto: string, desfazer?: () => Promise<void>) {
    window.clearTimeout(relogio.current);
    setAviso({ texto, desfazer });
    relogio.current = window.setTimeout(() => setAviso(null), DESFAZER_MS);
  }

  const nomes = useMemo(() => {
    const grupo = new Map(cats.dados?.grupos.map((g) => [g.id, g]) ?? []);
    const categoria = new Map(cats.dados?.categorias.map((c) => [c.id, c]) ?? []);
    return { grupo, categoria };
  }, [cats.dados]);

  const tipoDe = (l: Lancamento): Tipo =>
    (l.categoriaId ? nomes.categoria.get(l.categoriaId)?.tipo : undefined) ?? nomes.grupo.get(l.grupo)?.tipo ?? 'escolha';
  const lista = lanc.mes?.lancamentos ?? [];
  const totais = somar(lista, tipoDe);

  const porDia = useMemo(() => {
    const m = new Map<string, Lancamento[]>();
    for (const l of lista) m.set(diaSP(l.quando), [...(m.get(diaSP(l.quando)) ?? []), l]);
    return [...m.entries()];
  }, [lista]);

  const rotuloDe = (l: Lancamento) => (l.categoriaId && nomes.categoria.get(l.categoriaId)?.nome) || nomes.grupo.get(l.grupo)?.nome || l.grupo;

  async function apagar(id: string, texto = 'Gasto apagado.') {
    try {
      const desfazer = await lanc.apagar(id);
      hab.recarregar();
      avisar(texto, async () => {
        setAviso(null);
        try { await desfazer(); hab.recarregar(); } catch (e) { avisar(e instanceof Error ? e.message : 'não deu pra desfazer'); }
      });
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'não apagou');
    }
  }

  function ocupar(id: number, sim: boolean) {
    if (sim) trava.current.add(id); else trava.current.delete(id);
    setOcupados(new Set(trava.current));
  }

  /** O + de 1 toque: grava com o valor de sempre e oferece desfazer. Sem valor ainda, abre o + preenchido. */
  async function tocarHabito(h: Habito) {
    if (trava.current.has(h.id)) return;
    if (h.valorCentavos === null) {
      setFolha({ preencher: { descricao: h.nome, categoriaId: h.categoriaId, grupo: h.grupo } });
      return;
    }
    ocupar(h.id, true);
    const cat = h.categoriaId ? cats.dados?.categorias.find((c) => c.id === h.categoriaId) : undefined;
    const pagamento = (cat ?? cats.dados?.grupos.find((g) => g.id === h.grupo))?.ultimoPagamento ?? null;
    const id = crypto.randomUUID();
    try {
      await lanc.salvar({ id, valorCentavos: h.valorCentavos, descricao: h.nome, categoriaId: h.categoriaId, grupo: h.grupo, pagamento, quando: new Date().toISOString(), origem: 'habito' });
      hab.recarregar();
      avisar(`${h.nome} anotado: ${reais(h.valorCentavos)}.`, async () => { setAviso(null); await apagar(id, 'Desfeito.'); });
      // o botão volta quando o "desfazer" some (ou depois da trava, se você desfez)
      window.setTimeout(() => ocupar(h.id, false), DESFAZER_MS);
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'não anotou');
      window.setTimeout(() => ocupar(h.id, false), TRAVA_TOQUE_MS);
    }
  }

  async function responderSugestao(chave: string, sim: boolean) {
    const s = hab.dados?.sugestoes.find((x) => x.chave === chave);
    if (!s) return;
    try {
      if (sim) await api('habitos', { metodo: 'POST', json: { origem: 'detectado', categoriaId: s.categoriaId, grupo: s.grupo, nome: s.nome } });
      else await api('habitos/recusar', { metodo: 'POST', json: { chave } });
      await hab.recarregar();
      avisar(sim ? `${s.nome} virou hábito.` : 'Beleza, não pergunto de novo tão cedo.');
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'não deu');
    }
  }

  const gruposComGasto = Object.entries(totais.porGrupo).sort((a, b) => b[1] - a[1]);
  const mesNome = new Date().toLocaleDateString('pt-BR', { month: 'long', timeZone: 'America/Sao_Paulo' });
  const teto = eu.tetoEscolhaCentavos;
  const usoTeto = teto ? totais.escolha / teto : 0;
  const primeiroNome = eu.nome?.split(' ')[0];
  const habitos = hab.dados?.habitos ?? [];
  const sugestao = hab.dados?.sugestoes[0];

  return (
    <main className="tela com-botao">
      <header className="topo">
        <span className="saudacao">{saudacao()}{primeiroNome ? `, ${primeiroNome}` : ''}</span>
        <nav className="acoes">
          <a className="link" href="/categorias">Categorias</a>
          {eu.admin && <a className="link" href="/admin">Admin</a>}
          <button className="link-botao" onClick={aoSair}>Sair</button>
        </nav>
      </header>

      {(lanc.erro || cats.erro || hab.erro) && (
        <p className="aviso">
          {lanc.erro || cats.erro || hab.erro} <button className="link-botao" onClick={() => { lanc.recarregar(); cats.recarregar(); hab.recarregar(); }}>Tentar de novo</button>
        </p>
      )}

      <section className="cartao">
        <div className="apoio pequeno">Gastos de {mesNome}</div>
        <div className="grande">{lanc.mes ? reais(totais.total) : '…'}</div>
        <div className="divisao">
          <span><b>{reais(totais.escolha)}</b> <span className="apoio">de escolha</span></span>
          <span><b>{reais(totais.essencial)}</b> <span className="apoio">essencial</span></span>
        </div>
        {teto && lanc.mes && (
          <div className="teto">
            <span className={`barra grossa ${usoTeto >= 0.9 ? 'atencao' : usoTeto >= 0.7 ? 'meio' : ''}`} aria-hidden>
              <span style={{ width: `${Math.min(1, usoTeto) * 100}%` }} />
            </span>
            <span className="apoio pequeno">
              {usoTeto > 1
                ? `Passou ${reais(totais.escolha - teto)} do teto de escolha (${reais(teto)}).`
                : `${reais(totais.escolha)} de ${reais(teto)} de escolha · sobram ${reais(teto - totais.escolha)}`}
            </span>
          </div>
        )}
      </section>

      {hab.dados && cats.dados && <AgoraHabitos habitos={habitos} ocupados={ocupados} aoTocar={tocarHabito} />}
      {sugestao && <SugestaoHabito key={sugestao.chave} s={sugestao} aoResponder={(sim) => responderSugestao(sugestao.chave, sim)} />}
      {hab.dados && cats.dados && <ListaHabitos habitos={habitos} aoAbrir={(h) => setFolhaHabito({ h })} aoNovo={() => setFolhaHabito({ h: null })} />}

      {gruposComGasto.length > 0 && (
        <section className="bloco">
          <h2>Por categoria</h2>
          {gruposComGasto.map(([g, v]) => {
            const cats_ = cats.dados?.categorias.filter((c) => c.grupo === g && totais.porCategoria[c.id]) ?? [];
            return (
              <div key={g} className="soma">
                <div className="linha-soma">
                  <span><span className="ponto" style={{ background: corDoGrupo(g) }} />{nomes.grupo.get(g)?.nome ?? g}</span>
                  <span>{reais(v)}</span>
                </div>
                {cats_.map((c) => (
                  <div key={c.id} className="linha-soma sub">
                    <span>{c.nome}</span>
                    <span>{reais(totais.porCategoria[c.id])}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </section>
      )}

      {lanc.mes && lista.length === 0 && (
        <p className="apoio vazio">Nenhum gasto este mês. Toque no + quando comprar algo.</p>
      )}

      {porDia.map(([dia, ls]) => (
        <section className="bloco" key={dia}>
          <h2>{nomeDoDia(dia)}</h2>
          {ls.map((l) => (
            <button key={l.id} className="item" onClick={() => setFolha({ editar: l })}>
              <span className="item-texto">
                <span>{l.descricao}</span>
                <span className="apoio pequeno">
                  {rotuloDe(l)} · {hora(l.quando)}{l.pagamento ? ` · ${NOME_PAGAMENTO.get(l.pagamento)}` : ''}
                </span>
              </span>
              <span className="item-valor">{reais(l.valorCentavos)}</span>
            </button>
          ))}
        </section>
      ))}

      <button className="mais" aria-label="Novo gasto" onClick={() => setFolha({})} disabled={!cats.dados}>+</button>

      {folha && cats.dados && (
        <Lancar
          cats={cats.dados}
          inicial={folha.editar}
          preencher={folha.preencher}
          aoSalvar={async (l) => { await lanc.salvar(l); cats.recarregar(); hab.recarregar(); avisar(folha.editar ? 'Gasto atualizado.' : `${reais(l.valorCentavos)} anotado.`); }}
          aoApagar={apagar}
          aoCriarCategoria={cats.recarregar}
          aoFechar={() => setFolha(null)}
        />
      )}

      {folhaHabito && cats.dados && (
        <FolhaHabito key={folhaHabito.h?.id ?? 'novo'} h={folhaHabito.h} cats={cats.dados} aoMudar={() => Promise.all([hab.recarregar(), cats.recarregar()])} aoFechar={() => setFolhaHabito(null)} />
      )}

      {aviso && (
        <div className="aviso-flutuante" role="status">
          <span>{aviso.texto}</span>
          {aviso.desfazer && <button className="link-botao" onClick={aviso.desfazer}>Desfazer</button>}
        </div>
      )}
    </main>
  );
}
