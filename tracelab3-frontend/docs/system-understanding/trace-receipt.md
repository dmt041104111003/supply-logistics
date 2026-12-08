# Trace-only receipts

New single receipts retain the farmer, facility, item, quantity, date, lot identifier and evidence, without submitting monetary fields. Backend purchase-order quantity and evidence handling is unchanged; an unpriced receipt has no calculated cost, paid amount or balance. A monetary deduction without a unit price is rejected.

Previously priced receipts remain editable with their historical values. An unset organization or receipt currency is not a mandatory field. The demo fixture inserts a new unpriced lot only if the demo lot does not already exist; it does not modify existing rows.

Bulk purchase, payment and quote workflows are not migrated by this change. No schema change or data backfill is required for single receipts because these fields are nullable.
