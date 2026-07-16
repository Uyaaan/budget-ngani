"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  activeCycle,
  cycleLabel,
  cycleTotals,
  deleteTransaction,
  formatPeso,
  pesosToCents,
  reconcileAccount,
  saveExpense,
  startNewCycle,
  toggleReview,
  transferFunds,
  updateActiveCycleBudget,
} from "../lib/budget-domain";
import { createEmptyState } from "../lib/demo-data";
import { hasEmailLink, logOut, saveBackupPin } from "../lib/firebase-client";
import type {
  Account,
  BudgetState,
  BudgetTransaction,
  Category,
  ExpenseInput,
  ThemePreference,
} from "../lib/types";
import { useBudgetStore } from "../hooks/useBudgetStore";

type Tab = "home" | "activity" | "accounts" | "settings";
type Sheet = "expense" | "transfer" | "reconcile" | "account" | "cycle" | null;

function manilaToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function accountName(state: BudgetState, id?: string) {
  return state.accounts.find((account) => account.id === id)?.name ?? "Unknown account";
}

function categoryName(state: BudgetState, id?: string) {
  return state.categories.find((category) => category.id === id)?.name ?? "Uncategorized";
}

function transactionLabel(state: BudgetState, transaction: BudgetTransaction) {
  if (transaction.note) return transaction.note;
  if (transaction.type === "transfer") return "Account transfer";
  if (transaction.type === "adjustment") return "Balance adjustment";
  if (transaction.type === "income") return "Money received";
  return categoryName(state, transaction.categoryId);
}

function transactionMeta(state: BudgetState, transaction: BudgetTransaction) {
  if (transaction.type === "transfer") {
    return `${accountName(state, transaction.fromAccountId)} → ${accountName(state, transaction.toAccountId)}`;
  }
  if (transaction.type === "adjustment") return `Adjustment · ${accountName(state, transaction.accountId)}`;
  if (transaction.type === "income") return `Income · ${accountName(state, transaction.accountId)}`;
  return `${categoryName(state, transaction.categoryId)} · ${accountName(state, transaction.accountId)}`;
}

function transactionAmount(transaction: BudgetTransaction) {
  if (transaction.type === "expense") return `−${formatPeso(transaction.amountCents)}`;
  if (transaction.type === "income") return `+${formatPeso(transaction.amountCents)}`;
  if (transaction.type === "adjustment") return formatPeso(transaction.amountCents, true);
  return formatPeso(transaction.amountCents);
}

function Glyph({ name }: { name: Tab | "add" }) {
  return <span aria-hidden="true" className={`nav-glyph glyph-${name}`} />;
}

function LoadingScreen() {
  return (
    <main className="center-screen" aria-live="polite">
      <div className="brand-mark small" aria-hidden="true"><span /><span /></div>
      <p>Opening Budget Ngani…</p>
    </main>
  );
}

function LoginScreen({
  error,
  sentTo,
  requestLink,
  finishLink,
  pinLogin,
}: {
  error: string;
  sentTo: string;
  requestLink: (email: string) => Promise<void>;
  finishLink: (email: string) => Promise<void>;
  pinLogin: (pin: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const completing = typeof window !== "undefined" && hasEmailLink();
  const [method, setMethod] = useState<"pin" | "email">(completing ? "email" : "pin");
  const usingPin = method === "pin" && !completing;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (usingPin) void pinLogin(pin);
    else void (completing ? finishLink(email) : requestLink(email));
  };
  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="brand-mark" aria-hidden="true"><span /><span /></div>
        <p className="eyebrow">Budget Ngani</p>
        <h1>{completing ? "Finish signing in" : usingPin ? "Welcome back." : "Your household budget, within reach."}</h1>
        <p className="auth-copy">
          {completing
            ? "Confirm the email address that received this link."
            : usingPin
              ? "Enter your six-digit owner PIN."
              : "Enter your email and we’ll send a secure sign-in link."}
        </p>
        <form onSubmit={submit} className="auth-form">
          {usingPin ? (
            <>
              <label htmlFor="auth-pin">Owner PIN</label>
              <input
                id="auth-pin"
                className="pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                pattern="[0-9]{6}"
                maxLength={6}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="••••••"
                required
              />
            </>
          ) : (
            <>
              <label htmlFor="auth-email">Email address</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </>
          )}
          <button className="primary-button" type="submit">
            {completing ? "Complete sign-in" : usingPin ? "Unlock Budget Ngani" : "Email me a sign-in link"}
          </button>
          {!completing && (
            <button className="auth-method-button" type="button" onClick={() => setMethod(usingPin ? "email" : "pin")}>
              {usingPin ? "Use an email link instead" : "Use my owner PIN"}
            </button>
          )}
        </form>
        {sentTo && <p className="success-message">Check {sentTo}. You can close this page after opening the link.</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
      </section>
    </main>
  );
}

function BackupPinForm() {
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    setError("");
    if (!/^\d{6}$/.test(pin)) {
      setError("Enter a 6-digit PIN.");
      return;
    }
    if (pin !== confirmation) {
      setError("The PINs do not match.");
      return;
    }
    try {
      await saveBackupPin(pin);
      setPin("");
      setConfirmation("");
      setMessage("Your owner PIN is ready for Home Screen sign-in.");
    } catch (caught) {
      const code = typeof caught === "object" && caught && "code" in caught ? String(caught.code) : "";
      setError(code === "auth/requires-recent-login"
        ? "Sign out, use a fresh email link, then return here to set the PIN."
        : caught instanceof Error ? caught.message : "Could not save the PIN.");
    }
  };
  return (
    <form className="pin-settings-form" onSubmit={(event) => void submit(event)}>
      <p className="section-copy">Set or change the six-digit PIN used by the installed Home Screen app. The PIN is stored by Firebase, never in this app’s code.</p>
      <div className="form-grid two-column">
        <label>New PIN<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
        <label>Confirm PIN<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{6}" maxLength={6} value={confirmation} onChange={(event) => setConfirmation(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
      </div>
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <button className="secondary-button" type="submit">Save owner PIN</button>
    </form>
  );
}

