export function Home() {
  return (
    <main className="home">
      <h1>Familiada</h1>
      <nav>
        <a href="/panel">
          <strong>Panel prowadzącego</strong>
          <p>Zostaje na laptopie. Tu odkrywasz odpowiedzi, dajesz iksy i przyznajesz punkty.</p>
        </a>
        <a href="/tablica" target="tablica">
          <strong>Tablica</strong>
          <p>Przeciągnij to okno na telewizor i kliknij w nie raz: włączy się pełny ekran i dźwięk.</p>
        </a>
      </nav>
    </main>
  );
}
