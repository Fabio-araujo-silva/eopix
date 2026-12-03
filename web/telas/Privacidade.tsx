/** Aberta pra qualquer um, com ou sem login. */
export function Privacidade() {
  return (
    <main className="tela texto">
      <header className="topo">
        <a className="marca pequena" href="/">eopix</a>
      </header>
      <h1>Seus dados no eopix</h1>

      <h2>Quem usa</h2>
      <p>O eopix é do Fabio e de amigos que ele libera. Só se entra com uma conta Google, pelo login de fabio-araujo.vercel.app. O app recebe seu nome, e-mail e foto do Google, e nenhuma senha.</p>

      <h2>Quem vê seus gastos</h2>
      <p>Só você. Cada consulta ao servidor filtra pela sua conta. O painel do admin mostra apenas e-mails, pedidos de acesso e a data do último uso. Não existe tela pra ver gasto de outra pessoa.</p>
      <p>Uma ressalva honesta: o Fabio administra o banco de dados onde tudo fica guardado. O app não dá a ele nenhuma tela pros seus dados, mas quem administra um servidor tem como acessá-lo.</p>

      <h2>Onde fica</h2>
      <p>Num banco Postgres (Neon) ligado ao app na Vercel. O código é aberto no GitHub. Seus dados nunca vão pro repositório.</p>

      <h2>Sair e apagar</h2>
      <p>Se o Fabio tirar seu e-mail da lista, você perde o acesso, mas nada é apagado. Pra apagar tudo, peça a ele.</p>
    </main>
  );
}
