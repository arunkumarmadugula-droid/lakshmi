import { CATEGORY_COLORS } from "../data/defaults.js";
import { addDays, currentMonth, monthKey, number, pad, shiftMonth, todayISO, uid } from "./format.js";
import { detectDiscretionaryLeaks } from "./importers.js";

export const PAY_PERIODS = {
  weekly: 52,
  biweekly: 26,
  semimonthly: 24,
  monthly: 12,
  yearly: 1,
};

export const FREQUENCY_LABELS = {
  once: "One time",
  weekly: "Weekly",
  biweekly: "Bi-weekly",
  semimonthly: "Semi-monthly",
  monthly: "Monthly",
  yearly: "Yearly",
};

const PROVINCES_2026 = {
  AB: { name: "Alberta", bpa: 22769, brackets: [[61200, 0.08], [154259, 0.1], [185111, 0.12], [246813, 0.13], [370220, 0.14], [Infinity, 0.15]] },
  BC: { name: "British Columbia", bpa: 13216, brackets: [[50363, 0.056], [100728, 0.077], [115648, 0.105], [140430, 0.1229], [190405, 0.147], [265545, 0.168], [Infinity, 0.205]] },
  MB: { name: "Manitoba", bpa: 15780, bpaTaper: true, brackets: [[47000, 0.108], [100000, 0.1275], [Infinity, 0.174]] },
  NB: { name: "New Brunswick", bpa: 13664, brackets: [[52333, 0.094], [104666, 0.14], [193861, 0.16], [Infinity, 0.195]] },
  NL: { name: "Newfoundland and Labrador", bpa: 13094, brackets: [[44678, 0.087], [89354, 0.145], [159528, 0.158], [223340, 0.178], [285319, 0.198], [570638, 0.208], [1141275, 0.213], [Infinity, 0.218]] },
  NS: { name: "Nova Scotia", bpa: 11932, brackets: [[30995, 0.0879], [61991, 0.1495], [97417, 0.1667], [157124, 0.175], [Infinity, 0.21]] },
  NT: { name: "Northwest Territories", bpa: 18198, brackets: [[53003, 0.059], [106009, 0.086], [172346, 0.122], [Infinity, 0.1405]] },
  NU: { name: "Nunavut", bpa: 19659, brackets: [[55801, 0.04], [111602, 0.07], [181439, 0.09], [Infinity, 0.115]] },
  ON: { name: "Ontario", bpa: 12989, brackets: [[53891, 0.0505], [107785, 0.0915], [150000, 0.1116], [220000, 0.1216], [Infinity, 0.1316]], surtax: [5818, 7446], healthPremium: true },
  PE: { name: "Prince Edward Island", bpa: 15000, brackets: [[33928, 0.095], [65820, 0.1347], [106890, 0.166], [142520, 0.1762], [200000, 0.19], [Infinity, 0.2]] },
  QC: { name: "Quebec", bpa: 18952, brackets: [[54345, 0.14], [108680, 0.19], [132245, 0.24], [Infinity, 0.2575]], quebec: true },
  SK: { name: "Saskatchewan", bpa: 20381, brackets: [[54532, 0.105], [155805, 0.125], [Infinity, 0.145]] },
  YT: { name: "Yukon", bpa: 16452, federalBpa: true, brackets: [[58523, 0.064], [117045, 0.09], [181440, 0.109], [500000, 0.128], [Infinity, 0.15]] },
};

const PROVINCES_2027 = {
  AB: { name: "Alberta", bpa: 23225, brackets: [[62424, 0.08], [157344, 0.1], [188813, 0.12], [251750, 0.13], [377625, 0.14], [Infinity, 0.15]] },
  BC: { name: "British Columbia", bpa: 13216, brackets: [[50363, 0.056], [100728, 0.077], [115648, 0.105], [140430, 0.1229], [190405, 0.147], [265545, 0.168], [Infinity, 0.205]] },
  MB: { name: "Manitoba", bpa: 15780, bpaTaper: true, brackets: [[47000, 0.108], [100000, 0.1275], [Infinity, 0.174]] },
  NB: { name: "New Brunswick", bpa: 14019, brackets: [[53693, 0.094], [107388, 0.14], [198902, 0.16], [Infinity, 0.195]] },
  NL: { name: "Newfoundland and Labrador", bpa: 15495, brackets: [[46152, 0.087], [92303, 0.145], [164792, 0.158], [230710, 0.178], [294734, 0.198], [589469, 0.208], [1178938, 0.213], [Infinity, 0.218]] },
  NS: { name: "Nova Scotia", bpa: 12350, brackets: [[32080, 0.0879], [64160, 0.1495], [100827, 0.1667], [162624, 0.175], [Infinity, 0.21]] },
  NT: { name: "Northwest Territories", bpa: 18672, brackets: [[54381, 0.059], [108765, 0.086], [176827, 0.122], [Infinity, 0.1405]] },
  NU: { name: "Nunavut", bpa: 20170, brackets: [[57252, 0.04], [114503, 0.07], [186156, 0.09], [Infinity, 0.115]] },
  ON: { name: "Ontario", bpa: 13261, brackets: [[55023, 0.0505], [110049, 0.0915], [150000, 0.1116], [220000, 0.1216], [Infinity, 0.1316]], surtax: [5940, 7603], healthPremium: true },
  PE: { name: "Prince Edward Island", bpa: 15000, brackets: [[33928, 0.095], [65820, 0.1347], [106890, 0.166], [142520, 0.1762], [200000, 0.19], [Infinity, 0.2]] },
  SK: { name: "Saskatchewan", bpa: 21411, brackets: [[55950, 0.105], [159856, 0.125], [Infinity, 0.145]] },
  YT: { name: "Yukon", bpa: 16879, federalBpa: true, brackets: [[60044, 0.064], [120088, 0.09], [186157, 0.109], [500000, 0.128], [Infinity, 0.15]] },
};

