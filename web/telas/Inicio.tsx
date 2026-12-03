import { useMemo, useRef, useState } from 'react';
import type { Eu } from '../conta';
import { PAGAMENTOS, somar, useCategorias, useLancamentos, type Lancamento, type Tipo } from '../dados';
import { diaSP, hora, nomeDoDia, reais } from '../dinheiro';
import { Lancar } from './Lancar';

const NOME_PAGAMENTO = new Map(PAGAMENTOS.map((p) => [p.id, p.nome]));
const DESFAZER_MS = 5000;

export function Inicio({ eu, aoSair }: { eu: Eu; aoSair: () => void }) {
  const cats = useCategorias();
  const lanc = useLancamentos();
  const [folha, setFolha] = useState<{ editar?: Lancamento } | null>(null);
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

  async function apagar(id: string) {
    try {
      const desfazer = await lanc.apagar(id);
      avisar('Gasto apagado.', async () => {
        setAviso(null);
        try { await desfazer(); } catch (e) { avisar(e instanceof Error ? e.message : 'não deu pra desfazer'); }
      });
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'não apagou');
    }
  }

  const gruposComGasto = Object.entries(totais.porGrupo).sort((a, b) => b[1] - a[1]);
  const mesNome = new Date().toLocaleDateString('pt-BR', { month: 'long', timeZone: 'America/Sao_Paulo' });

  return (
    <main className="tela com-botao">
      <header className="topo">
        <span className="marca pequena">eopix</span>
        <nav className="acoes">
          <a className="link" href="/categorias">Categorias</a>
          {eu.admin && <a className="link" href="/admin">Admin</a>}
          <button className="link-botao" onClick={aoSair}>Sair</button>
        </nav>
      </header>

      {(lanc.erro || cats.erro) && (
        <p className="aviso">
          {lanc.erro || cats.erro} <button className="link-botao" onClick={() => { lanc.recarregar(); cats.recarregar(); }}>Tentar de novo</button>
        </p>
      )}

      <section className="cartao">
        <div className="apoio pequeno">Gastos de {mesNome}</div>
        <div className="grande">{lanc.mes ? reais(totais.total) : '…'}</div>
        <div className="divisao">
          <span><b>{reais(totais.escolha)}</b> <span className="apoio">de escolha</span></span>
          <span><b>{reais(totais.essencial)}</b> <span className="apoio">essencial</span></span>
        </div>
      </section>

      {gruposComGasto.length > 0 && (
        <section className="bloco">
          <h2>Por categoria</h2>
          {gruposComGasto.map(([g, v]) => {
            const cats_ = cats.dados?.categorias.filter((c) => c.grupo === g && totais.porCategoria[c.id]) ?? [];
            return (
              <div key={g} className="soma">
                <div className="linha-soma">
                  <span>{nomes.grupo.get(g)?.nome ?? g}</span>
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
          aoSalvar={async (l) => { await lanc.salvar(l); cats.recarregar(); avisar(folha.editar ? 'Gasto atualizado.' : `${reais(l.valorCentavos)} anotado.`); }}
          aoApagar={apagar}
          aoCriarCategoria={cats.recarregar}
          aoFechar={() => setFolha(null)}
        />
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
