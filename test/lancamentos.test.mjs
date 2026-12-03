import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { subir, token } from './ajuda.mjs';
import { diaEmSP, periodo, validarLancamento } from '../servidor/lancamentos.js';

let s;
const FABIO = token('admin@exemplo.com');
const LIA = token('lia@exemplo.com');
let pqId; // categoria "Pão de queijo"

before(async () => {
  s = await subir({ admins: 'admin@exemplo.com' });
  await s.api('admin/liberar', { metodo: 'POST', tk: FABIO, json: { email: 'lia@exemplo.com' } });
  pqId = (await s.api('categorias', { metodo: 'POST', tk: FABIO, json: { grupo: 'alimentacao', nome: 'Pão de queijo' } })).corpo.categoria.id;
});
after(async () => { await s?.parar(); });

const base = { valorCentavos: 850, descricao: 'Pão de queijo', quando: '2026-12-02T19:10:00.000Z' };
const ate = '2026-12-31';
const listar = (tk, de = '2026-11-01') => s.api(`lancamentos?de=${de}&ate=${ate}`, { tk });

test('regras puras: valor, descrição, data e pagamento', () => {
  const agora = new Date('2026-12-03T12:00:00Z');
  assert.throws(() => validarLancamento({ ...base, valorCentavos: 0, grupo: 'lazer' }, agora), /maior que zero/);
  assert.throws(() => validarLancamento({ ...base, valorCentavos: 8.5, grupo: 'lazer' }, agora), /maior que zero/);
  assert.throws(() => validarLancamento({ ...base, descricao: '  ', grupo: 'lazer' }, agora), /escreva/);
  assert.throws(() => validarLancamento({ ...base, descricao: 'x'.repeat(71), grupo: 'lazer' }, agora), /70/);
  assert.throws(() => validarLancamento({ ...base, quando: '2026-12-04T12:00:00Z', grupo: 'lazer' }, agora), /futuro/);
  assert.throws(() => validarLancamento({ ...base, pagamento: 'boleto', grupo: 'lazer' }, agora), /pagamento/);
  assert.throws(() => validarLancamento({ ...base }, agora), /categoria/);
  // 3 minutos adiantado ainda passa (relógio do celular)
  assert.ok(validarLancamento({ ...base, quando: '2026-12-03T12:03:00Z', grupo: 'lazer' }, agora));
});

test('dia e mês contados no fuso de São Paulo', () => {
  assert.equal(diaEmSP(new Date('2026-12-01T01:00:00Z')), '2026-11-30');
  assert.deepEqual(periodo(undefined, undefined, new Date('2026-12-03T15:00:00Z')), { de: '2026-12-01', ate: '2026-12-03' });
  assert.throws(() => periodo('2025-01-01', '2026-12-01'), /12 meses/);
  assert.throws(() => periodo('2026-12-05', '2026-12-01'), /antes/);
});

test('o + grava com categoria própria e o grupo vem dela', async () => {
  const r = await s.api('lancamentos/aaaa-0001-pq', { metodo: 'PUT', tk: FABIO, json: { ...base, categoriaId: pqId, pagamento: 'pix' } });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.lancamento.grupo, 'alimentacao');
  assert.equal(r.corpo.lancamento.categoriaId, pqId);
});

test('reenviar o mesmo id não duplica (edita)', async () => {
  await s.api('lancamentos/aaaa-0001-pq', { metodo: 'PUT', tk: FABIO, json: { ...base, valorCentavos: 900, categoriaId: pqId, pagamento: 'pix' } });
  const l = (await listar(FABIO)).corpo.lancamentos;
  assert.equal(l.length, 1);
  assert.equal(l[0].valorCentavos, 900);
});