const PAYROLL_RULES = {
  2026: { provinces: PROVINCES_2026, federalBrackets: [[58523, 0.14], [117045, 0.205], [181440, 0.26], [258482, 0.29], [Infinity, 0.33]], federalBpaMax: 16452, federalBpaMin: 14829, bpaTaperStart: 181440, bpaTaperEnd: 258482, employmentAmount: 1501, ympe: 74600, yampe: 85000, cppRate: 0.0595, cppBaseRate: 0.0495, qppRate: 0.063, qppBaseRate: 0.053, eiMax: 68900, eiRate: 0.0163, eiQuebecRate: 0.0131, qpipMax: 100250, qpipRate: 0.00494 },
  2027: { provinces: PROVINCES_2027, federalBrackets: [[60044, 0.14], [120088, 0.205], [186157, 0.26], [265203, 0.29], [Infinity, 0.33]], federalBpaMax: 16879, federalBpaMin: 15214, bpaTaperStart: 186157, bpaTaperEnd: 265203, employmentAmount: 1540, ympe: 76700, yampe: 87400, cppRate: 0.0575, cppBaseRate: 0.0475, qppRate: 0.063, qppBaseRate: 0.053, eiMax: 70800, eiRate: 0.0164, eiQuebecRate: 0.0129, qpipMax: 106000, qpipRate: 0.0043 },
};

export const TAX_YEAR_OPTIONS = [2027, 2026];
export const PROVINCE_OPTIONS = Object.entries(PROVINCES_2027).map(([code, value]) => ({ code, name: value.name })).concat([{ code: "QC", name: "Quebec" }]).sort((a, b) => a.name.localeCompare(b.name));

function bracketTax(income, brackets) {
  let tax = 0;
  let previous = 0;
  for (const [cap, rate] of brackets) {
    if (income <= previous) break;
    tax += (Math.min(income, cap) - previous) * rate;
    previous = cap;
  }
  return tax;
}

function personalAmount(maximum, minimum, start, end, taxable) {
  if (taxable <= start) return maximum;
  if (taxable >= end) return minimum;
  return maximum - (maximum - minimum) * ((taxable - start) / (end - start));
}

function provincialPersonalAmount(region, taxable, federalBpa) {
  if (region.federalBpa) return federalBpa;
  if (!region.bpaTaper || taxable <= 200000) return region.bpa;
  if (taxable >= 400000) return 0;
  return region.bpa * (1 - ((taxable - 200000) / 200000));
}

function activeBracketRate(income, brackets) {
  return brackets.find(([cap]) => income <= cap)?.[1] || brackets.at(-1)?.[1] || 0;
}

export function estimatePayroll({ annualSalary = 0, province = "ON", frequency = "biweekly", rrspAnnual = 0, benefitsPerPay = 0, taxYear = Number(todayISO().slice(0, 4)) } = {}) {
  const gross = Math.max(0, number(annualSalary));
  const rrsp = Math.max(0, number(rrspAnnual));
  const periods = PAY_PERIODS[frequency] || 26;
  const requestedTaxYear = Number(taxYear) >= 2027 ? 2027 : 2026;
  const rules = PAYROLL_RULES[requestedTaxYear];
  const provinceTaxYear = province === "QC" && requestedTaxYear === 2027 ? 2026 : requestedTaxYear;
  const region = PAYROLL_RULES[provinceTaxYear].provinces[province] || rules.provinces.ON;
  const isQuebec = !!region.quebec;
  const pensionBase = Math.max(0, Math.min(gross, rules.ympe) - 3500);
  const pensionRate = isQuebec ? rules.qppRate : rules.cppRate;
  const pensionBaseRate = isQuebec ? rules.qppBaseRate : rules.cppBaseRate;
  const cpp1 = pensionBase * pensionRate;
  const cpp2 = Math.max(0, Math.min(gross, rules.yampe) - rules.ympe) * 0.04;
  const enhancedDeduction = Math.max(0, cpp1 - pensionBase * pensionBaseRate) + cpp2;
  const creditEligiblePension = pensionBase * pensionBaseRate;
  const ei = Math.min(gross, rules.eiMax) * (isQuebec ? rules.eiQuebecRate : rules.eiRate);
  const qpip = isQuebec ? Math.min(gross, rules.qpipMax) * rules.qpipRate : 0;
  const taxable = Math.max(0, gross - rrsp - enhancedDeduction);
  const federalBpa = personalAmount(rules.federalBpaMax, rules.federalBpaMin, rules.bpaTaperStart, rules.bpaTaperEnd, taxable);
  let federal = Math.max(
    0,
    bracketTax(taxable, rules.federalBrackets)
      - (federalBpa + Math.min(rules.employmentAmount, gross) + creditEligiblePension + ei + qpip) * 0.14,
  );
  if (isQuebec) federal *= 0.835;
  const lowRate = region.brackets[0][1];
  const provincialBpa = provincialPersonalAmount(region, taxable, federalBpa);
  const provincialBase = Math.max(
    0,
    bracketTax(taxable, region.brackets)
      - (provincialBpa + creditEligiblePension + ei + (isQuebec ? qpip : 0)) * lowRate,
  );
  let surtax = 0;
  if (region.surtax) {
    surtax = Math.max(0, provincialBase - region.surtax[0]) * 0.2
      + Math.max(0, provincialBase - region.surtax[1]) * 0.36;
  }
  let healthPremium = 0;
  if (region.healthPremium) {
    if (taxable > 200000) healthPremium = Math.min(900, 750 + (taxable - 200000) * 0.25);
    else if (taxable > 72000) healthPremium = Math.min(750, 600 + (taxable - 72000) * 0.25);
    else if (taxable > 48000) healthPremium = Math.min(600, 450 + (taxable - 48000) * 0.25);
    else if (taxable > 36000) healthPremium = Math.min(450, 300 + (taxable - 36000) * 0.06);
    else if (taxable > 20000) healthPremium = Math.min(300, (taxable - 20000) * 0.06);
  }
  const provincial = provincialBase + surtax + healthPremium;
  const benefitsAnnual = Math.max(0, number(benefitsPerPay)) * periods;
  const netAnnual = Math.max(0, gross - rrsp - federal - provincial - cpp1 - cpp2 - ei - qpip - benefitsAnnual);
  return {
    periods,
    grossAnnual: gross,
    grossPay: gross / periods,
    federal,
    provincial,
    cpp: cpp1 + cpp2,
    ei,
    qpip,
    rrsp,
    benefitsAnnual,
    benefitsPerPay: benefitsAnnual / periods,
    netAnnual,
    netPay: netAnnual / periods,
    netMonth: netAnnual / 12,
    effectiveRate: gross ? (gross - netAnnual) / gross : 0,
    marginalRate: activeBracketRate(taxable, rules.federalBrackets) + activeBracketRate(taxable, region.brackets),
    provinceName: region.name,
    taxYear: requestedTaxYear,
    provinceTaxYear,
    assumption: provinceTaxYear !== requestedTaxYear ? "Quebec's 2027 provincial payroll tables are not published yet; the 2026 Quebec table is used for that portion." : "Planning estimate using published payroll deduction parameters. Your employer's payroll may differ.",
  };
}

