import { useEffect, useMemo, useState } from "react";
import { BUDGET_SUBCATEGORIES, CATEGORIES } from "../data/defaults.js";
import { budgetActuals, buildAIPayload, buildFinancialPlan, estimatePayroll, FREQUENCY_LABELS, incomeAmountOnDate, loanPayoffMonths, monthStats, monthlyEquivalent, PROVINCE_OPTIONS, salaryVersionOnDate, TAX_YEAR_OPTIONS, totalBudgetAmount, totalSavingsAllocated } from "../lib/finance.js";
import { currentMonth, money, number, todayISO, uid } from "../lib/format.js";
import { detectDiscretionaryLeaks, parseAiResult, prepareDocument } from "../lib/importers.js";
import { analyzeDocument, askFinancialAssistant } from "../lib/openai.js";
import { postRingFencedForeignMonth, storeEncryptedDocument } from "../lib/vaultDb.js";
import { Button, Card, CardHeader, EmptyState, Field, FileButton, Icon, IconButton, Input, Modal, Segmented, Select } from "../components/ui.jsx";
import RelocationAffordabilitySimulator from "../components/RelocationAffordabilitySimulator.jsx";
import SavingsRunwaySimulator from "../components/SavingsRunwaySimulator.jsx";
import ScenarioStudio from "../components/ScenarioStudio.jsx";

const CURRENT_TAX_YEAR = Number(todayISO().slice(0, 4)) >= 2027 ? 2027 : 2026;

