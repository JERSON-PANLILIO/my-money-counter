(() => {
  "use strict";

  const STORAGE_KEY = "my-money-counter-v2";
  const LEGACY_KEY = "mymoney-tracker-data-v1";
  const categories = [
    { name: "Internet", budget: 0, icon: "wifi" },
    { name: "Water", budget: 0, icon: "droplets" },
    { name: "Motorcycle Gas", budget: 0, icon: "fuel" },
    { name: "Food & School", budget: 0, icon: "utensils" },
    { name: "Personal Expenses", budget: 0, icon: "shopping-bag" },
    { name: "Savings", budget: 0, icon: "piggy-bank", kind: "savings" },
    { name: "Emergency Fund", budget: 0, icon: "shield-plus", kind: "emergency" }
  ];
  const previousPresetBudgets = {
    Internet: 2000, Water: 1000, "Motorcycle Gas": 1000,
    "Food & School": 3000, "Personal Expenses": 3000, Savings: 5000, "Emergency Fund": 3000
  };
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const defaultData = { transactions: [], startingBalances: {}, budgets: {}, targets: { Savings: 0, "Emergency Fund": 0 } };
  let data = loadData();
  let selectedMonth = monthKey(new Date());
  let confirmCallback = null;
  let currentType = "income";
  let installPrompt = null;

  function monthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }
  function getMonthKey() { return selectedMonth; }
  function money(amount) {
    return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount) || 0);
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }
  function todayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }
  function defaultDateForMonth() {
    const now = new Date();
    return monthKey(now) === getMonthKey() ? todayISO() : `${getMonthKey()}-01`;
  }
  function uid() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`; }
  function validTransaction(item) {
    return item && typeof item.id === "string" && typeof item.description === "string" &&
      typeof item.date === "string" && Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 &&
      ["income", "expense", "savings-in", "savings-out", "emergency-in", "emergency-out"].includes(item.type);
  }
  function normalizeBudgetMap(budgets) {
    const result = {};
    if (!budgets || typeof budgets !== "object") return result;
    for (const [month, list] of Object.entries(budgets)) {
      if (list && typeof list === "object" && !Array.isArray(list)) {
        const isPreviousPreset = categories.every(category => Number(list[category.name]) === previousPresetBudgets[category.name]);
        result[month] = Object.fromEntries(categories.map(category => [category.name, isPreviousPreset ? 0 : Math.max(0, Number(list[category.name]) || 0)]));
      }
    }
    return result;
  }
  function migrateLegacy(legacy) {
    const migrated = { ...structuredClone(defaultData), budgets: {} };
    if (Array.isArray(legacy.transactions)) {
      migrated.transactions = legacy.transactions.filter(item => item && ["income", "expense"].includes(item.type) && Number(item.amount) > 0).map(item => ({
        id: item.id || uid(), type: item.type, description: item.name || "Imported transaction",
        category: mapLegacyCategory(item.category, item.type), date: item.date || todayISO(),
        amount: Number(item.amount), notes: item.notes || "", createdAt: item.createdAt || Date.now()
      }));
    }
    for (const contribution of legacy.contributions || []) {
      migrated.transactions.push({ id: uid(), type: Number(contribution.amount) < 0 ? "savings-out" : "savings-in", description: "Imported savings contribution", category: "Savings", date: contribution.date || todayISO(), amount: Math.abs(Number(contribution.amount) || 0), notes: "", createdAt: contribution.createdAt || Date.now() });
    }
    for (const contribution of legacy.emergencyContributions || []) {
      migrated.transactions.push({ id: uid(), type: Number(contribution.amount) < 0 ? "emergency-out" : "emergency-in", description: "Imported emergency contribution", category: "Emergency Fund", date: contribution.date || todayISO(), amount: Math.abs(Number(contribution.amount) || 0), notes: "", createdAt: contribution.createdAt || Date.now() });
    }
    if (legacy.emergencyTarget) migrated.targets["Emergency Fund"] = Number(legacy.emergencyTarget) || 0;
    return migrated;
  }
  function mapLegacyCategory(category, type) {
    if (type === "income") return category === "Salary" ? "Salary" : "Additional income";
    const map = { Food: "Food & School", Education: "Food & School", Transportation: "Motorcycle Gas", Bills: "Internet", Shopping: "Personal Expenses", Health: "Personal Expenses", Entertainment: "Personal Expenses", Subscriptions: "Internet", Others: "Personal Expenses" };
    return map[category] || "Personal Expenses";
  }
  function loadData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...structuredClone(defaultData), ...parsed,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions.filter(validTransaction) : [],
          startingBalances: parsed.startingBalances && typeof parsed.startingBalances === "object" ? parsed.startingBalances : {},
          budgets: normalizeBudgetMap(parsed.budgets),
          targets: { ...defaultData.targets, ...(parsed.targets || {}) }
        };
      }
      const old = localStorage.getItem(LEGACY_KEY);
      if (old) return migrateLegacy(JSON.parse(old));
    } catch (error) {
      console.error("Could not load saved money records.", error);
    }
    return structuredClone(defaultData);
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (error) {
      console.error("Could not save money records.", error);
      notify("Could not save to this browser. Check available storage.", "error");
      return false;
    }
  }
  function $(selector, root = document) { return root.querySelector(selector); }
  function $$(selector, root = document) { return [...root.querySelectorAll(selector)]; }
  function renderIcons() { if (window.lucide) window.lucide.createIcons(); }
  function notify(message, type = "success") {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.innerHTML = `<i data-lucide="${type === "error" ? "circle-alert" : "circle-check"}"></i><span>${escapeHtml(message)}</span>`;
    $("#toastRegion").append(toast);
    renderIcons();
    setTimeout(() => toast.remove(), 3200);
  }
  function ensureMonth(month = getMonthKey()) {
    if (!data.budgets[month]) data.budgets[month] = Object.fromEntries(categories.map(category => [category.name, 0]));
    if (data.startingBalances[month] === undefined) data.startingBalances[month] = 0;
  }
  function monthTransactions(month = getMonthKey()) {
    return data.transactions.filter(item => item.date.slice(0, 7) === month);
  }
  function recordsOfType(type, month = getMonthKey()) { return monthTransactions(month).filter(item => item.type === type); }
  function sum(items) { return items.reduce((total, item) => total + Number(item.amount), 0); }
  function monthIncome() { return sum(recordsOfType("income")); }
  function monthExpenses() { return sum(recordsOfType("expense")); }
  function monthlyFundNet(category, month = getMonthKey()) {
    const inType = category === "Savings" ? "savings-in" : "emergency-in";
    const outType = category === "Savings" ? "savings-out" : "emergency-out";
    return sum(recordsOfType(inType, month)) - sum(recordsOfType(outType, month));
  }
  function fundBalance(category) {
    const inType = category === "Savings" ? "savings-in" : "emergency-in";
    const outType = category === "Savings" ? "savings-out" : "emergency-out";
    return Math.max(0, sum(data.transactions.filter(item => item.type === inType && item.category === category)) - sum(data.transactions.filter(item => item.type === outType && item.category === category)));
  }
  function usedFor(category) {
    const spec = categories.find(item => item.name === category);
    return spec?.kind ? Math.max(0, monthlyFundNet(category)) : sum(recordsOfType("expense").filter(item => item.category === category));
  }
  function budgetsFor(month = getMonthKey()) { ensureMonth(month); return data.budgets[month]; }
  function totalAllocated(month = getMonthKey()) { return Object.values(budgetsFor(month)).reduce((total, amount) => total + Number(amount || 0), 0); }
  function availableBalance() {
    const budgets = budgetsFor();
    const expenses = recordsOfType("expense");
    const otherUnspent = categories.filter(category => !category.kind).reduce((total, category) => total + Math.max(0, Number(budgets[category.name]) - sum(expenses.filter(item => item.category === category.name))), 0);
    const savingsReserved = Math.max(Number(budgets.Savings) || 0, monthlyFundNet("Savings"));
    const emergencyReserved = Math.max(Number(budgets["Emergency Fund"]) || 0, monthlyFundNet("Emergency Fund"));
    return (Number(data.startingBalances[getMonthKey()]) || 0) + monthIncome() - monthExpenses() - savingsReserved - emergencyReserved - otherUnspent;
  }
  function percent(used, budget) { return budget > 0 ? Math.max(0, used / budget * 100) : (used > 0 ? 100 : 0); }
  function formatDate(date) {
    if (!date) return "—";
    const parsed = new Date(`${date}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? "—" : new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric" }).format(parsed);
  }
  function render() {
    ensureMonth();
    renderMonthControls();
    renderSummary();
    renderPaydays();
    renderCategories();
    renderFlowLists();
    renderHistory();
    renderIcons();
    save();
  }
  function renderMonthControls() {
    const [yearText, monthText] = getMonthKey().split("-");
    const selectedYear = Number(yearText), selectedMonthIndex = Number(monthText) - 1;
    $("#monthSelect").innerHTML = monthNames.map((name, index) => `<option value="${index}" ${index === selectedMonthIndex ? "selected" : ""}>${name}</option>`).join("");
    const years = new Set([new Date().getFullYear(), selectedYear]);
    for (let offset = -5; offset <= 5; offset++) years.add(new Date().getFullYear() + offset);
    data.transactions.forEach(item => years.add(Number(item.date.slice(0, 4))));
    $("#yearSelect").innerHTML = [...years].sort((a, b) => a - b).map(year => `<option value="${year}" ${year === selectedYear ? "selected" : ""}>${year}</option>`).join("");
    $("#headerMonth").textContent = `${monthNames[selectedMonthIndex]} ${selectedYear}`;
  }
  function renderSummary() {
    const start = Number(data.startingBalances[getMonthKey()]) || 0, income = monthIncome(), expenses = monthExpenses(), allocation = totalAllocated();
    $("#availableBalance").textContent = money(availableBalance());
    $("#startingBalance").textContent = money(start);
    $("#balanceIncome").textContent = money(income);
    $("#balanceExpenses").textContent = money(expenses);
    $("#balanceAllocated").textContent = money(allocation);
    $("#summaryStarting").textContent = money(start);
    $("#summaryIncome").textContent = money(income);
    $("#summaryExpenses").textContent = money(expenses);
    $("#summaryAllocated").textContent = money(allocation);
    $("#allocationCaption").textContent = allocation ? `${money(allocation)} allocated` : "Set budgets when ready";
    $("#incomeTotal").textContent = money(income);
    $("#expenseTotal").textContent = money(expenses);
    $("#incomeCount").textContent = `${recordsOfType("income").length} income ${recordsOfType("income").length === 1 ? "entry" : "entries"}`;
    $("#expenseCount").textContent = `${recordsOfType("expense").length} expense ${recordsOfType("expense").length === 1 ? "entry" : "entries"}`;
    $("#balanceMessage").textContent = availableBalance() < 0 ? "Your planned budget is above the money available." : allocation ? "Your unallocated money for this month." : "Set category budgets when you’re ready. Nothing is reserved yet.";
  }
  function paydayDate(day) { return `${getMonthKey()}-${String(day).padStart(2, "0")}`; }
  function paydayEntries(day) {
    return data.transactions.filter(item => item.type === "income" && item.category === "Salary" && item.date === paydayDate(day));
  }
  function renderPayday(day, prefix, buttonId) {
    const entries = paydayEntries(day), recorded = sum(entries), date = paydayDate(day), button = document.getElementById(buttonId);
    const status = entries.length ? "Received" : date === todayISO() ? "Payday today" : date < todayISO() ? "Not recorded" : "Upcoming";
    const statusNode = document.getElementById(`${prefix}PaydayStatus`);
    statusNode.textContent = status;
    statusNode.className = `payday-status ${entries.length ? "received" : status === "Payday today" ? "due" : ""}`;
    document.getElementById(`${prefix}PaydayAmount`).textContent = money(recorded);
    const label = button.querySelector("span");
    label.textContent = entries.length ? `Edit ${day === 1 ? "1st" : "16th"} salary` : `Add ${day === 1 ? "1st" : "16th"} salary`;
  }
  function renderPaydays() {
    renderPayday(1, "first", "firstPaydayAction");
    renderPayday(16, "second", "secondPaydayAction");
    const budgets = budgetsFor();
    $("#firstPaydayReserveAmount").textContent = money((Number(budgets.Internet) || 0) + (Number(budgets.Water) || 0));
  }
  function renderCategories() {
    const budgets = budgetsFor();
    $("#categoryGrid").innerHTML = categories.map(category => {
      const allocation = Number(budgets[category.name]) || 0, used = usedFor(category.name), remaining = allocation - used, pct = percent(used, allocation);
      const fund = Boolean(category.kind), totalFund = fund ? fundBalance(category.name) : 0, target = Number(data.targets[category.name]) || 0;
      const cardClass = `${fund ? category.kind : ""} ${remaining < 0 ? "over" : ""}`;
      const progressText = allocation ? `${Math.min(999, pct).toFixed(0)}% used` : (used ? "No budget set" : "No allocation");
      return `<article class="category-card ${cardClass}"><div class="category-head"><span class="category-icon"><i data-lucide="${category.icon}"></i></span><strong class="category-title">${escapeHtml(category.name)}</strong><button class="budget-edit" data-edit-budget="${escapeHtml(category.name)}" title="Edit ${escapeHtml(category.name)} budget" aria-label="Edit ${escapeHtml(category.name)} budget"><i data-lucide="pencil"></i></button></div><div class="category-amounts"><strong>${money(used)} / ${money(allocation)}</strong><span>${fund ? "saved / budget" : "spent / budget"}</span></div><div class="category-progress"><span style="width:${Math.min(100, pct)}%"></span></div><div class="category-meta"><span class="${remaining < 0 ? "negative" : ""}">${remaining < 0 ? `${money(Math.abs(remaining))} over` : `${money(remaining)} remaining`}</span><span class="percent">${progressText}</span></div>${fund ? `<div class="fund-balance">Fund balance <b>${money(totalFund)}</b>${target > 0 ? ` · target ${money(target)}` : ""}</div>${target > 0 ? `<div class="target-progress"><span>Goal ${Math.min(100, totalFund / target * 100).toFixed(0)}%</span><i><b style="width:${Math.min(100, totalFund / target * 100)}%"></b></i></div>` : ""}<div class="fund-actions"><button class="fund-action" data-fund-action="${category.kind}-in" data-fund-category="${escapeHtml(category.name)}"><i data-lucide="plus"></i>Contribute</button><button class="fund-action withdraw" data-fund-action="${category.kind}-out" data-fund-category="${escapeHtml(category.name)}"><i data-lucide="arrow-up-right"></i>Withdraw</button></div>` : ""}</article>`;
    }).join("");
  }
  function smallFlowRow(item, isExpense = false) {
    return `<div class="flow-row"><i class="flow-dot"></i><span class="flow-row-name" title="${escapeHtml(item.description)}">${escapeHtml(item.description)}</span><span class="flow-row-date">${formatDate(item.date)}</span><span class="flow-row-amount">${isExpense ? "−" : "+"}${money(item.amount)}</span></div>`;
  }
  function renderFlowLists() {
    const incomes = recordsOfType("income").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
    const expenses = recordsOfType("expense").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
    $("#incomeList").innerHTML = incomes.length ? incomes.map(item => smallFlowRow(item)).join("") : '<div class="flow-empty">No income recorded for this month.</div>';
    $("#expenseList").innerHTML = expenses.length ? expenses.map(item => smallFlowRow(item, true)).join("") : '<div class="flow-empty">No expenses recorded for this month.</div>';
  }
  function transactionPresentation(item) {
    const labels = { income: "Income", expense: "Expense", "savings-in": "Savings contribution", "savings-out": "Savings withdrawal", "emergency-in": "Emergency contribution", "emergency-out": "Emergency withdrawal" };
    const inflow = ["income", "savings-out", "emergency-out"].includes(item.type);
    const fund = item.type.startsWith("savings");
    const emergency = item.type.startsWith("emergency");
    const amountClass = item.type === "income" ? "positive" : item.type === "expense" ? "negative" : emergency ? "emergency-amount" : "fund-amount";
    return { label: labels[item.type], inflow, badge: item.type === "expense" ? "expense" : emergency ? "emergency" : fund ? "fund" : "", amountClass };
  }
  function renderHistory() {
    const query = $("#searchInput").value.trim().toLowerCase(), typeFilter = $("#typeFilter").value;
    const filtered = monthTransactions().filter(item => (!typeFilter || item.type === typeFilter) && (!query || `${item.description} ${item.category} ${item.notes || ""}`.toLowerCase().includes(query))).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    $("#transactionRows").innerHTML = filtered.map(item => {
      const view = transactionPresentation(item);
      return `<tr><td>${formatDate(item.date)}</td><td>${item.type === "expense" ? "—" : escapeHtml(item.description)}</td><td>${escapeHtml(item.category)}</td><td><span class="type-badge ${view.badge}">${escapeHtml(view.label)}</span></td><td class="amount ${view.amountClass}">${view.inflow ? "+" : "−"}${money(item.amount)}</td><td><button class="row-action" data-edit-transaction="${escapeHtml(item.id)}" aria-label="Edit ${escapeHtml(item.description)}" title="Edit">${icon("pencil")}</button><button class="row-action" data-delete-transaction="${escapeHtml(item.id)}" aria-label="Delete ${escapeHtml(item.description)}" title="Delete">${icon("trash-2")}</button></td></tr>`;
    }).join("");
    $("#emptyHistory").classList.toggle("hidden", filtered.length > 0);
    $("#recordCount").textContent = `${filtered.length} ${filtered.length === 1 ? "record" : "records"}`;
  }
  function icon(name) { return `<i data-lucide="${name}"></i>`; }
  function openModal(id) {
    const modal = document.getElementById(id);
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    const first = $("input:not([type=hidden]):not([readonly]), select", modal);
    if (first) setTimeout(() => first.focus(), 35);
  }
  function closeModal(modal) {
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }
  function setTransactionType(type) {
    currentType = type;
    $("#transactionType").value = type;
    $$(".type-tab").forEach(button => button.classList.toggle("active", button.dataset.type === type));
    $("#fundActivityField").hidden = type !== "fund";
    $("#transactionNameField").hidden = type === "expense";
    $("#transactionName").required = type !== "expense";
    $("#transactionTitle").textContent = $("#transactionId").value ? "Edit record" : (type === "income" ? "Add income" : type === "expense" ? "Add expense" : "Add fund activity");
    $("#transactionName").placeholder = type === "income" ? "e.g. Monthly salary" : type === "expense" ? "e.g. Internet bill" : "e.g. Monthly contribution";
    const select = $("#transactionCategory");
    if (type === "income") select.innerHTML = '<option>Salary</option><option>Additional income</option>';
    else if (type === "expense") select.innerHTML = categories.filter(category => !category.kind).map(category => `<option>${escapeHtml(category.name)}</option>`).join("");
    else select.innerHTML = '<option>Savings</option><option>Emergency Fund</option>';
    if (type === "fund") select.value = $("#fundActivity").value.startsWith("emergency") ? "Emergency Fund" : "Savings";
    if (type === "expense") $("#transactionName").value = select.value;
  }
  function resetTransactionForm() {
    $("#transactionForm").reset();
    $("#transactionId").value = "";
    $("#transactionDate").value = defaultDateForMonth();
    $("#transactionError").textContent = "";
    $("#saveTransaction").textContent = "Save record";
  }
  function openTransaction(type = "income", item = null, fundActivity = null) {
    resetTransactionForm();
    setTransactionType(type);
    if (fundActivity) {
      $("#fundActivity").value = fundActivity;
      $("#transactionCategory").value = fundActivity.startsWith("emergency") ? "Emergency Fund" : "Savings";
    }
    if (item) {
      $("#transactionId").value = item.id;
      $("#transactionName").value = item.description;
      $("#transactionAmount").value = item.amount;
      $("#transactionCategory").value = item.category;
      $("#transactionDate").value = item.date;
      $("#transactionNotes").value = item.notes || "";
      if (item.type === "income" || item.type === "expense") setTransactionType(item.type);
      else {
        setTransactionType("fund");
        $("#fundActivity").value = item.type;
        $("#transactionCategory").value = item.category;
      }
      $("#transactionTitle").textContent = "Edit record";
      $("#saveTransaction").textContent = "Save changes";
    }
    openModal("transactionModal");
  }
  function openPayday(day) {
    const entries = paydayEntries(day);
    if (entries.length) {
      const item = [...entries].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
      openTransaction("income", item);
      return;
    }
    openTransaction("income");
    $("#transactionCategory").value = "Salary";
    $("#transactionName").value = `Salary — ${day === 1 ? "1st" : "16th"} payday`;
    $("#transactionAmount").value = "9000";
    $("#transactionDate").value = paydayDate(day);
  }
  function showConfirm(message, callback, title = "Are you sure?") {
    $("#confirmTitle").textContent = title;
    $("#confirmMessage").textContent = message;
    confirmCallback = callback;
    openModal("confirmModal");
  }
  function setMonthFromControls() {
    selectedMonth = `${$("#yearSelect").value}-${String(Number($("#monthSelect").value) + 1).padStart(2, "0")}`;
    ensureMonth();
    render();
  }
  function exportCSV(records = monthTransactions()) {
    const rows = [["Date", "Description", "Category", "Transaction type", "Amount", "Notes"], ...records.map(item => [item.date, item.description, item.category, transactionPresentation(item).label, Number(item.amount).toFixed(2), item.notes || ""])];
    const csv = rows.map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }), url = URL.createObjectURL(blob), anchor = document.createElement("a");
    anchor.href = url; anchor.download = `my-money-counter-${getMonthKey()}.csv`; document.body.append(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    notify("Monthly records exported.");
  }

  document.addEventListener("click", event => {
    const add = event.target.closest("[data-add-type]");
    if (add) openTransaction(add.dataset.addType);
    const close = event.target.closest("[data-close]");
    if (close) closeModal(close.closest(".modal-backdrop"));
    const backdrop = event.target.classList.contains("modal-backdrop") ? event.target : null;
    if (backdrop) closeModal(backdrop);
    const fund = event.target.closest("[data-fund-action]");
    if (fund) openTransaction("fund", null, fund.dataset.fundAction);
    const editBudget = event.target.closest("[data-edit-budget]");
    if (editBudget) {
      const category = editBudget.dataset.editBudget;
      $("#budgetCategory").value = category;
      $("#budgetName").value = category;
      $("#budgetAmount").value = budgetsFor()[category] || 0;
      const isFund = categories.find(item => item.name === category)?.kind;
      $("#targetField").hidden = !isFund;
      $("#targetAmount").value = Number(data.targets[category]) || 0;
      $("#budgetError").textContent = "";
      openModal("budgetModal");
    }
    const edit = event.target.closest("[data-edit-transaction]");
    if (edit) {
      const item = data.transactions.find(transaction => transaction.id === edit.dataset.editTransaction);
      if (item) openTransaction(item.type === "income" || item.type === "expense" ? item.type : "fund", item);
    }
    const remove = event.target.closest("[data-delete-transaction]");
    if (remove) {
      const item = data.transactions.find(transaction => transaction.id === remove.dataset.deleteTransaction);
      if (item) showConfirm(`Delete "${item.description}"? This will update the monthly totals and fund balance.`, () => {
        data.transactions = data.transactions.filter(transaction => transaction.id !== item.id);
        render(); notify("Record deleted.");
      }, "Delete this record?");
    }
  });

  $$(".type-tab").forEach(button => button.addEventListener("click", () => setTransactionType(button.dataset.type)));
  $("#fundActivity").addEventListener("change", () => { $("#transactionCategory").value = $("#fundActivity").value.startsWith("emergency") ? "Emergency Fund" : "Savings"; });
  $("#transactionCategory").addEventListener("change", () => {
    if (currentType === "expense") $("#transactionName").value = $("#transactionCategory").value;
  });
  $("#transactionForm").addEventListener("submit", event => {
    event.preventDefault();
    const amount = Number($("#transactionAmount").value), enteredDescription = $("#transactionName").value.trim(), date = $("#transactionDate").value, category = $("#transactionCategory").value;
    let type = $("#transactionType").value;
    if (type === "fund") type = $("#fundActivity").value;
    const description = type === "expense" ? category : enteredDescription;
    if ((!description && type !== "expense") || !Number.isFinite(amount) || amount <= 0 || !date || !category) {
      $("#transactionError").textContent = type === "expense" ? "Enter a valid amount, category, and date." : "Enter a description, valid amount, category, and date.";
      return;
    }
    if (type === "expense" && categories.find(item => item.name === category)?.kind) {
      $("#transactionError").textContent = "Use the fund contribution option for savings and emergency funds.";
      return;
    }
    if (type.endsWith("-out")) {
      const currentBalance = fundBalance(category);
      const old = data.transactions.find(transaction => transaction.id === $("#transactionId").value);
      const availableForWithdrawal = currentBalance + (old && old.type === type && old.category === category ? Number(old.amount) : 0);
      if (amount > availableForWithdrawal) {
        $("#transactionError").textContent = `This fund has ${money(availableForWithdrawal)} available to withdraw.`;
        return;
      }
    }
    const oldId = $("#transactionId").value;
    const item = { id: oldId || uid(), type, category, description, amount, date, notes: $("#transactionNotes").value.trim(), createdAt: Date.now() };
    const index = data.transactions.findIndex(transaction => transaction.id === oldId);
    if (index >= 0) { item.createdAt = data.transactions[index].createdAt || Date.now(); data.transactions[index] = item; }
    else data.transactions.push(item);
    closeModal($("#transactionModal"));
    render();
    notify(index >= 0 ? "Record updated." : "Record added.");
  });
  $("#budgetForm").addEventListener("submit", event => {
    event.preventDefault();
    const category = $("#budgetCategory").value, amount = Number($("#budgetAmount").value);
    if (!category || !Number.isFinite(amount) || amount < 0) { $("#budgetError").textContent = "Enter a valid budget amount."; return; }
    const spec = categories.find(item => item.name === category);
    const target = Number($("#targetAmount").value);
    if (spec?.kind && (!Number.isFinite(target) || target < 0)) { $("#budgetError").textContent = "Enter a valid fund target."; return; }
    budgetsFor()[category] = amount;
    if (spec?.kind) data.targets[category] = target;
    closeModal($("#budgetModal"));
    render();
    notify("Monthly allocation updated.");
  });
  $("#startingForm").addEventListener("submit", event => {
    event.preventDefault();
    const amount = Number($("#startingAmount").value);
    if (!Number.isFinite(amount) || amount < 0) { $("#startingError").textContent = "Starting balance must be zero or more."; return; }
    data.startingBalances[getMonthKey()] = amount;
    closeModal($("#startingModal")); render(); notify("Starting balance saved.");
  });
  $("#editStartingBalance").addEventListener("click", () => {
    $("#startingAmount").value = Number(data.startingBalances[getMonthKey()]) || 0;
    $("#startingError").textContent = "";
    openModal("startingModal");
  });
  $("#firstPaydayAction").addEventListener("click", () => openPayday(1));
  $("#secondPaydayAction").addEventListener("click", () => openPayday(16));
  $("#monthSelect").addEventListener("change", setMonthFromControls);
  $("#yearSelect").addEventListener("change", setMonthFromControls);
  $("#previousMonth").addEventListener("click", () => {
    const [year, month] = getMonthKey().split("-").map(Number);
    const date = new Date(year, month - 2, 1);
    selectedMonth = monthKey(date); ensureMonth(); render();
  });
  $("#nextMonth").addEventListener("click", () => {
    const [year, month] = getMonthKey().split("-").map(Number);
    const date = new Date(year, month, 1);
    selectedMonth = monthKey(date); ensureMonth(); render();
  });
  $("#newMonth").addEventListener("click", () => {
    const [year, month] = getMonthKey().split("-").map(Number);
    selectedMonth = monthKey(new Date(year, month, 1));
    ensureMonth(); render(); notify(`Started ${monthNames[Number(selectedMonth.slice(5)) - 1]} with a fresh budget.`);
  });
  $("#resetMonth").addEventListener("click", () => showConfirm(`Clear this month's income, expenses, fund activity, and starting balance? Budgets and previous months will be kept.`, () => {
    data.transactions = data.transactions.filter(item => item.date.slice(0, 7) !== getMonthKey());
    data.startingBalances[getMonthKey()] = 0;
    render(); notify("This month's records were reset.");
  }, "Reset this month?"));
  $("#confirmAction").addEventListener("click", () => {
    const callback = confirmCallback;
    confirmCallback = null;
    closeModal($("#confirmModal"));
    if (callback) callback();
  });
  $("#searchInput").addEventListener("input", renderHistory);
  $("#typeFilter").addEventListener("change", renderHistory);
  $("#exportMonth").addEventListener("click", () => exportCSV());
  $("#menuToggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  const installButton = $("#installApp");
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  installButton.hidden = isStandalone;
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = isStandalone;
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    installButton.hidden = true;
    notify("My Money Counter is installed.");
  });
  installButton.addEventListener("click", async () => {
    if (!installPrompt) {
      const message = isIOS
        ? "Tap Share, then choose Add to Home Screen."
        : location.protocol === "file:"
          ? "To install this app, open it from HTTPS or localhost; file URLs cannot install PWAs."
          : "Use your browser menu to install this app.";
      notify(message, "error");
      return;
    }
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      installButton.hidden = choice.outcome === "accepted";
    } catch (error) {
      console.error("Could not open the app installation prompt.", error);
      installButton.hidden = false;
      notify("Could not open the install prompt. Try your browser menu.", "error");
    }
  });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("./service-worker.js").catch(error => {
      console.error("Could not register the offline app worker.", error);
    });
  }
  $$(".nav-link").forEach(link => link.addEventListener("click", () => {
    $$(".nav-link").forEach(item => item.classList.toggle("active", item === link));
    $("#sidebar").classList.remove("open");
  }));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") $$(".modal-backdrop.open").forEach(closeModal);
  });
  const now = new Date();
  $("#todayLabel").textContent = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" }).format(now);
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    const corresponding = $(`.nav-link[href="#${visible.target.id}"]`);
    if (corresponding) $$(".nav-link").forEach(link => link.classList.toggle("active", link === corresponding));
  }, { rootMargin: "-15% 0px -70% 0px", threshold: [0, .1, .4] });
  ["top", "paydays", "categories", "income-expenses", "history"].forEach(section => observer.observe(document.getElementById(section)));
  render();
})();