function daysInMonth(month) {
  const [year, value] = month.split("-").map(Number);
  return new Date(year, value, 0).getDate();
}

export function occurrencesInMonth(source, month) {
  const start = source?.nextDate || source?.startDate;
  const frequency = source?.frequency || "monthly";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || "")) return [];
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${pad(daysInMonth(month))}`;
  if (start > monthEnd) return [];
  if (frequency === "once") return monthKey(start) === month ? [start] : [];
  if (frequency === "monthly") {
    const day = Math.min(Number(start.slice(8, 10)), daysInMonth(month));
    const candidate = `${month}-${pad(day)}`;
    return candidate >= start ? [candidate] : [];
  }
  if (frequency === "yearly") {
    const candidate = `${month.slice(0, 4)}-${start.slice(5)}`;
    return monthKey(candidate) === month && candidate >= start ? [candidate] : [];
  }
  if (frequency === "semimonthly") {
    const anchor = Math.min(Number(start.slice(8, 10)), 15);
    const second = Math.min(anchor + 15, daysInMonth(month));
    return [anchor, second]
      .map((day) => `${month}-${pad(day)}`)
      .filter((candidate, index, all) => candidate >= start && all.indexOf(candidate) === index);
  }
  const step = frequency === "weekly" ? 7 : 14;
  let cursor = start;
  let guard = 0;
  while (cursor < monthStart && guard < 1000) {
    cursor = addDays(cursor, step);
    guard += 1;
  }
  const result = [];
  while (cursor <= monthEnd && guard < 1100) {
    if (cursor >= monthStart) result.push(cursor);
    cursor = addDays(cursor, step);
    guard += 1;
  }
  return result;
}

export function monthlyEquivalent(amount, frequency) {
  const periods = frequency === "once" ? 0 : PAY_PERIODS[frequency] || 12;
  return periods ? (number(amount) * periods) / 12 : 0;
}

const FIXED_CONTRACTUAL_CATEGORIES = new Set(["Housing", "Utilities", "Telecom", "Internet", "Insurance", "Debt & EMI"]);
const ESSENTIAL_VARIABLE_CATEGORIES = new Set(["Groceries", "Fuel", "Transport", "Health", "Kids"]);

function roundMoney(value) {
  return Math.round((number(value) + Number.EPSILON) * 100) / 100;
}

function tightPeriods(frequency) {
  if (frequency === "weekly") return 4;
  if (frequency === "biweekly" || frequency === "semimonthly") return 2;
  if (frequency === "monthly") return 1;
  return null;
}

function surplusPeriods(frequency) {
  if (frequency === "weekly") return 5;
  if (frequency === "biweekly") return 3;
  return tightPeriods(frequency);
}

export function normalizeIncome(vault, date = todayISO(), scope = "household") {
  const sources = (vault?.incomeSources || [])
    .filter((source) => source.active !== false && source.frequency !== "once" && ownerMatches(source, scope))
    .map((source) => {
      const amount = incomeAmountOnDate(source, date);
      const periods = PAY_PERIODS[source.frequency] || 12;
      const tight = tightPeriods(source.frequency);
      const surplus = surplusPeriods(source.frequency);
      return {
        id: source.id,
        name: source.name || "Income",
        owner: source.owner || "me",
        frequency: source.frequency || "monthly",
        amount: roundMoney(amount),
        annual: roundMoney(amount * periods),
        exactMonthly: roundMoney((amount * periods) / 12),
        tightMonthly: roundMoney(tight == null ? (amount * periods) / 12 : amount * tight),
        surplusMonthly: roundMoney(surplus == null ? (amount * periods) / 12 : amount * surplus),
        tightPayCount: tight,
        surplusPayCount: surplus,
      };
    });
  return {
    sources,
    annual: roundMoney(sources.reduce((sum, source) => sum + source.annual, 0)),
    exactMonthly: roundMoney(sources.reduce((sum, source) => sum + source.exactMonthly, 0)),
    tightMonthly: roundMoney(sources.reduce((sum, source) => sum + source.tightMonthly, 0)),
    surplusMonthly: roundMoney(sources.reduce((sum, source) => sum + source.surplusMonthly, 0)),
  };
}

export function payCycleStatus(vault, month = currentMonth(), scope = "household") {
  const source = (vault?.incomeSources || []).find((item) => item.active !== false && item.kind === "salary" && ["weekly", "biweekly"].includes(item.frequency) && ownerMatches(item, scope))
    || (vault?.incomeSources || []).find((item) => item.active !== false && ["weekly", "biweekly"].includes(item.frequency) && ownerMatches(item, scope));
  if (!source) return { count: 0, baseCount: 0, windfall: false, label: "Set pay schedule", tone: "neutral", dates: [] };
  const dates = occurrencesInMonth(source, month);
  const baseCount = source.frequency === "weekly" ? 4 : 2;
  const windfall = dates.length > baseCount;
  return {
    count: dates.length,
    baseCount,
    windfall,
    label: windfall ? "Surplus Windfall" : "Tight Cash Flow",
    tone: windfall ? "windfall" : "tight",
    dates,
    sourceId: source.id,
    frequency: source.frequency,
  };
}

function categoryPlanningAmount(vault, category) {
  const budgeted = budgetCategoryTotal(vault, category);
  const recurring = (vault?.recurringExpenses || [])
    .filter((item) => item.active !== false && item.category === category)
    .reduce((sum, item) => sum + monthlyEquivalent(item.amount, item.frequency), 0);
  return roundMoney(budgeted > 0 ? budgeted : recurring);
}

export function crossBorderPlan(vault) {
  const settings = vault?.planning?.crossBorder || {};
  const enabled = !!settings.enabled;
  const monthlyIncomeForeign = Math.max(0, number(settings.monthlyIncomeForeign));
  const monthlyDebtCad = Math.max(0, number(settings.monthlyDebtCad));
  const cadPerForeignUnit = Math.max(0, number(settings.cadPerForeignUnit));
  const incomeCadEquivalent = roundMoney(monthlyIncomeForeign * cadPerForeignUnit);
  const debtOffsetCad = enabled ? roundMoney(Math.min(incomeCadEquivalent, monthlyDebtCad)) : 0;
  return {
    enabled,
    foreignCurrency: settings.foreignCurrency || "INR",
    ringFenced: settings.ringFenced !== false,
    monthlyIncomeForeign: roundMoney(monthlyIncomeForeign),
    monthlyDebtCad: roundMoney(monthlyDebtCad),
    cadPerForeignUnit,
    incomeCadEquivalent,
    debtOffsetCad,
    netVarianceCad: enabled ? roundMoney(incomeCadEquivalent - monthlyDebtCad) : 0,
    debtForeignEquivalent: cadPerForeignUnit > 0 ? roundMoney(monthlyDebtCad / cadPerForeignUnit) : 0,
  };
}

export function loanPayoffMonths({ balance = 0, annualRate = 0, monthlyPayment = 0 } = {}) {
  const principal = Math.max(0, number(balance));
  const payment = Math.max(0, number(monthlyPayment));
  const monthlyRate = Math.max(0, number(annualRate)) / 1200;
  if (!principal || !payment) return null;
  if (!monthlyRate) return Math.ceil(principal / payment);
  if (payment <= principal * monthlyRate) return Infinity;
  return Math.ceil(-Math.log(1 - (principal * monthlyRate) / payment) / Math.log(1 + monthlyRate));
}

export function buildFinancialPlan(vault, date = todayISO(), scope = "household") {
  const income = normalizeIncome(vault, date, scope);
  const categories = [...new Set([
    ...Object.keys(vault?.budgets || {}),
    ...(vault?.budgetItems || []).map((item) => item.category),
    ...(vault?.recurringExpenses || []).map((item) => item.category),
  ].filter(Boolean))].map((category) => ({ category, amount: categoryPlanningAmount(vault, category) }));
  const fixedContractualBurn = roundMoney(categories.filter((item) => FIXED_CONTRACTUAL_CATEGORIES.has(item.category)).reduce((sum, item) => sum + item.amount, 0));
  const essentialVariableBurn = roundMoney(categories.filter((item) => ESSENTIAL_VARIABLE_CATEGORIES.has(item.category)).reduce((sum, item) => sum + item.amount, 0));
  const totalBudget = roundMoney(categories.reduce((sum, item) => sum + item.amount, 0));
  const essentialSurvivalBurn = roundMoney(fixedContractualBurn + essentialVariableBurn);
  const discretionarySpend = roundMoney(Math.max(0, totalBudget - essentialSurvivalBurn));
  const crossBorder = crossBorderPlan(vault);
  const primary = income.sources.find((source) => source.frequency === "weekly") || income.sources.find((source) => source.frequency === "biweekly") || income.sources[0];
  const fixedBillsTransferPerPay = primary ? roundMoney((fixedContractualBurn * 12) / (PAY_PERIODS[primary.frequency] || 12)) : 0;
  return {
    income,
    categories,
    contractualBreakdown: categories.filter((item) => FIXED_CONTRACTUAL_CATEGORIES.has(item.category) && item.amount > 0),
    essentialBreakdown: categories.filter((item) => ESSENTIAL_VARIABLE_CATEGORIES.has(item.category) && item.amount > 0),
    discretionaryBreakdown: categories.filter((item) => !FIXED_CONTRACTUAL_CATEGORIES.has(item.category) && !ESSENTIAL_VARIABLE_CATEGORIES.has(item.category) && item.amount > 0),
    totalBudget,
    fixedContractualBurn,
    essentialVariableBurn,
    essentialSurvivalBurn,
    discretionarySpend,
    emergencyReserve3: roundMoney(essentialSurvivalBurn * 3),
    emergencyReserve6: roundMoney(essentialSurvivalBurn * 6),
    baselineCadSurplus: roundMoney(income.tightMonthly - totalBudget),
    averageCadSurplus: roundMoney(income.exactMonthly - totalBudget),
    surplusMonthCadSurplus: roundMoney(income.surplusMonthly - totalBudget),
    combinedSurplus: roundMoney(income.tightMonthly - totalBudget + crossBorder.debtOffsetCad),
    fixedBillsTransferPerPay,
    fixedBillsTransferFrequency: primary?.frequency || null,
    crossBorder,
  };
}

export function buildAIPayload(vault, month = currentMonth(), scope = "household") {
  const stats = monthStats(vault, month, scope);
  const plan = buildFinancialPlan(vault, `${month}-01`, scope);
  const vehicle = (vault?.vehicles || []).find((item) => item.active !== false) || vault?.vehicles?.[0];
  const fuel = fuelMetrics(vault, vehicle?.id);
  return {
    contractVersion: 1,
    currency: vault?.profile?.currency || "CAD",
    asOfDate: todayISO(),
    selectedMonth: month,
    deterministicFacts: {
      normalizedIncome: plan.income,
      fixedContractualBurn: plan.fixedContractualBurn,
      essentialVariableBurn: plan.essentialVariableBurn,
      essentialSurvivalBurn: plan.essentialSurvivalBurn,
      discretionaryBudget: plan.discretionarySpend,
      totalBudget: plan.totalBudget,
      emergencyReserve3: plan.emergencyReserve3,
      emergencyReserve6: plan.emergencyReserve6,
      baselineCadSurplus: plan.baselineCadSurplus,
      averageCadSurplus: plan.averageCadSurplus,
      surplusMonthCadSurplus: plan.surplusMonthCadSurplus,
      combinedSurplus: plan.combinedSurplus,
      fixedBillsTransferPerPay: plan.fixedBillsTransferPerPay,
      fixedBillsTransferFrequency: plan.fixedBillsTransferFrequency,
      payCycle: payCycleStatus(vault, month, scope),
      crossBorder: plan.crossBorder,
      recordedMonth: { income: roundMoney(stats.income), spent: roundMoney(stats.spent), saved: roundMoney(stats.saved), cardPayments: roundMoney(stats.payments) },
      categories: stats.categories.slice(0, 12).map((item) => ({ name: item.name, amount: roundMoney(item.value), percent: Math.round(item.percent) })),
      budgetVariance: budgetActuals(vault, month, scope).slice(0, 12).map((item) => ({ category: item.category, budget: roundMoney(item.budget), actual: roundMoney(item.actual), variance: roundMoney(item.budget - item.actual) })),
      emergencyAndSavings: { bankBalance: roundMoney(vault?.settings?.bankBalance), savingsBalance: roundMoney(vault?.settings?.savingsBalance), goals: (vault?.savingsGoals || []).map((goal) => ({ name: goal.name, target: roundMoney(goal.target), allocated: roundMoney(goal.allocated), targetDate: goal.targetDate || null })) },
      cardBills: dueCards(vault, month, scope).map((item) => ({ dueDate: item.dueDate, amount: item.amount == null ? null : roundMoney(item.amount), paid: item.paid, paidAmount: roundMoney(item.paidAmount) })),
      cashFlowTrend: availableHistory(vault, month, 6, scope).map((item) => ({ month: item.month, income: roundMoney(item.income), spent: roundMoney(item.spent), cardPayments: roundMoney(item.payments) })),
      discretionaryLeaks: detectDiscretionaryLeaks(vault, month, scope),
      fuel: vehicle ? { averageL100km: roundMoney(fuel.average), costPer100km: roundMoney(fuel.costPer100), kmTracked: roundMoney(fuel.kmTracked) } : null,
    },
  };
}

export function ownerMatches(record, scope = "household") {
  if (scope === "household" || !scope) return true;
  const owner = record?.owner || "me";
  if (scope === "partner") return owner === "partner" || owner === "spouse";
  return owner !== "partner" && owner !== "spouse" && owner !== "household";
}

export function salaryVersionOnDate(source, date = todayISO()) {
  const versions = Array.isArray(source?.salaryHistory) ? source.salaryHistory : [];
  return versions
    .filter((item) => !item.effectiveDate || item.effectiveDate <= date)
    .sort((a, b) => String(b.effectiveDate || "").localeCompare(String(a.effectiveDate || "")))[0] || null;
}

export function incomeAmountOnDate(source, date = todayISO()) {
  return number(salaryVersionOnDate(source, date)?.amount ?? source?.amount);
}

export function applyDueSchedules(input, throughDate = todayISO()) {
  const vault = structuredClone(input);
  let changed = false;
  const finalMonth = throughDate.slice(0, 7);
  const scheduledItems = [...vault.incomeSources, ...vault.recurringExpenses];
  let cursorMonth = scheduledItems.reduce(
    (oldest, item) => (item.nextDate && item.nextDate.slice(0, 7) < oldest ? item.nextDate.slice(0, 7) : oldest),
    finalMonth,
  );
  let guard = 0;
  while (cursorMonth <= finalMonth && guard < 240) {
    for (const source of vault.incomeSources.filter((item) => item.active !== false && item.autoPost !== false)) {
      for (const date of occurrencesInMonth(source, cursorMonth).filter((value) => value <= throughDate)) {
        const exists = vault.incomeTransactions.some((item) => item.sourceId === source.id && item.date === date);
        if (exists) continue;
        const amount = incomeAmountOnDate(source, date);
        const savings = Math.max(0, Math.min(amount, amount * (number(source.savingsPercent) / 100)));
        vault.incomeTransactions.unshift({
          id: uid("income"), sourceId: source.id, name: source.name || "Income", owner: source.owner || "me",
          amount, savings, date, source: "schedule", createdAt: new Date().toISOString(),
        });
        vault.settings.bankBalance += amount - savings;
        vault.settings.savingsBalance += savings;
        changed = true;
      }
    }
    for (const recurring of vault.recurringExpenses.filter((item) => item.active !== false && item.autoPost)) {
      for (const date of occurrencesInMonth(recurring, cursorMonth).filter((value) => value <= throughDate)) {
        const exists = vault.expenses.some((item) => item.recurringId === recurring.id && item.date === date);
        if (exists) continue;
        const total = number(recurring.amount);
        vault.expenses.unshift({
          id: uid("expense"), recurringId: recurring.id, store: recurring.name || "Recurring expense",
          date, category: recurring.category || "Other", subtotal: total, tax: 0, total, items: [],
          paymentMethod: recurring.paymentMethod || "bank", cardId: recurring.cardId || "", source: "recurring",
          owner: recurring.owner || "me",
          createdAt: new Date().toISOString(),
        });
        if ((recurring.paymentMethod || "bank") !== "credit") vault.settings.bankBalance -= total;
        changed = true;
      }
    }
    cursorMonth = shiftMonth(cursorMonth, 1);
    guard += 1;
  }
  return { vault, changed };
}

export function monthStats(vault, month, scope = "household") {
  const expenses = vault.expenses.filter((item) => monthKey(item.date) === month && !item.excludeFromSpent && ownerMatches(item, scope));
  const incomeTransactions = vault.incomeTransactions.filter((item) => monthKey(item.date) === month && ownerMatches(item, scope));
  const cardPayments = vault.cardPayments.filter((item) => monthKey(item.date) === month && ownerMatches(item, scope));
  const refunds = (vault.refunds || []).filter((item) => ownerMatches(item, scope));
  const unlinkedRefunds = refunds.filter((item) => !item.originalExpenseId && monthKey(item.effectiveDate || item.date) === month);
  const income = incomeTransactions.reduce((sum, item) => sum + number(item.amount), 0);
  const grossSpent = expenses.reduce((sum, item) => sum + number(item.total), 0);
  const expenseSpend = expenses.reduce((sum, item) => sum + expenseNetAmount(vault, item), 0);
  const unlinkedRefundTotal = unlinkedRefunds.reduce((sum, item) => sum + number(item.amount), 0);
  const spent = Math.max(0, Math.round((expenseSpend - unlinkedRefundTotal) * 100) / 100);
  const payments = cardPayments.reduce((sum, item) => sum + number(item.amount), 0);
  const saved = income - spent;
  const categoryMap = {};
  for (const item of expenses) categoryMap[item.category || "Other"] = (categoryMap[item.category || "Other"] || 0) + expenseNetAmount(vault, item);
  for (const item of unlinkedRefunds) categoryMap[item.category || "Other"] = (categoryMap[item.category || "Other"] || 0) - number(item.amount);
  const categories = Object.entries(categoryMap)
    .filter(([, value]) => value > 0.005)
    .map(([name, value]) => ({ name, value, color: CATEGORY_COLORS[name] || CATEGORY_COLORS.Other, percent: spent > 0 ? (value / spent) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);
  const refundsRecorded = refunds.filter((item) => monthKey(item.date) === month);
  const refundTotal = refundsRecorded.reduce((sum, item) => sum + number(item.amount), 0);
  return { expenses, refunds: refundsRecorded, incomeTransactions, cardPayments, income, grossSpent, refundTotal, spent, saved, payments, categories };
}

export function splitReceived(vault, expenseId) {
  return (vault.splitReimbursements || [])
    .filter((item) => item.expenseId === expenseId)
    .reduce((sum, item) => sum + number(item.amount), 0);
}

export function refundReceived(vault, expenseId) {
  return (vault.refunds || [])
    .filter((item) => item.originalExpenseId === expenseId)
    .reduce((sum, item) => sum + number(item.amount), 0);
}

export function expenseNetAmount(vault, expense) {
  return Math.max(0, number(expense.total) - splitReceived(vault, expense.id) - refundReceived(vault, expense.id));
}

export function expenseRefundStatus(vault, expense) {
  const refunded = refundReceived(vault, expense.id);
  return { refunded, remaining: Math.max(0, number(expense.total) - refunded) };
}

export function expenseSplitStatus(vault, expense) {
  const count = Math.max(0, Math.round(number(expense.split?.count || expense.splitCount)));
  const expected = number(expense.split?.expectedReimbursement) || (count > 1 ? number(expense.total) - number(expense.total) / count : 0);
  const received = splitReceived(vault, expense.id);
  return { count, expected, received, remaining: Math.max(0, expected - received) };
}

export function history(vault, endMonth = currentMonth(), count = 6, scope = "household") {
  return Array.from({ length: count }, (_, index) => {
    const month = shiftMonth(endMonth, index - count + 1);
    return { month, ...monthStats(vault, month, scope) };
  });
}

export function chartStartMonth(vault, fallback = currentMonth()) {
  const configured = monthKey(vault?.settings?.chartStartMonth);
  if (/^\d{4}-\d{2}$/.test(configured)) return configured;
  const created = monthKey(vault?.profile?.createdAt);
  return /^\d{4}-\d{2}$/.test(created) ? created : fallback;
}

export function availableHistory(vault, endMonth = currentMonth(), count = 6, scope = "household") {
  const months = new Set();
  const firstMonth = chartStartMonth(vault, endMonth);
  const collect = (record) => {
    const month = monthKey(record?.date);
    if (/^\d{4}-\d{2}$/.test(month) && month >= firstMonth && month <= endMonth && ownerMatches(record, scope)) months.add(month);
  };
  for (const expense of vault.expenses || []) {
    if (!expense.excludeFromSpent) collect(expense);
  }
  for (const income of vault.incomeTransactions || []) collect(income);
  return [...months]
    .sort()
    .map((month) => ({ month, ...monthStats(vault, month, scope) }))
    .filter((item) => item.income > 0.005 || item.spent > 0.005)
    .slice(-Math.max(1, count));
}

export function cardPaymentMonths(vault, endMonth = currentMonth(), count = 6, scope = "household") {
  const cardIds = new Set((vault.creditCards || []).filter((card) => ownerMatches(card, scope)).map((card) => card.id));
  const firstMonth = chartStartMonth(vault, endMonth);
  return [...new Set((vault.cardPayments || [])
    .filter((payment) => cardIds.has(payment.cardId) && number(payment.amount) > 0.005)
    .map((payment) => monthKey(payment.date))
    .filter((month) => /^\d{4}-\d{2}$/.test(month) && month >= firstMonth && month <= endMonth))]
    .sort()
    .slice(-Math.max(1, count));
}

export function dueCards(vault, month, scope = "household") {
  return vault.creditCards.filter((card) => card.active !== false && ownerMatches(card, scope)).map((card) => {
    const statements = vault.cardStatements.filter((item) => item.cardId === card.id).sort((a, b) => b.statementDate.localeCompare(a.statementDate));
    const statement = statements.find((item) => monthKey(item.dueDate) === month);
    const latest = statements[0];
    const day = Math.min(number(card.dueDay) || 1, daysInMonth(month));
    const dueDate = statement?.dueDate || `${month}-${pad(day)}`;
    const amount = statement ? number(statement.statementBalance) : card.useLastAmountEstimate ? number(latest?.statementBalance) : null;
    const payments = vault.cardPayments.filter((item) =>
      (statement?.id && item.statementId === statement.id) ||
      (item.cardId === card.id && item.dueMonth === month),
    );
    const paidAmount = payments.reduce((sum, item) => sum + number(item.amount), 0);
    const credits = (vault.refunds || []).filter((item) => item.refundMethod === "credit" && item.cardId === card.id && monthKey(item.date) === month);
    const creditAmount = credits.reduce((sum, item) => sum + number(item.amount), 0);
    const paid = amount == null ? paidAmount > 0 : paidAmount >= amount - 0.005;
    return { card, statement, latest, dueDate, amount, payments, payment: payments[0], paidAmount, credits, creditAmount, paid };
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function calendarEvents(vault, month) {
  const events = [];
  for (const source of vault.incomeSources.filter((item) => item.active !== false)) {
    for (const date of occurrencesInMonth(source, month)) {
      events.push({ id: `income-${source.id}-${date}`, date, type: "in", name: source.name || "Income", amount: incomeAmountOnDate(source, date), projected: !vault.incomeTransactions.some((item) => item.sourceId === source.id && item.date === date) });
    }
  }
  for (const item of vault.recurringExpenses.filter((entry) => entry.active !== false)) {
    for (const date of occurrencesInMonth(item, month)) events.push({ id: `out-${item.id}-${date}`, date, type: "out", name: item.name, amount: number(item.amount), projected: !vault.expenses.some((entry) => entry.recurringId === item.id && entry.date === date) });
  }
  for (const item of dueCards(vault, month)) events.push({ id: `card-${item.card.id}-${item.dueDate}`, date: item.dueDate, type: "card", name: `${item.card.bank} ${item.card.name || "card"} due`, amount: item.amount, paid: item.paid });
  for (const card of vault.creditCards.filter((item) => item.active !== false && item.statementDay)) {
    const day = Math.min(number(card.statementDay), daysInMonth(month));
    events.push({ id: `generated-${card.id}-${month}`, date: `${month}-${pad(day)}`, type: "statement", name: `${card.bank} statement generated`, amount: null });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

export function budgetCategoryTotal(vault, category) {
  const items = (vault.budgetItems || []).filter((item) => item.category === category);
  if (items.length) return items.reduce((sum, item) => sum + number(item.amount), 0);
  return number(vault.budgets?.[category]);
}

export function totalBudgetAmount(vault) {
  const categories = new Set([...Object.keys(vault.budgets || {}), ...(vault.budgetItems || []).map((item) => item.category)]);
  return [...categories].reduce((sum, category) => sum + budgetCategoryTotal(vault, category), 0);
}

export function budgetActuals(vault, month, scope = "household") {
  const stats = monthStats(vault, month, scope);
  const categories = new Set([...Object.keys(vault.budgets || {}), ...(vault.budgetItems || []).map((item) => item.category)]);
  return [...categories].map((category) => ({
    category,
    budget: budgetCategoryTotal(vault, category),
    actual: stats.categories.find((entry) => entry.name === category)?.value || 0,
  })).filter((item) => item.budget > 0 || item.actual > 0).sort((a, b) => b.budget - a.budget);
}

export function jointAccountBalance(vault) {
  const opening = number(vault.jointAccount?.openingBalance);
  return (vault.jointTransfers || []).reduce((balance, transfer) => {
    const amount = Math.max(0, number(transfer.amount));
    return balance + (transfer.direction === "from-joint" ? -amount : amount);
  }, opening);
}

export function totalSavingsAllocated(vault, excludeGoalId = "") {
  return (vault.savingsGoals || [])
    .filter((goal) => goal.id !== excludeGoalId)
    .reduce((sum, goal) => sum + Math.max(0, number(goal.allocated)), 0);
}

function dayDistance(first, second) {
  const a = Date.parse(`${first}T12:00:00Z`);
  const b = Date.parse(`${second}T12:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) / 86400000 : Infinity;
}