function Onboarding({ state, commit }: { state: BudgetState; commit: (updater: (state: BudgetState) => BudgetState) => void }) {
  const [accountNameValue, setAccountNameValue] = useState("GCash");
  const [accountType, setAccountType] = useState<Account["type"]>("ewallet");
  const [received, setReceived] = useState("");
  const [startDate, setStartDate] = useState(manilaToday());
  const [allocations, setAllocations] = useState<Record<string, string>>(() =>
    Object.fromEntries(state.categories.map((category) => [category.id, String(category.defaultAllocationCents / 100)])),
  );
  const total = Object.values(allocations).reduce((sum, value) => sum + pesosToCents(value), 0);
  const receivedCents = pesosToCents(received);
  const [error, setError] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!accountNameValue.trim() || receivedCents <= 0) {
      setError("Enter an account name and the money available for this cycle.");
      return;
    }
    if (total > receivedCents) {
      setError("Category allocations cannot exceed the money available.");
      return;
    }
    commit(() => {
      const base = createEmptyState();
      const accountId = `account-${Date.now()}`;
      base.accounts = [{ id: accountId, name: accountNameValue.trim(), type: accountType, balanceCents: 0, active: true }];
      base.onboardingComplete = true;
      base.lastAccountId = accountId;
      return startNewCycle(base, {
        startDate,
        receivedAmountCents: receivedCents,
        receivingAccountId: accountId,
        allocatedLeftoverCents: 0,
      }, Object.fromEntries(Object.entries(allocations).map(([id, value]) => [id, pesosToCents(value)])));
    });
  };

  return (
    <main className="onboarding-shell">
      <section className="onboarding-panel">
        <div className="brand-mark small" aria-hidden="true"><span /><span /></div>
        <p className="eyebrow">One-time setup</p>
        <h1>Start with what’s real today.</h1>
        <p className="section-copy">Add the account that received this month’s household money, then adjust the reusable category limits.</p>
        <form onSubmit={submit}>
          <div className="form-grid two-column">
            <label>Account name<input value={accountNameValue} onChange={(e) => setAccountNameValue(e.target.value)} /></label>
            <label>Account type<select value={accountType} onChange={(e) => setAccountType(e.target.value as Account["type"])}><option value="ewallet">E-wallet</option><option value="bank">Bank</option><option value="cash">Cash</option></select></label>
            <label>Money received<input inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder="0" /></label>
            <label>Cycle start<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
          </div>
          <div className="setup-heading"><h2>Monthly category template</h2><span>{formatPeso(total)} allocated</span></div>
          <div className="template-list compact-scroll">
            {state.categories.map((category) => (
              <label className="template-row" key={category.id}>
                <span>{category.name}</span>
                <span className="money-input"><span>₱</span><input inputMode="decimal" value={allocations[category.id] ?? ""} onChange={(e) => setAllocations((current) => ({ ...current, [category.id]: e.target.value }))} /></span>
              </label>
            ))}
          </div>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="primary-button" type="submit">Create my budget</button>
        </form>
      </section>
    </main>
  );
}

function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="section-header">
      <h2>{title}</h2>
      {action && <button className="text-button" type="button" onClick={onAction}>{action}</button>}
    </div>
  );
}

function TransactionRow({ state, transaction, onOpen }: { state: BudgetState; transaction: BudgetTransaction; onOpen?: () => void }) {
  return (
    <button className="transaction-row" type="button" onClick={onOpen} disabled={!onOpen}>
      <span className="transaction-copy">
        <strong>{transactionLabel(state, transaction)}</strong>
        <small>{transactionMeta(state, transaction)}{transaction.needsReview ? " · Needs review" : ""}</small>
      </span>
      <span className={`transaction-amount type-${transaction.type}`}>{transactionAmount(transaction)}</span>
    </button>
  );
}