export default function BudgetTab({ vault, persist, notify, openModal, profileId, keyObject }) {
  const [mode, setMode] = useState("income");
  const isCanada = vault.settings.country !== "IN";
  const salaries = vault.incomeSources.filter((item) => item.kind === "salary");
  const [salaryId, setSalaryId] = useState(salaries[0]?.id || "");
  const salary = salaries.find((item) => item.id === salaryId) || salaries[0];
  const stats = monthStats(vault, currentMonth());
  const projectedIncome = vault.incomeSources.filter((item) => item.active !== false).reduce((sum, item) => sum + monthlyEquivalent(incomeAmountOnDate(item, item.nextDate || todayISO()), item.frequency), 0);
  const totalBudget = totalBudgetAmount(vault);
  const activeVersion = salary ? salaryVersionOnDate(salary, todayISO()) : null;
  const activeSalary = salary ? { ...salary, ...(activeVersion || {}) } : null;
  const activePayroll = isCanada && activeSalary?.annualSalary ? estimatePayroll({ annualSalary: activeSalary.annualSalary, province: activeSalary.province || vault.settings.province, frequency: activeSalary.frequency, rrspAnnual: activeSalary.rrspAnnual, benefitsPerPay: activeSalary.benefitsPerPay, taxYear: activeSalary.taxYear || CURRENT_TAX_YEAR }) : null;
  const activeNetPay = salary ? incomeAmountOnDate(salary, todayISO()) : 0;
  const financialPlan = useMemo(() => buildFinancialPlan(vault), [vault]);
  const activeVehicle = vault.vehicles.find((item) => item.active !== false) || vault.vehicles[0];
  const leaks = useMemo(() => detectDiscretionaryLeaks(vault, currentMonth()), [vault]);

  useEffect(() => {
    if (salaries.length && !salaries.some((item) => item.id === salaryId)) setSalaryId(salaries[0].id);
  }, [salaries, salaryId]);

  useEffect(() => {
    document.querySelector(".screen")?.scrollTo({ top: 0, behavior: "auto" });
  }, [mode]);

  async function uploadPayslip(file) {
    try {
      notify("Preparing the payslip securely...");
      const prepared = await prepareDocument(file, "payslip");
      let draftValue = { ...prepared.draft, applyToIncome: true, nextDate: prepared.draft.payDate || todayISO(), autoCalculateNet: true };
      if (vault.ai?.apiKey) {
        try {
          notify("Reading the payslip with AI...");
          const result = await analyzeDocument({ apiKey: vault.ai.apiKey, model: vault.ai.model, prepared, kind: "payslip" });
          draftValue = { ...parseAiResult(result.draft, "payslip"), applyToIncome: true, nextDate: result.draft.payDate || todayISO(), autoCalculateNet: false };
          await persist((current) => ({ ...current, ai: { ...current.ai, usage: [result.usage, ...(current.ai?.usage || [])].slice(0, 500) } }));
        } catch (reason) {
          notify(`${reason.message || "AI analysis failed"} Continue with manual review.`);
        }
      } else {
        notify("No API key is set. The payslip is ready for manual review.");
      }
      openModal({ content: <BudgetPayslipReview prepared={prepared} draftValue={draftValue} persist={persist} notify={notify} profileId={profileId} keyObject={keyObject} onClose={() => openModal(null)} /> });
    } catch (reason) {
      notify(reason.message || "The payslip could not be opened.");
    }
  }

  return (
    <>
      {mode !== "studio" && <PlanningKpis plan={financialPlan} vault={vault} />}
      <Segmented columns={4} label="Budget view" value={mode} onChange={setMode} options={[{ value: "income", label: "Income" }, { value: "budgets", label: "Budgets" }, { value: "savings", label: "Savings" }, { value: "studio", label: "Studio" }]} />
      {mode === "income" && (
        <>
          <Card>
            <CardHeader label="Household income" helper="Schedules auto-post deposits from the first expected date" action={<Button compact onClick={() => openModal({ content: <IncomeEditor vault={vault} source={null} persist={persist} notify={notify} onClose={() => openModal(null)} /> })}><Icon name="plus" />Add</Button>} />
            {vault.incomeSources.length ? vault.incomeSources.map((source) => (
              <div className="row with-icon" key={source.id}>
                <span className="icon-box" style={{ color: "var(--inflow)" }}><Icon name={source.kind === "salary" ? "banknote" : "arrow-down-left"} /></span>
                <span className="truncate"><strong>{source.name}</strong><br /><span className="helper">{money(incomeAmountOnDate(source, source.nextDate || todayISO()))} {FREQUENCY_LABELS[source.frequency]?.toLowerCase()} - next {source.nextDate}</span></span>
                <IconButton icon="edit" label="Edit income" onClick={() => openModal({ content: <IncomeEditor vault={vault} source={source} persist={persist} notify={notify} onClose={() => openModal(null)} /> })} />
              </div>
            )) : <EmptyState icon="banknote" title="Add your first income" helper="Salary, spouse income, rent, or business income." />}
          </Card>

          {activePayroll && (
            <Card>
              <CardHeader label={`${salary.owner === "spouse" || salary.owner === "partner" ? "Partner" : "Your"} salary - ${activePayroll.taxYear} estimate`} helper={`${activeSalary.company || activeSalary.name} - ${activePayroll.provinceName}`} action={<div className="inline-actions"><Button compact onClick={() => openModal({ content: <BonusModal vault={vault} salary={salary} persist={persist} notify={notify} onClose={() => openModal(null)} /> })}><Icon name="plus" />Bonus</Button><Button compact onClick={() => openModal({ content: <IncomeEditor vault={vault} source={salary} persist={persist} notify={notify} onClose={() => openModal(null)} /> })}><Icon name="edit" />Edit</Button></div>} />
              {salaries.length > 1 && <Segmented columns={2} label="Salary estimate" value={salary.id} onChange={setSalaryId} options={salaries.map((item) => ({ value: item.id, label: item.owner === "spouse" || item.owner === "partner" ? "Partner" : "Me" }))} />}
              <div className="metric-grid">
                <div className="metric-tile in"><div className="label">Net / pay</div><div className="metric-value">{money(activeNetPay, 0)}</div><div className="helper">{FREQUENCY_LABELS[activeSalary.frequency]}</div></div>
                <div className="metric-tile"><div className="label">Net / month</div><div className="metric-value">{money(monthlyEquivalent(activeNetPay, activeSalary.frequency), 0)}</div><div className="helper">after adjustments</div></div>
                <div className="metric-tile"><div className="label">Gross / pay</div><div className="metric-value">{money(activePayroll.grossPay, 0)}</div><div className="helper">{activePayroll.periods} pays</div></div>
              </div>
              {[
                ["Federal tax", activePayroll.federal / activePayroll.periods],
                [`${activePayroll.provinceName} tax`, activePayroll.provincial / activePayroll.periods],
                ["CPP / QPP", activePayroll.cpp / activePayroll.periods],
                ["EI / QPIP", (activePayroll.ei + activePayroll.qpip) / activePayroll.periods],
                ["Benefits", activePayroll.benefitsPerPay],
              ].map(([label, value]) => <div className="row" key={label}><span>{label}</span><strong className="money">-{money(value)}</strong></div>)}
              {(activeSalary.payAdjustments || []).map((item) => <div className="row" key={item.id}><span>{item.name}<br /><span className="helper">{item.frequency === "perpay" ? "Every pay" : FREQUENCY_LABELS[item.frequency]}</span></span><strong className={`money ${item.direction === "in" ? "text-in" : "text-out"}`}>{item.direction === "in" ? "+" : "-"}{money(item.amount)}</strong></div>)}
              {(salary.salaryHistory || []).length > 1 && <details className="settings-section"><summary><span><Icon name="calendar" />Salary rate history</span><Icon name="chevron-down" /></summary><div className="settings-section-body">{[...salary.salaryHistory].sort((a, b) => String(b.effectiveDate).localeCompare(String(a.effectiveDate))).map((version) => <div className="row" key={version.id || version.effectiveDate}><span>{version.effectiveDate}<br /><span className="helper">{version.reason || "Salary rate"}</span></span><strong className="money">{money(version.amount)}/pay</strong></div>)}</div></details>}
              <details className="settings-section"><summary><span><Icon name="calculator" />Tax calculation details</span><Icon name="chevron-down" /></summary><div className="settings-section-body">
                <div className="row"><span>Effective deductions</span><strong>{Math.round(activePayroll.effectiveRate * 100)}%</strong></div>
                <div className="row"><span>Combined marginal rate</span><strong>{Math.round(activePayroll.marginalRate * 100)}%</strong></div>
                <div className="row"><span>Annual take-home</span><strong className="money text-in">{money(activePayroll.netAnnual)}</strong></div>
                <div className="tax-note">{activePayroll.assumption} A real payslip remains the source of truth.</div>
              </div></details>
            </Card>
          )}

          {activeSalary && !isCanada && (
            <Card>
              <CardHeader label={`${salary.owner === "spouse" || salary.owner === "partner" ? "Partner" : "Your"} salary - India take-home schedule`} helper={`${activeSalary.company || activeSalary.name} - payslip or entered actual`} action={<div className="inline-actions"><Button compact onClick={() => openModal({ content: <BonusModal vault={vault} salary={salary} persist={persist} notify={notify} onClose={() => openModal(null)} /> })}><Icon name="plus" />Bonus</Button><Button compact onClick={() => openModal({ content: <IncomeEditor vault={vault} source={salary} persist={persist} notify={notify} onClose={() => openModal(null)} /> })}><Icon name="edit" />Edit</Button></div>} />
              {salaries.length > 1 && <Segmented columns={2} label="Salary schedule" value={salary.id} onChange={setSalaryId} options={salaries.map((item) => ({ value: item.id, label: item.owner === "spouse" || item.owner === "partner" ? "Partner" : "Me" }))} />}
              <div className="metric-grid">
                <div className="metric-tile in"><div className="label">Net / pay</div><div className="metric-value">{money(activeNetPay, 0)}</div><div className="helper">{FREQUENCY_LABELS[activeSalary.frequency]}</div></div>
                <div className="metric-tile"><div className="label">Net / month</div><div className="metric-value">{money(monthlyEquivalent(activeNetPay, activeSalary.frequency), 0)}</div><div className="helper">scheduled</div></div>
                <div className="metric-tile"><div className="label">Annual gross</div><div className="metric-value">{money(activeSalary.annualSalary, 0)}</div><div className="helper">recorded</div></div>
              </div>
              {(activeSalary.payAdjustments || []).map((item) => <div className="row" key={item.id}><span>{item.name}<br /><span className="helper">{item.frequency === "perpay" ? "Every pay" : FREQUENCY_LABELS[item.frequency]}</span></span><strong className={`money ${item.direction === "in" ? "text-in" : "text-out"}`}>{item.direction === "in" ? "+" : "-"}{money(item.amount)}</strong></div>)}
              {(salary.salaryHistory || []).length > 1 && <details className="settings-section"><summary><span><Icon name="calendar" />Salary rate history</span><Icon name="chevron-down" /></summary><div className="settings-section-body">{[...salary.salaryHistory].sort((a, b) => String(b.effectiveDate).localeCompare(String(a.effectiveDate))).map((version) => <div className="row" key={version.id || version.effectiveDate}><span>{version.effectiveDate}<br /><span className="helper">{version.reason || "Salary rate"}</span></span><strong className="money">{money(version.amount)}/pay</strong></div>)}</div></details>}
              <div className="tax-note">Lakshmi does not apply Canadian deductions to Indian income. Enter take-home pay or upload a real payslip for accurate cash-flow planning.</div>
            </Card>
          )}

          <Card>
            <CardHeader label="Payslip actuals" helper="PDF, screenshot, or photo" action={<FileButton accept="image/*,application/pdf,.pdf" onFile={uploadPayslip}><Icon name="upload" />Upload payslip</FileButton>} />
            {vault.payslips.length ? vault.payslips.slice(0, 4).map((payslip) => (
              <div className="row with-icon" key={payslip.id}><span className="icon-box"><Icon name="file" /></span><span className="truncate"><strong>{payslip.employer}</strong><br /><span className="helper">{payslip.payDate} - {payslip.owner === "spouse" ? "spouse" : "my salary"}</span></span><strong className="money text-in">{money(payslip.netPay)}</strong></div>
            )) : <div className="helper">No payslip actuals saved yet.</div>}
          </Card>

          <Card>
            <CardHeader label="Monthly cash flow" helper="Projected schedules and current recorded spending" />
            <div className="row"><span>Projected household inflow</span><strong className="money text-in">{money(projectedIncome)}</strong></div>
            <div className="row"><span>Budgeted expenses</span><strong className="money text-out">-{money(totalBudget)}</strong></div>
            <div className="row"><span>Projected cash left</span><strong className={`money ${projectedIncome - totalBudget >= 0 ? "text-saved" : "text-out"}`}>{money(projectedIncome - totalBudget)}</strong></div>
            <div className="row"><span>Already spent this month</span><strong className="money">{money(stats.spent)}</strong></div>
            <div className="row"><span>Left to spend</span><strong className="money">{money(totalBudget - stats.spent)}</strong></div>
          </Card>
        </>
      )}

      {mode === "budgets" && <BudgetCategories vault={vault} persist={persist} notify={notify} openModal={openModal} />}
      {mode === "savings" && <>
        <CrossBorderPlanner vault={vault} plan={financialPlan} persist={persist} notify={notify} />
        <SavingsRunwaySimulator plan={financialPlan} startingSavings={vault.settings.savingsBalance} />
        <RelocationAffordabilitySimulator config={vault.planning.relocation} vehicle={activeVehicle} onSave={(relocation) => { persist((current) => ({ ...current, planning: { ...current.planning, relocation } })); notify("Relocation scenario saved."); }} />
        <LeakDetector leaks={leaks} />
        <BudgetCopilot vault={vault} persist={persist} />
        <SavingsView vault={vault} persist={persist} notify={notify} openModal={openModal} />
      </>}
      {mode === "studio" && <ScenarioStudio vault={vault} plan={financialPlan} persist={persist} notify={notify} />}
    </>
  );
}

