/** Only this child's own steps; never other stops. */
export const TRIP_STEPS = ['on_the_way', 'picked_up', 'dropped_off'] as const;
export type TripStep = (typeof TRIP_STEPS)[number];

/** Which step the child is on: 0 bus on the way, 1 picked up, 2 dropped off. */
export function stepIndex(lastEvent: string | null): number {
  return lastEvent === 'dropped_off' ? 2 : lastEvent === 'picked_up' ? 1 : 0;
}

/**
 * The child's trip in three bars (on the way → picked up → dropped off).
 * Done = blue, now = lime, later = soft. Works on the blue hero and on light cards.
 */
export function TripSteps({ reached, label, names }: { reached: number; label: string; names: Record<TripStep, string> }) {
  const finished = reached >= TRIP_STEPS.length - 1;
  return (
    <ol className="trip-steps" aria-label={label}>
      {TRIP_STEPS.map((step, index) => {
        const state = index < reached || (finished && index === reached) ? 'done' : index === reached ? 'now' : 'later';
        return (
          <li key={step} className="trip-step" data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
            <i aria-hidden />
            <span>{names[step]}</span>
          </li>
        );
      })}
    </ol>
  );
}
