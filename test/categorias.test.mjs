import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { subir, token } from './ajuda.mjs';
import { GRUPOS, tipoEfetivo } from '../servidor/categorias.js';

let s;
const FABIO = token('admin@exemplo.com');
const LIA = token('lia@exemplo.com');
const ZE = token('ze@exemplo.com'); // fora da lista
before(async () => {
  s = await subir({ admins: 'admin@exemplo.com' });
  await s.api('admin/liberar', { metodo: 'POST', tk: FABIO, json: { email: 'lia@exemplo.com' } });
});
after(async () => { await s?.parar(); });

test('12 grupos fixos, cada um escolha ou essencial', () => {
  assert.equal(GRUPOS.length, 12);
  assert.equal(GRUPOS.find((g) => g.id === 'lazer').tipo, 'escolha');
  assert.equal(GRUPOS.find((g) => g.id === 'mercado').tipo, 'essencial');
  assert.equal(tipoEfetivo({ tipoCategoria: null, tipoGrupoUsuario: undefined, grupo: 'mercado' }), 'essencial');
  assert.equal(tipoEfetivo({ tipoCategoria: 'escolha', tipoGrupoUsuario: 'essencial', grupo: 'mercado' }), 'escolha');
});

test('quem está fora da lista não vê categorias', async () => {
  assert.equal((await s.api('categorias', { tk: ZE })).status, 403);
});

test('cria categoria própria dentro de um grupo, herdando o tipo', async () => {
  const r = await s.api('categorias', { metodo: 'POST', tk: FABIO, json: { grupo: 'alimentacao', nome: '  Pão   de queijo ' } });
  assert.equal(r.status, 201);
  assert.equal(r.corpo.categoria.nome, 'Pão de queijo');
  assert.equal(r.corpo.categoria.tipo, 'escolha');
  assert.equal(r.corpo.categoria.tipoProprio, null);
});

test('nome repetido (sem ligar pra maiúscula) é recusado', async () => {
  const r = await s.api('categorias', { metodo: 'POST', tk: FABIO, json: { grupo: 'lazer', nome: 'pão de queijo' } });
  assert.equal(r.status, 409);
});

test('grupo desconhecido e nome vazio são recusados', async () => {
  assert.equal((await s.api('categorias', { metodo: 'POST', tk: FABIO, json: { grupo: 'cassino', nome: 'x' } })).status, 400);
  assert.equal((await s.api('categorias', { metodo: 'POST', tk: FABIO, json: { grupo: 'lazer', nome: '   ' } })).status, 400);
});

test('trocar o tipo do grupo vale só pra quem trocou e muda as categorias que herdam', async () => {
  await s.api('categorias', { metodo: 'POST', tk: FABIO, json: { grupo: 'mercado', nome: 'Feira' } });
  await s.api('grupos/mercado', { metodo: 'PUT', tk: FABIO, json: { tipo: 'escolha' } });
  const meu = (await s.api('categorias', { tk: FABIO })).corpo;
  assert.equal(meu.grupos.find((g) => g.id === 'mercado').tipo, 'escolha');
  assert.equal(meu.categorias.find((c) => c.nome === 'Feira').tipo, 'escolha');
  const dela = (await s.api('categorias', { tk: LIA })).corpo;
  assert.equal(dela.grupos.find((g) => g.id === 'mercado').tipo, 'essencial');
  // voltar ao padrão apaga a troca
  await s.api('grupos/mercado', { metodo: 'PUT', tk: FABIO, json: { tipo: 'essencial' } });
  const n = await s.sql('SELECT count(*)::int AS n FROM grupos_usuario');
  assert.equal(n.rows[0].n, 0);
});

test('categoria pode ter tipo próprio e voltar a herdar', async () => {
  const { categorias } = (await s.api('categorias', { tk: FABIO })).corpo;
  const feira = categorias.find((c) => c.nome === 'Feira');
  let r = await s.api(`categorias/${feira.id}`, { metodo: 'PATCH', tk: FABIO, json: { tipo: 'escolha' } });
  assert.equal(r.corpo.categoria.tipo, 'escolha');
  r = await s.api(`categorias/${feira.id}`, { metodo: 'PATCH', tk: FABIO, json: { tipo: null, nome: 'Feira de domingo' } });
  assert.equal(r.corpo.categoria.tipo, 'essencial');
  assert.equal(r.corpo.categoria.nome, 'Feira de domingo');
});

test('cada pessoa só vê e mexe nas próprias categorias', async () => {
  const dela = (await s.api('categorias', { tk: LIA })).corpo;
  assert.equal(dela.categorias.length, 0);
  const { categorias } = (await s.api('categorias', { tk: FABIO })).corpo;
  const alvo = categorias[0];
  assert.equal((await s.api(`categorias/${alvo.id}`, { metodo: 'PATCH', tk: LIA, json: { nome: 'hack' } })).status, 404);
  assert.equal((await s.api(`categorias/${alvo.id}`, { metodo: 'DELETE', tk: LIA })).status, 404);
  // e ela pode ter uma com o mesmo nome
  const r = await s.api('categorias', { metodo: 'POST', tk: LIA, json: { grupo: 'alimentacao', nome: 'Pão de queijo' } });
  assert.equal(r.status, 201);
});

test('apagar a categoria libera o nome de novo', async () => {
  const { categorias } = (await s.api('categorias', { tk: FABIO })).corpo;
  const pq = categorias.find((c) => c.nome === 'Pão de queijo');
  assert.equal((await s.api(`categorias/${pq.id}`, { metodo: 'DELETE', tk: FABIO })).status, 200);
  assert.ok(!(await s.api('categorias', { tk: FABIO })).corpo.categorias.some((c) => c.id === pq.id));
  const r = await s.api('categorias', { metodo: 'POST', tk: FABIO, json: { grupo: 'alimentacao', nome: 'Pão de queijo' } });
  assert.equal(r.status, 201);
});
