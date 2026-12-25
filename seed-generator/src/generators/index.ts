import type { GeneratedDataset, GeneratorConfig } from "../types.js";
import { SeededRandom, createSeededFaker } from "../utils/random.js";
import { generateCategories } from "./categories.js";
import { generateCustomers } from "./customers.js";
import { generateOrderItemsAndTotals } from "./orderItems.js";
import { alignCustomerCreatedAtWithOrders, generateOrderShells } from "./orders.js";
import { generatePayments } from "./payments.js";
import { generateProducts } from "./products.js";

export type GenerateOptions = Pick<GeneratorConfig, "seed" | "currency" | "taxRateBps">;

export function generateDataset(options: GenerateOptions): GeneratedDataset {
  const rng = new SeededRandom(options.seed);
  const faker = createSeededFaker(options.seed);

  const customers = generateCustomers(rng, faker);
  const categories = generateCategories(rng);
  const productsWithMeta = generateProducts(rng, categories);
  const orders = generateOrderShells(rng, customers);

  alignCustomerCreatedAtWithOrders(customers, orders);

  const orderItems = generateOrderItemsAndTotals(
    rng,
    orders,
    productsWithMeta,
    options.taxRateBps,
  );
  const payments = generatePayments(rng, orders);

  return {
    seed: options.seed,
    currency: options.currency,
    customers,
    categories,
    products: productsWithMeta.map((p) => p.record),
    orders,
    orderItems,
    payments,
  };
}
