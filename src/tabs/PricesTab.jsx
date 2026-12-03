import { useMemo, useState } from "react";
import { CATEGORIES } from "../data/defaults.js";
import { priceComparisons } from "../lib/finance.js";
import { money } from "../lib/format.js";
import { Card, CardHeader, EmptyState, Field, Icon, Select } from "../components/ui.jsx";

function confidenceLabel(item) {
  if (item.stale) return "Needs a newer receipt";
  if (item.confidence === "high") return "Strong match";
  if (item.confidence === "medium") return "Likely match";
  return "Review match";
}

export default function PricesTab({ vault }) {
  const [category, setCategory] = useState("All");
  const comparisons = useMemo(() => priceComparisons(vault, category), [vault, category]);
  const availableCategories = useMemo(() => ["All", ...CATEGORIES.filter((name) => vault.expenses.some((expense) => expense.category === name && expense.items?.length))], [vault.expenses]);
  const largestGap = comparisons.reduce((best, item) => Math.max(best, item.savingsPercent), 0);
  return (
    <>
      <Card className="price-overview">
        <CardHeader label="Price memory" title="Best prices from your receipts" helper="Lakshmi compares normalized package prices. No store account or internet lookup is used." />
        <div className="metric-grid">
          <div className="metric-tile in"><div className="label">Comparable items</div><div className="metric-value">{comparisons.length}</div><div className="helper">across 2+ stores</div></div>
          <div className="metric-tile"><div className="label">Largest price gap</div><div className="metric-value">{Math.round(largestGap)}%</div><div className="helper">between recorded stores</div></div>
        </div>
        <Field label="Category"><Select value={category} onChange={(event) => setCategory(event.target.value)}>{availableCategories.map((value) => <option value={value} key={value}>{value}</option>)}</Select></Field>
      </Card>

      {comparisons.length ? (
        <Card>
          <CardHeader label="Recommendations" helper="Open an item to compare every recorded store" />
          <div className="price-list">
            {comparisons.map((item) => (
              <details className="price-result" key={`${item.name}-${item.unit}`}>
                <summary>
                  <span className="icon-box"><Icon name="prices" /></span>
                  <span className="price-result-copy"><strong>{item.name}</strong><small>{item.category} · {confidenceLabel(item)} · {item.sampleCount} receipt line{item.sampleCount === 1 ? "" : "s"}</small></span>
                  <span className="price-result-value"><strong>{money(item.stores[0].price)} / {item.unit}</strong><small>save {Math.round(item.savingsPercent)}%</small></span>
                  <Icon name="chevron-down" />
                </summary>
                <div className="price-result-body">
                  {item.stores.map((store, index) => (
                    <div className="row with-icon" key={store.store}>
                      <span className="icon-box" style={{ color: index === 0 ? "var(--inflow)" : undefined }}><Icon name={index === 0 ? "check" : "prices"} /></span>
                      <span><strong>{store.store}</strong><br /><span className="helper">{store.itemName} · seen {store.date}</span></span>
                      <strong className={`money ${index === 0 ? "text-in" : ""}`}>{money(store.price)} / {item.unit}</strong>
                    </div>
                  ))}
                  <div className="privacy-note">A recommendation becomes stronger when the product, unit, and recent receipts agree. Verify shelf prices before buying.</div>
                </div>
              </details>
            ))}
          </div>
        </Card>
      ) : <Card><EmptyState icon="prices" title="No reliable comparison yet" helper="Save itemized receipts from at least two stores. Lakshmi will normalize kg, litre, pound, and package sizes automatically." /></Card>}
    </>
  );
}
