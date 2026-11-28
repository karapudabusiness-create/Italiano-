/** Ekran ładowania: logo Parliamo (ten sam wygląd co statyczny ekran w index.html, więc nic nie mruga) */
export function Splash() {
  return (
    <div className="splash" aria-busy="true" aria-label="Ładowanie">
      <img className="splash-logo" src={import.meta.env.BASE_URL + 'logo-white.png'} alt="Parliamo" width={220} height={220} />
    </div>
  );
}
