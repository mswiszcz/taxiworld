import type { Passport } from "./passport.ts";

export function stampCustomers(
  marked: Set<number>,
  customers: readonly { id: number; destination: number }[],
  landmarks: readonly { id: string }[],
  passport: Passport | null,
): void {
  marked.clear();
  if (!passport) return;
  for (const customer of customers) {
    const landmark = landmarks[customer.destination];
    if (landmark && passport.isMissing(landmark.id)) marked.add(customer.id);
  }
}