function PlanningKpis({ plan, vault }) {
  const loans = (vault.budgetItems || []).filter((item) => item.category === "Debt & EMI");
  const policies = (vault.budgetItems || []).filter((item) => item.category === "Insurance");
  return (
    <Card className="planning-kpis">
      <CardHeader label="Deterministic plan" helper="Exact averages and conservative 4-paycheque baseline" />
      <div className="planning-metric-grid">
        <div className="planning-metric cyan"><div className="label">Monthly net pay</div><strong>{money(plan.income.exactMonthly, 0)}</strong><span>{money(plan.income.tightMonthly, 0)} tight month</span></div>
        <div className="planning-metric"><div className="label">Essential burn</div><strong>{money(plan.essentialSurvivalBurn, 0)}</strong><span>{money(plan.fixedContractualBurn, 0)} contractual</span></div>
        <div className={`planning-metric ${plan.baselineCadSurplus >= 0 ? "cyan" : "rose"}`}><div className="label">Baseline CAD surplus</div><strong>{money(plan.baselineCadSurplus, 0)}</strong><span>after all budgets</span></div>
        <div className={`planning-metric ${plan.combinedSurplus >= 0 ? "emerald" : "rose"}`}><div className="label">Combined surplus</div><strong>{money(plan.combinedSurplus, 0)}</strong><span>{plan.crossBorder.enabled ? "with INR debt offset" : "CAD only"}</span></div>
      </div>
      <details className="settings-section scenario-drawer"><summary><span><Icon name="banknote" />Pay-cycle smoothing</span><Icon name="chevron-down" /></summary><div className="settings-section-body"><div className="row"><span>Transfer to fixed-bills account</span><strong className="money text-in">{money(plan.fixedBillsTransferPerPay)}/{plan.fixedBillsTransferFrequency === "weekly" ? "week" : plan.fixedBillsTransferFrequency === "biweekly" ? "pay" : "deposit"}</strong></div><div className="row"><span>Contractual burn</span><strong>{money(plan.fixedContractualBurn)}/mo</strong></div>{plan.contractualBreakdown.map((item) => <div className="row compact-row" key={item.category}><span>{item.category}</span><span>{money(item.amount)}</span></div>)}<div className="privacy-note">This equalized transfer reserves one annual cycle of fixed bills across every scheduled pay, preventing biweekly deductions from colliding with short calendar months.</div></div></details>
      <details className="settings-section"><summary><span><Icon name="car" />Loan payoff schedules</span><Icon name="chevron-down" /></summary><div className="settings-section-body">{loans.length ? loans.map((loan) => { const months = loanPayoffMonths({ balance: loan.balance, annualRate: loan.interestRate, monthlyPayment: loan.amount }); return <div className="row" key={loan.id}><span>{loan.name}<br /><span className="helper">{number(loan.interestRate).toFixed(2)}% APR · {money(loan.balance)} remaining</span></span><strong>{months === Infinity ? "Payment too low" : months ? `${months} mo` : `${money(loan.amount)}/mo`}</strong></div>; }) : <div className="privacy-note">Add balance and APR to a Debt & EMI budget detail to calculate its payoff horizon.</div>}</div></details>
      <details className="settings-section"><summary><span><Icon name="shield" />Insurance policies</span><Icon name="chevron-down" /></summary><div className="settings-section-body">{policies.length ? policies.map((policy) => <div className="row" key={policy.id}><span>{policy.name}<br /><span className="helper">{policy.policyType || "Policy"}{policy.renewalDate ? ` · renews ${policy.renewalDate}` : ""}</span></span><strong>{money(policy.amount)}/mo</strong></div>) : <div className="privacy-note">Insurance budget details will appear here with their renewal dates.</div>}</div></details>
    </Card>
  );
}

function CrossBorderPlanner({ vault, plan, persist, notify }) {
  const [draft, setDraft] = useState(vault.planning.crossBorder);
  useEffect(() => setDraft(vault.planning.crossBorder), [vault.planning.crossBorder]);
  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  const incomeCad = number(draft.monthlyIncomeForeign) * number(draft.cadPerForeignUnit);
  const debtOffset = draft.enabled ? Math.min(incomeCad, number(draft.monthlyDebtCad)) : 0;
  const netVariance = draft.enabled ? incomeCad - number(draft.monthlyDebtCad) : 0;
  const foreignAccount = (vault.foreignAccounts || []).find((account) => account.id === "india-ring-fence");
  function save() {
    const crossBorder = {
      ...draft,
      enabled: !!draft.enabled,
      monthlyIncomeForeign: Math.max(0, number(draft.monthlyIncomeForeign)),
      monthlyDebtCad: Math.max(0, number(draft.monthlyDebtCad)),
      cadPerForeignUnit: Math.max(0, number(draft.cadPerForeignUnit)),
      openingBalanceForeign: Math.max(0, number(draft.openingBalanceForeign)),
      ringFenced: true,
    };
    persist((current) => {
      const existing = (current.foreignAccounts || []).find((item) => item.id === "india-ring-fence");
      const account = { ...(existing || {}), id: "india-ring-fence", name: "India ring-fenced account", currency: crossBorder.foreignCurrency || "INR", balance: existing ? number(existing.balance) : crossBorder.openingBalanceForeign, ringFenced: true, updatedAt: new Date().toISOString() };
      const accounts = existing ? current.foreignAccounts.map((item) => item.id === account.id ? account : item) : [account, ...(current.foreignAccounts || [])];
      return { ...current, planning: { ...current.planning, crossBorder }, foreignAccounts: accounts };
    });
    notify("Cross-border assumptions saved without changing the CAD bank balance.");
  }
  function recordMonth() {
    try {
      const prepared = { ...vault, planning: { ...vault.planning, crossBorder: { ...draft, enabled: !!draft.enabled, monthlyIncomeForeign: number(draft.monthlyIncomeForeign), monthlyDebtCad: number(draft.monthlyDebtCad), cadPerForeignUnit: number(draft.cadPerForeignUnit), openingBalanceForeign: number(draft.openingBalanceForeign), ringFenced: true } } };
      const result = postRingFencedForeignMonth(prepared);
      if (!result.applied) { notify("This foreign-income month is already recorded."); return; }
      persist(result.vault);
      notify(`${inr.format(result.netForeign)} net movement recorded in the ring-fenced account. CAD cash was unchanged.`);
    } catch (reason) {
      notify(reason.message || "The foreign month could not be recorded.");
    }
  }
  return (
    <Card className="planning-card">
      <CardHeader label="Cross-border isolator" title="INR income → India EMI" helper="Foreign cash stays ring-fenced and only its debt offset enters the CAD plan" />
      <div className="cross-border-flow"><span>{inr.format(number(draft.monthlyIncomeForeign))}<small>foreign inflow</small></span><Icon name="right" /><span>{money(debtOffset)}<small>CAD debt offset</small></span><Icon name="right" /><span className={netVariance >= 0 ? "text-in" : "text-out"}>{money(netVariance)}<small>net FX variance</small></span></div>
      {foreignAccount && <div className="row"><span>Ring-fenced balance</span><strong>{inr.format(number(foreignAccount.balance))}</strong></div>}
      <details className="settings-section scenario-drawer"><summary><span><Icon name="settings" />Foreign exchange assumptions</span><Icon name="chevron-down" /></summary><div className="settings-section-body form-stack"><label className="check-row"><input type="checkbox" checked={!!draft.enabled} onChange={(event) => update("enabled", event.target.checked)} /><span>Apply the foreign income offset to planning</span></label><div className="field-grid"><Field label="Monthly INR income"><Input inputMode="decimal" value={draft.monthlyIncomeForeign ?? ""} onChange={(event) => update("monthlyIncomeForeign", event.target.value)} /></Field><Field label="India EMI, CAD equivalent"><Input inputMode="decimal" value={draft.monthlyDebtCad ?? ""} onChange={(event) => update("monthlyDebtCad", event.target.value)} /></Field></div><div className="field-grid"><Field label="CAD per INR assumption"><Input inputMode="decimal" value={draft.cadPerForeignUnit ?? ""} onChange={(event) => update("cadPerForeignUnit", event.target.value)} /></Field><Field label="Opening INR balance"><Input inputMode="decimal" value={draft.openingBalanceForeign ?? ""} onChange={(event) => update("openingBalanceForeign", event.target.value)} /></Field></div><div className="button-row"><Button compact onClick={save}><Icon name="save" />Save assumptions</Button><Button compact disabled={!draft.enabled || !number(draft.cadPerForeignUnit)} onClick={recordMonth}><Icon name="plus" />Record this month</Button></div></div></details>
      <div className="privacy-note">No FX transfer is created and no amount is added to available Canadian cash. The exchange rate is a user-controlled planning assumption.</div>
    </Card>
  );
}