function merchantWords(value) {
  return new Set(String(value || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((word) => word.length > 2 && !["purchase", "payment", "refund", "credit", "debit", "card"].includes(word)));
}

function merchantOverlap(first, second) {
  const a = merchantWords(first);
  const b = merchantWords(second);
  if (!a.size || !b.size) return 0;
  return [...a].filter((word) => b.has(word)).length / Math.max(a.size, b.size);
}

export function reconcileCardTransactions(vault, cardId, transactions = []) {
  return transactions.map((transaction) => {
    const direction = transaction.direction === "credit" ? "credit" : "debit";
    const source = direction === "credit" ? (vault.refunds || []) : vault.expenses;
    const candidates = source.filter((record) => {
      if (Math.abs(number(record.amount ?? record.total) - number(transaction.amount)) > 0.02) return false;
      if (dayDistance(record.date, transaction.date) > 3) return false;
      if (record.cardId && cardId && record.cardId !== cardId) return false;
      if (direction === "credit") return record.refundMethod === "credit";
      return record.paymentMethod === "credit";
    }).map((record) => ({ record, score: merchantOverlap(transaction.description, record.store) * 10 - dayDistance(record.date, transaction.date) }));
    candidates.sort((a, b) => b.score - a.score);
    const match = candidates.length === 1 || (candidates[0] && candidates[0].score > (candidates[1]?.score ?? -Infinity)) ? candidates[0]?.record : null;
    return {
      id: transaction.id || uid("statement-transaction"),
      date: transaction.date || "",
      description: transaction.description || "Card transaction",
      amount: Math.abs(number(transaction.amount)),
      direction,
      status: match ? "matched" : "unmatched",
      matchedRecordId: match?.id || "",
    };
  });
}

export function unmatchedStatementTransactions(vault) {
  return vault.cardStatements.flatMap((statement) => (statement.transactions || [])
    .filter((transaction) => transaction.status === "unmatched")
    .map((transaction) => ({ ...transaction, statementId: statement.id, cardId: statement.cardId, statementDate: statement.statementDate }))
  ).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export function fuelMetrics(vault, vehicleId) {
  const entries = vault.fuelEntries.filter((item) => !vehicleId || item.vehicleId === vehicleId).sort((a, b) => a.odometer - b.odometer || a.date.localeCompare(b.date));
  const trips = [];
  for (let index = 1; index < entries.length; index += 1) {
    const previous = entries[index - 1];
    const current = entries[index];
    const distance = number(current.odometer) - number(previous.odometer);
    const litres = number(current.litres);
    if (distance > 0 && litres > 0) {
      const priorPricePerLitre = number(previous.litres) > 0 ? number(previous.cost) / number(previous.litres) : number(current.cost) / litres;
      trips.push({
        ...current,
        distance,
        economy: (litres / distance) * 100,
        costPer100: litres * priorPricePerLitre / distance * 100,
        sourceStation: previous.station || "Unknown",
        sourceOctane: previous.octane || "Regular",
      });
    }
  }
  const average = trips.length ? trips.reduce((sum, item) => sum + item.economy, 0) / trips.length : 0;
  const costPer100 = trips.length ? trips.reduce((sum, item) => sum + item.costPer100, 0) / trips.length : 0;
  const kmTracked = trips.reduce((sum, item) => sum + item.distance, 0);
  const stationMap = {};
  for (const trip of trips) {
    const key = `${trip.sourceStation || "Unknown"}|${trip.sourceOctane || "Regular"}`;
    (stationMap[key] ||= []).push(trip.economy);
  }
  const stations = Object.entries(stationMap).map(([name, values]) => ({ name, average: values.reduce((a, b) => a + b, 0) / values.length, fills: values.length })).sort((a, b) => a.average - b.average);
  return { entries, trips, average, costPer100, kmTracked, bestStation: stations.find((item) => item.fills >= 2) || stations[0] || null };
}

const PRICE_NAME_STOP_WORDS = new Set(["fresh", "organic", "original", "classic", "premium", "large", "medium", "small", "size"]);

function productTokens(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\b\d+(?:\.\d+)?\s*[x\u00d7]\s*\d+(?:\.\d+)?\s*(?:kg|g|lb|lbs|l|ml|pack|pk)\b/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:kg|g|lb|lbs|l|ml|pack|pk)\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.length > 3 && token.endsWith("s") && !token.endsWith("ss") ? token.slice(0, -1) : token)
    .filter((token) => !PRICE_NAME_STOP_WORDS.has(token));
}

