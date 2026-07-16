import assert from "node:assert/strict";
import test from "node:test";
import {
  cycleTotals,
  deleteTransaction,
  reconcileAccount,
  saveExpense,
  startNewCycle,
  transferFunds,
  updateActiveCycleBudget,
} from "../app/lib/budget-domain.ts";
import { createDemoState, createEmptyState } from "../app/lib/demo-data.ts";

test("saving, editing, and deleting an expense keeps balances aligned", () => {
  const initial = createDemoState();
  const accountBefore = initial.accounts.find((account) => account.id === "gcash")!.balanceCents;
  const spentBefore = initial.allocations.find((item) => item.categoryId === "groceries")!.spentCents;
  const added = saveExpense(initial, {
    amountCents: 10000,
    accountId: "gcash",
    categoryId: "groceries",
    effectiveDate: "2026-07-16",
    note: "Test expense",
    needsReview: false,
  });
  const created = added.transactions.find((transaction) => transaction.note === "Test expense")!;
  assert.equal(added.accounts.find((account) => account.id === "gcash")!.balanceCents, accountBefore - 10000);
  assert.equal(added.allocations.find((item) => item.categoryId === "groceries")!.spentCents, spentBefore + 10000);

  const edited = saveExpense(added, {
    amountCents: 25000,
    accountId: "cash",
    categoryId: "transportation",
    effectiveDate: "2026-07-16",
    note: "Corrected expense",
    needsReview: true,
  }, created.id);
  assert.equal(edited.accounts.find((account) => account.id === "gcash")!.balanceCents, accountBefore);
  assert.equal(edited.allocations.find((item) => item.categoryId === "groceries")!.spentCents, spentBefore);

  const removed = deleteTransaction(edited, created.id);
  assert.equal(removed.accounts.find((account) => account.id === "cash")!.balanceCents, initial.accounts.find((account) => account.id === "cash")!.balanceCents);
});

test("transfers move account money without changing category totals", () => {
  const initial = createDemoState();
  const totalsBefore = cycleTotals(initial, "cycle-july");
  const moved = transferFunds(initial, "gcash", "cash", 50000, "Test transfer", "2026-07-16");
  assert.equal(moved.accounts.find((account) => account.id === "gcash")!.balanceCents, initial.accounts.find((account) => account.id === "gcash")!.balanceCents - 50000);
  assert.equal(moved.accounts.find((account) => account.id === "cash")!.balanceCents, initial.accounts.find((account) => account.id === "cash")!.balanceCents + 50000);
  assert.deepEqual(cycleTotals(moved, "cycle-july"), totalsBefore);
});

test("reconciliation records exactly the difference", () => {
  const initial = createDemoState();
  const target = 123456;
  const adjusted = reconcileAccount(initial, "cash", target, "Counted cash", "2026-07-16");
  assert.equal(adjusted.accounts.find((account) => account.id === "cash")!.balanceCents, target);
  assert.equal(adjusted.transactions[0].type, "adjustment");
  assert.equal(adjusted.transactions[0].amountCents, target - initial.accounts.find((account) => account.id === "cash")!.balanceCents);
});

test("a cycle cannot start with more allocated than available", () => {
  const state = createEmptyState();
  state.accounts = [{ id: "cash", name: "Cash", type: "cash", balanceCents: 0, active: true }];
  assert.throws(() => startNewCycle(state, {
    startDate: "2026-08-09",
    receivedAmountCents: 100000,
    receivingAccountId: "cash",
    allocatedLeftoverCents: 0,
  }, { groceries: 100001 }), /exceed available funds/);
});

test("editing the active budget updates names and plans without rewriting history", () => {
  const initial = createDemoState();
  const accountBalances = initial.accounts.map((account) => account.balanceCents);
  const transactions = structuredClone(initial.transactions);
  const groceries = initial.allocations.find((item) => item.categoryId === "groceries")!;
  const updated = updateActiveCycleBudget(initial, [{
    categoryId: "groceries",
    name: "Food and groceries",
    plannedCents: groceries.spentCents - 10000,
  }]);

  assert.equal(updated.categories.find((category) => category.id === "groceries")!.name, "Food and groceries");
  assert.equal(updated.categories.find((category) => category.id === "groceries")!.defaultAllocationCents, 900000);
  assert.equal(updated.allocations.find((item) => item.categoryId === "groceries")!.plannedCents, groceries.spentCents - 10000);
  assert.equal(updated.allocations.find((item) => item.categoryId === "groceries")!.spentCents, groceries.spentCents);
  assert.deepEqual(updated.accounts.map((account) => account.balanceCents), accountBalances);
  assert.deepEqual(updated.transactions, transactions);
  assert.equal(updated.revision, initial.revision + 1);
});

test("active budget edits enforce names and available funds", () => {
  const initial = createDemoState();
  assert.throws(() => updateActiveCycleBudget(initial, [{ categoryId: "groceries", name: "", plannedCents: 100 }]), /cannot be empty/);
  assert.throws(() => updateActiveCycleBudget(initial, [{ categoryId: "groceries", name: "Transportation", plannedCents: 100 }]), /must be unique/);
  assert.throws(() => updateActiveCycleBudget(initial, [{ categoryId: "groceries", name: "Groceries", plannedCents: -1 }]), /cannot be negative/);
  assert.throws(() => updateActiveCycleBudget(initial, [{ categoryId: "groceries", name: "Groceries", plannedCents: 3400001 }]), /exceed available funds/);
});

test("new cycles require valid funding, accounts, and chronological dates", () => {
  const initial = createDemoState();
  const base = {
    startDate: "2026-08-09",
    receivedAmountCents: 100000,
    receivingAccountId: "gcash",
    allocatedLeftoverCents: 0,
  };
  assert.throws(() => startNewCycle(initial, { ...base, receivedAmountCents: 0 }, {}), /greater than zero/);
  assert.throws(() => startNewCycle(initial, { ...base, receivingAccountId: "missing" }, {}), /active receiving account/);
  assert.throws(() => startNewCycle(initial, { ...base, startDate: "2026-07-09" }, {}), /start after the current cycle/);
  assert.throws(() => startNewCycle(initial, { ...base, startDate: "2026-02-30" }, {}), /valid cycle start date/);
  assert.throws(() => startNewCycle(initial, { ...base, allocatedLeftoverCents: -1 }, {}), /cannot be negative/);
  assert.throws(() => startNewCycle(initial, base, { missing: 100 }), /Category not found/);
});
