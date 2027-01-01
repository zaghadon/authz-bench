export default function Home() {
  return (
    <main>
      <h1>Ledgerly</h1>
      <p>Projects and invoices for small teams. This deployment serves the JSON API only.</p>
      <p>
        Sign in with <code>POST /api/login</code>, then send the returned token as a bearer token.
      </p>
    </main>
  );
}
