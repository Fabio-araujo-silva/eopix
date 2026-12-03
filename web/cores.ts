// Uma cor por grupo fixo (paleta 500 do Tailwind, que é genérica). Fonte única: lista, soma e gráficos usam esta.
export const COR_GRUPO: Record<string, string> = {
  alimentacao: '#f97316',
  mercado: '#eab308',
  transporte: '#0ea5e9',
  casa: '#6366f1',
  saude: '#10b981',
  educacao: '#06b6d4',
  assinaturas: '#a855f7',
  servicos: '#64748b',
  lazer: '#3b82f6',
  compras: '#ec4899',
  viagem: '#d946ef',
  outros: '#71717a',
};

export const corDoGrupo = (grupo: string) => COR_GRUPO[grupo] ?? COR_GRUPO.outros;
