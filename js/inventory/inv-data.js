/**
 * Seagö inventory data layer (stored in this browser for now).
 *
 * Stock is never typed in directly: it is the sum of stock movements, so every
 * unit can be traced (who received it, where it went, which invoice).
 *
 *   inv_items      products and parts (SKU, HSN, GST, prices, reorder level)
 *   inv_locations  warehouses, showroom, workshop …
 *   inv_movements  receipts, issues, transfers and adjustments
 *   inv_serials    one record per serial-numbered unit (motors, battery packs)
 *
 * Mirrors the planned api.seago.in tables (products, locations,
 * stock_movements, serial_numbers) so it can move to the server later.
 */
(function (global) {
  "use strict";

  var WS = global.SeagoWS;
  var CURRENT_USER = "Admin";

  var CATEGORIES = [
    { key: "motor", label: "Electric outboard" },
    { key: "battery", label: "Battery pack" },
    { key: "boat", label: "Boat" },
    { key: "charger", label: "Charger" },
    { key: "spare", label: "Spare part" },
    { key: "accessory", label: "Accessory" },
    { key: "raw", label: "Raw material" },
    { key: "other", label: "Other" }
  ];

  var UNITS = ["pcs", "set", "kg", "m", "litre", "box"];
  var GST_RATES = ["0", "5", "12", "18", "28"];

  var LOCATION_TYPES = [
    { key: "warehouse", label: "Warehouse" },
    { key: "showroom", label: "Showroom" },
    { key: "workshop", label: "Workshop / factory" },
    { key: "dealer", label: "Dealer / consignment" },
    { key: "other", label: "Other" }
  ];

  var MOVE_TYPES = [
    { key: "in", label: "Stock in", verb: "Receive", tone: "green", icon: "arrowIn" },
    { key: "out", label: "Stock out", verb: "Issue", tone: "blue", icon: "arrowOut" },
    { key: "transfer", label: "Transfer", verb: "Transfer", tone: "violet", icon: "swap" },
    { key: "adjust", label: "Adjustment", verb: "Adjust", tone: "amber", icon: "sliders" }
  ];

  var IN_REASONS = ["Purchase", "Production / assembly", "Customer return", "Opening stock", "Other"];
  var OUT_REASONS = ["Sale", "Demo / sea trial", "Warranty replacement", "Used in production", "Sample", "Other"];
  var ADJUST_REASONS = ["Stock count correction", "Damaged", "Lost", "Expired", "Found", "Other"];

  var SERIAL_STATUSES = [
    { key: "in_stock", label: "In stock", tone: "green" },
    { key: "sold", label: "Sold", tone: "blue" },
    { key: "demo", label: "Out on demo", tone: "violet" },
    { key: "service", label: "In service", tone: "amber" },
    { key: "scrapped", label: "Scrapped", tone: "red" }
  ];

  function meta(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function categoryLabel(k) { var m = meta(CATEGORIES, k); return m ? m.label : "Other"; }
  function moveMeta(k) { return meta(MOVE_TYPES, k) || MOVE_TYPES[0]; }
  function serialMeta(k) { return meta(SERIAL_STATUSES, k) || SERIAL_STATUSES[0]; }
  function locationTypeLabel(k) { var m = meta(LOCATION_TYPES, k); return m ? m.label : "Other"; }

  // ---------- Collections ----------
  function items() { return WS.load("inv_items", []); }
  function movements() { return WS.load("inv_movements", []); }
  function serials() { return WS.load("inv_serials", []); }

  function locations() {
    var list = WS.load("inv_locations", null);
    if (!list || !list.length) {
      list = [{ id: "loc-main", name: "Main warehouse", type: "warehouse", address: "", is_default: true, created_at: WS.nowIso() }];
      WS.save("inv_locations", list);
    }
    return list;
  }

  function defaultLocation() {
    var list = locations();
    for (var i = 0; i < list.length; i++) if (list[i].is_default) return list[i];
    return list[0];
  }

  function getItem(id) { return WS.byId(items(), id); }
  function getLocation(id) { return WS.byId(locations(), id); }
  function locationName(id) { var l = getLocation(id); return l ? l.name : "—"; }

  // ---------- Stock maths ----------
  // Returns { itemId: { locationId: qty, _total: qty } }
  function stockTable(moves) {
    var t = {};
    function add(item, loc, q) {
      if (!item || !loc) return;
      var row = t[item] || (t[item] = { _total: 0 });
      row[loc] = (row[loc] || 0) + q;
      row._total += q;
    }
    (moves || movements()).forEach(function (m) {
      var q = Number(m.qty) || 0;
      if (m.type === "in") add(m.item_id, m.to_location_id, q);
      else if (m.type === "out") add(m.item_id, m.from_location_id, -q);
      else if (m.type === "transfer") { add(m.item_id, m.from_location_id, -q); add(m.item_id, m.to_location_id, q); }
      else if (m.type === "adjust") add(m.item_id, m.location_id, q);
    });
    return t;
  }

  function onHand(itemId, locationId, table) {
    var row = (table || stockTable())[itemId];
    if (!row) return 0;
    return locationId ? (row[locationId] || 0) : row._total;
  }

  function stockStatus(item, qty) {
    if (qty <= 0) return { key: "out", label: "Out of stock", tone: "red" };
    if (Number(item.reorder_level) > 0 && qty <= Number(item.reorder_level)) return { key: "low", label: "Low stock", tone: "amber" };
    return { key: "ok", label: "In stock", tone: "green" };
  }

  // Average cost from stock-in movements with a unit cost; falls back to the item's cost price.
  function unitCost(item, moves) {
    var qty = 0, value = 0;
    (moves || movements()).forEach(function (m) {
      if (m.item_id === item.id && m.type === "in" && Number(m.unit_cost) > 0) {
        qty += Number(m.qty);
        value += Number(m.qty) * Number(m.unit_cost);
      }
    });
    return qty ? value / qty : (Number(item.cost_price) || 0);
  }

  // ---------- Items ----------
  function skuExists(sku, exceptId) {
    var s = String(sku || "").trim().toLowerCase();
    return items().some(function (i) { return i.id !== exceptId && String(i.sku).toLowerCase() === s; });
  }

  function nextSku(category) {
    var prefix = { motor: "MOT", battery: "BAT", boat: "BOAT", charger: "CHG", spare: "SPR", accessory: "ACC", raw: "RAW" }[category] || "ITM";
    var n = 1;
    items().forEach(function (i) {
      var m = new RegExp("^" + prefix + "-(\\d+)$", "i").exec(i.sku || "");
      if (m) n = Math.max(n, Number(m[1]) + 1);
    });
    return prefix + "-" + (n < 10 ? "00" : n < 100 ? "0" : "") + n;
  }

  function saveItem(data) {
    var list = items();
    var it = data.id ? WS.byId(list, data.id) : null;
    var now = WS.nowIso();
    if (!it) {
      it = { id: WS.uid("item"), created_at: now, active: true };
      list.push(it);
    }
    ["sku", "name", "category", "unit", "hsn", "gst_rate", "description", "source_ref", "notes"].forEach(function (k) {
      if (data[k] !== undefined) it[k] = data[k];
    });
    ["cost_price", "sale_price", "reorder_level"].forEach(function (k) {
      if (data[k] !== undefined) it[k] = data[k] === "" || data[k] === null ? null : Number(data[k]);
    });
    if (data.track_serials !== undefined) it.track_serials = !!data.track_serials;
    if (data.active !== undefined) it.active = !!data.active;
    it.unit = it.unit || "pcs";
    it.updated_at = now;
    WS.save("inv_items", list);
    return it;
  }

  function deleteItem(id) {
    if (movements().some(function (m) { return m.item_id === id; })) {
      return "This item has stock movements, so it can't be deleted. Mark it inactive instead.";
    }
    WS.save("inv_items", items().filter(function (i) { return i.id !== id; }));
    return null;
  }

  // Website catalogue → items that aren't in inventory yet.
  function catalogueCandidates() {
    var existing = {};
    items().forEach(function (i) { if (i.source_ref) existing[i.source_ref] = true; });
    var out = [];
    WS.load("motors", []).forEach(function (m) {
      if (existing["motors:" + m.id]) return;
      out.push({ source_ref: "motors:" + m.id, name: m.title || ("Seagö " + m.hp + " HP"), category: "motor", track_serials: true, hsn: "8407", gst_rate: "28",
        description: [m.kw, m.voltage, m.control].filter(Boolean).join(" · ") });
    });
    WS.load("battery_packs", []).forEach(function (b) {
      if (existing["battery_packs:" + b.id]) return;
      out.push({ source_ref: "battery_packs:" + b.id, name: "Battery pack " + [b.voltage, b.capacity_range, b.chemistry].filter(Boolean).join(" "), category: "battery", track_serials: true, hsn: "8507", gst_rate: "18",
        description: [b.bms, b.enclosure].filter(Boolean).join(" · ") });
    });
    WS.load("boats", []).forEach(function (b) {
      if (existing["boats:" + b.id]) return;
      out.push({ source_ref: "boats:" + b.id, name: b.name, category: "boat", track_serials: true, hsn: "8903", gst_rate: "18", description: b.description || "" });
    });
    return out;
  }

  function importCatalogue(refs) {
    var cands = catalogueCandidates().filter(function (c) { return refs.indexOf(c.source_ref) !== -1; });
    cands.forEach(function (c) {
      c.sku = nextSku(c.category);
      c.unit = "pcs";
      c.reorder_level = null; // set per item once real stock levels are known
      saveItem(c);
    });
    return cands.length;
  }

  // ---------- Locations ----------
  function saveLocation(data) {
    var list = locations();
    var loc = data.id ? WS.byId(list, data.id) : null;
    if (!loc) { loc = { id: WS.uid("loc"), created_at: WS.nowIso() }; list.push(loc); }
    loc.name = data.name;
    loc.type = data.type || "warehouse";
    loc.address = data.address || "";
    if (data.is_default) list.forEach(function (l) { l.is_default = l === loc; });
    if (!list.some(function (l) { return l.is_default; })) list[0].is_default = true;
    WS.save("inv_locations", list);
    return loc;
  }

  function deleteLocation(id) {
    var t = stockTable();
    var holds = Object.keys(t).some(function (k) { return (t[k][id] || 0) !== 0; });
    if (holds) return "This location still holds stock. Transfer it out first.";
    if (movements().some(function (m) { return m.from_location_id === id || m.to_location_id === id || m.location_id === id; })) {
      return "This location has movement history, so it is kept for the records.";
    }
    var list = locations().filter(function (l) { return l.id !== id; });
    if (!list.length) return "You need at least one location.";
    if (!list.some(function (l) { return l.is_default; })) list[0].is_default = true;
    WS.save("inv_locations", list);
    return null;
  }

  // ---------- Serials ----------
  function serialsFor(itemId, locationId, status) {
    return serials().filter(function (s) {
      return s.item_id === itemId && (!locationId || s.location_id === locationId) && (!status || s.status === status);
    });
  }

  function findSerial(serial, list) {
    var s = String(serial).trim().toLowerCase();
    var all = list || serials();
    for (var i = 0; i < all.length; i++) if (all[i].serial.toLowerCase() === s) return all[i];
    return null;
  }

  function serialExists(serial) { return !!findSerial(serial); }

  function updateSerial(id, patch) {
    var list = serials();
    var s = WS.byId(list, id);
    if (!s) return null;
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) s[k] = patch[k];
    s.updated_at = WS.nowIso();
    WS.save("inv_serials", list);
    return s;
  }

  // ---------- Movements ----------
  // data: type, item_id, qty, from_location_id, to_location_id, location_id (adjust),
  // date, reason, reference, party, unit_cost, note,
  // new_serials (array, for "in"), serial_ids (array, for out/transfer/adjust down)
  // Returns { error } or { movement }.
  function recordMovement(data) {
    var item = getItem(data.item_id);
    if (!item) return { error: "Choose an item." };
    var qty = Number(data.qty);
    if (!qty || isNaN(qty)) return { error: "Enter a quantity." };
    if (data.type !== "adjust" && qty <= 0) return { error: "Quantity must be more than zero." };
    if ((item.track_serials || item.unit === "pcs") && Math.round(qty) !== qty) return { error: "This item is counted in whole units." };
    var t = stockTable();
    var serialList = serials();
    var newSerials = (data.new_serials || []).map(function (s) { return String(s).trim(); }).filter(Boolean);
    var pickIds = data.serial_ids || [];

    if (data.type === "in") {
      if (!data.to_location_id) return { error: "Choose where the stock is received." };
      if (item.track_serials) {
        if (newSerials.length !== qty) return { error: "Enter one serial number per unit: " + qty + " needed, " + newSerials.length + " entered." };
        var seen = {};
        for (var i = 0; i < newSerials.length; i++) {
          var key = newSerials[i].toLowerCase();
          if (seen[key]) return { error: "Serial " + newSerials[i] + " is entered twice." };
          seen[key] = true;
          var existingSn = findSerial(newSerials[i]);
          if (existingSn && (existingSn.item_id !== item.id || existingSn.status === "in_stock")) {
            return { error: "Serial " + newSerials[i] + " is already " + (existingSn.status === "in_stock" ? "in stock" : "used for another item") + "." };
          }
        }
      }
    } else if (data.type === "out" || data.type === "transfer") {
      if (!data.from_location_id) return { error: "Choose where the stock comes from." };
      if (data.type === "transfer") {
        if (!data.to_location_id) return { error: "Choose where the stock goes." };
        if (data.to_location_id === data.from_location_id) return { error: "Pick two different locations." };
      }
      var avail = onHand(item.id, data.from_location_id, t);
      if (qty > avail) return { error: "Only " + avail + " " + item.unit + " of " + item.name + " at " + locationName(data.from_location_id) + "." };
      if (item.track_serials && pickIds.length !== qty) return { error: "Tick exactly " + qty + " serial number" + (qty === 1 ? "" : "s") + " (" + pickIds.length + " ticked)." };
    } else if (data.type === "adjust") {
      if (!data.location_id) return { error: "Choose the location being adjusted." };
      var after = onHand(item.id, data.location_id, t) + qty;
      if (after < 0) return { error: "That would take stock below zero at " + locationName(data.location_id) + "." };
      if (item.track_serials && qty < 0 && pickIds.length !== -qty) return { error: "Tick the " + (-qty) + " serial number(s) being written off." };
      if (item.track_serials && qty > 0 && newSerials.length !== qty) return { error: "Enter one serial number per unit found." };
      if (item.track_serials && qty > 0) {
        for (var j = 0; j < newSerials.length; j++) if (serialExists(newSerials[j])) return { error: "Serial " + newSerials[j] + " already exists." };
      }
    } else {
      return { error: "Unknown movement type." };
    }

    var now = WS.nowIso();
    var mv = {
      id: WS.uid("mv"),
      type: data.type,
      item_id: item.id,
      qty: qty,
      from_location_id: data.type === "out" || data.type === "transfer" ? data.from_location_id : "",
      to_location_id: data.type === "in" || data.type === "transfer" ? data.to_location_id : "",
      location_id: data.type === "adjust" ? data.location_id : "",
      date: data.date || WS.today(),
      reason: data.reason || "",
      reference: data.reference || "",
      party: data.party || "",
      unit_cost: data.unit_cost === "" || data.unit_cost === undefined ? null : Number(data.unit_cost),
      note: data.note || "",
      serials: [],
      lead_id: data.lead_id || "",
      created_at: now,
      by: CURRENT_USER
    };

    if (item.track_serials) {
      var landing = data.type === "in" ? data.to_location_id : data.location_id;
      if ((data.type === "in" || (data.type === "adjust" && qty > 0))) {
        newSerials.forEach(function (s) {
          var back = findSerial(s, serialList);
          if (back) {
            // A sold / demo / serviced unit coming back into stock.
            back.returned_from = back.status;
            back.status = "in_stock";
            back.location_id = landing;
            back.updated_at = now;
            mv.serials.push(back.serial);
            return;
          }
          serialList.push({ id: WS.uid("sn"), serial: s, item_id: item.id, location_id: landing, status: "in_stock", movement_in_id: mv.id, customer: "", notes: "", created_at: now, updated_at: now });
          mv.serials.push(s);
        });
      } else {
        pickIds.forEach(function (sid) {
          var s = WS.byId(serialList, sid);
          if (!s) return;
          mv.serials.push(s.serial);
          s.updated_at = now;
          if (data.type === "transfer") s.location_id = data.to_location_id;
          else if (data.type === "out") {
            s.status = data.reason === "Demo / sea trial" ? "demo" : "sold";
            s.location_id = "";
            s.movement_out_id = mv.id;
            s.customer = data.party || s.customer;
            s.sold_date = mv.date;
          } else {
            s.status = "scrapped";
            s.location_id = "";
            s.movement_out_id = mv.id;
          }
        });
      }
      WS.save("inv_serials", serialList);
    }
    var list = movements();
    list.push(mv);
    WS.save("inv_movements", list);
    return { movement: mv };
  }

  function deleteMovement(id) {
    var list = movements();
    var mv = WS.byId(list, id);
    if (!mv) return null;
    // Undo only if the result keeps every location at zero or above.
    var rest = list.filter(function (m) { return m.id !== id; });
    var t = stockTable(rest);
    var row = t[mv.item_id] || {};
    for (var k in row) if (k !== "_total" && row[k] < 0) return "Undoing this would leave negative stock at " + locationName(k) + ". Undo the later movements first.";
    if (mv.serials && mv.serials.length) {
      var sl = serials();
      var later = rest.some(function (m) { return m.created_at > mv.created_at && m.item_id === mv.item_id && (m.serials || []).some(function (s) { return mv.serials.indexOf(s) !== -1; }); });
      if (later) return "These serial numbers moved again later. Undo the later movements first.";
      if (mv.type === "in" || (mv.type === "adjust" && mv.qty > 0)) {
        sl = sl.filter(function (s) {
          if (s.item_id !== mv.item_id || mv.serials.indexOf(s.serial) === -1) return true;
          if (s.movement_in_id === mv.id) return false;
          // a returned unit goes back to its earlier status
          s.status = s.returned_from || "sold";
          s.location_id = "";
          return true;
        });
      } else {
        sl.forEach(function (s) {
          if (s.item_id !== mv.item_id || mv.serials.indexOf(s.serial) === -1) return;
          if (mv.type === "transfer") s.location_id = mv.from_location_id;
          else { s.status = "in_stock"; s.location_id = mv.from_location_id || mv.location_id; s.movement_out_id = ""; s.sold_date = ""; }
        });
      }
      WS.save("inv_serials", sl);
    }
    WS.save("inv_movements", rest);
    return null;
  }

  // ---------- Summary ----------
  function counts() {
    var t = stockTable();
    var low = 0;
    items().forEach(function (i) {
      if (i.active === false) return;
      var q = onHand(i.id, null, t);
      if (Number(i.reorder_level) > 0 && q <= Number(i.reorder_level)) low++;
    });
    return { lowStock: low };
  }

  global.SeagoInvData = {
    CATEGORIES: CATEGORIES,
    UNITS: UNITS,
    GST_RATES: GST_RATES,
    LOCATION_TYPES: LOCATION_TYPES,
    MOVE_TYPES: MOVE_TYPES,
    IN_REASONS: IN_REASONS,
    OUT_REASONS: OUT_REASONS,
    ADJUST_REASONS: ADJUST_REASONS,
    SERIAL_STATUSES: SERIAL_STATUSES,
    categoryLabel: categoryLabel,
    moveMeta: moveMeta,
    serialMeta: serialMeta,
    locationTypeLabel: locationTypeLabel,
    items: items,
    getItem: getItem,
    saveItem: saveItem,
    deleteItem: deleteItem,
    skuExists: skuExists,
    nextSku: nextSku,
    catalogueCandidates: catalogueCandidates,
    importCatalogue: importCatalogue,
    locations: locations,
    defaultLocation: defaultLocation,
    getLocation: getLocation,
    locationName: locationName,
    saveLocation: saveLocation,
    deleteLocation: deleteLocation,
    movements: movements,
    recordMovement: recordMovement,
    deleteMovement: deleteMovement,
    serials: serials,
    serialsFor: serialsFor,
    findSerial: findSerial,
    updateSerial: updateSerial,
    stockTable: stockTable,
    onHand: onHand,
    stockStatus: stockStatus,
    unitCost: unitCost,
    counts: counts
  };
})(window);
