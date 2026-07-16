import type {
  Allocation,
  BudgetCycle,
  BudgetState,
  BudgetTransaction,
  CategoryBudgetUpdate,
  ExpenseInput,
} from "./types";

const nowIso = () => new Date().toISOString();
const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function formatPeso(cents: number, showSign = false) {
  const value = cents / 100;
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
    signDisplay: showSign ? "always" : "auto",
  }).format(value);
}

export function pesosToCents(value: string | number) {
  const parsed = typeof value === "number" ? value : Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export function activeCycle(state: BudgetState) {
  return state.cycles.find((cycle) => cycle.status === "active") ?? null;
}

export function cycleForDate(state: BudgetState, effectiveDate: string) {
  const candidates = state.cycles
    .filter((cycle) => cycle.startDate <= effectiveDate && (!cycle.endDate || effectiveDate <= cycle.endDate))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  return candidates[0] ?? activeCycle(state);
}

export function allocationFor(state: BudgetState, cycleId: string, categoryId: string) {
  return state.allocations.find(
    (allocation) => allocation.cycleId === cycleId && allocation.categoryId === categoryId,
  );
}

export function cycleTotals(state: BudgetState, cycleId: string) {
  const allocations = state.allocations.filter((item) => item.cycleId === cycleId);
  const plannedCents = allocations.reduce((sum, item) => sum + item.plannedCents, 0);
  const spentCents = allocations.reduce((sum, item) => sum + item.spentCents, 0);
  return { plannedCents, spentCents, remainingCents: plannedCents - spentCents };
}

export function updateActiveCycleBudget(current: BudgetState, updates: CategoryBudgetUpdate[]) {
  const cycle = activeCycle(current);
  if (!cycle) throw new Error("Start a budget cycle before editing its budget.");

  const updateByCategory = new Map(updates.map((update) => [update.categoryId, {
    ...update,
    name: update.name.trim(),
  }]));
  for (const update of updateByCategory.values()) {
    if (!update.name) throw new Error("Category names cannot be empty.");
    if (!Number.isInteger(update.plannedCents) || update.plannedCents < 0) {
      throw new Error("Category budgets cannot be negative.");
    }
    if (!current.categories.some((category) => category.id === update.categoryId && category.active)) {
      throw new Error("Category not found.");
    }
    if (!allocationFor(current, cycle.id, update.categoryId)) {
      throw new Error("That category is not funded in the active cycle.");
    }
  }

  const nextNames = current.categories
    .filter((category) => category.active)
    .map((category) => (updateByCategory.get(category.id)?.name ?? category.name).trim().toLowerCase());
  if (new Set(nextNames).size !== nextNames.length) {
    throw new Error("Category names must be unique.");
  }

  const plannedCents = current.allocations
    .filter((allocation) => allocation.cycleId === cycle.id)
    .reduce((sum, allocation) => sum + (updateByCategory.get(allocation.categoryId)?.plannedCents ?? allocation.plannedCents), 0);
  const availableCents = cycle.receivedAmountCents + cycle.allocatedLeftoverCents;
  if (plannedCents > availableCents) throw new Error("Category budgets exceed available funds.");

  const state = structuredClone(current);
  state.categories = state.categories.map((category) => {
    const update = updateByCategory.get(category.id);
    return update ? { ...category, name: update.name } : category;
  });
  state.allocations = state.allocations.map((allocation) => {
    const update = allocation.cycleId === cycle.id ? updateByCategory.get(allocation.categoryId) : undefined;
    return update ? { ...allocation, plannedCents: update.plannedCents } : allocation;
  });
  state.revision += 1;
  return state;
}

function updateAccount(state: BudgetState, accountId: string, deltaCents: number) {
  state.accounts = state.accounts.map((account) =>
    account.id === accountId
      ? { ...account, balanceCents: account.balanceCents + deltaCents }
      : account,
  );
}

function updateAllocation(state: BudgetState, cycleId: string, categoryId: string, deltaCents: number) {
  state.allocations = state.allocations.map((allocation) =>
    allocation.cycleId === cycleId && allocation.categoryId === categoryId
      ? { ...allocation, spentCents: Math.max(0, allocation.spentCents + deltaCents) }
      : allocation,
  );
}

function reverseExpense(state: BudgetState, transaction: BudgetTransaction) {
  if (transaction.accountId) updateAccount(state, transaction.accountId, transaction.amountCents);
  if (transaction.cycleId && transaction.categoryId) {
    updateAllocation(state, transaction.cycleId, transaction.categoryId, -transaction.amountCents);
  }
}

export function saveExpense(current: BudgetState, input: ExpenseInput, editingId?: string) {
  const state = structuredClone(current);
  const existing = editingId
    ? state.transactions.find((transaction) => transaction.id === editingId && transaction.type === "expense")
    : undefined;
  if (existing) reverseExpense(state, existing);

  const cycle = cycleForDate(state, input.effectiveDate);
  if (!cycle) throw new Error("Start a budget cycle before recording expenses.");
  if (!allocationFor(state, cycle.id, input.categoryId)) {
    throw new Error("That category is not funded in the selected cycle.");
  }
  if (input.amountCents <= 0) throw new Error("Enter an amount greater than zero.");

  updateAccount(state, input.accountId, -input.amountCents);
  updateAllocation(state, cycle.id, input.categoryId, input.amountCents);
  const timestamp = nowIso();
  const nextTransaction: BudgetTransaction = {
    id: existing?.id ?? uid("expense"),
    type: "expense",
    effectiveDate: input.effectiveDate,
    amountCents: input.amountCents,
    accountId: input.accountId,
    categoryId: input.categoryId,
    cycleId: cycle.id,
    note: input.note.trim(),
    needsReview: input.needsReview,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
  state.transactions = existing
    ? state.transactions.map((transaction) => (transaction.id === existing.id ? nextTransaction : transaction))
    : [nextTransaction, ...state.transactions];
  state.lastAccountId = input.accountId;
  state.revision += 1;
  return state;
}

export function deleteTransaction(current: BudgetState, transactionId: string) {
  const state = structuredClone(current);
  const transaction = state.transactions.find((item) => item.id === transactionId);
  if (!transaction) return state;
  if (transaction.type === "expense") reverseExpense(state, transaction);
  if (transaction.type === "transfer" && transaction.fromAccountId && transaction.toAccountId) {
    updateAccount(state, transaction.fromAccountId, transaction.amountCents);
    updateAccount(state, transaction.toAccountId, -transaction.amountCents);
  }
  if (transaction.type === "adjustment" && transaction.accountId) {
    updateAccount(state, transaction.accountId, -transaction.amountCents);
  }
  state.transactions = state.transactions.filter((item) => item.id !== transactionId);
  state.revision += 1;
  return state;
}

export function toggleReview(current: BudgetState, transactionId: string) {
  const state = structuredClone(current);
  state.transactions = state.transactions.map((transaction) =>
    transaction.id === transactionId
      ? { ...transaction, needsReview: !transaction.needsReview, updatedAt: nowIso() }
      : transaction,
  );
  state.revision += 1;
  return state;
}

export function transferFunds(
  current: BudgetState,
  fromAccountId: string,
  toAccountId: string,
  amountCents: number,
  note: string,
  effectiveDate: string,
) {
  if (fromAccountId === toAccountId) throw new Error("Choose two different accounts.");
  if (amountCents <= 0) throw new Error("Enter an amount greater than zero.");
  const state = structuredClone(current);
  updateAccount(state, fromAccountId, -amountCents);
  updateAccount(state, toAccountId, amountCents);
  const timestamp = nowIso();
  state.transactions = [{
    id: uid("transfer"),
    type: "transfer",
    effectiveDate,
    amountCents,
    fromAccountId,
    toAccountId,
    note: note.trim() || "Account transfer",
    needsReview: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }, ...state.transactions];
  state.revision += 1;
  return state;
}

export function reconcileAccount(
  current: BudgetState,
  accountId: string,
  targetBalanceCents: number,
  note: string,
  effectiveDate: string,
) {
  const state = structuredClone(current);
  const account = state.accounts.find((item) => item.id === accountId);
  if (!account) throw new Error("Account not found.");
  const delta = targetBalanceCents - account.balanceCents;
  if (delta === 0) return state;
  updateAccount(state, accountId, delta);
  const timestamp = nowIso();
  state.transactions = [{
    id: uid("adjustment"),
    type: "adjustment",
    effectiveDate,
    amountCents: delta,
    accountId,
    note: note.trim() || "Balance reconciliation",
    needsReview: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }, ...state.transactions];
  state.revision += 1;
  return state;
}

export function startNewCycle(
  current: BudgetState,
  cycle: Omit<BudgetCycle, "id" | "status" | "endDate">,
  plannedByCategory: Record<string, number>,
) {
  const parsedStart = new Date(`${cycle.startDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cycle.startDate)
    || Number.isNaN(parsedStart.getTime())
    || parsedStart.toISOString().slice(0, 10) !== cycle.startDate) {
    throw new Error("Enter a valid cycle start date.");
  }
  if (!Number.isInteger(cycle.receivedAmountCents) || cycle.receivedAmountCents <= 0) {
    throw new Error("Money received must be greater than zero.");
  }
  if (!Number.isInteger(cycle.allocatedLeftoverCents) || cycle.allocatedLeftoverCents < 0) {
    throw new Error("Carry-over money cannot be negative.");
  }
  const receivingAccount = current.accounts.find((account) => account.id === cycle.receivingAccountId && account.active);
  if (!receivingAccount) throw new Error("Choose an active receiving account.");
  if (Object.values(plannedByCategory).some((amount) => !Number.isInteger(amount) || amount < 0)) {
    throw new Error("Category allocations cannot be negative.");
  }
  if (Object.keys(plannedByCategory).some((categoryId) => !current.categories.some((category) => category.id === categoryId && category.active))) {
    throw new Error("Category not found.");
  }
  const totalPlanned = Object.values(plannedByCategory).reduce((sum, amount) => sum + amount, 0);
  const available = cycle.receivedAmountCents + cycle.allocatedLeftoverCents;
  if (totalPlanned > available) throw new Error("Category allocations exceed available funds.");
  const state = structuredClone(current);
  const previous = activeCycle(state);
  if (previous) {
    if (cycle.startDate <= previous.startDate) {
      throw new Error("The new cycle must start after the current cycle.");
    }
    const previousEnd = new Date(`${cycle.startDate}T00:00:00`);
    previousEnd.setDate(previousEnd.getDate() - 1);
    state.cycles = state.cycles.map((item) => item.id === previous.id
      ? { ...item, status: "closed", endDate: previousEnd.toISOString().slice(0, 10) }
      : item);
  }
  const cycleId = uid("cycle");
  const newCycle: BudgetCycle = { ...cycle, id: cycleId, status: "active", endDate: null };
  const allocations: Allocation[] = Object.entries(plannedByCategory).map(([categoryId, plannedCents]) => ({
    id: `${cycleId}-${categoryId}`,
    cycleId,
    categoryId,
    plannedCents,
    spentCents: 0,
  }));
  const timestamp = nowIso();
  const income: BudgetTransaction = {
    id: uid("income"),
    type: "income",
    effectiveDate: cycle.startDate,
    amountCents: cycle.receivedAmountCents,
    accountId: cycle.receivingAccountId,
    cycleId,
    note: "Monthly household budget",
    needsReview: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  updateAccount(state, cycle.receivingAccountId, cycle.receivedAmountCents);
  state.cycles = [newCycle, ...state.cycles];
  state.allocations = [...allocations, ...state.allocations];
  state.transactions = [income, ...state.transactions];
  state.revision += 1;
  return state;
}

export function cycleLabel(cycle: BudgetCycle | null) {
  if (!cycle) return "No active cycle";
  const format = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" });
  const start = new Date(`${cycle.startDate}T00:00:00`);
  if (!cycle.endDate) return `${format.format(start)} – active`;
  return `${format.format(start)} – ${format.format(new Date(`${cycle.endDate}T00:00:00`))}`;
}