function HomeView({
  state,
  goActivity,
  commit,
}: {
  state: BudgetState;
  goActivity: () => void;
  commit: (updater: (state: BudgetState) => BudgetState) => void;
}) {
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState<Record<string, { name: string; amount: string }>>({});
  const [budgetError, setBudgetError] = useState("");
  const cycle = activeCycle(state);
  if (!cycle) return <EmptyCycle />;
  const totals = cycleTotals(state, cycle.id);
  const allocations = state.allocations
    .filter((allocation) => allocation.cycleId === cycle.id)
    .sort((a, b) => {
      const first = state.categories.find((category) => category.id === a.categoryId)?.displayOrder ?? 0;
      const second = state.categories.find((category) => category.id === b.categoryId)?.displayOrder ?? 0;
      return first - second;
  });
  const recent = state.transactions.filter((item) => item.type === "expense").slice(0, 3);
  const reviewCount = state.transactions.filter((item) => item.needsReview).length;
  const availableCents = cycle.receivedAmountCents + cycle.allocatedLeftoverCents;
  const draftTotal = Object.values(budgetDraft).reduce((sum, item) => sum + pesosToCents(item.amount), 0);

  const beginBudgetEdit = () => {
    setBudgetDraft(Object.fromEntries(allocations.map((allocation) => {
      const category = state.categories.find((item) => item.id === allocation.categoryId);
      return [allocation.categoryId, {
        name: category?.name ?? "",
        amount: String(allocation.plannedCents / 100),
      }];
    })));
    setBudgetError("");
    setEditingBudget(true);
  };
  const cancelBudgetEdit = () => {
    setEditingBudget(false);
    setBudgetError("");
  };
  const saveBudgetEdit = () => {
    setBudgetError("");
    try {
      commit((current) => updateActiveCycleBudget(current, allocations.map((allocation) => ({
        categoryId: allocation.categoryId,
        name: budgetDraft[allocation.categoryId]?.name ?? "",
        plannedCents: pesosToCents(budgetDraft[allocation.categoryId]?.amount ?? "0"),
      }))));
      setEditingBudget(false);
    } catch (caught) {
      setBudgetError(caught instanceof Error ? caught.message : "Could not update this budget.");
    }
  };
  return (
    <>
      <header className="topbar">
        <div><p className="wordmark">Budget Ngani</p><p className="cycle-label">{cycleLabel(cycle)}</p></div>
        <div className="brand-mark tiny" aria-hidden="true"><span /><span /></div>
      </header>
      <div className="home-layout">
        <div className="home-primary">
          <section className="balance-hero" aria-labelledby="available-label">
            <p id="available-label">Available this cycle</p>
            <h1>{formatPeso(totals.remainingCents)}</h1>
            <p>{formatPeso(totals.spentCents)} spent of {formatPeso(totals.plannedCents)}</p>
          </section>
          <section className="content-section category-section">
            <div className="section-header">
              <h2>Categories</h2>
              {editingBudget ? (
                <div className="budget-edit-actions">
                  <button className="text-button quiet" type="button" onClick={cancelBudgetEdit}>Cancel</button>
                  <button className="text-button" type="button" onClick={saveBudgetEdit}>Save</button>
                </div>
              ) : <button className="text-button" type="button" onClick={beginBudgetEdit}>Edit budget</button>}
            </div>
            {editingBudget && (
              <div className="budget-edit-summary" aria-live="polite">
                <span><small>Budgeted</small><strong>{formatPeso(draftTotal)}</strong></span>
                <span className={draftTotal > availableCents ? "over" : ""}><small>Unallocated</small><strong>{formatPeso(availableCents - draftTotal)}</strong></span>
              </div>
            )}
            <div className={`category-list ${editingBudget ? "editing" : ""}`}>
              {allocations.map((allocation) => {
                const category = state.categories.find((item) => item.id === allocation.categoryId);
                const plannedCents = editingBudget ? pesosToCents(budgetDraft[allocation.categoryId]?.amount ?? "0") : allocation.plannedCents;
                const progress = plannedCents ? allocation.spentCents / plannedCents : allocation.spentCents > 0 ? 2 : 0;
                const remaining = plannedCents - allocation.spentCents;
                const status = progress > 1 ? "over" : progress >= 0.8 ? "near" : "normal";
                return editingBudget ? (
                  <div className="category-row category-edit-row" key={allocation.id}>
                    <div className="category-edit-fields">
                      <label>
                        <span className="sr-only">Category name</span>
                        <input value={budgetDraft[allocation.categoryId]?.name ?? ""} onChange={(event) => setBudgetDraft((current) => ({ ...current, [allocation.categoryId]: { ...current[allocation.categoryId], name: event.target.value } }))} />
                      </label>
                      <label className="category-budget-input">
                        <span>₱</span>
                        <input aria-label={`${category?.name ?? "Category"} budget`} inputMode="decimal" value={budgetDraft[allocation.categoryId]?.amount ?? ""} onChange={(event) => setBudgetDraft((current) => ({ ...current, [allocation.categoryId]: { ...current[allocation.categoryId], amount: event.target.value } }))} />
                      </label>
                    </div>
                    <p className={status}>Spent {formatPeso(allocation.spentCents)} · {remaining < 0 ? `${formatPeso(Math.abs(remaining))} over` : `${formatPeso(remaining)} left`}</p>
                    <div className="progress-track" aria-label={`${Math.round(progress * 100)} percent used`}><span className={status} style={{ width: `${Math.min(100, progress * 100)}%` }} /></div>
                  </div>
                ) : (
                  <div className="category-row" key={allocation.id}>
                    <div><strong>{category?.name}</strong><span className={status}>{remaining < 0 ? `${formatPeso(Math.abs(remaining))} over` : `${formatPeso(remaining)} left`}</span></div>
                    <div className="progress-track" aria-label={`${Math.round(progress * 100)} percent used`}><span className={status} style={{ width: `${Math.min(100, progress * 100)}%` }} /></div>
                  </div>
                );
              })}
            </div>
            {budgetError && <p className="error-message" role="alert">{budgetError}</p>}
          </section>
        </div>
        <aside className="home-secondary">
          {reviewCount > 0 && (
            <button className="review-callout" type="button" onClick={goActivity}>
              <span><strong>{reviewCount} {reviewCount === 1 ? "item" : "items"} need review</strong><small>Check details while they’re still fresh.</small></span>
              <span aria-hidden="true">→</span>
            </button>
          )}
          <section className="content-section recent-section">
            <SectionHeader title="Recent activity" action="View all" onAction={goActivity} />
            <div className="transaction-list">
              {recent.map((transaction) => <TransactionRow key={transaction.id} state={state} transaction={transaction} />)}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function EmptyCycle() {
  return (
    <section className="empty-state">
      <p className="eyebrow">No active cycle</p>
      <h1>Ready when the money arrives.</h1>
      <p>Start a new cycle from Settings when this month’s household budget comes in.</p>
    </section>
  );
}

function ActivityView({ state, editExpense, commit }: { state: BudgetState; editExpense: (id: string) => void; commit: (updater: (state: BudgetState) => BudgetState) => void }) {
  const [search, setSearch] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const query = search.trim().toLowerCase();
  const filtered = state.transactions.filter((transaction) => {
    if (reviewOnly && !transaction.needsReview) return false;
    if (!query) return true;
    return [transactionLabel(state, transaction), transactionMeta(state, transaction), transaction.effectiveDate]
      .some((value) => value.toLowerCase().includes(query));
  });
  const grouped = filtered.reduce<Record<string, BudgetTransaction[]>>((groups, transaction) => {
    (groups[transaction.effectiveDate] ??= []).push(transaction);
    return groups;
  }, {});
  return (
    <>
      <header className="page-header"><p className="eyebrow">Ledger</p><h1>Activity</h1></header>
      <div className="activity-controls">
        <label className="search-field"><span aria-hidden="true" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search activity" /></label>
        <label className="filter-toggle"><input type="checkbox" checked={reviewOnly} onChange={(e) => setReviewOnly(e.target.checked)} /><span>Needs review</span></label>
      </div>
      <div className="dated-ledger">
        {Object.entries(grouped).map(([date, transactions]) => (
          <section key={date}>
            <h2>{new Intl.DateTimeFormat("en-PH", { month: "long", day: "numeric", year: "numeric" }).format(new Date(`${date}T00:00:00`))}</h2>
            <div className="transaction-list">
              {transactions.map((transaction) => (
                <div className="review-row" key={transaction.id}>
                  <TransactionRow state={state} transaction={transaction} onOpen={transaction.type === "expense" ? () => editExpense(transaction.id) : undefined} />
                  {transaction.needsReview && <button className="review-button" type="button" onClick={() => commit((current) => toggleReview(current, transaction.id))}>Mark reviewed</button>}
                </div>
              ))}
            </div>
          </section>
        ))}
        {!filtered.length && <div className="empty-inline"><p>No activity matches this view.</p></div>}
      </div>
    </>
  );
}

function AccountsView({ state, openTransfer, openReconcile, openAccount }: { state: BudgetState; openTransfer: () => void; openReconcile: () => void; openAccount: () => void }) {
  const total = state.accounts.reduce((sum, account) => sum + account.balanceCents, 0);
  return (
    <>
      <header className="page-header"><p className="eyebrow">Where the money is</p><h1>Accounts</h1></header>
      <section className="account-total"><p>Total across accounts</p><strong>{formatPeso(total)}</strong></section>
      <section className="content-section account-section">
        <SectionHeader title="Balances" />
        <div className="account-list">
          {state.accounts.filter((account) => account.active).map((account) => (
            <div className="account-row" key={account.id}><span><strong>{account.name}</strong><small>{account.type === "ewallet" ? "E-wallet" : account.type[0].toUpperCase() + account.type.slice(1)}</small></span><b>{formatPeso(account.balanceCents)}</b></div>
          ))}
        </div>
      </section>
      <div className="inline-actions">
        <button type="button" onClick={openTransfer}>Transfer money</button>
        <button type="button" onClick={openReconcile}>Reconcile balance</button>
        <button type="button" onClick={openAccount}>Add account</button>
      </div>
      <p className="quiet-note">Transfers move money without affecting category spending. Reconciliation records the difference so your ledger stays understandable.</p>
    </>
  );
}

function SettingsView({
  state,
  commit,
  openCycle,
  resetPreview,
  isCloud,
  userEmail,
}: {
  state: BudgetState;
  commit: (updater: (state: BudgetState) => BudgetState) => void;
  openCycle: () => void;
  resetPreview: () => void;
  isCloud: boolean;
  userEmail?: string | null;
}) {
  const [newCategory, setNewCategory] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const setTheme = (theme: ThemePreference) => commit((current) => ({ ...current, theme, revision: current.revision + 1 }));
  const addCategory = (event: FormEvent) => {
    event.preventDefault();
    if (!newCategory.trim()) return;
    commit((current) => ({
      ...current,
      revision: current.revision + 1,
      categories: [...current.categories, {
        id: `category-${Date.now()}`,
        name: newCategory.trim(),
        defaultAllocationCents: pesosToCents(newAmount),
        displayOrder: current.categories.length,
        active: true,
      }],
    }));
    setNewCategory("");
    setNewAmount("");
  };
  return (
    <>
      <header className="page-header"><p className="eyebrow">Preferences</p><h1>Settings</h1></header>
      <section className="settings-section">
        <SectionHeader title="Appearance" />
        <div className="segmented theme-selector">
          {(["system", "light", "dark"] as ThemePreference[]).map((theme) => <button type="button" className={state.theme === theme ? "active" : ""} onClick={() => setTheme(theme)} key={theme}>{theme[0].toUpperCase() + theme.slice(1)}</button>)}
        </div>
      </section>
      <section className="settings-section">
        <SectionHeader title="Budget cycle" />
        <button className="settings-action" type="button" onClick={openCycle}><span><strong>Start a new cycle</strong><small>Use your saved category template</small></span><span>→</span></button>
      </section>
      <section className="settings-section">
        <SectionHeader title="Category template" />
        <div className="template-list settings-template">
          {state.categories.filter((category) => category.active).sort((a, b) => a.displayOrder - b.displayOrder).map((category) => (
            <label className="template-row" key={category.id}><span>{category.name}</span><span className="money-input"><span>₱</span><input aria-label={`${category.name} default allocation`} inputMode="decimal" value={category.defaultAllocationCents / 100} onChange={(e) => commit((current) => ({ ...current, revision: current.revision + 1, categories: current.categories.map((item) => item.id === category.id ? { ...item, defaultAllocationCents: pesosToCents(e.target.value) } : item) }))} /></span></label>
          ))}
        </div>
        <form className="add-category" onSubmit={addCategory}>
          <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category" aria-label="New category name" />
          <input value={newAmount} onChange={(e) => setNewAmount(e.target.value)} placeholder="₱0" inputMode="decimal" aria-label="Default amount" />
          <button type="submit">Add</button>
        </form>
      </section>
      {isCloud && (
        <section className="settings-section">
          <SectionHeader title="Owner PIN" />
          <BackupPinForm />
        </section>
      )}
      <section className="settings-section data-section">
        <SectionHeader title="Data and access" />
        <div className="data-status"><span className={`status-dot ${isCloud ? "cloud" : "preview"}`} /><span><strong>{isCloud ? "Firebase connected" : "Local preview mode"}</strong><small>{isCloud ? userEmail : "Changes are saved only in this browser until Firebase is configured."}</small></span></div>
        {isCloud ? <button className="secondary-button" type="button" onClick={() => void logOut()}>Sign out</button> : <button className="secondary-button" type="button" onClick={resetPreview}>Reset preview data</button>}
      </section>
    </>
  );
}

function NavDock({ active, onTab, onAdd }: { active: Tab; onTab: (tab: Tab) => void; onAdd: () => void }) {
  return (
    <nav className="glass-dock" aria-label="Primary navigation">
      {(["home", "activity"] as Tab[]).map((tab) => <button key={tab} type="button" className={active === tab ? "active" : ""} onClick={() => onTab(tab)}><Glyph name={tab} /><span>{tab[0].toUpperCase() + tab.slice(1)}</span></button>)}
      <button className="add-dock-button" data-testid="add-expense" type="button" aria-label="Add expense" onClick={onAdd}><Glyph name="add" /></button>
      {(["accounts", "settings"] as Tab[]).map((tab) => <button key={tab} type="button" className={active === tab ? "active" : ""} onClick={() => onTab(tab)}><Glyph name={tab} /><span>{tab[0].toUpperCase() + tab.slice(1)}</span></button>)}
    </nav>
  );
}

function DesktopSidebar({ active, onTab, onAdd }: { active: Tab; onTab: (tab: Tab) => void; onAdd: () => void }) {
  return (
    <aside className="desktop-sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark tiny" aria-hidden="true"><span /><span /></div>
        <strong>Budget Ngani</strong>
      </div>
      <button className="sidebar-add" type="button" onClick={onAdd}><Glyph name="add" /><span>Add expense</span></button>
      <nav aria-label="Primary navigation">
        {(["home", "activity", "accounts", "settings"] as Tab[]).map((item) => (
          <button key={item} type="button" className={active === item ? "active" : ""} onClick={() => onTab(item)}>
            <Glyph name={item} />
            <span>{item[0].toUpperCase() + item.slice(1)}</span>
          </button>
        ))}
      </nav>
      <p>Private household budget</p>
    </aside>
  );
}

function SheetShell({ title, close, children, wide = false }: { title: string; close: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [close]);
  return (
    <div className="sheet-layer" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section className={`bottom-sheet ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" aria-hidden="true" />
        <header className="sheet-header"><h2>{title}</h2><button type="button" onClick={close} aria-label="Close">×</button></header>
        {children}
      </section>
    </div>
  );
}

function ExpenseSheet({ state, editingId, close, commit }: { state: BudgetState; editingId: string | null; close: () => void; commit: (updater: (state: BudgetState) => BudgetState) => void }) {
  const editing = editingId ? state.transactions.find((transaction) => transaction.id === editingId) : undefined;
  const cycle = activeCycle(state);
  const fundedCategoryIds = new Set(state.allocations.filter((item) => item.cycleId === cycle?.id).map((item) => item.categoryId));
  const categories = state.categories.filter((category) => category.active && fundedCategoryIds.has(category.id)).sort((a, b) => a.name.localeCompare(b.name));
  const recentIds = Array.from(new Set(state.transactions.filter((item) => item.type === "expense" && item.categoryId).map((item) => item.categoryId!))).slice(0, 4);
  const [amount, setAmount] = useState(editing ? String(editing.amountCents / 100) : "");
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? "");
  const [accountId, setAccountId] = useState(editing?.accountId ?? state.lastAccountId ?? state.accounts[0]?.id ?? "");
  const [date, setDate] = useState(editing?.effectiveDate ?? manilaToday());
  const [note, setNote] = useState(editing?.note ?? "");
  const [needsReview, setNeedsReview] = useState(editing?.needsReview ?? false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const filtered = categories.filter((category) => category.name.toLowerCase().includes(query.trim().toLowerCase()));
  const recent = recentIds.map((id) => categories.find((category) => category.id === id)).filter(Boolean) as Category[];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const input: ExpenseInput = { amountCents: pesosToCents(amount), accountId, categoryId, effectiveDate: date, note, needsReview };
      commit((current) => saveExpense(current, input, editingId ?? undefined));
      close();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the expense.");
    }
  };
  const remove = () => {
    if (!editingId || !window.confirm("Delete this expense? The balances will be recalculated.")) return;
    commit((current) => deleteTransaction(current, editingId));
    close();
  };
  return (
    <SheetShell title={editing ? "Edit expense" : "Add expense"} close={close}>
      <form className="expense-form" onSubmit={submit}>
        <label className="amount-field"><span>₱</span><input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" aria-label="Expense amount" /></label>
        <div className="field-stack">
          <button className="selection-row" type="button" onClick={() => setPickerOpen(true)}><span><small>Category</small><strong>{categoryId ? categoryName(state, categoryId) : "Choose a category"}</strong></span><span>›</span></button>
          <label className="date-row"><span><small>Date</small><strong>{date}</strong></span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <fieldset className="account-choice"><legend>Paid from</legend><div className="segmented">{state.accounts.filter((account) => account.active).map((account) => <button type="button" className={accountId === account.id ? "active" : ""} onClick={() => setAccountId(account.id)} key={account.id}>{account.name}</button>)}</div></fieldset>
        <label className="note-field"><span>Merchant or note</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
        <label className="switch-row"><span><strong>Needs review</strong><small>Keep it in the review queue.</small></span><input type="checkbox" checked={needsReview} onChange={(e) => setNeedsReview(e.target.checked)} /></label>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="primary-button save-expense" type="submit">{editing ? "Save changes" : "Save expense"}</button>
        {editing && <button className="destructive-button" type="button" onClick={remove}>Delete expense</button>}
      </form>
      {pickerOpen && (
        <div className="category-picker">
          <header><button type="button" onClick={() => setPickerOpen(false)}>‹</button><h3>Choose category</h3></header>
          <label className="search-field"><span aria-hidden="true" /><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search categories" /></label>
          {!query && recent.length > 0 && <div className="picker-group"><p>Recent</p>{recent.map((category) => <button type="button" key={`recent-${category.id}`} onClick={() => { setCategoryId(category.id); setPickerOpen(false); }}>{category.name}{categoryId === category.id && <span>✓</span>}</button>)}</div>}
          <div className="picker-group"><p>{query ? "Results" : "All categories"}</p>{filtered.map((category) => <button type="button" key={category.id} onClick={() => { setCategoryId(category.id); setPickerOpen(false); }}>{category.name}{categoryId === category.id && <span>✓</span>}</button>)}</div>
        </div>
      )}
    </SheetShell>
  );
}

function TransferSheet({ state, close, commit }: { state: BudgetState; close: () => void; commit: (updater: (state: BudgetState) => BudgetState) => void }) {
  const [from, setFrom] = useState(state.accounts[0]?.id ?? "");
  const [to, setTo] = useState(state.accounts[1]?.id ?? state.accounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    try { commit((current) => transferFunds(current, from, to, pesosToCents(amount), note, manilaToday())); close(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not transfer money."); }
  };
  return <SheetShell title="Transfer money" close={close}><form className="standard-form" onSubmit={submit}><label>From<select value={from} onChange={(e) => setFrom(e.target.value)}>{state.accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</select></label><label>To<select value={to} onChange={(e) => setTo(e.target.value)}>{state.accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</select></label><label>Amount<input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₱0" /></label><label>Note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>{error && <p className="error-message">{error}</p>}<button className="primary-button" type="submit">Transfer</button></form></SheetShell>;
}

function ReconcileSheet({ state, close, commit }: { state: BudgetState; close: () => void; commit: (updater: (state: BudgetState) => BudgetState) => void }) {
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? "");
  const account = state.accounts.find((item) => item.id === accountId);
  const [balance, setBalance] = useState(account ? String(account.balanceCents / 100) : "");
  const [note, setNote] = useState("");
  const submit = (event: FormEvent) => { event.preventDefault(); commit((current) => reconcileAccount(current, accountId, pesosToCents(balance), note, manilaToday())); close(); };
  return <SheetShell title="Reconcile balance" close={close}><form className="standard-form" onSubmit={submit}><label>Account<select value={accountId} onChange={(e) => { setAccountId(e.target.value); const next = state.accounts.find((item) => item.id === e.target.value); setBalance(next ? String(next.balanceCents / 100) : ""); }}>{state.accounts.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><p className="form-help">Enter the balance shown by the real account. Budget Ngani will record the difference.</p><label>Real balance<input autoFocus inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} /></label><label>Reason<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label><button className="primary-button" type="submit">Save adjustment</button></form></SheetShell>;
}

function AddAccountSheet({ close, commit }: { close: () => void; commit: (updater: (state: BudgetState) => BudgetState) => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<Account["type"]>("cash");
  const [balance, setBalance] = useState("0");
  const [error, setError] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError("Enter an account name."); return; }
    commit((current) => ({
      ...current,
      revision: current.revision + 1,
      accounts: [...current.accounts, {
        id: `account-${Date.now()}`,
        name: name.trim(),
        type,
        balanceCents: pesosToCents(balance),
        active: true,
      }],
    }));
    close();
  };
  return <SheetShell title="Add account" close={close}><form className="standard-form" onSubmit={submit}><label>Account name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Cash, bank, or e-wallet" /></label><label>Account type<select value={type} onChange={(e) => setType(e.target.value as Account["type"])}><option value="cash">Cash</option><option value="bank">Bank</option><option value="ewallet">E-wallet</option></select></label><label>Current balance<input inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} /></label><p className="form-help">This becomes unallocated money until you intentionally use it in a budget cycle.</p>{error && <p className="error-message">{error}</p>}<button className="primary-button" type="submit">Add account</button></form></SheetShell>;
}

function CycleSheet({ state, close, commit }: { state: BudgetState; close: () => void; commit: (updater: (state: BudgetState) => BudgetState) => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [received, setReceived] = useState("");
  const [leftover, setLeftover] = useState("0");
  const activeAccounts = state.accounts.filter((account) => account.active);
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [date, setDate] = useState(manilaToday());
  const categories = state.categories.filter((category) => category.active).sort((a, b) => a.displayOrder - b.displayOrder);
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(categories.map((category) => [category.id, String(category.defaultAllocationCents / 100)])));
  const [error, setError] = useState("");
  const total = Object.values(amounts).reduce((sum, value) => sum + pesosToCents(value), 0);
  const available = pesosToCents(received) + pesosToCents(leftover);
  const remaining = available - total;
  const continueToAllocations = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const current = activeCycle(state);
    if (pesosToCents(received) <= 0) setError("Enter the money received for this cycle.");
    else if (pesosToCents(leftover) < 0) setError("Carry-over money cannot be negative.");
    else if (!activeAccounts.some((account) => account.id === accountId)) setError("Choose an active receiving account.");
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) setError("Enter a valid start date.");
    else if (current && date <= current.startDate) setError("The new cycle must start after the current cycle.");
    else setStep(2);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      commit((current) => startNewCycle(current, { startDate: date, receivedAmountCents: pesosToCents(received), receivingAccountId: accountId, allocatedLeftoverCents: pesosToCents(leftover) }, Object.fromEntries(Object.entries(amounts).map(([id, value]) => [id, pesosToCents(value)]))));
      close();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not start the cycle."); }
  };
  return (
    <SheetShell title="Start a new cycle" close={close} wide>
      <div className="cycle-progress" aria-label={`Step ${step} of 2`}>
        <span className={step === 1 ? "active" : "complete"}>1 <small>Funding</small></span>
        <i />
        <span className={step === 2 ? "active" : ""}>2 <small>Allocate</small></span>
      </div>
      {step === 1 ? (
        <form className="standard-form cycle-form" onSubmit={continueToAllocations}>
          <p className="form-help">Start with the money that arrived. You’ll divide it between categories next.</p>
          <div className="form-grid two-column">
            <label>Money received<input autoFocus inputMode="decimal" value={received} onChange={(event) => setReceived(event.target.value)} placeholder="₱0" /></label>
            <label>Receiving account<select value={accountId} onChange={(event) => setAccountId(event.target.value)}>{activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
            <label>Start date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label>Carry over unallocated money<input inputMode="decimal" value={leftover} onChange={(event) => setLeftover(event.target.value)} /></label>
          </div>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="primary-button" type="submit">Continue to categories</button>
        </form>
      ) : (
        <form className="standard-form cycle-form" onSubmit={submit}>
          <div className="cycle-totals" aria-live="polite">
            <span><small>Available</small><strong>{formatPeso(available)}</strong></span>
            <span><small>Allocated</small><strong>{formatPeso(total)}</strong></span>
            <span className={remaining < 0 ? "over" : ""}><small>Left</small><strong>{formatPeso(remaining)}</strong></span>
          </div>
          <div className="template-list compact-scroll">{categories.map((category) => <label className="template-row" key={category.id}><span>{category.name}</span><span className="money-input"><span>₱</span><input inputMode="decimal" value={amounts[category.id] ?? ""} onChange={(event) => setAmounts((current) => ({ ...current, [category.id]: event.target.value }))} /></span></label>)}</div>
          {error && <p className="error-message" role="alert">{error}</p>}
          <div className="wizard-actions">
            <button className="secondary-button" type="button" onClick={() => { setError(""); setStep(1); }}>Back</button>
            <button className="primary-button" type="submit">Start cycle</button>
          </div>
        </form>
      )}
    </SheetShell>
  );
}

export function BudgetApp() {
  const store = useBudgetStore();
  const [tab, setTab] = useState<Tab>("home");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (store.state.theme === "system") delete root.dataset.theme;
    else root.dataset.theme = store.state.theme;
  }, [store.state.theme]);

  if (store.loading) return <LoadingScreen />;
  if (store.isCloud && !store.user) return <LoginScreen error={store.authError} sentTo={store.linkSentTo} requestLink={store.requestLink} finishLink={store.finishLink} pinLogin={store.pinLogin} />;
  if (!store.state.onboardingComplete) return <Onboarding state={store.state} commit={store.commit} />;

  const openExpense = (id?: string) => { setEditingId(id ?? null); setSheet("expense"); };
  const closeSheet = () => { setSheet(null); setEditingId(null); };
  return (
    <div className="app-shell">
      {!store.isCloud && <div className="preview-ribbon">Local preview</div>}
      <DesktopSidebar active={tab} onTab={setTab} onAdd={() => openExpense()} />
      <main className="app-main">
        {tab === "home" && <HomeView state={store.state} goActivity={() => setTab("activity")} commit={store.commit} />}
        {tab === "activity" && <ActivityView state={store.state} editExpense={(id) => openExpense(id)} commit={store.commit} />}
        {tab === "accounts" && <AccountsView state={store.state} openTransfer={() => setSheet("transfer")} openReconcile={() => setSheet("reconcile")} openAccount={() => setSheet("account")} />}
        {tab === "settings" && <SettingsView state={store.state} commit={store.commit} openCycle={() => setSheet("cycle")} resetPreview={store.resetPreview} isCloud={store.isCloud} userEmail={store.user?.email} />}
      </main>
      <NavDock active={tab} onTab={setTab} onAdd={() => openExpense()} />
      {sheet === "expense" && <ExpenseSheet state={store.state} editingId={editingId} close={closeSheet} commit={store.commit} />}
      {sheet === "transfer" && <TransferSheet state={store.state} close={closeSheet} commit={store.commit} />}
      {sheet === "reconcile" && <ReconcileSheet state={store.state} close={closeSheet} commit={store.commit} />}
      {sheet === "account" && <AddAccountSheet close={closeSheet} commit={store.commit} />}
      {sheet === "cycle" && <CycleSheet state={store.state} close={closeSheet} commit={store.commit} />}
    </div>
  );
}
