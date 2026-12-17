/** Round to cents. */
export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/** Round to one decimal place (percentages). */
export function round1(value) {
  return Math.round(Number(value) * 10) / 10;
}

/**
 * Percentage change from `previous` to `current`, or null when there is no
 * baseline to compare against.
 */
export function percentChange(current, previous) {
  if (!previous) return null;
  return round1(((current - previous) / Math.abs(previous)) * 100);
}

/** `part` as a percentage of `whole`; 0 when the whole is 0. */
export function percentOf(part, whole) {
  return whole ? round1((part / whole) * 100) : 0;
}

/** Australian dollars for server-rendered text (emails, assistant replies). */
export function formatAud(value) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(Number(value) || 0);
}

/**
 * Round each amount to cents while keeping the rounded total equal to the
 * rounded sum of the inputs. Any residual cent is given to the largest amount.
 * @param {number[]} amounts
 * @returns {number[]}
 */
export function roundPreservingTotal(amounts) {
  const rounded = amounts.map(round2);
  const target = round2(amounts.reduce((sum, amount) => sum + amount, 0));
  const residual = round2(target - rounded.reduce((sum, amount) => sum + amount, 0));
  if (residual !== 0 && rounded.length) {
    const largest = rounded.indexOf(Math.max(...rounded));
    rounded[largest] = round2(rounded[largest] + residual);
  }
  return rounded;
}