function LeakDetector({ leaks }) {
  return (
    <Card className="planning-card leak-card">
      <CardHeader label="Discretionary leak detector" title={leaks.length ? "Small purchases crossed the monthly threshold" : "No small-purchase leak detected"} helper="Recurring non-essential transactions below $50 are tested against a combined $300 monthly threshold" />
      {leaks.length ? leaks.map((leak) => <div className="row" key={leak.category}><span>{leak.category}<br /><span className="helper">{leak.count} purchases · {money(leak.average)} average{leak.recurringMerchants.length ? ` · ${leak.recurringMerchants.map((item) => item.name).join(", ")}` : ""}</span></span><strong className="money text-out">{money(leak.total)}</strong></div>) : <div className="privacy-note">Lakshmi will surface dining, subscription, shopping, and entertainment patterns when qualifying small purchases exceed $300 in one month.</div>}
    </Card>
  );
}

function BudgetCopilot({ vault, persist }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const suggestions = ["Compare my tight and surplus months", "Which discretionary leaks should I cut?", "How quickly can I reach a 6-month reserve?"];
  async function ask() {
    if (!question.trim()) return;
    if (!vault.ai?.apiKey) { setError("Add an OpenAI API key from protected Settings first."); return; }
    setBusy(true);
    setError("");
    try {
      const result = await askFinancialAssistant({ apiKey: vault.ai.apiKey, model: vault.ai.model, question, payload: buildAIPayload(vault, currentMonth()) });
      setAnswer(result.answer);
      await persist((current) => ({ ...current, ai: { ...current.ai, usage: [result.usage, ...(current.ai?.usage || [])].slice(0, 500) } }));
    } catch (reason) {
      setError(reason.message || "Ask Lakshmi is unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="planning-card ai-copilot-card">
      <CardHeader label="AI copilot" title="Ask Lakshmi" helper="Uses pre-computed facts, not raw ledger rows" />
      <div className="copilot-query"><Input value={question} maxLength={500} placeholder="Ask about cash flow, trade-offs, or goals" onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => event.key === "Enter" && ask()} /><Button kind="primary" disabled={busy || !question.trim()} onClick={ask}><Icon name="ai" />{busy ? "Thinking" : "Ask"}</Button></div>
      {answer && <div className="ai-answer copilot-answer">{answer}</div>}
      {error && <div className="error-text">{error}</div>}
      <div className="ai-suggestions">{suggestions.map((suggestion) => <button type="button" key={suggestion} onClick={() => { setQuestion(suggestion); setAnswer(""); setError(""); }}>{suggestion}</button>)}</div>
    </Card>
  );
}

function IncomeEditor({ vault, source, persist, notify, onClose }) {
  const isCanada = vault.settings.country !== "IN";
  const [kind, setKind] = useState(source?.kind || "salary");
  const [effectiveDate, setEffectiveDate] = useState(todayISO());
  const [changeReason, setChangeReason] = useState("");
  const [form, setForm] = useState(source ? { ...source, taxYear: source.taxYear || CURRENT_TAX_YEAR } : {
    id: uid("income-source"), kind: "salary", name: "My salary", company: "", owner: vault.incomeSources.some((item) => item.owner === "me" && item.kind === "salary") ? "spouse" : "me",
    annualSalary: "", province: vault.settings.province || "ON", taxYear: CURRENT_TAX_YEAR, frequency: "biweekly", benefitsPerPay: 0, rrspAnnual: 0,
    amount: 0, baseNetPay: "", nextDate: todayISO(), savingsPercent: 0, active: true, autoPost: true,
  });
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const periods = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 }[form.frequency] || 26;
  const payroll = kind === "salary" && isCanada ? estimatePayroll({ annualSalary: form.annualSalary, province: form.province, frequency: form.frequency, benefitsPerPay: form.benefitsPerPay, rrspAnnual: form.rrspAnnual, taxYear: form.taxYear || CURRENT_TAX_YEAR }) : null;
  const baseNetPay = kind === "salary" ? (isCanada ? payroll?.netPay || 0 : number(form.baseNetPay ?? form.amount)) : 0;
  const adjustmentPerPay = kind === "salary" ? (form.payAdjustments || []).reduce((sum, item) => {
    const perPay = item.frequency === "perpay" ? number(item.amount) : monthlyEquivalent(item.amount, item.frequency) * 12 / periods;
    return sum + (item.direction === "in" ? perPay : -perPay);
  }, 0) : 0;
  const adjustedNetPay = kind === "salary" ? Math.max(0, Math.round((baseNetPay + adjustmentPerPay) * 100) / 100) : 0;
  const updateAdjustment = (id, key, value) => setForm((current) => ({ ...current, payAdjustments: (current.payAdjustments || []).map((item) => item.id === id ? { ...item, [key]: value } : item) }));
  function save() {
    let item;
    if (kind === "salary") {
      const payAdjustments = (form.payAdjustments || []).filter((entry) => entry.name?.trim() && number(entry.amount) > 0).map((entry) => ({ ...entry, amount: number(entry.amount), direction: entry.direction === "in" ? "in" : "out" }));
      item = {
        ...form,
        kind,
        name: form.company?.trim() || (form.owner === "spouse" || form.owner === "partner" ? "Partner salary" : "My salary"),
        amount: adjustedNetPay,
        baseNetPay,
        annualSalary: number(form.annualSalary),
        taxYear: Number(form.taxYear) || CURRENT_TAX_YEAR,
        benefitsPerPay: number(form.benefitsPerPay),
        rrspAnnual: number(form.rrspAnnual),
        savingsPercent: number(form.savingsPercent),
        payAdjustments,
      };
      const rate = {
        id: uid("salary-rate"),
        effectiveDate: source ? effectiveDate : form.nextDate || todayISO(),
        reason: changeReason.trim() || (source ? "Salary update" : "Initial salary"),
        amount: adjustedNetPay,
        baseNetPay,
        annualSalary: number(form.annualSalary),
        taxYear: Number(form.taxYear) || CURRENT_TAX_YEAR,
        province: form.province,
        frequency: form.frequency,
        benefitsPerPay: number(form.benefitsPerPay),
        rrspAnnual: number(form.rrspAnnual),
        payAdjustments,
      };
      let history = [...(source?.salaryHistory || [])];
      if (source && !history.length) {
        history.push({
          id: uid("salary-rate"),
          effectiveDate: source.startDate || String(source.createdAt || "").slice(0, 10) || "0000-01-01",
          reason: "Previous salary rate",
          amount: number(source.amount),
          baseNetPay: number(source.baseNetPay || source.amount),
          annualSalary: number(source.annualSalary),
          taxYear: Number(source.taxYear) || CURRENT_TAX_YEAR,
          province: source.province,
          frequency: source.frequency,
          benefitsPerPay: number(source.benefitsPerPay),
          rrspAnnual: number(source.rrspAnnual),
          payAdjustments: source.payAdjustments || [],
        });
      }
      history = history.some((entry) => entry.effectiveDate === rate.effectiveDate)
        ? history.map((entry) => entry.effectiveDate === rate.effectiveDate ? { ...rate, id: entry.id || rate.id } : entry)
        : [...history, rate];
      item.salaryHistory = history;
      item.createdAt ||= new Date().toISOString();
    } else {
      item = { ...form, kind: "other", name: form.name?.trim() || "Other income", amount: number(form.amount), savingsPercent: number(form.savingsPercent) };
    }
    const exists = vault.incomeSources.some((entry) => entry.id === item.id);
    persist({ ...vault, settings: { ...vault.settings, province: item.province || vault.settings.province }, incomeSources: exists ? vault.incomeSources.map((entry) => entry.id === item.id ? item : entry) : [item, ...vault.incomeSources] });
    notify("Income schedule saved.");
    onClose();
  }
  function remove() {
    if (!source || !window.confirm(`Delete ${source.name}? Future deposits will stop.`)) return;
    persist({ ...vault, incomeSources: vault.incomeSources.filter((entry) => entry.id !== source.id) });
    notify("Income schedule removed. Recorded deposits remain in Ledger.");
    onClose();
  }
  return (
    <Modal label="Income" title={source ? "Edit income schedule" : "Add income schedule"} onClose={onClose}>
      <div className="form-stack">
        <Segmented columns={2} label="Income type" value={kind} onChange={setKind} options={[{ value: "salary", label: "Salary" }, { value: "other", label: "Other income" }]} />
        {kind === "salary" ? (
          <>
            <div className="field-grid"><Field label="Belongs to"><Select value={form.owner || "me"} onChange={(event) => update("owner", event.target.value)}><option value="me">Me</option><option value="spouse">Spouse</option></Select></Field><Field label="Company"><Input value={form.company || ""} onChange={(event) => update("company", event.target.value)} /></Field></div>
            {isCanada ? <div className="field-grid"><Field label="Province"><Select value={form.province || "ON"} onChange={(event) => update("province", event.target.value)}>{PROVINCE_OPTIONS.map((item) => <option value={item.code} key={item.code}>{item.code} - {item.name}</option>)}</Select></Field><Field label="Tax year"><Select value={form.taxYear || CURRENT_TAX_YEAR} onChange={(event) => update("taxYear", Number(event.target.value))}>{TAX_YEAR_OPTIONS.map((year) => <option value={year} key={year}>{year}</option>)}</Select></Field></div> : <Field label="Payroll region"><Input value="India" disabled /></Field>}
            {source && <><div className="field-grid"><Field label="New rate effective from"><Input type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} /></Field><Field label="Change note"><Input value={changeReason} placeholder="Raise, promotion, new role" onChange={(event) => setChangeReason(event.target.value)} /></Field></div><div className="privacy-note">Recorded deposits stay unchanged. Unposted salary deposits use this rate from the effective date.</div></>}
            <div className="field-grid"><Field label="Annual salary"><Input inputMode="decimal" value={form.annualSalary ?? ""} onChange={(event) => update("annualSalary", event.target.value)} /></Field><Field label="Frequency"><Select value={form.frequency || "biweekly"} onChange={(event) => update("frequency", event.target.value)}><option value="weekly">Weekly</option><option value="biweekly">Bi-weekly</option><option value="semimonthly">Semi-monthly</option><option value="monthly">Monthly</option></Select></Field></div>
            {isCanada ? <><div className="field-grid"><Field label="Benefits / pay"><Input inputMode="decimal" value={form.benefitsPerPay ?? ""} onChange={(event) => update("benefitsPerPay", event.target.value)} /></Field><Field label="RRSP / year"><Input inputMode="decimal" value={form.rrspAnnual ?? ""} onChange={(event) => update("rrspAnnual", event.target.value)} /></Field></div><div className="metric-grid"><div className="metric-tile in"><div className="label">Net / pay</div><div className="metric-value">{money(adjustedNetPay, 0)}</div></div><div className="metric-tile"><div className="label">Tax / pay</div><div className="metric-value">{money((payroll.federal + payroll.provincial) / payroll.periods, 0)}</div></div><div className="metric-tile"><div className="label">CPP + EI</div><div className="metric-value">{money((payroll.cpp + payroll.ei + payroll.qpip) / payroll.periods, 0)}</div></div></div></> : <><Field label="Take-home per pay"><Input inputMode="decimal" value={form.baseNetPay ?? form.amount ?? ""} onChange={(event) => update("baseNetPay", event.target.value)} /></Field><div className="metric-grid"><div className="metric-tile in"><div className="label">Net / pay</div><div className="metric-value">{money(adjustedNetPay, 0)}</div></div><div className="metric-tile"><div className="label">Net / month</div><div className="metric-value">{money(monthlyEquivalent(adjustedNetPay, form.frequency), 0)}</div></div><div className="metric-tile"><div className="label">Pays / year</div><div className="metric-value">{periods}</div></div></div><div className="privacy-note">Use your expected take-home amount. Uploading a payslip later will reconcile the actual without inventing an Indian tax estimate.</div></>}
            {(form.payAdjustments || []).map((item) => <div className="pay-adjustment-row" key={item.id}><Field label="Description"><Input value={item.name || ""} onChange={(event) => updateAdjustment(item.id, "name", event.target.value)} /></Field><div className="field-grid"><Field label="Direction"><Select value={item.direction || "out"} onChange={(event) => updateAdjustment(item.id, "direction", event.target.value)}><option value="in">In</option><option value="out">Out</option></Select></Field><Field label="Amount"><Input inputMode="decimal" value={item.amount ?? ""} onChange={(event) => updateAdjustment(item.id, "amount", event.target.value)} /></Field></div><div className="inline-actions"><Field label="Frequency"><Select value={item.frequency || "perpay"} onChange={(event) => updateAdjustment(item.id, "frequency", event.target.value)}><option value="perpay">Every pay</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field><IconButton icon="trash" label="Remove adjustment" className="danger" onClick={() => setForm((current) => ({ ...current, payAdjustments: current.payAdjustments.filter((entry) => entry.id !== item.id) }))} /></div></div>)}
            <Button compact onClick={() => setForm((current) => ({ ...current, payAdjustments: [...(current.payAdjustments || []), { id: uid("pay-adjustment"), name: "", amount: "", direction: "out", frequency: "perpay" }] }))}><Icon name="plus" />Add pay adjustment</Button>
          </>
        ) : (
          <><Field label="Income name"><Input value={form.name || ""} onChange={(event) => update("name", event.target.value)} placeholder="Rent, business income, benefit" /></Field><div className="field-grid"><Field label="Amount per deposit"><Input inputMode="decimal" value={form.amount ?? ""} onChange={(event) => update("amount", event.target.value)} /></Field><Field label="Frequency"><Select value={form.frequency || "monthly"} onChange={(event) => update("frequency", event.target.value)}><option value="once">One time</option><option value="weekly">Weekly</option><option value="biweekly">Bi-weekly</option><option value="semimonthly">Semi-monthly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field></div></>
        )}
        <div className="field-grid"><Field label="First expected deposit"><Input type="date" value={form.nextDate || todayISO()} onChange={(event) => update("nextDate", event.target.value)} /></Field><Field label="Savings split %"><Input inputMode="decimal" min="0" max="100" value={form.savingsPercent ?? 0} onChange={(event) => update("savingsPercent", event.target.value)} /></Field></div>
        <label className="check-row"><input type="checkbox" checked={form.autoPost !== false} onChange={(event) => update("autoPost", event.target.checked)} /><span>Automatically record deposits when their scheduled date arrives</span></label>
        <div className="button-row"><Button kind="primary" disabled={kind === "salary" ? (number(form.annualSalary) <= 0 || (!isCanada && baseNetPay <= 0)) : number(form.amount) <= 0} onClick={save}><Icon name="save" />Save income</Button>{source && <Button kind="danger" onClick={remove}><Icon name="trash" />Delete</Button>}</div>
      </div>
    </Modal>
  );
}

