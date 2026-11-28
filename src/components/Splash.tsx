/** Ekran ładowania: logo i nazwa (ten sam wygląd co statyczny ekran w index.html, więc nic nie mruga) */
export function Splash() {
  return (
    <div className="splash" aria-busy="true" aria-label="Ładowanie">
      <svg viewBox="0 0 180 180" className="splash-ring" aria-hidden="true">
        <circle cx="90" cy="90" r="70" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="14" />
        <circle cx="90" cy="90" r="70" fill="none" stroke="#f5c518" strokeWidth="14" strokeLinecap="round" strokeDasharray="440" strokeDashoffset="120" transform="rotate(-90 90 90)" />
      </svg>
      <div className="splash-name">Italiano</div>
    </div>
  );
}
