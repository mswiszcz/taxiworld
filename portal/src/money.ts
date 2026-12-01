const MICROS_PER_PENNY = 10_000;
const PENCE_PER_POUND = 100;
const MINUS = "−";
const POUNDS_AND_PENCE = /^\d+(\.\d{1,2})?$/;

function formatAbsolutePence(pence: number): string {
  const pounds = Math.floor(pence / PENCE_PER_POUND)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `£${pounds}.${(pence % PENCE_PER_POUND).toString().padStart(2, "0")}`;
}

export function formatPence(pence: number): string {
  const sign = pence < 0 ? MINUS : "";
  return `${sign}${formatAbsolutePence(Math.abs(pence))}`;
}

export function formatMicros(micros: number): string {
  const pence = Math.floor((Math.abs(micros) + MICROS_PER_PENNY / 2) / MICROS_PER_PENNY);
  return formatPence(micros < 0 ? -pence : pence);
}

export function poundsToPence(input: string): number | null {
  const trimmed = input.trim();
  if (!POUNDS_AND_PENCE.test(trimmed)) return null;
  return Math.round(Number(trimmed) * PENCE_PER_POUND);
}
