import { useState } from 'react';
import { api } from '../conta';
import { useCategorias, type Categoria, type Tipo } from '../dados';

const NOME_TIPO: Record<Tipo, string> = { escolha: 'Escolha', essencial: 'Essencial' };

/** Grupos fixos (troca escolha/essencial só pra você) e as suas categorias dentro deles. */
export function TelaCategorias() {
  const { dados, erro, recarregar } = useCategorias();
  const [falha, setFalha] = useState<string | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const [nome, setNome] = useState('');

  async function fazer(fn: () => Promise<unknown>) {
    setFalha(null);
    try { await fn(); await recarregar(); } catch (e) { setFalha(e instanceof Error ? e.message : 'não deu'); }
  }
  const tipoGrupo = (grupo: string, tipo: Tipo) => fazer(() => api(`grupos/${grupo}`, { metodo: 'PUT', json: { tipo } }));
  const mudar = (c: Categoria, json: Record<string, unknown>) => fazer(() => api(`categorias/${c.id}`, { metodo: 'PATCH', json }));
  const apagar = (c: Categoria) => fazer(() => api(`categorias/${c.id}`, { metodo: 'DELETE' }));

  return (
    <main className="tela">
      <header className="topo">
        <a className="marca pequena" href="/">eopix</a>
        <span className="apoio">Categorias</span>
      </header>
      <p className="apoio pequeno">Só gasto de <b>escolha</b> entra na mesada do dia. Mude o que não bate com a sua vida.</p>
      {(falha || erro) && <p className="aviso">{falha || erro}</p>}
      {!dados ? <p className="apoio">Carregando…</p> : dados.grupos.map((g) => (
        <section className="bloco" key={g.id}>
          <div className="linha">
            <span>{g.nome}</span>
            <div className="alternar" role="group" aria-label={`Tipo de ${g.nome}`}>
              {(['escolha', 'essencial'] as Tipo[]).map((t) => (
                <button key={t} className={`chip ${g.tipo === t ? 'ativo' : ''}`} onClick={() => g.tipo !== t && tipoGrupo(g.id, t)}>{NOME_TIPO[t]}</button>
              ))}
            </div>
          </div>
          {dados.categorias.filter((c) => c.grupo === g.id).map((c) => (
            <div className="linha sub" key={c.id}>
              {editando === c.id ? (
                <form className="acoes cheia" onSubmit={(e) => { e.preventDefault(); mudar(c, { nome }).then(() => setEditando(null)); }}>
                  <input className="campo" value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} autoFocus aria-label="Novo nome" />
                  <button className="botao pequeno principal">Ok</button>
                </form>
              ) : (
                <>
                  <button className="link-botao texto-normal" onClick={() => { setEditando(c.id); setNome(c.nome); }}>{c.nome}</button>
                  <div className="acoes">
                    <select className="campo mini" value={c.tipoProprio ?? ''} onChange={(e) => mudar(c, { tipo: e.target.value || null })} aria-label={`Tipo de ${c.nome}`}>
                      <option value="">Igual ao grupo</option>
                      <option value="escolha">Escolha</option>
                      <option value="essencial">Essencial</option>
                    </select>
                    <select className="campo mini" value={c.grupo} onChange={(e) => mudar(c, { grupo: e.target.value })} aria-label={`Grupo de ${c.nome}`}>
                      {dados.grupos.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                    </select>
                    <button className="botao pequeno perigo" onClick={() => apagar(c)} aria-label={`Apagar ${c.nome}`}>Apagar</button>
                  </div>
                </>
              )}
            </div>
          ))}
        </section>
      ))}
      <p className="apoio pequeno">Apagar uma categoria sua não apaga gasto nenhum: eles ficam no grupo.</p>
    </main>
  );
}
