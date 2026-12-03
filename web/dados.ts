import { useCallback, useEffect, useState } from 'react';
import { api } from './conta';

export type Tipo = 'escolha' | 'essencial';
export type Pagamento = 'pix' | 'debito' | 'credito' | 'dinheiro';
export const PAGAMENTOS: { id: Pagamento; nome: string }[] = [
  { id: 'pix', nome: 'Pix' },
  { id: 'debito', nome: 'Débito' },
  { id: 'credito', nome: 'Crédito' },
  { id: 'dinheiro', nome: 'Dinheiro' },
];

export type Grupo = { id: string; nome: string; tipo: Tipo; tipoPadrao: Tipo; ultimoPagamento: Pagamento | null };
export type Categoria = { id: number; grupo: string; nome: string; tipo: Tipo; tipoProprio: Tipo | null; ultimoPagamento: Pagamento | null };
export type Categorias = { grupos: Grupo[]; categorias: Categoria[] };

export type Lancamento = {
  id: string;
  valorCentavos: number;
  descricao: string;
  grupo: string;
  categoriaId: number | null;
  quando: string;
  pagamento: Pagamento | null;
  origem: string;
};
export type NovoLancamento = Omit<Lancamento, 'origem' | 'grupo'> & { grupo: string; origem?: 'manual' | 'habito' };
export type Totais = { total: number; escolha: number; essencial: number; porGrupo: Record<string, number>; porCategoria: Record<string, number> };
type Mes = { de: string; ate: string; lancamentos: Lancamento[]; totais: Totais };

export function useCategorias() {
  const [dados, setDados] = useState<Categorias | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = useCallback(() => api<Categorias>('categorias').then(setDados).catch((e) => setErro(e.message)), []);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { dados, erro, recarregar };
}

/** Soma de novo no aparelho, pra tela mudar antes do servidor responder. */
export function somar(lancs: Lancamento[], tipoDe: (l: Lancamento) => Tipo): Totais {
  const t: Totais = { total: 0, escolha: 0, essencial: 0, porGrupo: {}, porCategoria: {} };
  for (const l of lancs) {
    t.total += l.valorCentavos;
    t[tipoDe(l)] += l.valorCentavos;
    t.porGrupo[l.grupo] = (t.porGrupo[l.grupo] ?? 0) + l.valorCentavos;
    if (l.categoriaId) t.porCategoria[l.categoriaId] = (t.porCategoria[l.categoriaId] ?? 0) + l.valorCentavos;
  }
  return t;
}

/** Lançamentos do mês atual, com escrita otimista (a tela muda na hora e volta se o servidor recusar). */
export function useLancamentos() {
  const [mes, setMes] = useState<Mes | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(() => api<Mes>('lancamentos').then((m) => { setMes(m); setErro(null); }).catch((e) => setErro(e.message)), []);
  useEffect(() => { recarregar(); }, [recarregar]);

  const trocar = (fn: (l: Lancamento[]) => Lancamento[]) =>
    setMes((m) => (m ? { ...m, lancamentos: fn(m.lancamentos).sort((a, b) => b.quando.localeCompare(a.quando)) } : m));

  async function salvar(novo: NovoLancamento) {
    const antes = mes?.lancamentos ?? [];
    const otimista: Lancamento = { ...novo, origem: novo.origem ?? 'manual' };
    trocar((ls) => [otimista, ...ls.filter((l) => l.id !== novo.id)]);
    try {
      const { id, ...corpo } = novo;
      const r = await api<{ lancamento: Lancamento }>(`lancamentos/${id}`, { metodo: 'PUT', json: corpo });
      trocar((ls) => ls.map((l) => (l.id === id ? r.lancamento : l)));
      return r.lancamento;
    } catch (e) {
      trocar(() => antes);
      throw e;
    }
  }

  async function apagar(id: string) {
    const antes = mes?.lancamentos ?? [];
    const alvo = antes.find((l) => l.id === id);
    trocar((ls) => ls.filter((l) => l.id !== id));
    try {
      await api(`lancamentos/${id}`, { metodo: 'DELETE' });
    } catch (e) {
      trocar(() => antes);
      throw e;
    }
    return async function desfazer() {
      if (alvo) trocar((ls) => [alvo, ...ls]);
      try {
        await api(`lancamentos/${id}/restaurar`, { metodo: 'POST' });
      } catch (e) {
        trocar((ls) => ls.filter((l) => l.id !== id));
        throw e;
      }
    };
  }

  return { mes, erro, recarregar, salvar, apagar };
}

export type Habito = {
  id: number;
  chave: string;
  nome: string;
  grupo: string;
  categoriaId: number | null;
  origem: 'detectado' | 'cadastrado';
  metaSemana: number | null;
  pausado: boolean;
  horaInformada: number | null;
  valorInformado: number | null;
  /** minutos desde a meia-noite em SP; dos dados quando horaDosDados */
  horaMinutos: number | null;
  horaDosDados: boolean;
  valorCentavos: number | null;
  valorDosDados: boolean;
  vezesSemana: number;
  hojeVezes: number;
  /** minutos desde a hora típica (negativo = ainda não chegou) */
  atrasoMin: number | null;
  naJanela: boolean;
  ultimoEm: string | null;
};
export type Sugestao = {
  chave: string;
  nome: string;
  grupo: string;
  categoriaId: number | null;
  vezes: number;
  horaMinutos: number;
  valorCentavos: number;
};
export type Habitos = { habitos: Habito[]; sugestoes: Sugestao[] };

export function useHabitos() {
  const [dados, setDados] = useState<Habitos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = useCallback(() => api<Habitos>('habitos').then((d) => { setDados(d); setErro(null); }).catch((e) => setErro(e.message)), []);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { dados, erro, recarregar };
}

/** Os hábitos cujo + de 1 toque vale agora: mais perto da hora primeiro; no empate, o que já passou. */
export function habitosDeAgora(hs: Habito[]) {
  return hs
    .filter((h) => h.naJanela && h.atrasoMin !== null)
    .sort((a, b) => Math.abs(a.atrasoMin!) - Math.abs(b.atrasoMin!) || b.atrasoMin! - a.atrasoMin!);
}