function tokenSimilarity(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  const intersection = [...a].filter((token) => b.has(token)).length;
  const union = new Set([...a, ...b]).size;
  return union ? intersection / union : 0;
}

function packageQuantity(item) {
  const unitValue = String(item.unit || "ea").toLowerCase();
  const rawQuantity = number(item.qty) || 0;
  const name = String(item.name || "").toLowerCase();
  const multi = name.match(/(\d+(?:\.\d+)?)\s*[x\u00d7]\s*(\d+(?:\.\d+)?)\s*(kg|g|lb|lbs|l|ml)\b/i);
  const single = name.match(/\b(\d+(?:\.\d+)?)\s*(kg|g|lb|lbs|l|ml)\b/i);
  let quantity = rawQuantity || 1;
  let unit = unitValue;
  if ((!rawQuantity || (rawQuantity === 1 && unitValue === "ea")) && multi) {
    quantity = number(multi[1]) * number(multi[2]);
    unit = multi[3].toLowerCase();
  } else if ((!rawQuantity || (rawQuantity === 1 && unitValue === "ea")) && single) {
    quantity = number(single[1]);
    unit = single[2].toLowerCase();
  }
  if (["lbs", "pound", "pounds"].includes(unit)) unit = "lb";
  if (unit === "g") return { quantity: quantity / 1000, unit: "kg" };
  if (unit === "lb") return { quantity: quantity * 0.453592, unit: "kg" };
  if (unit === "ml") return { quantity: quantity / 1000, unit: "L" };
  if (unit === "l") return { quantity, unit: "L" };
  return { quantity, unit: unit === "each" ? "ea" : unit };
}

