import type { Allocation, BudgetState, BudgetTransaction, Category } from "./types";

const categories: Category[] = [
  ["groceries", "Groceries", 900000],
  ["transportation", "Transportation", 350000],
  ["utilities", "Electricity", 500000],
  ["household", "Household", 300000],
  ["medicine", "Medicine", 150000],
  ["personal", "Personal", 200000],
  ["school", "School", 200000],
  ["internet", "Internet", 150000],
  ["water", "Water", 80000],
  ["lpg", "LPG", 100000],
  ["emergency", "Emergency", 250000],
  ["gifts", "Gifts", 50000],
  ["repairs", "Repairs", 100000],
  ["miscellaneous", "Miscellaneous", 70000],
].map(([id, name, defaultAllocationCents], displayOrder) => ({
  id: String(id),
  name: String(name),
  defaultAllocationCents: Number(defaultAllocationCents),
  displayOrder,
  active: true,
}));

const spent: Record<string, number> = {
  groceries: 625000,
  transportation: 235000,
  utilities: 410000,
  household: 172000,
  medicine: 85000,
  personal: 62000,
};

const allocations: Allocation[] = categories.map((category) => ({
  id: `cycle-july-${category.id}`,
  cycleId: "cycle-july",
  categoryId: category.id,
  plannedCents: category.defaultAllocationCents,
  spentCents: spent[category.id] ?? 0,
}));

function expense(
  id: string,
  date: string,
  amountCents: number,
  accountId: string,
  categoryId: string,
  note: string,
  needsReview = false,
): BudgetTransaction {
  return {
    id,
    type: "expense",
    effectiveDate: date,
    amountCents,
    accountId,
    categoryId,
    cycleId: "cycle-july",
    note,
    needsReview,
    createdAt: `${date}T10:00:00.000+08:00`,
    updatedAt: `${date}T10:00:00.000+08:00`,
  };
}

const transactions: BudgetTransaction[] = [
  expense("expense-mobile", "2026-07-16", 62000, "gcash", "personal", "Mobile load", true),
  expense("expense-market", "2026-07-16", 115000, "cash", "groceries", "Public market"),
  expense("expense-pharmacy", "2026-07-15", 85000, "gcash", "medicine", "Mercury Drug"),
  expense("expense-jeep", "2026-07-15", 15000, "cash", "transportation", "Jeepney fares"),
  expense("expense-household", "2026-07-14", 172000, "cash", "household", "Cleaning supplies", true),
  expense("expense-electricity", "2026-07-13", 410000, "gcash", "utilities", "Meralco"),
  expense("expense-gas", "2026-07-12", 220000, "gcash", "transportation", "Fuel"),
  expense("expense-robinsons", "2026-07-11", 190000, "cash", "groceries", "Robinsons supermarket"),
  expense("expense-puregold", "2026-07-10", 320000, "gcash", "groceries", "Puregold"),
  {
    id: "transfer-cash",
    type: "transfer",
    effectiveDate: "2026-07-09",
    amountCents: 810000,
    fromAccountId: "gcash",
    toAccountId: "cash",
    note: "Cash withdrawal",
    needsReview: false,
    createdAt: "2026-07-09T09:30:00.000+08:00",
    updatedAt: "2026-07-09T09:30:00.000+08:00",
  },
  {
    id: "income-july",
    type: "income",
    effectiveDate: "2026-07-09",
    amountCents: 3400000,
    accountId: "gcash",
    cycleId: "cycle-july",
    note: "Monthly household budget",
    needsReview: false,
    createdAt: "2026-07-09T08:00:00.000+08:00",
    updatedAt: "2026-07-09T08:00:00.000+08:00",
  },
];

export function createDemoState(): BudgetState {
  return {
    version: 1,
    revision: 1,
    onboardingComplete: true,
    theme: "system",
    lastAccountId: "gcash",
    accounts: [
      { id: "gcash", name: "GCash", type: "ewallet", balanceCents: 1493000, active: true },
      { id: "cash", name: "Cash", type: "cash", balanceCents: 318000, active: true },
    ],
    categories,
    cycles: [{
      id: "cycle-july",
      startDate: "2026-07-09",
      endDate: "2026-08-08",
      receivedAmountCents: 3400000,
      receivingAccountId: "gcash",
      allocatedLeftoverCents: 0,
      status: "active",
    }],
    allocations,
    transactions,
  };
}

export function createEmptyState(): BudgetState {
  return {
    version: 1,
    revision: 0,
    onboardingComplete: false,
    theme: "system",
    lastAccountId: null,
    accounts: [],
    categories: categories.map((category) => ({ ...category })),
    cycles: [],
    allocations: [],
    transactions: [],
  };
}
