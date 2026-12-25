import { loadDatabaseConfig, loadGeneratorConfig } from "./config.js";
import { createPool } from "./database/client.js";
import { insertDataset } from "./database/insert.js";
import { generateDataset } from "./generators/index.js";
import type { DatasetSummary } from "./types.js";
import { validateDataset } from "./validation/validateDataset.js";

function printSummary(summary: DatasetSummary, seed: number): void {
  console.log(`\nGenerated dataset summary (seed=${seed}, currency=${summary.financials.currency}):`);
  console.log("  Records:");
  console.log(`    customers:   ${summary.counts.customers}`);
  console.log(`    categories:  ${summary.counts.categories}`);
  console.log(`    products:    ${summary.counts.products}`);
  console.log(`    orders:      ${summary.counts.orders}`);
  console.log(`    order_items: ${summary.counts.orderItems}`);
  console.log(`    payments:    ${summary.counts.payments}`);
  console.log(`    total:       ${summary.totalRecords}`);
  console.log("  Customer order distribution:");
  console.log(`    0 orders:    ${summary.customerOrderDistribution.zeroOrders}`);
  console.log(`    1 order:     ${summary.customerOrderDistribution.oneOrder}`);
  console.log(`    2+ orders:   ${summary.customerOrderDistribution.multipleOrders}`);
  console.log("  Order status distribution:");
  for (const [status, count] of Object.entries(summary.orderStatusDistribution)) {
    console.log(`    ${status.padEnd(11)}: ${count}`);
  }
  console.log("  Payments & refunds:");
  console.log(`    1 attempt orders:    ${summary.paymentStats.ordersWithOneAttempt}`);
  console.log(`    2 attempt orders:    ${summary.paymentStats.ordersWithTwoAttempts}`);
  console.log(
    `    statuses:            succeeded=${summary.paymentStats.succeeded}, failed=${summary.paymentStats.failed}, pending=${summary.paymentStats.pending}`,
  );
  console.log(
    `    succeeded refunds:   none=${summary.paymentStats.paymentsWithNoRefund}, partial=${summary.paymentStats.paymentsWithPartialRefund}, full=${summary.paymentStats.paymentsWithFullRefund}`,
  );
  console.log("  Products:");
  console.log(`    never purchased:     ${summary.productStats.neverPurchasedCount}`);
  console.log(
    `    statuses:            active=${summary.productStats.statusDistribution.active}, inactive=${summary.productStats.statusDistribution.inactive}, discontinued=${summary.productStats.statusDistribution.discontinued}`,
  );
  console.log("  Financials (business rules):");
  console.log(`    delivered gross:     ${summary.financials.deliveredGrossTotal} ${summary.financials.currency}`);
  console.log(`    total refunded:      ${summary.financials.totalRefunded} ${summary.financials.currency}`);
  console.log(`    net revenue:         ${summary.financials.netRevenue} ${summary.financials.currency}`);
  console.log(`    active customers:    ${summary.financials.activeCustomers}`);
}

async function main(): Promise<void> {
  const config = loadGeneratorConfig();

  console.log(
    `Generating synthetic e-commerce dataset (seed=${config.seed}, currency=${config.currency}, taxRateBps=${config.taxRateBps})...`,
  );

  const dataset = generateDataset({
    seed: config.seed,
    currency: config.currency,
    taxRateBps: config.taxRateBps,
  });

  const validation = validateDataset(dataset);
  printSummary(validation.summary, config.seed);

  if (!validation.valid) {
    console.error(`\nValidation FAILED with ${validation.errors.length} error(s):`);
    for (const err of validation.errors) {
      console.error(`  - ${err}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("\nValidation PASSED: all counts, constraints, relationships, and financial checks succeeded.");

  if (config.dryRun) {
    console.log("Dry-run mode enabled. No database connection was opened and no rows were inserted.");
    return;
  }

  const dbConfig = loadDatabaseConfig();
  const pool = createPool(dbConfig);

  try {
    console.log(
      `\nInserting into schema "${config.targetSchema}" (batchSize=${config.batchSize}, resetData=${config.resetData})...`,
    );
    const result = await insertDataset(pool, dataset, {
      targetSchema: config.targetSchema,
      batchSize: config.batchSize,
      resetData: config.resetData,
    });

    if (result.resetPerformed) {
      console.log(`Reset cleared existing rows from the 6 "${config.targetSchema}" tables before inserting.`);
    }
    console.log("Insert COMMITTED successfully:");
    for (const [table, count] of Object.entries(result.insertedCounts)) {
      console.log(`  ${config.targetSchema}.${table}: ${count}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError: ${message}`);
  process.exitCode = 1;
});
