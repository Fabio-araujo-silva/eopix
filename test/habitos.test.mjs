import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { subir, token } from './ajuda.mjs';
import { detectar, distanciaMin, inicioDaSemana, mediana, minutosEmSP, resumoHabito } from '../servidor/habitos.js';

let s;
const FABIO = token('admin@exemplo.com');
const LIA = token('lia@exemplo.com');
const ZE = token('ze@exemplo.com'); // fora da lista

before(async () => {
  s = await subir({ admins: 'admin@exemplo.com' });
  await s.api('admin/liberar', { metodo: 'POST', tk: FABIO, json: { email: 'lia@exemplo.com' } });
});
after(async () => { await s?.parar(); });

const DIA = 86_400_000;
const em = (iso) => new Date(iso);

test('relógio de São Paulo, distância na meia-noite e mediana', () => {
  assert.equal(minutosEmSP('2026-12-02T19:10:00Z'), 16 * 60 + 10);
  assert.equal(minutosEmSP('2026-12-03T02:30:00Z'), 23 * 60 + 30);
  assert.equal(distanciaMin(10, 1430), 20);
  assert.equal(distanciaMin(900, 960), 60);
  assert.equal(mediana([]), null);
  assert.equal(mediana([900, 850, 800]), 850);
  assert.equal(mediana([800, 850, 900, 1000]), 875);
});

test('a semana da meta começa na segunda, em São Paulo', () => {
  assert.equal(inicioDaSemana(em('2026-12-03T15:00:00Z')), '2026-11-30'); // quinta
  assert.equal(inicioDaSemana(em('2026-12-06T15:00:00Z')), '2026-11-30'); // domingo
  assert.equal(inicioDaSemana(em('2026-11-30T15:00:00Z')), '2026-11-30'); // segunda
  assert.equal(inicioDaSemana(em('2026-11-30T02:00:00Z')), '2026-11-23'); // domingo 23h em SP
});

const agora = em('2026-12-03T19:00:00Z'); // quinta, 16h em SP
const pq = (iso, valor = 850) => ({ categoriaId: 7, grupo: 'alimentacao', quando: iso, valorCentavos: valor, descricao: 'Pão de queijo' });

test('detecta: mesma categoria em 3 dias, perto da mesma hora, nas últimas 2 semanas', () => {
  const lancs = [pq('2026-12-02T19:10:00Z', 850), pq('2026-12-01T18:40:00Z', 900), pq('2026-11-28T19:30:00Z', 800)];
  const [a] = detectar(lancs, agora);
  assert.equal(a.chave, 'c7');
  assert.equal(a.vezes, 3);
  assert.equal(a.horaMinutos, 16 * 60 + 10);
  assert.equal(a.valorCentavos, 850);
});

test('não detecta: mesmo dia, horários espalhados, velho demais ou já ignorado', () => {
  const mesmoDia = [pq('2026-12-02T12:00:00Z'), pq('2026-12-02T12:30:00Z'), pq('2026-12-02T13:00:00Z')];
  assert.equal(detectar(mesmoDia, agora).length, 0);
  const espalhado = [pq('2026-12-02T11:00:00Z'), pq('2026-12-01T19:00:00Z'), pq('2026-11-30T23:30:00Z')];
  assert.equal(detectar(espalhado, agora).length, 0);
  const velho = [pq('2026-12-02T19:00:00Z'), pq('2026-12-01T19:00:00Z'), pq('2026-11-15T19:00:00Z')];
  assert.equal(detectar(velho, agora).length, 0);
  const ok = [pq('2026-12-02T19:00:00Z'), pq('2026-12-01T19:00:00Z'), pq('2026-11-30T19:00:00Z')];
  assert.equal(detectar(ok, agora, new Set(['c7'])).length, 0);
});

test('resumo: hora e valor saem dos dados; sem dados, vale o informado', () => {
  const lancs = [pq('2026-12-02T19:10:00Z', 900), pq('2026-12-01T18:40:00Z', 900), pq('2026-11-26T19:20:00Z', 700)];
  const r = resumoHabito({ horaMinutos: 600, valorCentavos: 500 }, lancs, agora);
  assert.equal(r.horaMinutos, 16 * 60 + 10);
  assert.ok(r.horaDosDados);
  assert.equal(r.valorCentavos, 900);
  assert.equal(r.vezesSemana, 2); // 26/11 é da semana passada
  assert.equal(r.atrasoMin, -10);
  assert.ok(r.naJanela);

  const vazio = resumoHabito({ horaMinutos: 8 * 60, valorCentavos: 600 }, [], agora);
  assert.equal(vazio.horaMinutos, 480);
  assert.equal(vazio.valorCentavos, 600);
  assert.equal(vazio.naJanela, false);
  assert.equal(resumoHabito({ horaMinutos: 960, pausado: true }, [], agora).naJanela, false);
});

test('perfil: primeira entrada e teto do mês', async () => {
  let eu = (await s.api('eu', { tk: LIA })).corpo;
  assert.equal(eu.comecou, false);
  assert.equal(eu.tetoEscolhaCentavos, null);
  assert.equal((await s.api('perfil', { metodo: 'PUT', tk: LIA, json: { tetoEscolhaCentavos: 0 } })).status, 400);
  await s.api('perfil', { metodo: 'PUT', tk: LIA, json: { tetoEscolhaCentavos: 60_000, comecou: true } });
  eu = (await s.api('eu', { tk: LIA })).corpo;
  assert.equal(eu.comecou, true);
  assert.equal(eu.tetoEscolhaCentavos, 60_000);
  await s.api('perfil', { metodo: 'PUT', tk: LIA, json: { tetoEscolhaCentavos: null } });
  assert.equal((await s.api('eu', { tk: LIA })).corpo.tetoEscolhaCentavos, null);
  assert.equal((await s.api('perfil', { metodo: 'PUT', tk: ZE, json: { comecou: true } })).status, 403);
});