function BonusModal({ vault, salary, persist, notify, onClose }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState("Bonus");
  const [savingsPercent, setSavingsPercent] = useState(salary.savingsPercent ?? "");
  function save() {
    if (number(amount) <= 0 || !date) return;
    const source = {
      id: uid("income-source"),
      kind: "bonus",
      owner: salary.owner || "me",
      name: `${salary.company || salary.name || "Salary"} - ${description.trim() || "Bonus"}`,
      amount: number(amount),
      frequency: "once",
      nextDate: date,
      savingsPercent: number(savingsPercent),
      active: true,
      autoPost: true,
      createdAt: new Date().toISOString(),
    };
    persist((current) => ({ ...current, incomeSources: [source, ...current.incomeSources] }));
    notify(date <= todayISO() ? "One-time bonus added to income." : "One-time bonus scheduled on the calendar.");
    onClose();
  }
  return (
    <Modal label="One-time income" title="Add salary bonus" onClose={onClose}>
      <div className="form-stack">
        <div className="security-banner"><span className="icon-box"><Icon name="banknote" /></span><div><strong>One deposit only</strong><div className="helper">This does not change the recurring salary rate.</div></div></div>
        <Field label="Description"><Input value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
        <div className="field-grid"><Field label="Net amount"><Input autoFocus inputMode="decimal" value={amount} placeholder="0.00" onChange={(event) => setAmount(event.target.value)} /></Field><Field label="Deposit date"><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field></div>
        <Field label="Savings split %"><Input inputMode="decimal" min="0" max="100" value={savingsPercent} onChange={(event) => setSavingsPercent(event.target.value)} /></Field>
        <Button kind="primary" disabled={number(amount) <= 0 || !date} onClick={save}><Icon name="save" />Save one-time bonus</Button>
      </div>
    </Modal>
  );
}