test('soma por grupo, por categoria e escolha × essencial', async () => {
  await s.api('lancamentos/aaaa-0002-mercado', { metodo: 'PUT', tk: FABIO, json: { valorCentavos: 12_000, descricao: 'Compra da semana', quando: '2026-12-01T13:00:00Z', grupo: 'mercado', pagamento: 'debito' } });
  const t = (await listar(FABIO)).corpo.totais;
  assert.equal(t.total, 12_900);
  assert.equal(t.escolha, 900);
  assert.equal(t.essencial, 12_000);
  assert.deepEqual(t.porGrupo, { alimentacao: 900, mercado: 12_000 });
  assert.deepEqual(t.porCategoria, { [pqId]: 900 });
});

test('lançamento às 22h de 30/11 em SP cai em novembro', async () => {
  await s.api('lancamentos/aaaa-0003-noite', { metodo: 'PUT', tk: FABIO, json: { valorCentavos: 1500, descricao: 'Sorvete', quando: '2026-12-01T01:00:00Z', grupo: 'alimentacao' } });
  const dez = (await listar(FABIO, '2026-12-01')).corpo.lancamentos.map((l) => l.id);
  assert.ok(!dez.includes('aaaa-0003-noite'));
  const nov = (await s.api('lancamentos?de=2026-11-30&ate=2026-11-30', { tk: FABIO })).corpo.lancamentos.map((l) => l.id);
  assert.deepEqual(nov, ['aaaa-0003-noite']);
});

test('o + lembra a última forma de pagamento da categoria e do grupo', async () => {
  const { grupos, categorias } = (await s.api('categorias', { tk: FABIO })).corpo;
  assert.equal(categorias.find((c) => c.id === pqId).ultimoPagamento, 'pix');
  assert.equal(grupos.find((g) => g.id === 'mercado').ultimoPagamento, 'debito');
  assert.equal(grupos.find((g) => g.id === 'lazer').ultimoPagamento, null);
});

test('apagar some na hora e o desfazer traz de volta', async () => {
  assert.equal((await s.api('lancamentos/aaaa-0002-mercado', { metodo: 'DELETE', tk: FABIO })).status, 200);
  assert.ok(!(await listar(FABIO)).corpo.lancamentos.some((l) => l.id === 'aaaa-0002-mercado'));
  assert.equal((await s.api('lancamentos/aaaa-0002-mercado/restaurar', { metodo: 'POST', tk: FABIO })).status, 200);
  assert.ok((await listar(FABIO)).corpo.lancamentos.some((l) => l.id === 'aaaa-0002-mercado'));
});

test('apagado há mais de 30 dias some de vez', async () => {
  await s.api('lancamentos/aaaa-0002-mercado', { metodo: 'DELETE', tk: FABIO });
  await s.sql("UPDATE lancamentos SET apagado_em = now() - interval '31 days' WHERE id = 'aaaa-0002-mercado'");
  await listar(FABIO);
  const n = await s.sql("SELECT count(*)::int AS n FROM lancamentos WHERE id = 'aaaa-0002-mercado'");
  assert.equal(n.rows[0].n, 0);
  assert.equal((await s.api('lancamentos/aaaa-0002-mercado/restaurar', { metodo: 'POST', tk: FABIO })).status, 404);
});

test('ninguém vê nem mexe no lançamento de outra pessoa', async () => {
  assert.equal((await listar(LIA)).corpo.lancamentos.length, 0);
  const r = await s.api('lancamentos/aaaa-0001-pq', { metodo: 'PUT', tk: LIA, json: { ...base, grupo: 'lazer' } });
  assert.equal(r.status, 404);
  assert.equal((await s.api('lancamentos/aaaa-0001-pq', { metodo: 'DELETE', tk: LIA })).status, 404);
  // nem usando a categoria dele
  const c = await s.api('lancamentos/bbbb-0001-lia', { metodo: 'PUT', tk: LIA, json: { ...base, categoriaId: pqId } });
  assert.equal(c.status, 400);
});

test('apagar a categoria deixa os lançamentos no grupo', async () => {
  await s.api(`categorias/${pqId}`, { metodo: 'DELETE', tk: FABIO });
  const l = (await listar(FABIO)).corpo.lancamentos.find((x) => x.id === 'aaaa-0001-pq');
  assert.equal(l.categoriaId, null);
  assert.equal(l.grupo, 'alimentacao');
});