let cafe;
test('hábito cadastrado vira categoria sua e não repete', async () => {
  const r = await s.api('habitos', { metodo: 'POST', tk: FABIO, json: { nome: 'Café', grupo: 'alimentacao', valorCentavos: 600, horaMinutos: 480, metaSemana: 5 } });
  assert.equal(r.status, 201);
  const { habitos } = (await s.api('habitos', { tk: FABIO })).corpo;
  cafe = habitos[0];
  assert.equal(cafe.nome, 'Café');
  assert.equal(cafe.origem, 'cadastrado');
  assert.ok(cafe.categoriaId);
  assert.equal(cafe.valorCentavos, 600);
  assert.equal(cafe.horaMinutos, 480);
  assert.equal(cafe.metaSemana, 5);
  const cats = (await s.api('categorias', { tk: FABIO })).corpo.categorias;
  assert.ok(cats.some((c) => c.id === cafe.categoriaId && c.nome === 'Café'));
  assert.equal((await s.api('habitos', { metodo: 'POST', tk: FABIO, json: { nome: 'café', grupo: 'alimentacao' } })).status, 409);
});

test('o + de 1 toque conta na semana e o valor passa a vir dos dados', async () => {
  const r = await s.api('lancamentos/hab-0001-cafe', {
    metodo: 'PUT', tk: FABIO,
    json: { valorCentavos: 700, descricao: 'Café', quando: new Date().toISOString(), categoriaId: cafe.categoriaId, origem: 'habito' },
  });
  assert.equal(r.corpo.lancamento.origem, 'habito');
  const h = (await s.api('habitos', { tk: FABIO })).corpo.habitos[0];
  assert.equal(h.vezesSemana, 1);
  assert.equal(h.valorCentavos, 700);
  assert.equal(h.horaMinutos, 480); // com 1 vez só, a hora ainda é a informada
});

test('o que se repete vira sugestão; "foi só uma vez" esconde; aceitar vira hábito', async () => {
  const hora = Date.now() - 2 * 3600_000; // há 2 h, em 3 dias seguidos
  for (const d of [1, 2, 3]) {
    await s.api(`lancamentos/hab-lazer-${d}`, {
      metodo: 'PUT', tk: FABIO,
      json: { valorCentavos: 1500, descricao: 'Sorvete', quando: new Date(hora - d * DIA).toISOString(), grupo: 'lazer' },
    });
  }
  let { sugestoes } = (await s.api('habitos', { tk: FABIO })).corpo;
  assert.equal(sugestoes.length, 1);
  assert.equal(sugestoes[0].chave, 'glazer');
  assert.equal(sugestoes[0].nome, 'Sorvete');
  assert.equal(sugestoes[0].vezes, 3);

  assert.equal((await s.api('habitos/recusar', { metodo: 'POST', tk: FABIO, json: { chave: 'x; drop' } })).status, 400);
  await s.api('habitos/recusar', { metodo: 'POST', tk: FABIO, json: { chave: 'glazer' } });
  assert.equal((await s.api('habitos', { tk: FABIO })).corpo.sugestoes.length, 0);

  await s.api('habitos', { metodo: 'POST', tk: FABIO, json: { grupo: 'lazer', nome: 'Sorvete', origem: 'detectado' } });
  const { habitos } = (await s.api('habitos', { tk: FABIO })).corpo;
  const sorvete = habitos.find((h) => h.chave === 'glazer');
  assert.equal(sorvete.origem, 'detectado');
  assert.equal(sorvete.categoriaId, null);
  assert.ok(sorvete.horaDosDados);
  assert.equal(sorvete.valorCentavos, 1500);
});

test('meta, pausar e encerrar; ninguém mexe no hábito dos outros', async () => {
  assert.equal((await s.api(`habitos/${cafe.id}`, { metodo: 'PATCH', tk: FABIO, json: { metaSemana: 30 } })).status, 400);
  await s.api(`habitos/${cafe.id}`, { metodo: 'PATCH', tk: FABIO, json: { metaSemana: 3, pausado: true } });
  let h = (await s.api('habitos', { tk: FABIO })).corpo.habitos.find((x) => x.id === cafe.id);
  assert.equal(h.metaSemana, 3);
  assert.equal(h.pausado, true);
  assert.equal(h.naJanela, false);

  assert.equal((await s.api(`habitos/${cafe.id}`, { metodo: 'PATCH', tk: LIA, json: { pausado: false } })).status, 404);
  assert.equal((await s.api(`habitos/${cafe.id}`, { metodo: 'DELETE', tk: LIA })).status, 404);
  assert.equal((await s.api('habitos', { tk: LIA })).corpo.habitos.length, 0);

  await s.api(`habitos/${cafe.id}`, { metodo: 'DELETE', tk: FABIO });
  assert.ok(!(await s.api('habitos', { tk: FABIO })).corpo.habitos.some((x) => x.id === cafe.id));
  // os lançamentos ficam
  const l = (await s.api('lancamentos', { tk: FABIO })).corpo.lancamentos;
  assert.ok(l.some((x) => x.id === 'hab-0001-cafe'));
});
