// A better order for the stops that are left (master prompt §11), from real road times.
// Owner rule: never silent. The phone only SUGGESTS an order; the driver must accept it, and the
// accepted order is saved on the trip (trips.stop_order, migration 0024) so the school admin sees it.
// No paid optimiser: a nearest-neighbour start, then 2-opt swaps, on an OpenRouteService time matrix.

/** Seconds from row i to column j. Index 0 = where the bus is now, 1…n = the stops left. */
export type TimeMatrix = number[][];

const cost = (m: TimeMatrix, a: number, b: number) => m[a]?.[b] ?? Infinity;

/** Total seconds to drive the stops in this order, starting at the bus (index 0). */
export function pathSeconds(m: TimeMatrix, order: number[]): number {
  let total = 0;
  let at = 0;
  for (const next of order) {
    total += cost(m, at, next);
    at = next;
  }
  return total;
}

/** The quickest order found for stops 1…n (open path: the trip ends at the last stop). */
export function bestOrder(m: TimeMatrix): number[] {
  const n = m.length - 1;
  if (n <= 1) return n === 1 ? [1] : [];
  // Nearest neighbour.
  const left = new Set(Array.from({ length: n }, (_, i) => i + 1));
  const order: number[] = [];
  let at = 0;
  while (left.size > 0) {
    let pick = -1;
    for (const j of left) if (pick < 0 || cost(m, at, j) < cost(m, at, pick)) pick = j;
    order.push(pick);
    left.delete(pick);
    at = pick;
  }
  // 2-opt: reverse a piece of the path while that makes it quicker (road times are not symmetric,
  // so the whole path is priced each time; n is small: one route has at most ~40 stops).
  let better = true;
  let best = pathSeconds(m, order);
  for (let round = 0; better && round < 50; round += 1) {
    better = false;
    for (let i = 0; i < n - 1; i += 1) {
      for (let k = i + 1; k < n; k += 1) {
        const tried = [...order.slice(0, i), ...order.slice(i, k + 1).reverse(), ...order.slice(k + 1)];
        const seconds = pathSeconds(m, tried);
        if (seconds + 0.5 < best) {
          order.splice(0, n, ...tried);
          best = seconds;
          better = true;
        }
      }
    }
  }
  return order;
}

/** Suggest a new order only when it saves at least this much … */
export const MIN_SAVING_S = 90;
/** … and at least this share of the time left. */
export const MIN_SAVING_SHARE = 0.08;

export interface OrderSuggestion {
  /** Stop indexes (1…n) in the suggested order. */
  order: number[];
  currentSeconds: number;
  suggestedSeconds: number;
  savedSeconds: number;
}

/** A suggestion worth showing to the driver, or null when the planned order is already good. */
export function suggestOrder(m: TimeMatrix): OrderSuggestion | null {
  const n = m.length - 1;
  if (n < 2) return null;
  const planned = Array.from({ length: n }, (_, i) => i + 1);
  const currentSeconds = pathSeconds(m, planned);
  const order = bestOrder(m);
  const suggestedSeconds = pathSeconds(m, order);
  const savedSeconds = currentSeconds - suggestedSeconds;
  if (!Number.isFinite(savedSeconds) || savedSeconds < MIN_SAVING_S || savedSeconds < currentSeconds * MIN_SAVING_SHARE) return null;
  return { order, currentSeconds, suggestedSeconds, savedSeconds };
}
