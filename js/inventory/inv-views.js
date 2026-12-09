/**
 * Seagö inventory screens.
 * Routes (handled by admin.js → SeagoInventory.render):
 *   #/inventory/overview · #/inventory/items[/id] · #/inventory/movements
 *   #/inventory/serials · #/inventory/locations
 * Also provides SeagoWS.renderSnapshot for the dashboard.
 */
(function (global) {
  "use strict";

  var WS = global.SeagoWS;
  var I = global.SeagoInvData;
  var el = WS.el;

  var ui = { q: "", cat: "all", status: "all", mvType: "all", mvItem: "all", mvQ: "", snQ: "", snStatus: "all" };
  var current = { action: "", id: "" };

  function mount(node) {
    var r = document.getElementById("page-root");
    if (!r) return;
    r.innerHTML = "";
    r.appendChild(node);
  }

  function rerender() { render(current.action, current.id, true); }
  function go(hash) { if (location.hash === hash) rerender(); else location.hash = hash; }

  function qtyText(q, unit) { return WS.num(q) + " " + (unit || "pcs"); }

  function statusBadge(item, qty) {
    if (item.active === false) return WS.badge("Inactive", "muted");
    var s = I.stockStatus(item, qty);
    return WS.badge(s.label, s.tone);
  }

  function moveBadge(type) {
    var m = I.moveMeta(type);
    return el("span", { className: "ws-badge ws-badge--" + m.tone, html: WS.icon(m.icon, 12) + "<span>" + WS.esc(m.label) + "</span>" });
  }

  function itemCell(item) {
    var wrap = el("div", { className: "ws-item-cell" });
    wrap.appendChild(el("a", { href: "#/inventory/items/" + item.id, className: "ws-person__name", text: item.name }));
    wrap.appendChild(el("span", { className: "ws-person__sub", text: item.sku + " · " + I.categoryLabel(item.category) }));
    return wrap;
  }

  function signedQty(m, item) {
    var q = Number(m.qty);
    var unit = item ? item.unit : "";
    if (m.type === "in") return el("span", { className: "ws-qty ws-qty--in", text: "+" + WS.num(q) + " " + unit });
    if (m.type === "out") return el("span", { className: "ws-qty ws-qty--out", text: "−" + WS.num(q) + " " + unit });
    if (m.type === "adjust") return el("span", { className: "ws-qty " + (q < 0 ? "ws-qty--out" : "ws-qty--in"), text: (q < 0 ? "−" : "+") + WS.num(Math.abs(q)) + " " + unit });
    return el("span", { className: "ws-qty", text: WS.num(q) + " " + unit });
  }

  function routeText(m) {
    if (m.type === "in") return "→ " + I.locationName(m.to_location_id);
    if (m.type === "out") return I.locationName(m.from_location_id) + " →";
    if (m.type === "transfer") return I.locationName(m.from_location_id) + " → " + I.locationName(m.to_location_id);
    return I.locationName(m.location_id);
  }

  function activeItems() {
    return I.items().filter(function (i) { return i.active !== false; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  function storageNotice() {
    return WS.notice("Inventory is saved in this browser only, for now. Keep a copy with Settings → Export & Backups. It moves to the Seagö server in a later phase.", "info", "lock");
  }

  // ======================================================================
  // MODALS
  // ======================================================================
  function openItemModal(existing, onDone) {
    var it = existing || {};
    var catSel = WS.select("category", I.CATEGORIES.map(function (c) { return [c.key, c.label]; }), it.category || "spare");
    var skuInput = WS.input("sku", it.sku || I.nextSku(it.category || "spare"), { placeholder: "Unique code", autocomplete: "off" });
    var skuTouched = !!existing;
    skuInput.addEventListener("input", function () { skuTouched = true; });
    catSel.addEventListener("change", function () { if (!skuTouched) skuInput.value = I.nextSku(catSel.value); });
    var serialCheck = el("input", { type: "checkbox", name: "track_serials", className: "ws-check", id: "f_track" });
    serialCheck.checked = existing ? !!it.track_serials : false;
    var hasMoves = existing && I.movements().some(function (m) { return m.item_id === it.id; });
    if (hasMoves) serialCheck.disabled = true;
    var activeCheck = el("input", { type: "checkbox", name: "active", className: "ws-check", id: "f_active" });
    activeCheck.checked = it.active !== false;

    WS.modal({
      title: existing ? "Edit item" : "Add item",
      size: "lg",
      body: [
        WS.formGrid([
          WS.field("Item name", WS.input("name", it.name, { placeholder: "e.g. Seagö 10 HP outboard, Propeller 3-blade" }), { required: true, full: true }),
          WS.field("Category", catSel),
          WS.field("SKU / item code", skuInput, { required: true }),
          WS.field("Unit", WS.select("unit", I.UNITS.map(function (u) { return [u, u]; }), it.unit || "pcs")),
          WS.field("Reorder level", WS.input("reorder_level", it.reorder_level === undefined ? "" : it.reorder_level, { type: "number", min: "0", placeholder: "Warn at or below" }), { hint: "Shown as Low stock at or below this number." })
        ], 2),
        el("h4", { className: "ws-form-section", text: "Pricing & tax" }),
        WS.formGrid([
          WS.field("Cost price (₹)", WS.input("cost_price", it.cost_price, { type: "number", min: "0", step: "0.01" })),
          WS.field("Selling price (₹)", WS.input("sale_price", it.sale_price, { type: "number", min: "0", step: "0.01" })),
          WS.field("HSN code", WS.input("hsn", it.hsn, { placeholder: "e.g. 8407", maxlength: "8" })),
          WS.field("GST rate", WS.select("gst_rate", I.GST_RATES.map(function (g) { return [g, g + "%"]; }), it.gst_rate || "18"))
        ], 2),
        WS.formGrid([WS.field("Description", WS.textarea("description", it.description, { rows: 2 }), { full: true })], 1),
        el("div", { className: "ws-inline-check" }, [serialCheck, el("label", { "for": "f_track", text: "Track serial numbers (one record per unit: motors, battery packs, boats)" })]),
        hasMoves ? el("p", { className: "ws-hint", text: "Serial tracking can't be changed once stock has moved." }) : null,
        existing ? el("div", { className: "ws-inline-check" }, [activeCheck, el("label", { "for": "f_active", text: "Active (inactive items are hidden from pick lists)" })]) : null
      ],
      submitLabel: existing ? "Save changes" : "Add item",
      onSubmit: function (v) {
        if (!v.name) return "Enter the item name.";
        if (!v.sku) return "Enter an SKU.";
        if (I.skuExists(v.sku, it.id)) return "SKU " + v.sku + " is already used by another item.";
        if (v.hsn && !/^\d{4,8}$/.test(v.hsn)) return "HSN codes are 4 to 8 digits.";
        v.id = it.id;
        if (hasMoves) delete v.track_serials;
        if (!existing) delete v.active;
        var saved = I.saveItem(v);
        WS.toast(existing ? "Item updated" : "Item added: " + saved.name, "success");
        if (onDone) onDone(saved); else go("#/inventory/items/" + saved.id);
      }
    });
  }

  function openCatalogueImport() {
    var cands = I.catalogueCandidates();
    if (!cands.length) {
      WS.toast("Every website product is already in inventory", "info");
      return;
    }
    var list = el("div", { className: "ws-checklist" });
    cands.forEach(function (c, idx) {
      var id = "cat_" + idx;
      var cb = el("input", { type: "checkbox", className: "ws-check", id: id, value: c.source_ref, name: "ref_" + idx });
      cb.checked = true;
      list.appendChild(el("label", { className: "ws-checklist__row", "for": id }, [cb, el("span", { className: "ws-checklist__text" }, [el("strong", { text: c.name }), el("small", { text: I.categoryLabel(c.category) + (c.description ? " · " + c.description : "") })])]));
    });
    WS.modal({
      title: "Import from website catalogue",
      subtitle: "Creates inventory items for products listed on the website, with serial tracking on. You can edit prices and SKUs afterwards.",
      size: "md",
      body: list,
      submitLabel: "Import selected",
      onSubmit: function () {
        var refs = [];
        var boxes = list.querySelectorAll("input:checked");
        for (var i = 0; i < boxes.length; i++) refs.push(boxes[i].value);
        if (!refs.length) return "Tick at least one product.";
        var n = I.importCatalogue(refs);
        WS.toast(n + " items added to inventory", "success");
        go("#/inventory/items");
      }
    });
  }

  function openLocationModal(existing) {
    var l = existing || {};
    var def = el("input", { type: "checkbox", name: "is_default", className: "ws-check", id: "f_isdef" });
    def.checked = !!l.is_default;
    WS.modal({
      title: existing ? "Edit location" : "Add location",
      size: "md",
      body: [
        WS.formGrid([
          WS.field("Name", WS.input("name", l.name, { placeholder: "e.g. Kochi warehouse" }), { required: true }),
          WS.field("Type", WS.select("type", I.LOCATION_TYPES.map(function (t) { return [t.key, t.label]; }), l.type || "warehouse")),
          WS.field("Address", WS.textarea("address", l.address, { rows: 2 }), { full: true })
        ]),
        el("div", { className: "ws-inline-check" }, [def, el("label", { "for": "f_isdef", text: "Default location for new stock" })])
      ],
      onSubmit: function (v) {
        if (!v.name) return "Enter a name.";
        var clash = I.locations().filter(function (x) { return x.name.toLowerCase() === v.name.toLowerCase() && x.id !== l.id; })[0];
        if (clash) return "A location with this name already exists.";
        v.id = l.id;
        I.saveLocation(v);
        WS.toast(existing ? "Location updated" : "Location added", "success");
        rerender();
      }
    });
  }

  // type: in | out | transfer | adjust
  function openMovementModal(type, itemId) {
    var items = activeItems();
    if (!items.length) {
      WS.toast("Add an item first", "info");
      return;
    }
    var m = I.moveMeta(type);
    var locs = I.locations();
    var locOpts = locs.map(function (l) { return [l.id, l.name]; });
    var def = I.defaultLocation();
    var itemSel = WS.select("item_id", items.map(function (i) { return [i.id, i.name + " (" + i.sku + ")"]; }), itemId || items[0].id);
    var fromSel = WS.select("from_location_id", locOpts, def.id);
    var toSel = WS.select("to_location_id", locOpts, type === "transfer" ? (locs[1] ? locs[1].id : def.id) : def.id);
    var atSel = WS.select("location_id", locOpts, def.id);
    var qtyInput = WS.input("qty", type === "adjust" ? "" : "1", { type: "number", step: "1", min: type === "adjust" ? null : "1", placeholder: type === "adjust" ? "e.g. -1 or 2" : "" });
    var availHint = el("div", { className: "ws-hint ws-avail" });
    var serialHost = el("div", { className: "ws-serial-host" });
    var reasons = type === "in" ? I.IN_REASONS : type === "out" ? I.OUT_REASONS : type === "adjust" ? I.ADJUST_REASONS : null;

    var partyList = el("datalist", { id: "dlParties" });
    var names = {};
    if (global.SeagoCrmData) global.SeagoCrmData.contacts().forEach(function (c) { var n = c.company || c.name; if (n && !names[n]) { names[n] = true; partyList.appendChild(el("option", { value: n })); } });
    I.movements().forEach(function (mv) { if (mv.party && !names[mv.party]) { names[mv.party] = true; partyList.appendChild(el("option", { value: mv.party })); } });

    var fields = [WS.field("Item", itemSel, { required: true, full: true })];
    if (type === "in") fields.push(WS.field("Receive into", toSel, { required: true }));
    if (type === "out") fields.push(WS.field("Take from", fromSel, { required: true }));
    if (type === "transfer") { fields.push(WS.field("From", fromSel, { required: true })); fields.push(WS.field("To", toSel, { required: true })); }
    if (type === "adjust") fields.push(WS.field("Location", atSel, { required: true }));
    fields.push(WS.field(type === "adjust" ? "Change (+ add / − remove)" : "Quantity", qtyInput, { required: true }));
    fields.push(WS.field("Date", WS.input("date", WS.today(), { type: "date" })));
    if (reasons) fields.push(WS.field("Reason", WS.select("reason", reasons.map(function (r) { return [r, r]; }), reasons[0])));
    if (type === "in" || type === "out") {
      var partyInput = WS.input("party", "", { list: "dlParties", placeholder: type === "in" ? "Supplier name" : "Customer name" });
      fields.push(WS.field(type === "in" ? "Supplier" : "Customer", el("div", null, [partyInput, partyList])));
      partyInput.id = "f_party";
      fields.push(WS.field(type === "in" ? "Bill / PO number" : "Invoice / challan number", WS.input("reference", "")));
    } else {
      fields.push(WS.field("Reference", WS.input("reference", "", { placeholder: "Optional" })));
    }
    if (type === "in") fields.push(WS.field("Unit cost (₹)", WS.input("unit_cost", "", { type: "number", min: "0", step: "0.01", placeholder: "For stock value" })));
    fields.push(WS.field("Note", WS.textarea("note", "", { rows: 2 }), { full: true }));

    var dlg = WS.modal({
      title: m.verb + " stock",
      subtitle: { in: "Add stock that arrived: purchases, finished production, returns.", out: "Remove stock that left: sales, demos, warranty replacements.", transfer: "Move stock between your locations.", adjust: "Correct stock after a count, or write off damaged / lost units." }[type],
      size: "lg",
      body: [WS.formGrid(fields), availHint, serialHost],
      submitLabel: m.verb,
      onSubmit: function (v) {
        var item = I.getItem(v.item_id);
        var data = {
          type: type, item_id: v.item_id, qty: v.qty, date: v.date, reason: v.reason, reference: v.reference,
          party: v.party, unit_cost: v.unit_cost, note: v.note,
          from_location_id: v.from_location_id, to_location_id: v.to_location_id, location_id: v.location_id
        };
        if (item && item.track_serials) {
          var ta = serialHost.querySelector("textarea");
          if (ta) data.new_serials = ta.value.split(/[\n,]+/);
          var ticks = serialHost.querySelectorAll("input[type=checkbox]:checked");
          data.serial_ids = [];
          for (var i = 0; i < ticks.length; i++) data.serial_ids.push(ticks[i].value);
        }
        var res = I.recordMovement(data);
        if (res.error) return res.error;
        WS.toast(m.label + " recorded: " + item.name, "success");
        rerender();
      }
    });

    function refresh() {
      var item = I.getItem(itemSel.value);
      if (!item) return;
      var table = I.stockTable();
      var srcLoc = type === "adjust" ? atSel.value : fromSel.value;
      if (type === "in") availHint.textContent = "Currently " + qtyText(I.onHand(item.id, toSel.value, table), item.unit) + " at " + I.locationName(toSel.value) + ".";
      else availHint.textContent = "Available at " + I.locationName(srcLoc) + ": " + qtyText(I.onHand(item.id, srcLoc, table), item.unit) + ".";
      serialHost.innerHTML = "";
      if (!item.track_serials) return;
      var q = Number(qtyInput.value) || 0;
      var needNew = type === "in" || (type === "adjust" && q > 0);
      if (needNew) {
        serialHost.appendChild(WS.field("Serial numbers (one per line)", WS.textarea("serials_text", "", { rows: 3, placeholder: "SG10-24001\nSG10-24002" }), {
          full: true, hint: type === "in" ? "One per unit received. A sold or demo unit coming back can be entered with its existing serial." : "One per unit found."
        }));
        return;
      }
      var avail = I.serialsFor(item.id, srcLoc, "in_stock");
      var box = el("div", { className: "ws-field ws-field--full" });
      box.appendChild(el("div", { className: "ws-label", text: "Which units? Tick " + (type === "adjust" ? "the ones being written off" : "one per unit") }));
      if (!avail.length) box.appendChild(el("p", { className: "ws-hint", text: "No serial-numbered units of this item at this location." }));
      var grid = el("div", { className: "ws-serial-picks" });
      avail.forEach(function (s, idx) {
        var id = "sn_" + idx;
        var cb = el("input", { type: "checkbox", className: "ws-check", id: id, value: s.id });
        grid.appendChild(el("label", { className: "ws-serial-pick", "for": id }, [cb, el("span", { text: s.serial })]));
      });
      box.appendChild(grid);
      serialHost.appendChild(box);
    }

    [itemSel, fromSel, toSel, atSel].forEach(function (s) { s.addEventListener("change", refresh); });
    qtyInput.addEventListener("input", function () {
      var item = I.getItem(itemSel.value);
      if (type === "adjust" && item && item.track_serials) refresh();
    });
    refresh();
    return dlg;
  }

  // ======================================================================
  // OVERVIEW
  // ======================================================================
  function renderOverview() {
    WS.setTitle("Inventory · Overview");
    var items = I.items();
    var table = I.stockTable();
    var moves = I.movements();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Inventory overview",
      subtitle: "Stock on hand, what needs reordering and recent movements.",
      actions: items.length ? [
        WS.btn("Issue", { icon: "arrowOut", onClick: function () { openMovementModal("out"); } }),
        WS.btn("Receive stock", { icon: "arrowIn", variant: "primary", onClick: function () { openMovementModal("in"); } })
      ] : []
    }));
    page.appendChild(storageNotice());

    if (!items.length) {
      page.appendChild(WS.card(null, {}, WS.emptyState({
        icon: "box", title: "Set up your inventory",
        text: "Start by importing the motors, battery packs and boats listed on the website, or add items such as spares and accessories by hand. Then record opening stock with Receive stock.",
        action: [WS.btn("Import from website", { icon: "download", variant: "primary", onClick: openCatalogueImport }), WS.btn("Add item", { icon: "plus", onClick: function () { openItemModal(null); } })]
      })));
      mount(page);
      return;
    }

    var active = items.filter(function (i) { return i.active !== false; });
    var units = 0, value = 0, low = [], out = 0;
    active.forEach(function (i) {
      var q = I.onHand(i.id, null, table);
      units += q;
      value += q * I.unitCost(i, moves);
      var st = I.stockStatus(i, q);
      if (st.key === "out") out++;
      if (st.key !== "ok" && (Number(i.reorder_level) > 0 || q <= 0)) low.push({ item: i, qty: q, st: st });
    });
    var monthStart = WS.today().substring(0, 8) + "01";
    var monthMoves = moves.filter(function (m) { return m.date >= monthStart; });
    page.appendChild(el("div", { className: "ws-kpis" }, [
      WS.kpi({ label: "Active items", value: WS.num(active.length), hint: items.length - active.length ? (items.length - active.length) + " inactive" : I.locations().length + " location" + (I.locations().length === 1 ? "" : "s"), icon: "box", tone: "blue", href: "#/inventory/items" }),
      WS.kpi({ label: "Units on hand", value: WS.num(units), hint: "Across all locations", icon: "layers", tone: "cyan" }),
      WS.kpi({ label: "Stock value", value: WS.moneyShort(value), hint: "At cost price", icon: "rupee", tone: "green" }),
      WS.kpi({ label: "Low / out of stock", value: WS.num(low.length), hint: out ? out + " out of stock" : "Nothing out of stock", icon: "alert", tone: low.length ? "red" : "amber", href: "#/inventory/items" })
    ]));

    var grid = el("div", { className: "ws-grid ws-grid--2" });
    low.sort(function (a, b) { return a.qty - b.qty; });
    grid.appendChild(WS.card("Needs reordering", { flush: true }, WS.table([
      { label: "Item", render: function (r) { return itemCell(r.item); } },
      { label: "On hand", className: "ws-num", render: function (r) { return qtyText(r.qty, r.item.unit); } },
      { label: "Reorder at", className: "ws-num ws-hide-sm", render: function (r) { return r.item.reorder_level ? String(r.item.reorder_level) : "—"; } },
      { label: "", render: function (r) { return WS.badge(r.st.label, r.st.tone); } }
    ], low.slice(0, 8), { onRowClick: function (r) { go("#/inventory/items/" + r.item.id); }, empty: WS.emptyState({ icon: "check", title: "Stock levels look healthy", text: "Items show here when they reach their reorder level.", compact: true }) })));

    var recent = moves.slice().sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); }).slice(0, 7);
    var rl = el("div", { className: "ws-list" });
    recent.forEach(function (mv) {
      var it = I.getItem(mv.item_id);
      var row = el("div", { className: "ws-list__row" });
      row.appendChild(moveBadge(mv.type));
      row.appendChild(el("div", { className: "ws-fu__text" }, [
        el("a", { className: "ws-fu__title", href: it ? "#/inventory/items/" + it.id : "#/inventory/movements", text: it ? it.name : "Deleted item" }),
        el("div", { className: "ws-fu__sub", text: routeText(mv) + (mv.party ? " · " + mv.party : "") + " · " + WS.fmtDate(mv.date) })
      ]));
      row.appendChild(signedQty(mv, it));
      rl.appendChild(row);
    });
    grid.appendChild(WS.card("Recent movements", { flush: true, actions: [WS.btn("All", { size: "sm", href: "#/inventory/movements" })] },
      recent.length ? rl : WS.emptyState({ icon: "swap", title: "No movements yet", text: "Record opening stock with Receive stock.", compact: true })));
    page.appendChild(grid);

    // Stock by location
    var locs = I.locations();
    var locUnits = {};
    locs.forEach(function (l) { locUnits[l.id] = 0; });
    Object.keys(table).forEach(function (iid) { locs.forEach(function (l) { locUnits[l.id] += table[iid][l.id] || 0; }); });
    var maxLoc = 1;
    locs.forEach(function (l) { maxLoc = Math.max(maxLoc, locUnits[l.id]); });
    var bars = el("div", { className: "ws-bars" });
    locs.forEach(function (l) {
      var row = el("div", { className: "ws-bar-row" });
      row.appendChild(el("span", { className: "ws-bar-row__label", text: l.name }));
      var track = el("span", { className: "ws-bar-row__track" });
      track.appendChild(el("span", { className: "ws-bar-row__fill ws-fill--cyan", style: { width: (locUnits[l.id] ? Math.max(4, Math.round(locUnits[l.id] / maxLoc * 100)) : 0) + "%" } }));
      row.appendChild(track);
      row.appendChild(el("span", { className: "ws-bar-row__value", text: WS.num(locUnits[l.id]) }));
      row.appendChild(el("span", { className: "ws-bar-row__sub", text: "units" }));
      bars.appendChild(row);
    });
    var grid2 = el("div", { className: "ws-grid ws-grid--2" });
    grid2.appendChild(WS.card("Stock by location", { actions: [WS.btn("Locations", { size: "sm", href: "#/inventory/locations" })] }, bars));
    var inCount = monthMoves.filter(function (x) { return x.type === "in"; }).reduce(function (s, x) { return s + Number(x.qty); }, 0);
    var outCount = monthMoves.filter(function (x) { return x.type === "out"; }).reduce(function (s, x) { return s + Number(x.qty); }, 0);
    var quick = el("div", { className: "ws-quick" }, [
      el("div", { className: "ws-quick__stats" }, [
        el("div", null, [el("strong", { text: WS.num(inCount) }), el("span", { text: "units received this month" })]),
        el("div", null, [el("strong", { text: WS.num(outCount) }), el("span", { text: "units issued this month" })])
      ]),
      el("div", { className: "ws-quick__btns" }, [
        WS.btn("Receive", { icon: "arrowIn", onClick: function () { openMovementModal("in"); } }),
        WS.btn("Issue", { icon: "arrowOut", onClick: function () { openMovementModal("out"); } }),
        WS.btn("Transfer", { icon: "swap", onClick: function () { openMovementModal("transfer"); }, disabled: locs.length < 2, title: locs.length < 2 ? "Add a second location first" : null }),
        WS.btn("Adjust", { icon: "sliders", onClick: function () { openMovementModal("adjust"); } })
      ])
    ]);
    grid2.appendChild(WS.card("This month", {}, quick));
    page.appendChild(grid2);
    mount(page);
  }

  // ======================================================================
  // ITEMS
  // ======================================================================
  function exportItems(rows, table, moves) {
    WS.downloadCsv("seago-stock-" + WS.today() + ".csv", rows, [
      ["SKU", function (i) { return i.sku; }],
      ["Item", function (i) { return i.name; }],
      ["Category", function (i) { return I.categoryLabel(i.category); }],
      ["Unit", function (i) { return i.unit; }],
      ["On hand", function (i) { return I.onHand(i.id, null, table); }]
    ].concat(I.locations().map(function (l) { return ["At " + l.name, function (i) { return I.onHand(i.id, l.id, table); }]; })).concat([
      ["Reorder level", function (i) { return i.reorder_level; }],
      ["Status", function (i) { return i.active === false ? "Inactive" : I.stockStatus(i, I.onHand(i.id, null, table)).label; }],
      ["Cost price", function (i) { return i.cost_price; }],
      ["Selling price", function (i) { return i.sale_price; }],
      ["Stock value at cost", function (i) { return Math.round(I.onHand(i.id, null, table) * I.unitCost(i, moves)); }],
      ["HSN", function (i) { return i.hsn; }],
      ["GST %", function (i) { return i.gst_rate; }],
      ["Serial tracked", function (i) { return i.track_serials ? "Yes" : "No"; }]
    ]));
  }

  function renderItems() {
    WS.setTitle("Inventory · Items & stock");
    var items = I.items();
    var table = I.stockTable();
    var moves = I.movements();
    var page = el("div", { className: "ws-page" });
    var hasCatalogue = I.catalogueCandidates().length > 0;
    page.appendChild(WS.pageHeader({
      title: "Items & stock",
      subtitle: items.length ? items.length + " items" : "Everything you stock: products, spares and accessories.",
      actions: [
        hasCatalogue ? WS.btn("Import from website", { icon: "download", onClick: openCatalogueImport }) : null,
        items.length ? WS.btn("Export", { icon: "download", onClick: function () { exportItems(filtered(), table, moves); } }) : null,
        WS.btn("Add item", { icon: "plus", variant: "primary", onClick: function () { openItemModal(null); } })
      ].filter(Boolean)
    }));
    if (!items.length) {
      page.appendChild(WS.card(null, {}, WS.emptyState({ icon: "box", title: "No items yet", text: "Import the website catalogue or add your first item.", action: [hasCatalogue ? WS.btn("Import from website", { icon: "download", variant: "primary", onClick: openCatalogueImport }) : null, WS.btn("Add item", { icon: "plus", onClick: function () { openItemModal(null); } })] })));
      mount(page);
      return;
    }
    var bar = el("div", { className: "ws-toolbar" });
    bar.appendChild(WS.searchBox(ui.q, "Search name or SKU…", function (v) { ui.q = v; draw(); }));
    var catSel = WS.select("f_cat", [["all", "All categories"]].concat(I.CATEGORIES.map(function (c) { return [c.key, c.label]; })), ui.cat, { className: "ws-input ws-select ws-select--compact", "aria-label": "Category" });
    catSel.addEventListener("change", function () { ui.cat = catSel.value; draw(); });
    bar.appendChild(catSel);
    bar.appendChild(el("span", { className: "ws-toolbar__spacer" }));
    var segHost = el("div");
    bar.appendChild(segHost);
    page.appendChild(bar);
    var host = el("div");
    page.appendChild(host);

    function filtered() {
      var q = ui.q.toLowerCase();
      return items.filter(function (i) {
        if (ui.cat !== "all" && i.category !== ui.cat) return false;
        var qty = I.onHand(i.id, null, table);
        var st = I.stockStatus(i, qty).key;
        if (ui.status === "inactive") { if (i.active !== false) return false; }
        else {
          if (i.active === false && ui.status !== "all") return false;
          if (ui.status === "low" && st !== "low") return false;
          if (ui.status === "out" && st !== "out") return false;
          if (ui.status === "ok" && st !== "ok") return false;
        }
        if (q && (i.name + " " + i.sku + " " + (i.hsn || "")).toLowerCase().indexOf(q) === -1) return false;
        return true;
      }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    }

    function draw() {
      segHost.innerHTML = "";
      segHost.appendChild(WS.segmented([["all", "All"], ["ok", "In stock"], ["low", "Low"], ["out", "Out"], ["inactive", "Inactive"]], ui.status, function (v) { ui.status = v; draw(); }, "Stock status"));
      host.innerHTML = "";
      var rows = filtered();
      host.appendChild(WS.card(null, { flush: true }, WS.table([
        { label: "Item", render: itemCell },
        { label: "On hand", className: "ws-num", render: function (i) { return el("strong", { text: qtyText(I.onHand(i.id, null, table), i.unit) }); } },
        { label: "Reorder at", className: "ws-num ws-hide-md", render: function (i) { return i.reorder_level ? String(i.reorder_level) : "—"; } },
        { label: "Status", render: function (i) { return statusBadge(i, I.onHand(i.id, null, table)); } },
        { label: "Selling price", className: "ws-num ws-hide-sm", render: function (i) { return i.sale_price ? WS.money(i.sale_price) : "—"; } },
        { label: "Stock value", className: "ws-num ws-hide-md", render: function (i) { var v = I.onHand(i.id, null, table) * I.unitCost(i, moves); return v ? WS.money(v) : "—"; } },
        { label: "", className: "ws-actions-col ws-hide-sm", render: function (i) {
          return el("span", { className: "ws-stack-row" }, [
            WS.btn("", { icon: "arrowIn", size: "sm", variant: "ghost", title: "Receive", ariaLabel: "Receive " + i.name, onClick: function () { openMovementModal("in", i.id); } }),
            WS.btn("", { icon: "arrowOut", size: "sm", variant: "ghost", title: "Issue", ariaLabel: "Issue " + i.name, onClick: function () { openMovementModal("out", i.id); } })
          ]);
        } }
      ], rows, { onRowClick: function (i) { go("#/inventory/items/" + i.id); }, rowClass: function (i) { return i.active === false ? "is-muted" : ""; }, empty: WS.emptyState({ icon: "search", title: "No items match", compact: true }) })));
    }
    draw();
    mount(page);
  }

  function renderItemDetail(id) {
    var item = I.getItem(id);
    if (!item) {
      mount(el("div", { className: "ws-page" }, WS.card(null, {}, WS.emptyState({ icon: "search", title: "Item not found", action: WS.btn("Back to items", { href: "#/inventory/items" }) }))));
      return;
    }
    WS.setTitle("Inventory · " + item.name);
    var table = I.stockTable();
    var moves = I.movements();
    var qty = I.onHand(item.id, null, table);
    var cost = I.unitCost(item, moves);
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      back: { href: "#/inventory/items", label: "Items & stock" },
      title: item.name,
      titleExtra: [statusBadge(item, qty)],
      subtitle: [item.sku, I.categoryLabel(item.category), item.hsn ? "HSN " + item.hsn : "", item.gst_rate ? "GST " + item.gst_rate + "%" : "", item.track_serials ? "Serial tracked" : ""].filter(Boolean).join(" · "),
      actions: [
        WS.btn("Receive", { icon: "arrowIn", variant: "primary", onClick: function () { openMovementModal("in", item.id); } }),
        WS.btn("Issue", { icon: "arrowOut", onClick: function () { openMovementModal("out", item.id); } }),
        WS.btn("Transfer", { icon: "swap", onClick: function () { openMovementModal("transfer", item.id); }, disabled: I.locations().length < 2 }),
        WS.btn("Adjust", { icon: "sliders", onClick: function () { openMovementModal("adjust", item.id); } }),
        WS.btn("Edit", { icon: "edit", onClick: function () { openItemModal(item, function () { rerender(); }); } }),
        WS.btn("", { icon: "trash", variant: "danger-ghost", ariaLabel: "Delete item", title: "Delete item", onClick: function () {
          WS.confirm({ title: "Delete " + item.name + "?", text: "Only items that have never moved can be deleted.", confirmLabel: "Delete", danger: true, onConfirm: function () {
            var err = I.deleteItem(item.id);
            if (err) WS.toast(err, "error"); else { WS.toast("Item deleted", "info"); go("#/inventory/items"); }
          } });
        } })
      ]
    }));
    page.appendChild(el("div", { className: "ws-kpis" }, [
      WS.kpi({ label: "On hand", value: qtyText(qty, item.unit), hint: item.reorder_level ? "Reorder at " + item.reorder_level : "No reorder level set", icon: "layers", tone: qty <= 0 ? "red" : "blue" }),
      WS.kpi({ label: "Stock value", value: WS.moneyShort(qty * cost), hint: cost ? WS.money(Math.round(cost)) + " average cost" : "Add a cost price to value stock", icon: "rupee", tone: "green" }),
      WS.kpi({ label: "Selling price", value: item.sale_price ? WS.money(item.sale_price) : "—", hint: item.sale_price && item.gst_rate ? WS.money(Math.round(item.sale_price * (1 + Number(item.gst_rate) / 100))) + " incl. GST" : "Before GST", icon: "target", tone: "cyan" })
    ]));

    var layout = el("div", { className: "ws-detail" });
    var main = el("div", { className: "ws-detail__main" });
    var side = el("div", { className: "ws-detail__side" });

    var history = moves.filter(function (m) { return m.item_id === item.id; }).sort(function (a, b) { return String(b.date + b.created_at).localeCompare(String(a.date + a.created_at)); });
    main.appendChild(WS.card("Movement history", { flush: true }, movementsTable(history, false)));

    if (item.track_serials) {
      var sns = I.serials().filter(function (s) { return s.item_id === item.id; }).sort(function (a, b) { return a.serial.localeCompare(b.serial); });
      main.appendChild(WS.card("Serial numbers", { flush: true, actions: sns.length ? [WS.btn("All serials", { size: "sm", href: "#/inventory/serials" })] : null }, serialsTable(sns, false)));
    }

    var locs = I.locations();
    var locRows = locs.map(function (l) { return { id: l.id, loc: l, qty: I.onHand(item.id, l.id, table) }; }).filter(function (r) { return r.qty !== 0 || r.loc.is_default; });
    side.appendChild(WS.card("Stock by location", { flush: true }, WS.table([
      { label: "Location", render: function (r) { return r.loc.name; } },
      { label: "On hand", className: "ws-num", render: function (r) { return qtyText(r.qty, item.unit); } }
    ], locRows)));
    var dl = el("dl", { className: "ws-dl" });
    [["SKU", item.sku], ["Category", I.categoryLabel(item.category)], ["Unit", item.unit], ["HSN code", item.hsn], ["GST", item.gst_rate ? item.gst_rate + "%" : ""], ["Cost price", item.cost_price ? WS.money(item.cost_price) : ""], ["Selling price", item.sale_price ? WS.money(item.sale_price) : ""], ["Description", item.description], ["From website", item.source_ref ? "Yes" : "No"]].forEach(function (r) {
      dl.appendChild(el("dt", { text: r[0] }));
      dl.appendChild(el("dd", { text: r[1] || "—" }));
    });
    side.appendChild(WS.card("Details", { actions: [WS.btn("Edit", { size: "sm", icon: "edit", onClick: function () { openItemModal(item, function () { rerender(); }); } })] }, dl));
    layout.appendChild(main);
    layout.appendChild(side);
    page.appendChild(layout);
    mount(page);
  }

  // ======================================================================
  // MOVEMENTS
  // ======================================================================
  function movementsTable(rows, showItem) {
    var cols = [
      { label: "Date", className: "ws-nowrap", render: function (m) { return WS.fmtDate(m.date); } },
      { label: "Type", render: function (m) { return moveBadge(m.type); } }
    ];
    if (showItem) cols.push({ label: "Item", render: function (m) { var it = I.getItem(m.item_id); return it ? itemCell(it) : "Deleted item"; } });
    cols = cols.concat([
      { label: "Qty", className: "ws-num", render: function (m) { return signedQty(m, I.getItem(m.item_id)); } },
      { label: "Where", className: "ws-hide-sm", render: function (m) { return routeText(m); } },
      { label: "Details", className: "ws-hide-md", render: function (m) {
        var bits = [m.reason, m.party, m.reference ? "#" + m.reference : ""].filter(Boolean).join(" · ");
        return el("div", { className: "ws-stack-sm" }, [
          bits ? el("span", { text: bits }) : null,
          m.serials && m.serials.length ? el("span", { className: "ws-muted ws-small", text: "S/N: " + m.serials.join(", ") }) : null,
          m.note ? el("span", { className: "ws-muted ws-small", text: m.note }) : null
        ]);
      } },
      { label: "", className: "ws-actions-col", render: function (m) {
        return WS.btn("", { icon: "trash", size: "sm", variant: "danger-ghost", title: "Undo this movement", ariaLabel: "Undo movement", onClick: function () {
          WS.confirm({ title: "Undo this movement?", text: "Stock goes back to how it was before it. Use this to fix mistakes.", confirmLabel: "Undo", danger: true, onConfirm: function () {
            var err = I.deleteMovement(m.id);
            if (err) WS.toast(err, "error"); else { WS.toast("Movement undone", "info"); rerender(); }
          } });
        } });
      } }
    ]);
    return WS.table(cols, rows, { empty: WS.emptyState({ icon: "swap", title: "No movements", compact: true }) });
  }

  function renderMovements() {
    WS.setTitle("Inventory · Stock movements");
    var all = I.movements();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Stock movements",
      subtitle: "Every receipt, issue, transfer and adjustment: the record behind your stock levels.",
      actions: [
        all.length ? WS.btn("Export", { icon: "download", onClick: function () { exportMoves(filtered()); } }) : null,
        WS.btn("Adjust", { icon: "sliders", onClick: function () { openMovementModal("adjust"); } }),
        WS.btn("Transfer", { icon: "swap", onClick: function () { openMovementModal("transfer"); }, disabled: I.locations().length < 2, title: I.locations().length < 2 ? "Add a second location first" : null }),
        WS.btn("Issue", { icon: "arrowOut", onClick: function () { openMovementModal("out"); } }),
        WS.btn("Receive", { icon: "arrowIn", variant: "primary", onClick: function () { openMovementModal("in"); } })
      ].filter(Boolean)
    }));
    if (!all.length) {
      page.appendChild(WS.card(null, {}, WS.emptyState({ icon: "swap", title: "No stock movements yet", text: I.items().length ? "Record your opening stock with Receive, reason \"Opening stock\"." : "Add items first, then record opening stock.", action: I.items().length ? WS.btn("Receive stock", { icon: "arrowIn", variant: "primary", onClick: function () { openMovementModal("in"); } }) : WS.btn("Go to items", { href: "#/inventory/items" }) })));
      mount(page);
      return;
    }
    var bar = el("div", { className: "ws-toolbar" });
    bar.appendChild(WS.searchBox(ui.mvQ, "Search supplier, customer, reference, serial…", function (v) { ui.mvQ = v; draw(); }));
    var itemSel = WS.select("f_mvitem", [["all", "All items"]].concat(I.items().map(function (i) { return [i.id, i.name]; })), ui.mvItem, { className: "ws-input ws-select ws-select--compact", "aria-label": "Item" });
    itemSel.addEventListener("change", function () { ui.mvItem = itemSel.value; draw(); });
    bar.appendChild(itemSel);
    bar.appendChild(el("span", { className: "ws-toolbar__spacer" }));
    var segHost = el("div");
    bar.appendChild(segHost);
    page.appendChild(bar);
    var host = el("div");
    page.appendChild(host);

    function filtered() {
      var q = ui.mvQ.toLowerCase();
      return all.filter(function (m) {
        if (ui.mvType !== "all" && m.type !== ui.mvType) return false;
        if (ui.mvItem !== "all" && m.item_id !== ui.mvItem) return false;
        if (q && [m.party, m.reference, m.reason, m.note, (m.serials || []).join(" ")].join(" ").toLowerCase().indexOf(q) === -1) return false;
        return true;
      }).sort(function (a, b) { return String(b.date + b.created_at).localeCompare(String(a.date + a.created_at)); });
    }
    function draw() {
      segHost.innerHTML = "";
      segHost.appendChild(WS.segmented([["all", "All"], ["in", "In"], ["out", "Out"], ["transfer", "Transfer"], ["adjust", "Adjust"]], ui.mvType, function (v) { ui.mvType = v; draw(); }, "Movement type"));
      host.innerHTML = "";
      host.appendChild(WS.card(null, { flush: true }, movementsTable(filtered(), true)));
    }
    draw();
    mount(page);
  }

  function exportMoves(rows) {
    WS.downloadCsv("seago-stock-movements-" + WS.today() + ".csv", rows, [
      ["Date", function (m) { return m.date; }],
      ["Type", function (m) { return I.moveMeta(m.type).label; }],
      ["SKU", function (m) { var i = I.getItem(m.item_id); return i ? i.sku : ""; }],
      ["Item", function (m) { var i = I.getItem(m.item_id); return i ? i.name : ""; }],
      ["Quantity", function (m) { return m.type === "out" ? -m.qty : m.qty; }],
      ["From", function (m) { return m.from_location_id ? I.locationName(m.from_location_id) : ""; }],
      ["To", function (m) { return m.to_location_id ? I.locationName(m.to_location_id) : (m.location_id ? I.locationName(m.location_id) : ""); }],
      ["Reason", function (m) { return m.reason; }],
      ["Supplier / customer", function (m) { return m.party; }],
      ["Reference", function (m) { return m.reference; }],
      ["Unit cost", function (m) { return m.unit_cost; }],
      ["Serials", function (m) { return (m.serials || []).join(" "); }],
      ["Note", function (m) { return m.note; }],
      ["Recorded by", function (m) { return m.by; }]
    ]);
  }

  // ======================================================================
  // SERIALS
  // ======================================================================
  function serialsTable(rows, showItem) {
    var cols = [{ label: "Serial number", render: function (s) { return el("strong", { className: "ws-mono", text: s.serial }); } }];
    if (showItem) cols.push({ label: "Item", render: function (s) { var it = I.getItem(s.item_id); return it ? el("a", { href: "#/inventory/items/" + it.id, text: it.name }) : "—"; } });
    cols = cols.concat([
      { label: "Status", render: function (s) { var m = I.serialMeta(s.status); return WS.badge(m.label, m.tone); } },
      { label: "Location / customer", render: function (s) { return s.status === "in_stock" ? I.locationName(s.location_id) : (s.customer || "—"); } },
      { label: "Received", className: "ws-nowrap ws-hide-sm", render: function (s) { return WS.fmtDate(s.created_at); } },
      { label: "Notes", className: "ws-hide-md", render: function (s) { return s.notes; } }
    ]);
    return WS.table(cols, rows, { onRowClick: openSerialModal, empty: WS.emptyState({ icon: "hash", title: "No serial numbers yet", text: "They are recorded when you receive stock of a serial-tracked item.", compact: true }) });
  }

  function openSerialModal(s) {
    var it = I.getItem(s.item_id);
    var inStock = s.status === "in_stock";
    var statusOpts = I.SERIAL_STATUSES.filter(function (x) { return x.key !== "in_stock"; }).map(function (x) { return [x.key, x.label]; });
    var body = [
      el("dl", { className: "ws-dl ws-dl--inline" }, [
        el("dt", { text: "Item" }), el("dd", { text: it ? it.name : "—" }),
        el("dt", { text: "Status" }), el("dd", { text: I.serialMeta(s.status).label + (inStock ? " at " + I.locationName(s.location_id) : "") })
      ])
    ];
    var grid = [];
    if (!inStock) grid.push(WS.field("Status", WS.select("status", statusOpts, s.status), { hint: "To bring a unit back into stock, use Receive with this serial number." }));
    grid.push(WS.field("Customer", WS.input("customer", s.customer)));
    grid.push(WS.field("Notes", WS.textarea("notes", s.notes, { rows: 2, placeholder: "Warranty, service history, boat it is fitted to…" }), { full: true }));
    body.push(WS.formGrid(grid));
    if (inStock) body.push(el("p", { className: "ws-hint", text: "This unit is in stock. Its status changes when you issue, transfer or adjust it." }));
    WS.modal({
      title: "Serial " + s.serial,
      size: "md",
      body: body,
      onSubmit: function (v) {
        var patch = { customer: v.customer, notes: v.notes };
        if (!inStock && v.status) patch.status = v.status;
        I.updateSerial(s.id, patch);
        WS.toast("Serial updated", "success");
        rerender();
      }
    });
  }

  function renderSerials() {
    WS.setTitle("Inventory · Serial numbers");
    var all = I.serials();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Serial numbers",
      subtitle: "Track each motor, battery pack and boat from receipt to customer, for warranty and service.",
      actions: all.length ? [WS.btn("Export", { icon: "download", onClick: function () {
        WS.downloadCsv("seago-serials-" + WS.today() + ".csv", filtered(), [
          ["Serial", function (s) { return s.serial; }],
          ["Item", function (s) { var i = I.getItem(s.item_id); return i ? i.name : ""; }],
          ["Status", function (s) { return I.serialMeta(s.status).label; }],
          ["Location", function (s) { return s.status === "in_stock" ? I.locationName(s.location_id) : ""; }],
          ["Customer", function (s) { return s.customer; }],
          ["Sold / issued", function (s) { return s.sold_date || ""; }],
          ["Received", function (s) { return WS.localDate(new Date(s.created_at)); }],
          ["Notes", function (s) { return s.notes; }]
        ]);
      } })] : []
    }));
    var bar = el("div", { className: "ws-toolbar" });
    bar.appendChild(WS.searchBox(ui.snQ, "Search serial, customer…", function (v) { ui.snQ = v; draw(); }));
    var stSel = WS.select("f_snst", [["all", "All statuses"]].concat(I.SERIAL_STATUSES.map(function (x) { return [x.key, x.label]; })), ui.snStatus, { className: "ws-input ws-select ws-select--compact", "aria-label": "Status" });
    stSel.addEventListener("change", function () { ui.snStatus = stSel.value; draw(); });
    bar.appendChild(stSel);
    if (all.length) page.appendChild(bar);
    var host = el("div");
    page.appendChild(host);
    function filtered() {
      var q = ui.snQ.toLowerCase();
      return all.filter(function (s) {
        if (ui.snStatus !== "all" && s.status !== ui.snStatus) return false;
        if (q && [s.serial, s.customer, s.notes].join(" ").toLowerCase().indexOf(q) === -1) return false;
        return true;
      }).sort(function (a, b) { return a.serial.localeCompare(b.serial); });
    }
    function draw() {
      host.innerHTML = "";
      host.appendChild(WS.card(null, { flush: true }, serialsTable(filtered(), true)));
    }
    draw();
    mount(page);
  }

  // ======================================================================
  // LOCATIONS
  // ======================================================================
  function renderLocations() {
    WS.setTitle("Inventory · Locations");
    var locs = I.locations();
    var table = I.stockTable();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Locations",
      subtitle: "Where stock is kept: warehouses, showroom, workshop, dealers.",
      actions: [WS.btn("Add location", { icon: "plus", variant: "primary", onClick: function () { openLocationModal(null); } })]
    }));
    function unitsAt(id) {
      var u = 0, n = 0;
      Object.keys(table).forEach(function (iid) { var q = table[iid][id] || 0; if (q) { u += q; n++; } });
      return { units: u, items: n };
    }
    page.appendChild(WS.card(null, { flush: true }, WS.table([
      { label: "Location", render: function (l) { return el("span", { className: "ws-stack-row" }, [el("strong", { text: l.name }), l.is_default ? WS.badge("Default", "blue") : null]); } },
      { label: "Type", render: function (l) { return I.locationTypeLabel(l.type); } },
      { label: "Address", className: "ws-hide-sm", render: function (l) { return l.address; } },
      { label: "Items", className: "ws-num", render: function (l) { return String(unitsAt(l.id).items); } },
      { label: "Units", className: "ws-num", render: function (l) { return WS.num(unitsAt(l.id).units); } },
      { label: "", className: "ws-actions-col", render: function (l) {
        return el("span", { className: "ws-stack-row" }, [
          WS.btn("", { icon: "edit", size: "sm", variant: "ghost", ariaLabel: "Edit " + l.name, onClick: function () { openLocationModal(l); } }),
          WS.btn("", { icon: "trash", size: "sm", variant: "danger-ghost", ariaLabel: "Delete " + l.name, onClick: function () {
            WS.confirm({ title: "Delete " + l.name + "?", text: "Only empty locations without history can be deleted.", confirmLabel: "Delete", danger: true, onConfirm: function () {
              var err = I.deleteLocation(l.id);
              if (err) WS.toast(err, "error"); else { WS.toast("Location deleted", "info"); rerender(); }
            } });
          } })
        ]);
      } }
    ], locs)));
    mount(page);
  }

  // ======================================================================
  // DASHBOARD SNAPSHOT
  // ======================================================================
  WS.renderSnapshot = function (host) {
    var D = global.SeagoCrmData;
    if (!D) return;
    var m = D.metrics();
    var table = I.stockTable();
    var moves = I.movements();
    var value = 0, low = 0;
    I.items().forEach(function (i) {
      if (i.active === false) return;
      var q = I.onHand(i.id, null, table);
      value += q * I.unitCost(i, moves);
      if (Number(i.reorder_level) > 0 && q <= Number(i.reorder_level)) low++;
    });
    var due = m.overdue.length + m.dueToday.length;
    host.appendChild(el("div", { className: "ws-snapshot" }, [
      el("div", { className: "ws-snapshot__head" }, [el("h2", { className: "ws-snapshot__title", text: "Business snapshot" }), el("span", { className: "ws-muted ws-small", text: WS.fmtDate(WS.today()) })]),
      el("div", { className: "ws-kpis" }, [
        WS.kpi({ label: "New leads", value: WS.num(D.counts().newLeads), hint: m.open + " open in the pipeline", icon: "target", tone: "blue", href: "#/crm/leads" }),
        WS.kpi({ label: "Follow-ups due", value: WS.num(due), hint: m.overdue.length ? m.overdue.length + " overdue" : "Nothing overdue", icon: "clock", tone: m.overdue.length ? "red" : "amber", href: "#/crm/followups" }),
        WS.kpi({ label: "Pipeline value", value: WS.moneyShort(m.pipelineValue), hint: m.wonThisMonth.length + " won this month", icon: "rupee", tone: "cyan", href: "#/crm/overview" }),
        WS.kpi({ label: "Stock value", value: WS.moneyShort(value), hint: low ? low + " items low on stock" : "No low-stock items", icon: "box", tone: low ? "red" : "green", href: "#/inventory/overview" })
      ])
    ]));
  };

  // ======================================================================
  // ROUTER
  // ======================================================================
  function render(action, id, keepScroll) {
    current = { action: action || "overview", id: id || "" };
    var a = current.action;
    if (a === "items" && id) renderItemDetail(id);
    else if (a === "items") renderItems();
    else if (a === "movements") renderMovements();
    else if (a === "serials") renderSerials();
    else if (a === "locations") renderLocations();
    else renderOverview();
    if (!keepScroll) (document.scrollingElement || document.documentElement).scrollTop = 0;
    WS.notifyChanged("inv_view");
  }

  global.SeagoInventory = { render: render, openMovementModal: openMovementModal };
})(window);
