import assert from "node:assert/strict";
import test from "node:test";
import {
  cycleTotals,
  deleteTransaction,
  reconcileAccount,
  saveExpense,
  startNewCycle,
  transferFunds,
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
