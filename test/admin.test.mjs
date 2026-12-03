import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { subir, token } from './ajuda.mjs';

let s;
before(async () => { s = await subir({ admins: 'admin@exemplo.com' }); });
after(async () => { await s?.parar(); });

const ADMIN = token('admin@exemplo.com');
const CAIO = token('caio@exemplo.com');
const DUDA = token('duda@exemplo.com');

test('quem não é admin não vê nem mexe no painel', async () => {
  assert.equal((await s.api('admin', { tk: CAIO })).status, 403);
  assert.equal((await s.api('admin/liberar', { metodo: 'POST', tk: CAIO, json: { email: 'caio@exemplo.com' } })).status, 403);
});

test('pedido aparece no painel e liberar tira da fila', async () => {
  await s.api('pedir-acesso', { metodo: 'POST', tk: CAIO });
  let painel = (await s.api('admin', { tk: ADMIN })).corpo;
  assert.deepEqual(painel.pedidos.map((p) => p.email), ['caio@exemplo.com']);
  assert.deepEqual(painel.admins, ['admin@exemplo.com']);

  const r = await s.api('admin/liberar', { metodo: 'POST', tk: ADMIN, json: { email: ' Caio@Exemplo.com ' } });
  assert.equal(r.status, 200);
  painel = (await s.api('admin', { tk: ADMIN })).corpo;
  assert.equal(painel.pedidos.length, 0);
  assert.equal(painel.pessoas[0].email, 'caio@exemplo.com');
  assert.equal(painel.pessoas[0].nome, 'caio');
  assert.equal((await s.api('eu', { tk: CAIO })).corpo.acesso, 'liberado');
});

test('o painel nunca traz nada além de e-mail, nome e datas', async () => {
  const painel = (await s.api('admin', { tk: ADMIN })).corpo;
  for (const p of painel.pessoas) assert.deepEqual(Object.keys(p).sort(), ['adicionado_em', 'email', 'nome', 'ultimo_acesso']);
  for (const p of painel.pedidos) assert.deepEqual(Object.keys(p).sort(), ['email', 'nome', 'pedido_em']);
});

test('admin pode liberar alguém que nunca entrou', async () => {
  await s.api('admin/liberar', { metodo: 'POST', tk: ADMIN, json: { email: 'duda@exemplo.com' } });
  const painel = (await s.api('admin', { tk: ADMIN })).corpo;
  const duda = painel.pessoas.find((p) => p.email === 'duda@exemplo.com');
  assert.equal(duda.ultimo_acesso, null);
  assert.equal((await s.api('eu', { tk: DUDA })).corpo.acesso, 'liberado');
});

test('recusar tira da fila e a pessoa pode pedir de novo', async () => {
  const eva = token('eva@exemplo.com');
  await s.api('pedir-acesso', { metodo: 'POST', tk: eva });
  await s.api('admin/recusar', { metodo: 'POST', tk: ADMIN, json: { email: 'eva@exemplo.com' } });
  assert.equal((await s.api('eu', { tk: eva })).corpo.acesso, 'fechado');
  await s.api('pedir-acesso', { metodo: 'POST', tk: eva });
  assert.equal((await s.api('eu', { tk: eva })).corpo.acesso, 'pedido');
});

test('remover tira o acesso; admin não pode ser removido por aqui', async () => {
  await s.api('admin/remover', { metodo: 'POST', tk: ADMIN, json: { email: 'caio@exemplo.com' } });
  assert.equal((await s.api('eu', { tk: CAIO })).corpo.acesso, 'fechado');
  const r = await s.api('admin/remover', { metodo: 'POST', tk: ADMIN, json: { email: 'admin@exemplo.com' } });
  assert.equal(r.status, 409);
});

test('pedido de quem virou admin some da fila', async () => {
  await s.sql("INSERT INTO pedidos_acesso (email, nome) VALUES ('admin@exemplo.com', 'admin')");
  const painel = (await s.api('admin', { tk: ADMIN })).corpo;
  assert.ok(!painel.pedidos.some((p) => p.email === 'admin@exemplo.com'));
});

test('e-mail inválido é recusado', async () => {
  const r = await s.api('admin/liberar', { metodo: 'POST', tk: ADMIN, json: { email: 'não é email' } });
  assert.equal(r.status, 400);
});
