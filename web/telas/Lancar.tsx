import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../conta';
import { PAGAMENTOS, type Categoria, type Categorias, type Lancamento, type NovoLancamento, type Pagamento } from '../dados';
import { centavosDigitados, doCampoDataHora, paraCampoDataHora, reais } from '../dinheiro';

type Props = {
  cats: Categorias;
  inicial?: Lancamento;
  /** lançamento novo já preenchido (um hábito que ainda não tem valor de sempre) */
  preencher?: { descricao: string; categoriaId: number | null; grupo: string; valorCentavos?: number | null };
  aoSalvar: (l: NovoLancamento) => Promise<unknown>;
  aoApagar?: (id: string) => void;
  aoCriarCategoria: () => Promise<unknown>;
  aoFechar: () => void;
};

type Escolha = { categoriaId: number | null; grupo: string } | null;

/** A folha do +: valor, o que foi, categoria, pagamento (opcional) e quando. */
export function Lancar({ cats, inicial, preencher, aoSalvar, aoApagar, aoCriarCategoria, aoFechar }: Props) {
  const base = inicial ?? preencher;
  const [valor, setValor] = useState(base?.valorCentavos ?? 0);
  const [descricao, setDescricao] = useState(base?.descricao ?? '');
  const [escolha, setEscolha] = useState<Escolha>(base ? { categoriaId: base.categoriaId, grupo: base.grupo } : null);
  const [pagamento, setPagamento] = useState<Pagamento | null>(() => {
    if (inicial) return inicial.pagamento;
    if (!preencher) return null;
    const cat = cats.categorias.find((c) => c.id === preencher.categoriaId);
    return (cat ?? cats.grupos.find((g) => g.id === preencher.grupo))?.ultimoPagamento ?? null;
  });
  const [quando, setQuando] = useState(paraCampoDataHora(inicial ? new Date(inicial.quando) : new Date()));
  const [salvando, setSalvando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [criando, setCriando] = useState<{ nome: string; grupo: string } | null>(null);
  const valorRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!inicial) valorRef.current?.focus(); }, [inicial]);

  const nomeGrupo = useMemo(() => new Map(cats.grupos.map((g) => [g.id, g.nome])), [cats]);

  function escolher(e: NonNullable<Escolha>, cat?: Categoria) {
    setEscolha(e);
    // o + lembra a última forma de pagamento daquela categoria (ou do grupo)
    const lembrado = cat ? cat.ultimoPagamento : cats.grupos.find((g) => g.id === e.grupo)?.ultimoPagamento;
    if (!inicial && lembrado) setPagamento(lembrado);
    if (!descricao.trim()) setDescricao(cat ? cat.nome : '');
  }

  async function criarCategoria() {
    if (!criando?.nome.trim()) return;
    setFalha(null);
    try {
      const r = await api<{ categoria: Categoria }>('categorias', { metodo: 'POST', json: { grupo: criando.grupo, nome: criando.nome } });
      await aoCriarCategoria();
      setCriando(null);
      escolher({ categoriaId: r.categoria.id, grupo: r.categoria.grupo }, r.categoria);
    } catch (e) {
      setFalha(e instanceof Error ? e.message : 'não deu');
    }
  }

  const pronto = valor > 0 && descricao.trim() && escolha && quando;
  async function salvar() {
    if (!pronto || !escolha) return;
    setSalvando(true);
    setFalha(null);
    try {
      await aoSalvar({
        id: inicial?.id ?? crypto.randomUUID(),
        valorCentavos: valor,
        descricao: descricao.trim(),
        categoriaId: escolha.categoriaId,
        grupo: escolha.grupo,
        pagamento,
        quando: doCampoDataHora(quando),
        ...(preencher && !inicial ? { origem: 'habito' as const } : {}),
      });
      aoFechar();
    } catch (e) {
      setFalha(e instanceof Error ? e.message : 'não salvou');
      setSalvando(false);
    }
  }

  return (
    <div className="veu" onClick={aoFechar}>
      <form className="folha" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); salvar(); }}>
        <div className="folha-topo">
          <span className="apoio">{inicial ? 'Editar gasto' : 'Novo gasto'}</span>
          <button type="button" className="link-botao" onClick={aoFechar}>Fechar</button>
        </div>

        <input
          ref={valorRef}
          className="valor"
          inputMode="numeric"
          aria-label="Valor"
          value={reais(valor)}
          onChange={(e) => setValor(centavosDigitados(e.target.value))}
        />

        <input className="campo" placeholder="O que foi?" maxLength={70} value={descricao} onChange={(e) => setDescricao(e.target.value)} aria-label="Descrição" />

        <div className="rotulo">Categoria</div>
        <div className="chips">
          {cats.categorias.map((c) => (
            <button type="button" key={`c${c.id}`} className={`chip ${escolha?.categoriaId === c.id ? 'ativo' : ''}`} onClick={() => escolher({ categoriaId: c.id, grupo: c.grupo }, c)}>
              {c.nome}
            </button>
          ))}
          {cats.grupos.map((g) => (
            <button type="button" key={`g${g.id}`} className={`chip grupo ${escolha && escolha.categoriaId === null && escolha.grupo === g.id ? 'ativo' : ''}`} onClick={() => escolher({ categoriaId: null, grupo: g.id })}>
              {g.nome}
            </button>
          ))}
          {!criando && (
            <button type="button" className="chip tracejado" onClick={() => setCriando({ nome: '', grupo: escolha?.grupo ?? 'alimentacao' })}>
              + Nova categoria
            </button>
          )}
        </div>
        {criando && (
          <div className="nova-cat">
            <input className="campo" placeholder="Ex.: Pão de queijo" maxLength={40} value={criando.nome} onChange={(e) => setCriando({ ...criando, nome: e.target.value })} autoFocus />
            <select className="campo" value={criando.grupo} onChange={(e) => setCriando({ ...criando, grupo: e.target.value })} aria-label="Grupo">
              {cats.grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
            </select>
            <div className="acoes">
              <button type="button" className="botao pequeno principal" onClick={criarCategoria}>Criar</button>
              <button type="button" className="botao pequeno" onClick={() => setCriando(null)}>Cancelar</button>
            </div>
          </div>
        )}
        {escolha?.categoriaId && <div className="apoio pequeno">em {nomeGrupo.get(escolha.grupo)}</div>}

        <div className="rotulo">Pagamento <span className="apoio pequeno">(opcional)</span></div>
        <div className="chips">
          {PAGAMENTOS.map((p) => (
            <button type="button" key={p.id} className={`chip ${pagamento === p.id ? 'ativo' : ''}`} onClick={() => setPagamento(pagamento === p.id ? null : p.id)}>
              {p.nome}
            </button>
          ))}
        </div>

        <div className="rotulo">Quando</div>
        <input className="campo" type="datetime-local" value={quando} max={paraCampoDataHora(new Date())} onChange={(e) => setQuando(e.target.value)} aria-label="Quando" />

        {falha && <p className="aviso">{falha}</p>}
        <button className="botao principal" disabled={!pronto || salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        {inicial && aoApagar && (
          <button type="button" className="botao perigo" onClick={() => { aoApagar(inicial.id); aoFechar(); }}>Apagar</button>
        )}
      </form>
    </div>
  );
}
