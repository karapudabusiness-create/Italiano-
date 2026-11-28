import type { Unit } from '../content/types';

/** Notatka gramatyczna. Jednostki autorskie mają zaufany HTML, jednostki AI — tekst (renderowany bezpiecznie). */
export function Note({ unit }: { unit: Unit }) {
  if (unit.noteIsHtml) return <div className="note" dangerouslySetInnerHTML={{ __html: unit.note }} />;
  return (
    <div className="note">
      {unit.note.split(/\n+/).filter(Boolean).map((line, i) => (
        <p key={i}>
          {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
            part.startsWith('**') && part.endsWith('**') ? <b key={j}>{part.slice(2, -2)}</b> : <span key={j}>{part}</span>,
          )}
        </p>
      ))}
    </div>
  );
}