function daysSince(value) {
  const stamp = new Date(`${value}T12:00:00`).getTime();
  return Number.isFinite(stamp) ? Math.max(0, Math.floor((Date.now() - stamp) / 86400000)) : Infinity;
}

export function priceComparisons(vault, category = "All") {
  const groups = [];
  for (const expense of vault.expenses) {
    if (category !== "All" && expense.category !== category) continue;
    for (const item of expense.items || []) {
      const tokens = productTokens(item.name);
      const lineTotal = number(item.lineTotal);
      const normalized = packageQuantity(item);
      if (!tokens.length || lineTotal <= 0 || normalized.quantity <= 0) continue;
      const exactKey = tokens.slice().sort().join(" ");
      const candidate = groups.find((group) => group.category === expense.category && group.unit === normalized.unit
        && (group.key === exactKey || tokenSimilarity(group.tokens, tokens) >= 0.66));
      const group = candidate || { key: exactKey, tokens, name: item.name, unit: normalized.unit, category: expense.category, observations: [] };
      if (!candidate) groups.push(group);
      group.observations.push({
        store: expense.store?.trim() || "Unknown store",
        price: lineTotal / normalized.quantity,
        date: expense.date,
        itemName: item.name,
        matchScore: group.key === exactKey ? 1 : tokenSimilarity(group.tokens, tokens),
      });
    }
  }
  return groups.map((product) => {
    const latestByStore = {};
    for (const observation of product.observations) {
      const storeKey = observation.store.toLowerCase();
      const current = latestByStore[storeKey];
      if (!current || observation.date > current.date) latestByStore[storeKey] = observation;
    }
    const stores = Object.values(latestByStore).sort((a, b) => a.price - b.price);
    const savings = stores.length > 1 ? stores.at(-1).price - stores[0].price : 0;
    const best = stores[0];
    const oldestMatch = product.observations.reduce((score, item) => Math.min(score, item.matchScore), 1);
    const confidence = stores.length >= 3 && oldestMatch >= 0.8 ? "high" : oldestMatch >= 0.66 ? "medium" : "low";
    return {
      ...product,
      stores,
      savings,
      savingsPercent: best && stores.length > 1 ? (savings / stores.at(-1).price) * 100 : 0,
      sampleCount: product.observations.length,
      lastSeen: stores.reduce((latest, item) => item.date > latest ? item.date : latest, ""),
      stale: best ? daysSince(best.date) > 90 : true,
      confidence,
    };
  }).filter((item) => item.stores.length > 1).sort((a, b) => b.savingsPercent - a.savingsPercent || b.sampleCount - a.sampleCount);
}

export function localInsights(vault, month, scope = "household") {
  const current = monthStats(vault, month, scope);
  const previous = monthStats(vault, shiftMonth(month, -1), scope);
  const output = [];
  const top = current.categories[0];
  if (top) output.push(`${top.name} is your largest category at ${Math.round(top.percent)}% of recorded spending.`);
  if (previous.spent > 0) {
    const delta = ((current.spent - previous.spent) / previous.spent) * 100;
    output.push(`Spending is ${Math.abs(Math.round(delta))}% ${delta >= 0 ? "higher" : "lower"} than last month.`);
  }
  if (current.income > 0) output.push(`Your current pace leaves ${Math.round((current.saved / current.income) * 100)}% of income after expenses.`);
  const backupAge = vault.settings.lastExternalBackupAt ? (Date.now() - new Date(vault.settings.lastExternalBackupAt).getTime()) / 86400000 : Infinity;
  if (backupAge >= (number(vault.settings.backupReminderDays) || 14)) output.push("An encrypted external backup is due. Save one to Files from Settings.");
  if (!output.length) output.push("Add income and expenses to build private on-device insights.");
  return output.slice(0, 3);
}
