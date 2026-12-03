import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { subir, token, APP } from './ajuda.mjs';
import { normalizarEmail, emailValido, admins, situacao } from '../servidor/acesso.js';

test('regras puras de acesso', () => {
  assert.equal(normalizarEmail('  Ana@Exemplo.COM '), 'ana@exemplo.com');
  assert.ok(emailValido('ana@exemplo.com'));
  assert.ok(!emailValido('ana@'));
  assert.deepEqual([...admins({ EOPIX_ADMINS: 'A@x.com, b@y.com,' })], ['a@x.com', 'b@y.com']);
  assert.equal(situacao({ admin: true, naLista: false, pediu: false }), 'liberado');
  assert.equal(situacao({ admin: false, naLista: true, pediu: true }), 'liberado');
  assert.equal(situacao({ admin: false, naLista: false, pediu: true }), 'pedido');
  assert.equal(situacao({ admin: false, naLista: false, pediu: false }), 'fechado');
});

let s;
before(async () => { s = await subir(); });
after(async () => { await s?.parar(); });

test('sem token, /api/eu pede login', async () => {
  const r = await s.api('eu');
  assert.equal(r.status, 401);
});

test('token de outro app não vale aqui', async () => {
  const r = await s.api('eu', { tk: token('ana@exemplo.com', { aud: 'https://outro-fabio-araujo.vercel.app' }) });
  assert.equal(r.status, 401);
  assert.notEqual(APP, 'https://outro-fabio-araujo.vercel.app');
});

test('admin entra liberado; desconhecido entra fechado', async () => {
  const adm = await s.api('eu', { tk: token('Admin@Exemplo.com') });
  assert.equal(adm.status, 200);
  assert.equal(adm.corpo.acesso, 'liberado');
  assert.equal(adm.corpo.admin, true);
  assert.equal(adm.corpo.email, 'admin@exemplo.com');
  assert.equal(adm.corpo.id, undefined);

  const ana = await s.api('eu', { tk: token('ana@exemplo.com') });
  assert.equal(ana.corpo.acesso, 'fechado');
  assert.equal(ana.corpo.admin, false);
});

test('quem está fora pede acesso uma vez só', async () => {
  const bia = token('bia@exemplo.com');
  const p1 = await s.api('pedir-acesso', { metodo: 'POST', tk: bia });
  assert.deepEqual(p1.corpo, { acesso: 'pedido' });
  const antes = await s.sql("SELECT pedido_em FROM pedidos_acesso WHERE email = 'bia@exemplo.com'");
  await s.api('pedir-acesso', { metodo: 'POST', tk: bia });
  const depois = await s.sql("SELECT pedido_em FROM pedidos_acesso WHERE email = 'bia@exemplo.com'");
  assert.equal(depois.rows.length, 1);
  assert.deepEqual(depois.rows[0].pedido_em, antes.rows[0].pedido_em);
  assert.equal((await s.api('eu', { tk: bia })).corpo.acesso, 'pedido');
});

test('admin não entra na fila de pedidos', async () => {
  const r = await s.api('pedir-acesso', { metodo: 'POST', tk: token('admin@exemplo.com') });
  assert.deepEqual(r.corpo, { acesso: 'liberado' });
  const n = await s.sql("SELECT count(*)::int AS n FROM pedidos_acesso WHERE email = 'admin@exemplo.com'");
  assert.equal(n.rows[0].n, 0);
});

test('saúde responde com o banco', async () => {
  const r = await s.api('saude');
  assert.deepEqual(r.corpo, { ok: true, banco: true });
});
