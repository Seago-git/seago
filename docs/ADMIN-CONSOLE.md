# Admin console: code map

The admin console is `admin.html`, served by GitHub Pages like the rest of the
website. It is plain ES5 JavaScript with no build step: edit a file, merge, done.

The backend (`api.seago.in`) lives in the private `Seago-git/seago-api`
repository. Overall project status, decisions and next steps are in
`docs/PROJECT-STATUS.md` there.

## Files

| File | Purpose |
|---|---|
| `admin.html` | Page shell: login form, collapsible left menu, top bar, script tags |
| `css/admin.css` | Console theme, left menu, website-editor screens |
| `css/workspace.css` | CRM + Inventory screens (`ws-` classes) |
| `js/admin-store.js` | `SeagoStore`: localStorage (`seago_admin_v1:` prefix) + IndexedDB files; `KNOWN_COLLECTIONS` = what Export & Backups saves |
| `js/admin-seed.js` | Starting website catalogue (motors, battery packs, boats, pages …) |
| `js/admin.js` | Login, routing (`#/root/action/id`), left-menu groups and counters, command palette (Ctrl K), website editors |
| `js/ws/ws-core.js` | `SeagoWS`: shared UI kit (elements, modals, tables, CSV import/export, dates, ₹ formatting, icons) |
| `js/crm/crm-data.js` | `SeagoCrmData`: CRM data and rules (leads, customers, follow-ups, conversations, team) |
| `js/crm/crm-views.js` | `SeagoCRM`: CRM screens |
| `js/inventory/inv-data.js` | `SeagoInvData`: items, locations, stock movements, serial numbers |
| `js/inventory/inv-views.js` | `SeagoInventory`: inventory screens; also the dashboard "Business snapshot" |

## Routes

| Route | Screen |
|---|---|
| `#/dashboard` | Business snapshot + website pages |
| `#/crm/overview` | CRM overview |
| `#/crm/leads`, `#/crm/leads/<id>` | Leads (table / board), lead page |
| `#/crm/customers`, `#/crm/customers/<id>` | Customers, customer page |
| `#/crm/followups` | Follow-ups (old link `#/crm/tasks` still works) |
| `#/crm/inbox[/<customerId>]` | Conversations log |
| `#/crm/integrations` | Lead sources |
| `#/crm/team` | Sales team (under Settings in the menu) |
| `#/inventory/overview` | Inventory overview |
| `#/inventory/items`, `#/inventory/items/<id>` | Items & stock, item page |
| `#/inventory/movements` | Stock movements |
| `#/inventory/serials` | Serial numbers |
| `#/inventory/locations` | Locations |
| `#/pages/*`, `#/motors/*`, `#/site-settings`, `#/data` | Website editors, settings, backups |

## Data (browser storage for now)

All keys start with `seago_admin_v1:`.

| Collection | Holds |
|---|---|
| `crm_leads` | Enquiries; `activity[]` timeline; stage `new → contacted → qualified → quotation → negotiation → won / lost` |
| `crm_contacts` | Customers (matched to leads by phone or email) |
| `crm_tasks` | Follow-ups (name kept from the old CRM) |
| `crm_conversations` | Logged messages per customer (nothing is sent) |
| `crm_team` | People leads can be assigned to |
| `inv_items` | Products and parts |
| `inv_locations` | Warehouses / showroom / workshop |
| `inv_movements` | `in`, `out`, `transfer`, `adjust`; **stock = sum of movements** |
| `inv_serials` | One record per serial-numbered unit |

The data files are the only code that touches storage. To move to the
server, change `crm-data.js` and `inv-data.js` to call `api.seago.in` and keep
their function names; the screens stay as they are.

## Rules for this public repository

- No server names, passwords, tokens or API keys in this repo.
- Messaging and ad-platform credentials live only on the server.
- Keep the honest wording: say clearly when data is browser-only or a channel is not connected yet.
