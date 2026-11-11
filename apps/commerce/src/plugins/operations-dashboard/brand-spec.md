# Operations extension design contract

This extends the native Vendure React Dashboard. Its existing navigation, typography, light/dark theme, spacing, form controls and semantic colors remain authoritative.

- Audience: store owner, support and operations staff on desktop or mobile.
- Visual variance: 2/10; motion: 1/10; information density: 6/10; asset dependence: 1/10; brand fidelity: 7/10.
- Composition: one neutral KPI strip, operational exceptions, recent order table and actionable returns. No illustrative graphs or invented metrics.
- Brand: Angels & Demons is identified in the local-store context. Existing source logo remains at [monogram.svg](../../../../../dist/preview/brand/monogram.svg); this extension does not replace native admin chrome with a second brand system.
- States: loading, empty, denied, failed refresh, stale data, saving and successful changes. Test email content is explicit opt-in and remains outside persistent query storage.
- Monetary values come from server aggregates, are currency-aware and are labeled as simulator captures/refunds rather than commercial revenue.

Local review route: `http://127.0.0.1:3002/dashboard/operations`.
