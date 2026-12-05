import type { Card } from "../model.js";
import { ToneIcon } from "./Icon.js";

export function ResultCard({ index, title, card, testId }: { index: string; title: string; card: Card; testId: string }) {
  return (
    <section className={`card tone-${card.tone}`} aria-labelledby={`${testId}-title`} data-testid={testId} data-tone={card.tone}>
      <h3 id={`${testId}-title`}>
        <span className="card-index">{index}</span> {title}
      </h3>
      <p className="card-label">
        <ToneIcon tone={card.tone} />
        <span data-testid={`${testId}-label`}>{card.label}</span>
      </p>
      {card.qualifier && (
        <p className="card-qualifier" data-testid={`${testId}-qualifier`}>
          {card.qualifier}
        </p>
      )}
      {card.lines.length > 0 && (
        <ul className="card-lines">
          {card.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
