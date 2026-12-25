import type { Faker } from "@faker-js/faker";
import { EXPECTED_COUNTS, type CustomerRecord, type CustomerStatus } from "../types.js";
import { YEAR_END_MS, YEAR_START_MS, msToIso } from "../utils/dates.js";
import type { SeededRandom } from "../utils/random.js";

function sanitizeEmailPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 40) || "user";
}

function generatePhone(rng: SeededRandom): string | null {
  // ~10% of customers omit a phone number to exercise nullable column handling.
  if (rng.chance(0.1)) {
    return null;
  }
  const area = rng.int(201, 989);
  const exchange = rng.int(200, 999);
  const line = rng.int(1000, 9999);
  return `+1-${area}-${exchange}-${line}`;
}

export function generateCustomers(rng: SeededRandom, faker: Faker): CustomerRecord[] {
  const customers: CustomerRecord[] = [];
  const usedEmails = new Set<string>();
  const domains = ["example.com", "example.org", "mailtest.net", "shopmail.example"];

  for (let i = 0; i < EXPECTED_COUNTS.customers; i++) {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const baseEmail = `${sanitizeEmailPart(firstName)}.${sanitizeEmailPart(lastName)}.${String(i + 1).padStart(3, "0")}@${rng.pick(domains)}`;
    let email = baseEmail;
    let suffix = 1;
    while (usedEmails.has(email)) {
      email = `${sanitizeEmailPart(firstName)}.${sanitizeEmailPart(lastName)}.${String(i + 1).padStart(3, "0")}_${suffix}@${rng.pick(domains)}`;
      suffix++;
    }
    usedEmails.add(email);

    // Account status is independent of purchasing activity (12% inactive accounts).
    const status: CustomerStatus = rng.chance(0.12) ? "inactive" : "active";

    // Default creation timestamp in early-to-mid 2025; adjusted after order generation
    // so every customer's created_at precedes their first order.
    const createdAtMs = rng.int(
      Math.floor(YEAR_START_MS / 1000),
      Math.floor((YEAR_START_MS + 180 * 24 * 60 * 60 * 1000) / 1000),
    ) * 1000;
    const updatedAtMs = Math.min(
      createdAtMs + rng.int(0, 72 * 3600) * 1000,
      YEAR_END_MS,
    );

    customers.push({
      id: rng.uuid(),
      first_name: firstName.slice(0, 100),
      last_name: lastName.slice(0, 100),
      email,
      phone: generatePhone(rng),
      status,
      created_at: msToIso(createdAtMs),
      updated_at: msToIso(updatedAtMs),
    });
  }

  return customers;
}
