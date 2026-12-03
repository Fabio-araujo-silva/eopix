const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** 850 → "R$ 8,50". Dinheiro anda sempre em centavos inteiros. */
export const reais = (centavos: number) => BRL.format(centavos / 100);

/** Digitação estilo app de banco: só dígitos, os dois últimos são os centavos. "850" → 850. */
export function centavosDigitados(texto: string): number {
  const digitos = texto.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
  return digitos ? Number(digitos) : 0;
}

export const FUSO = 'America/Sao_Paulo';

/** AAAA-MM-DD no fuso de São Paulo. */
export const diaSP = (d: Date | string) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(d));

export const hora = (d: string) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });

export function nomeDoDia(dia: string, hoje = diaSP(new Date())): string {
  const ontem = diaSP(new Date(Date.now() - 86_400_000));
  if (dia === hoje) return 'Hoje';
  if (dia === ontem) return 'Ontem';
  return new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
}

/** Valor pro <input type="datetime-local"> no horário de São Paulo. */
export function paraCampoDataHora(d: Date): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d)
    .reduce<Record<string, string>>((a, x) => ((a[x.type] = x.value), a), {});
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Do campo (horário de São Paulo, UTC-3 o ano todo desde 2019) pra ISO. */
export const doCampoDataHora = (v: string) => new Date(`${v}:00-03:00`).toISOString();

/** 960 → "16h", 970 → "16h10". */
export function horaDeMinutos(m: number) {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return min ? `${h}h${String(min).padStart(2, '0')}` : `${h}h`;
}

/** Valor do <input type="time"> ↔ minutos. */
export const minutosDoCampo = (v: string) => (/^\d{2}:\d{2}$/.test(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : null);
export const campoDeMinutos = (m: number | null) => (m === null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);

/** "Bom dia" das 5h ao meio-dia, "boa tarde" até as 18h, "boa noite" no resto (relógio de SP). */
export function saudacao(agora = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' }).format(agora));
  return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
}
