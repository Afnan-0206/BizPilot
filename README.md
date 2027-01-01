# BizPilot AI

BizPilot is a small-business workspace that turns customer messages into draft quotations, invoices and replies. It is designed for service businesses that need a quick way to interpret a request, match it against a product catalog, check stock and prepare a professional response.

## What you can do

- Paste a customer message and classify it as a quote, invoice, policy question, follow-up or unclear request.
- Inspect a five-stage pipeline that extracts the request, matches catalog items and drafts a response.
- Review item quantities, prices, taxes, discounts and inventory notes.
- Preview or download a PDF document and open a pre-filled WhatsApp reply.
- View demonstration inventory, interaction logs and pipeline statistics.
- Switch between English, Kannada and Hindi customer-facing replies.

The included electronics/security catalog is demo data. Quote and invoice output is a draft that should be checked against your own records before relying on it.

## Try it locally

Use a currently supported Node.js version compatible with Vite 8 and npm. Open two terminals:

```sh
# Terminal 1
cd backend
npm ci
npm start
```

```sh
# Terminal 2
cd frontend
npm ci
npm run dev
```

Open **http://localhost:5173**. Backend health is available at **http://localhost:3001/health**.

Start without an AI key for rule-based demo behavior, or copy `backend/.env.example` to `backend/.env` and set your own Gemini API key to enable live AI assistance. Keep credentials out of the repository. Windows users can also inspect and run [start.bat](start.bat).

Try a sample request: `Need quote for 3 CCTV cameras with installation`.

## How the pipeline works

| Step | Purpose |
| --- | --- |
| Intake | Identify intent and extract entities |
| Context | Match products and business context |
| Generation | Draft structured document and reply |
| Approval | Simulate high-value/stock-shortfall routing |
| Review | Check the draft and request one regeneration when needed |

The backend uses Express and Gemini with rule-based fallbacks; the frontend uses React, Vite, Tailwind and jsPDF.

- [backend/server.js](backend/server.js): pipeline and statistics API.
- [backend/agents/](backend/agents/): stage implementations.
- [backend/data/seed.json](backend/data/seed.json): demonstration catalog.
- [backend/lib/store.js](backend/lib/store.js): in-memory inventory and visit state.
- [frontend/src/components/DocumentPreview.jsx](frontend/src/components/DocumentPreview.jsx): document preview/download.

## Verify a change

```sh
node --test backend/test/draft-stock.test.js
npm run lint --prefix frontend
npm run build --prefix frontend
```

For a local smoke test, enter a sample quote, inspect pipeline steps and document totals, and download the draft PDF. The stock regression exercises the local mock HTTP API; broader end-to-end coverage remains incomplete. No customer or paid provider account should be required for the rule-based workflow.

## Current limits

- Owner approvals in the current prototype are simulated, not actual authorizations.
- Inventory and customer visits are held in process memory and reset when the backend restarts.
- Draft creation no longer deducts stock or records a sale; it records draft stock checks only. A real authenticated and idempotent order-confirmation workflow is not implemented yet. See [the order commit roadmap](https://github.com/Afnan-0206/BizPilot/issues/1).
- Generated financial documents and customer replies need human review. The demo does not send WhatsApp messages by itself.
- Do not enter real customer information into an unsecured demonstration deployment.

The next goal is a reliable draft-to-confirmed-order workflow with persistent, business-scoped records and deterministic financial validation.

### Optional order confirmation (single server, seed catalog)

Quote and invoice previews are drafts; no stock or purchase-history mutation occurs. Approval routing labels an invoice pending or ready, not owner-approved. Browser inventory is a separate demo and is never committed through the server order route.

To try actual order confirmation **locally** with the seed catalog, set `ORDER_LEDGER_PATH` to a private file outside the repository and `ORDER_OWNER_TOKEN` to a random secret of at least 24 characters on the backend. Restart the server and select “Use server inventory for owner-confirmed invoices” in Copilot. Review the draft, enter the owner token (not stored by the UI), approve if pending, then explicitly confirm. Only reviewed, approved server-catalog invoices commit stock. A quote or failed review cannot be confirmed, denial does not deduct stock, and retrying a confirmed document returns the existing result. Every stock change and order status persist together in one atomic file rewrite. Use one backend process on a persistent local filesystem; do not share the ledger across replicas or treat it as a production multi-tenant accounting system. No order confirmation or real data is enabled by default.

Run the offline tests: `node --test backend/test/*.test.js` after installing backend dependencies.
