# Lakshmi 9.1.0

This release simplifies the high-frequency workflows and upgrades the deterministic finance logic without changing the encrypted-vault format.

## What changed

- Expense capture now uses one clear card for Camera, Photo/PDF, Manual, and Refund entry.
- Companion profiles retain Expense and Card capture while household transfer is presented as one encrypted update.
- Recovery, re-invitation, installation, and joint-balance tools are moved behind progressive disclosure.
- Price Memory now normalizes kg, g, lb, litre, ml, and package sizes, then uses product-token similarity instead of exact receipt text.
- Price results show match confidence, freshness, source receipt count, and expandable store history.
- Canadian salary estimates support selectable 2026 and 2027 payroll parameters, province names, tax-year history, effective deductions, and annual take-home.
- First-run salary setup now follows the selected country: Canadian profiles use annual salary and province, while Indian profiles record take-home pay per deposit.
- Quebec 2027 uses published 2027 federal, QPP, EI, and QPIP parameters with the 2026 Quebec provincial table until Revenu Quebec publishes its 2027 source-deduction table.
- The PWA manifest and versioned home-screen icons remain at the deployment root so GitHub Pages installation resolves correctly.
- PDF.js was upgraded to 6.5.438 to remove the production security advisory affecting malicious PDF files.

## Existing data

- Existing profiles, expenses, cards, payslips, encrypted documents, backups, and household update files remain compatible.
- Existing salary records without a tax year use the current supported year when opened and save that year on the next edit.
- No profile reset or backup conversion is required.

## Intentional boundaries

- Price Memory is an offline recommendation from the user's own itemized receipts, not a live store-price feed.
- Household updates remain user-initiated encrypted files. Automatic background sync would require a trusted relay or backend.
- Payroll results are planning estimates. A real payslip remains the source of truth, especially for employer-specific taxable benefits and credits.
- Indian salary planning remains payslip/take-home based rather than presenting an incomplete Canadian-style deduction estimate.

## Verification

- `npm test`: 51 tests passing.
- `npm run build`: GitHub Pages and offline service-worker verification passing.
- `npm audit --omit=dev`: zero production vulnerabilities.