function BudgetPayslipReview({ prepared, draftValue, persist, notify, profileId, keyObject, onClose }) {
  const [draft, setDraft] = useState(draftValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function calculate(current, overrides = {}) {
    const next = { ...current, ...overrides };
    if (next.autoCalculateNet) {
      const adjustment = (next.deductions || []).reduce((sum, item) => sum + (item.direction === "in" ? number(item.amount) : -number(item.amount)), 0);
      next.netPay = Math.max(0, Math.round((number(next.grossPay) + adjustment) * 100) / 100);
    }
    return next;
  }
  const update = (key, value) => setDraft((current) => key === "grossPay" ? calculate(current, { [key]: value }) : { ...current, [key]: value });
  const updateLine = (id, key, value) => setDraft((current) => calculate(current, { deductions: (current.deductions || []).map((item) => item.id === id ? { ...item, [key]: value } : item) }));
  async function save() {
    if (!draft.employer?.trim() || number(draft.netPay) <= 0) {
      setError("Add the employer and net pay before saving.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const id = uid("payslip");
      const payDate = draft.payDate || todayISO();
      const metadata = await storeEncryptedDocument(profileId, keyObject, prepared.archiveFile, { kind: "payslip", date: payDate, recordId: id });
      const payslip = {
        ...draft,
        id,
        employer: draft.employer.trim(),
        payDate,
        grossPay: number(draft.grossPay),
        netPay: number(draft.netPay),
        ytdGross: number(draft.ytdGross),
        ytdNet: number(draft.ytdNet),
        deductions: (draft.deductions || []).filter((item) => item.name?.trim()).map((item) => ({ ...item, id: item.id || uid("deduction"), amount: number(item.amount), ytd: number(item.ytd), direction: item.direction === "in" ? "in" : "out" })),
        sourceFileName: prepared.fileName,
        documentId: metadata?.id || "",
        createdAt: new Date().toISOString(),
      };
      delete payslip.applyToIncome;
      delete payslip.nextDate;
      delete payslip.autoCalculateNet;
      await persist((current) => {
        let incomeSources = current.incomeSources;
        let matching = current.incomeSources.find((item) => item.kind === "salary" && item.owner === (draft.owner || "me"));
        if (draft.applyToIncome) {
          if (matching) {
            let salaryHistory = [...(matching.salaryHistory || [])];
            if (!salaryHistory.length) salaryHistory.push({ id: uid("salary-rate"), effectiveDate: matching.startDate || String(matching.createdAt || "").slice(0, 10) || "0000-01-01", reason: "Previous salary rate", amount: number(matching.amount), annualSalary: number(matching.annualSalary), province: matching.province, frequency: matching.frequency });
            const actualRate = { id: uid("salary-rate"), effectiveDate: payDate, reason: "Payslip actual", amount: payslip.netPay, annualSalary: number(matching.annualSalary), province: matching.province, frequency: draft.frequency || matching.frequency, benefitsPerPay: number(matching.benefitsPerPay), rrspAnnual: number(matching.rrspAnnual), payAdjustments: matching.payAdjustments || [] };
            salaryHistory = salaryHistory.some((item) => item.effectiveDate === payDate) ? salaryHistory.map((item) => item.effectiveDate === payDate ? { ...actualRate, id: item.id || actualRate.id } : item) : [...salaryHistory, actualRate];
            matching = { ...matching, name: payslip.employer, company: payslip.employer, amount: payslip.netPay, frequency: draft.frequency || matching.frequency, nextDate: draft.nextDate || matching.nextDate, salaryHistory };
            incomeSources = current.incomeSources.map((item) => item.id === matching.id ? matching : item);
          } else {
            matching = { id: uid("income-source"), kind: "salary", owner: draft.owner || "me", name: payslip.employer, company: payslip.employer, amount: payslip.netPay, frequency: draft.frequency || "biweekly", nextDate: draft.nextDate || payDate, active: true, autoPost: true, savingsPercent: 0 };
            incomeSources = [matching, ...current.incomeSources];
          }
        }
        let incomeTransactions = current.incomeTransactions;
        let settings = current.settings;
        if (draft.applyToIncome && matching) {
          const existing = current.incomeTransactions.find((item) => item.sourceId === matching.id && item.date === payDate);
          const savings = Math.min(payslip.netPay, Math.max(0, payslip.netPay * number(matching.savingsPercent) / 100));
          const transaction = { ...(existing || {}), id: existing?.id || uid("income"), payslipId: payslip.id, sourceId: matching.id, name: payslip.employer, owner: draft.owner || "me", amount: payslip.netPay, savings, date: payDate, source: "payslip", createdAt: existing?.createdAt || new Date().toISOString() };
          incomeTransactions = existing ? current.incomeTransactions.map((item) => item.id === existing.id ? transaction : item) : [transaction, ...current.incomeTransactions];
          settings = { ...current.settings, bankBalance: number(current.settings.bankBalance) + (payslip.netPay - savings) - (number(existing?.amount) - number(existing?.savings)), savingsBalance: number(current.settings.savingsBalance) + savings - number(existing?.savings) };
        }
        return { ...current, payslips: [payslip, ...current.payslips].slice(0, 48), incomeSources, incomeTransactions, settings };
      });
      notify("Payslip actual saved and income reconciled.");
      onClose();
    } catch (reason) {
      setError(reason.message || "The payslip could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal label="Payslip actual" title="Review before applying" onClose={onClose}>
      <div className="form-stack">
        <Field label="Employer"><Input value={draft.employer || ""} onChange={(event) => update("employer", event.target.value)} /></Field>
        <div className="field-grid"><Field label="Belongs to"><Select value={draft.owner || "me"} onChange={(event) => update("owner", event.target.value)}><option value="me">My salary</option><option value="spouse">Spouse salary</option></Select></Field><Field label="Pay date"><Input type="date" value={draft.payDate || todayISO()} onChange={(event) => update("payDate", event.target.value)} /></Field></div>
        <div className="field-grid"><Field label="Gross"><Input inputMode="decimal" value={draft.grossPay ?? ""} onChange={(event) => update("grossPay", event.target.value)} /></Field><Field label="Net"><Input inputMode="decimal" value={draft.netPay ?? ""} onChange={(event) => update("netPay", event.target.value)} /></Field></div>
        {(draft.deductions || []).map((item) => <div className="deduction-row" key={item.id}><Field label="Description"><Input value={item.name || ""} onChange={(event) => updateLine(item.id, "name", event.target.value)} /></Field><Field label="Direction"><Select value={item.direction || "out"} onChange={(event) => updateLine(item.id, "direction", event.target.value)}><option value="out">Out</option><option value="in">In</option></Select></Field><Field label="This pay"><Input inputMode="decimal" value={item.amount ?? ""} onChange={(event) => updateLine(item.id, "amount", event.target.value)} /></Field><IconButton icon="trash" label="Remove line" onClick={() => setDraft((current) => calculate(current, { deductions: current.deductions.filter((entry) => entry.id !== item.id) }))} /></div>)}
        <Button compact onClick={() => setDraft((current) => ({ ...current, deductions: [...(current.deductions || []), { id: uid("deduction"), name: "", amount: "", ytd: "", direction: "out" }] }))}><Icon name="plus" />Add pay line</Button>
        <label className="check-row"><input type="checkbox" checked={!!draft.autoCalculateNet} onChange={(event) => setDraft((current) => calculate({ ...current, autoCalculateNet: event.target.checked }))} /><span>Calculate net pay from gross and pay lines</span></label>
        <div className="field-grid"><Field label="Frequency"><Select value={draft.frequency || "biweekly"} onChange={(event) => update("frequency", event.target.value)}><option value="weekly">Weekly</option><option value="biweekly">Bi-weekly</option><option value="semimonthly">Semi-monthly</option><option value="monthly">Monthly</option></Select></Field><Field label="Next deposit"><Input type="date" value={draft.nextDate || todayISO()} onChange={(event) => update("nextDate", event.target.value)} /></Field></div>
        <label className="check-row"><input type="checkbox" checked={draft.applyToIncome !== false} onChange={(event) => update("applyToIncome", event.target.checked)} /><span>Reconcile this actual with household income and bank balance</span></label>
        {!!draft.warnings?.length && <div className="notice-inline">{draft.warnings.join(" ")}</div>}
        {error && <div className="error-text">{error}</div>}
        <Button kind="primary" disabled={busy || !draft.employer || number(draft.netPay) <= 0} onClick={save}><Icon name="save" />{busy ? "Saving..." : "Save payslip"}</Button>
      </div>
    </Modal>
  );
}

function BudgetCategories({ vault, persist, notify, openModal }) {
  const [drafts, setDrafts] = useState(() => Object.fromEntries(CATEGORIES.map((category) => [category, vault.budgets[category] ?? ""])));
  const [expanded, setExpanded] = useState("");
  const actuals = budgetActuals(vault, currentMonth());
  useEffect(() => setDrafts(Object.fromEntries(CATEGORIES.map((category) => [category, vault.budgets[category] ?? ""]))), [vault.budgets]);
  function commit(category) {
    persist({ ...vault, budgets: { ...vault.budgets, [category]: number(drafts[category]) } });
  }
  function removeItem(item) {
    persist({ ...vault, budgetItems: vault.budgetItems.filter((entry) => entry.id !== item.id), recurringExpenses: vault.recurringExpenses.filter((entry) => entry.budgetItemId !== item.id) });
    notify("Budget detail removed.");
  }
  return (
    <Card>
      <CardHeader label="Category budgets" helper="Use a direct amount, or add details and let their sum become the category total" action={<strong className="money">{money(totalBudgetAmount(vault), 0)}/mo</strong>} />
      {CATEGORIES.map((category) => {
        const actual = actuals.find((item) => item.category === category)?.actual || 0;
        const items = vault.budgetItems.filter((item) => item.category === category);
        const detailsTotal = items.reduce((sum, item) => sum + number(item.amount), 0);
        const budget = items.length ? detailsTotal : number(drafts[category]);
        return <div key={category} style={{ borderTop: "1px solid var(--line)" }}>
          <div className="row" style={{ borderTop: 0 }}>
            <button type="button" className="button ghost" style={{ justifyContent: "flex-start", paddingLeft: 0 }} onClick={() => setExpanded(expanded === category ? "" : category)}><Icon name="chevron-down" /><span style={{ display: "grid", textAlign: "left" }}>{category}<span className="helper">Total {money(budget, 0)}</span></span></button>
            <span className="inline-actions"><Input inputMode="decimal" value={items.length ? detailsTotal : drafts[category]} disabled={items.length > 0} placeholder="0" aria-label={items.length ? `${category} total from details` : `${category} monthly budget`} onChange={(event) => setDrafts((current) => ({ ...current, [category]: event.target.value }))} onBlur={() => commit(category)} style={{ width: 76, textAlign: "right" }} /><span className="helper">{items.length ? "details" : "direct"}</span></span>
          </div>
          {budget > 0 && <div className={`progress ${actual > budget ? "over" : ""}`} style={{ marginBottom: expanded === category ? 8 : 10 }}><span style={{ width: `${Math.min(100, (actual / budget) * 100)}%` }} /></div>}
          {expanded === category && <div style={{ paddingBottom: 10 }}>{items.map((item) => <div className="row" key={item.id}><span>{item.name}<br /><span className="helper">{item.scheduled ? `${FREQUENCY_LABELS[item.frequency]} from ${item.nextDate}` : "Budget detail"}</span></span><span className="row-actions"><strong className="money">{money(item.amount)}</strong><IconButton icon="trash" label="Remove detail" className="danger" onClick={() => removeItem(item)} /></span></div>)}{items.length > 0 && <div className="row"><span>Details subtotal</span><strong className="money">{money(detailsTotal)}</strong></div>}<Button compact onClick={() => openModal({ content: <BudgetItemModal category={category} vault={vault} persist={persist} notify={notify} onClose={() => openModal(null)} /> })}><Icon name="plus" />Add detail</Button></div>}
        </div>;
      })}
    </Card>
  );
}

function BudgetItemModal({ category, vault, persist, notify, onClose }) {
  const [form, setForm] = useState({ name: BUDGET_SUBCATEGORIES[category]?.[0] || "Other", customName: "", amount: "", scheduled: false, frequency: "monthly", nextDate: todayISO(), autoPost: false, paymentMethod: "bank", balance: "", interestRate: "", policyType: "", renewalDate: "" });
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  function save() {
    const name = form.name === "Other" ? form.customName.trim() || "Other" : form.name;
    const item = { id: uid("budget-item"), category, name, amount: number(form.amount), scheduled: form.scheduled, frequency: form.frequency, nextDate: form.nextDate, autoPost: form.autoPost, paymentMethod: form.paymentMethod, ...(category === "Debt & EMI" ? { balance: number(form.balance), interestRate: number(form.interestRate) } : {}), ...(category === "Insurance" ? { policyType: form.policyType.trim(), renewalDate: form.renewalDate } : {}) };
    const recurring = form.scheduled ? { id: uid("recurring"), budgetItemId: item.id, category, name, amount: item.amount, frequency: item.frequency, nextDate: item.nextDate, autoPost: item.autoPost, paymentMethod: item.paymentMethod, active: true } : null;
    persist({ ...vault, budgetItems: [item, ...vault.budgetItems], recurringExpenses: recurring ? [recurring, ...vault.recurringExpenses] : vault.recurringExpenses });
    notify("Budget detail saved.");
    onClose();
  }
  return (
    <Modal label={category} title="Add budget detail" onClose={onClose}>
      <div className="form-stack">
        <Field label="Item"><Select value={form.name} onChange={(event) => update("name", event.target.value)}>{(BUDGET_SUBCATEGORIES[category] || ["Other"]).map((item) => <option key={item}>{item}</option>)}</Select></Field>
        {form.name === "Other" && <Field label="Name"><Input value={form.customName} onChange={(event) => update("customName", event.target.value)} /></Field>}
        <Field label="Monthly amount"><Input inputMode="decimal" value={form.amount} onChange={(event) => update("amount", event.target.value)} /></Field>
        {category === "Debt & EMI" && <div className="field-grid"><Field label="Remaining balance"><Input inputMode="decimal" value={form.balance} onChange={(event) => update("balance", event.target.value)} /></Field><Field label="Annual rate %"><Input inputMode="decimal" value={form.interestRate} onChange={(event) => update("interestRate", event.target.value)} /></Field></div>}
        {category === "Insurance" && <div className="field-grid"><Field label="Policy type"><Input value={form.policyType} placeholder="Auto, home, life" onChange={(event) => update("policyType", event.target.value)} /></Field><Field label="Renewal date"><Input type="date" value={form.renewalDate} onChange={(event) => update("renewalDate", event.target.value)} /></Field></div>}
        <label className="check-row"><input type="checkbox" checked={form.scheduled} onChange={(event) => update("scheduled", event.target.checked)} /><span>Add this item to the cash-flow calendar</span></label>
        {form.scheduled && <><div className="field-grid"><Field label="Frequency"><Select value={form.frequency} onChange={(event) => update("frequency", event.target.value)}><option value="weekly">Weekly</option><option value="biweekly">Bi-weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field><Field label="First date"><Input type="date" value={form.nextDate} onChange={(event) => update("nextDate", event.target.value)} /></Field></div><Field label="Paid with"><Select value={form.paymentMethod} onChange={(event) => update("paymentMethod", event.target.value)}><option value="bank">Bank / debit</option><option value="cash">Cash</option><option value="credit">Credit card</option></Select></Field><label className="check-row"><input type="checkbox" checked={form.autoPost} onChange={(event) => update("autoPost", event.target.checked)} /><span>Automatically post this expense when due</span></label></>}
        <Button kind="primary" disabled={number(form.amount) <= 0} onClick={save}><Icon name="save" />Save detail</Button>
      </div>
    </Modal>
  );
}

const SAVINGS_GOAL_TYPES = [
  ["emergency", "Emergency fund"],
  ["home", "House purchase"],
  ["car", "Car purchase"],
  ["general", "General savings"],
  ["other", "Other"],
];

function SavingsView({ vault, persist, notify, openModal }) {
  const [direction, setDirection] = useState("to-savings");
  const [amount, setAmount] = useState("");
  const allocated = totalSavingsAllocated(vault);
  const target = (vault.savingsGoals || []).reduce((sum, goal) => sum + number(goal.target), 0);
  const progress = target > 0 ? allocated / target * 100 : 0;
  const unallocated = Math.max(0, number(vault.settings.savingsBalance) - allocated);
  function transfer() {
    const value = number(amount);
    if (value <= 0) return;
    if (direction === "to-savings" && value > number(vault.settings.bankBalance)) { notify("The transfer is larger than the available bank balance."); return; }
    if (direction === "to-bank" && value > number(vault.settings.savingsBalance)) { notify("The transfer is larger than the savings balance."); return; }
    if (direction === "to-bank" && number(vault.settings.savingsBalance) - value < allocated - 0.005) { notify("Reduce a goal allocation before moving earmarked savings back to the bank."); return; }
    const toSavings = direction === "to-savings";
    const record = { id: uid("savings-transfer"), date: todayISO(), direction, amount: value, createdAt: new Date().toISOString() };
    persist({ ...vault, savingsTransfers: [record, ...vault.savingsTransfers], settings: { ...vault.settings, bankBalance: number(vault.settings.bankBalance) + (toSavings ? -value : value), savingsBalance: number(vault.settings.savingsBalance) + (toSavings ? value : -value) } });
    setAmount("");
    notify("Savings transfer recorded.");
  }
  return (
    <>
      <Card>
        <CardHeader label="Savings allocation" helper="A private bucket separate from available bank cash" />
        <div className="metric-grid"><div className="metric-tile"><div className="label">Available</div><div className="metric-value">{money(vault.settings.bankBalance, 0)}</div><div className="helper">bank</div></div><div className="metric-tile saved"><div className="label">Savings</div><div className="metric-value">{money(vault.settings.savingsBalance, 0)}</div><div className="helper">{money(unallocated, 0)} unallocated</div></div><div className="metric-tile"><div className="label">Goals</div><div className="metric-value">{Math.round(progress)}%</div><div className="helper">funded</div></div></div>
        <div className="progress" style={{ marginTop: 10 }}><span style={{ width: `${Math.min(100, progress)}%` }} /></div>
      </Card>
      <Card>
        <CardHeader label="Move money" />
        <div className="form-stack"><Segmented columns={2} label="Transfer direction" value={direction} onChange={setDirection} options={[{ value: "to-savings", label: "Bank to savings" }, { value: "to-bank", label: "Savings to bank" }]} /><Field label="Amount"><Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field><Button kind="primary" disabled={number(amount) <= 0} onClick={transfer}><Icon name="savings" />Transfer</Button></div>
      </Card>
      <Card>
        <CardHeader label="Savings goals" helper="Earmark money already held in savings" action={<Button compact onClick={() => openModal({ content: <SavingsGoalModal vault={vault} persist={persist} notify={notify} onClose={() => openModal(null)} /> })}><Icon name="plus" />Add goal</Button>} />
        {(vault.savingsGoals || []).length ? vault.savingsGoals.map((goal) => {
          const funded = number(goal.target) > 0 ? number(goal.allocated) / number(goal.target) * 100 : 0;
          return <div className="goal-row" key={goal.id}><div className="row with-icon"><span className="icon-box" style={{ color: "var(--saved)" }}><Icon name={goal.type === "home" ? "home" : goal.type === "car" ? "car" : "savings"} /></span><span className="truncate"><strong>{goal.name}</strong><br /><span className="helper">{money(goal.allocated, 0)} of {money(goal.target, 0)}{goal.targetDate ? ` - target ${goal.targetDate}` : ""}</span></span><IconButton icon="edit" label={`Edit ${goal.name}`} onClick={() => openModal({ content: <SavingsGoalModal vault={vault} goal={goal} persist={persist} notify={notify} onClose={() => openModal(null)} /> })} /></div><div className="progress"><span style={{ width: `${Math.min(100, funded)}%` }} /></div></div>;
        }) : <EmptyState icon="savings" title="Create a savings goal" helper="Emergency fund, house, car, or another target." />}
      </Card>
      <Card>
        <CardHeader label="Savings history" helper="Bank and savings transfers" />
        {vault.savingsTransfers.length ? vault.savingsTransfers.slice(0, 8).map((item) => <div className="row" key={item.id}><span>{item.date}<br /><span className="helper">{item.direction === "to-savings" ? "Added to savings" : "Moved back to bank"}</span></span><strong className={`money ${item.direction === "to-savings" ? "text-in" : "text-out"}`}>{item.direction === "to-savings" ? "+" : "-"}{money(item.amount)}</strong></div>) : <div className="helper">No savings transfers recorded yet.</div>}
      </Card>
    </>
  );
}

function SavingsGoalModal({ vault, goal, persist, notify, onClose }) {
  const [form, setForm] = useState(goal || { id: uid("savings-goal"), type: "emergency", name: "Emergency fund", target: "", allocated: "", targetDate: "" });
  const [error, setError] = useState("");
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  function changeType(type) {
    const label = SAVINGS_GOAL_TYPES.find(([value]) => value === type)?.[1] || "Savings goal";
    setForm((current) => ({ ...current, type, name: type === "other" ? "" : label }));
  }
  function save() {
    const target = number(form.target);
    const allocated = Math.max(0, number(form.allocated));
    const available = Math.max(0, number(vault.settings.savingsBalance) - totalSavingsAllocated(vault, form.id));
    if (!form.name?.trim() || target <= 0) { setError("Add a goal name and target greater than zero."); return; }
    if (allocated > target + 0.005) { setError("Allocated savings cannot be greater than the goal target."); return; }
    if (allocated > available + 0.005) { setError(`Only ${money(available)} is available to allocate to this goal.`); return; }
    const item = { ...form, name: form.name.trim(), target, allocated, createdAt: form.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    const exists = (vault.savingsGoals || []).some((entry) => entry.id === item.id);
    persist({ ...vault, savingsGoals: exists ? vault.savingsGoals.map((entry) => entry.id === item.id ? item : entry) : [item, ...(vault.savingsGoals || [])] });
    notify(exists ? "Savings goal updated." : "Savings goal added.");
    onClose();
  }
  function remove() {
    if (!goal || !window.confirm(`Delete ${goal.name}? Its allocation returns to unallocated savings.`)) return;
    persist({ ...vault, savingsGoals: (vault.savingsGoals || []).filter((entry) => entry.id !== goal.id) });
    notify("Savings goal removed. The money remains in savings.");
    onClose();
  }
  return (
    <Modal label="Savings" title={goal ? "Edit savings goal" : "Add savings goal"} onClose={onClose}>
      <div className="form-stack">
        <Field label="Goal type"><Select value={form.type} onChange={(event) => changeType(event.target.value)}>{SAVINGS_GOAL_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Goal name"><Input value={form.name || ""} onChange={(event) => update("name", event.target.value)} /></Field>
        <div className="field-grid"><Field label="Target amount"><Input inputMode="decimal" value={form.target ?? ""} onChange={(event) => update("target", event.target.value)} /></Field><Field label="Allocated now"><Input inputMode="decimal" value={form.allocated ?? ""} onChange={(event) => update("allocated", event.target.value)} /></Field></div>
        <Field label="Target date (optional)"><Input type="date" value={form.targetDate || ""} onChange={(event) => update("targetDate", event.target.value)} /></Field>
        <div className="privacy-note">Goal allocations only earmark your existing savings balance. They do not move money between accounts.</div>
        {error && <div className="error-text">{error}</div>}
        <div className="button-row"><Button kind="primary" onClick={save}><Icon name="save" />Save goal</Button>{goal && <Button kind="danger" onClick={remove}><Icon name="trash" />Delete</Button>}</div>
      </div>
    </Modal>
  );
}
