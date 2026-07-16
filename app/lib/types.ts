export type ThemePreference = "system" | "light" | "dark";
export type AccountType = "cash" | "bank" | "ewallet";
export type TransactionType = "income" | "expense" | "transfer" | "adjustment";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balanceCents: number;
  active: boolean;
}

export interface Category {
  id: string;
  name: string;
  defaultAllocationCents: number;
  displayOrder: number;
  active: boolean;
}

export interface BudgetCycle {
  id: string;
  startDate: string;
  endDate: string | null;
  receivedAmountCents: number;
  receivingAccountId: string;
  allocatedLeftoverCents: number;
  status: "active" | "closed";
}

export interface Allocation {
  id: string;
  cycleId: string;
  categoryId: string;
  plannedCents: number;
  spentCents: number;
}

export interface BudgetTransaction {
  id: string;
  type: TransactionType;
  effectiveDate: string;
  amountCents: number;
  accountId?: string;
  fromAccountId?: string;
  toAccountId?: string;
  categoryId?: string;
  cycleId?: string;
  note: string;
  needsReview: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetState {
  version: 1;
  revision: number;
  onboardingComplete: boolean;
  theme: ThemePreference;
  lastAccountId: string | null;
  accounts: Account[];
  categories: Category[];
  cycles: BudgetCycle[];
  allocations: Allocation[];
  transactions: BudgetTransaction[];
}

export interface ExpenseInput {
  amountCents: number;
  accountId: string;
  categoryId: string;
  effectiveDate: string;
  note: string;
  needsReview: boolean;
}

export interface CategoryBudgetUpdate {
  categoryId: string;
  name: string;
  plannedCents: number;
}
