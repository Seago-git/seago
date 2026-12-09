/**
 * Seagö admin workspace kit (CRM + Inventory).
 * Small shared helpers: DOM building, local storage, formatting, modals,
 * tables and CSV. Plain ES5 so it runs in every browser the console supports.
 *
 * Data is kept in this browser's localStorage under the same
 * "seago_admin_v1:" prefix the rest of the console uses, so
 * Settings > Export & Backups includes it.
 */
(function (global) {
  "use strict";

  var PREFIX = "seago_admin_v1:";

  // ---------- DOM ----------
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === "className") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "html") node.innerHTML = v;
        else if (k === "style" && typeof v === "object") {
          for (var sk in v) if (Object.prototype.hasOwnProperty.call(v, sk)) node.style[sk] = v[sk];
        } else if (k.indexOf("on") === 0 && typeof v === "function") {
          node.addEventListener(k.substring(2).toLowerCase(), v);
        } else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, v);
      }
    }
    append(node, children);
    return node;
  }

  function append(node, children) {
    if (children === null || children === undefined || children === false) return node;
    if (!(children instanceof Array)) children = [children];
    for (var i = 0; i < children.length; i++) {
      var c = children[i];
      if (c === null || c === undefined || c === false) continue;
      if (c instanceof Array) append(node, c);
      else if (typeof c === "string" || typeof c === "number") node.appendChild(document.createTextNode(String(c)));
      else node.appendChild(c);
    }
    return node;
  }

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setTitle(text) {
    var t = document.getElementById("pageTitle");
    if (t) t.textContent = text;
    document.title = text + " — Seagö Admin";
  }

  // ---------- Storage ----------
  function load(collection, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + collection);
      if (raw !== null) {
        var parsed = JSON.parse(raw);
        if (parsed !== null && parsed !== undefined) return parsed;
      }
    } catch (e) {}
    return fallback === undefined ? [] : fallback;
  }

  function save(collection, value) {
    try {
      localStorage.setItem(PREFIX + collection, JSON.stringify(value));
    } catch (e) {
      toast("Could not save: this browser's storage is full. Export a backup and remove old data.", "error");
      return false;
    }
    notifyChanged(collection);
    return true;
  }

  function notifyChanged(collection) {
    var evt;
    try {
      evt = new CustomEvent("seago:data-changed", { detail: { collection: collection } });
    } catch (e) {
      evt = document.createEvent("CustomEvent");
      evt.initCustomEvent("seago:data-changed", false, false, { collection: collection });
    }
    global.dispatchEvent(evt);
  }

  var uidCounter = 0;
  function uid(prefix) {
    uidCounter = (uidCounter + 1) % 1000;
    return (prefix || "id") + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + uidCounter;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // ---------- Dates & numbers ----------
  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function localDate(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function today() { return localDate(new Date()); }

  function addDays(dateStr, days) {
    var p = (dateStr || today()).split("-");
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    d.setDate(d.getDate() + days);
    return localDate(d);
  }

  function parseDay(dateStr) {
    if (!dateStr) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      var p = dateStr.split("-");
      return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    }
    var d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function fmtDate(value) {
    var d = parseDay(value);
    if (!d) return "—";
    return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear();
  }

  function fmtDateTime(value) {
    var d = parseDay(value);
    if (!d) return "—";
    var h = d.getHours();
    var ampm = h >= 12 ? "pm" : "am";
    h = h % 12 || 12;
    return fmtDate(value) + ", " + h + ":" + pad(d.getMinutes()) + " " + ampm;
  }

  function timeAgo(value) {
    var d = parseDay(value);
    if (!d) return "—";
    var diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + " min ago";
    if (diff < 86400) return Math.floor(diff / 3600) + " h ago";
    if (diff < 86400 * 7) return Math.floor(diff / 86400) + " d ago";
    return fmtDate(value);
  }

  // "Today", "Tomorrow", "In 3 days", "2 days overdue"
  function dueLabel(dateStr) {
    if (!dateStr) return { text: "No date", tone: "muted" };
    var diff = Math.round((parseDay(dateStr).getTime() - parseDay(today()).getTime()) / 86400000);
    if (diff < 0) return { text: (-diff) + (diff === -1 ? " day" : " days") + " overdue", tone: "danger" };
    if (diff === 0) return { text: "Today", tone: "warning" };
    if (diff === 1) return { text: "Tomorrow", tone: "info" };
    if (diff < 7) return { text: "In " + diff + " days", tone: "muted" };
    return { text: fmtDate(dateStr), tone: "muted" };
  }

  function num(n) {
    var v = Number(n) || 0;
    return v.toLocaleString("en-IN");
  }

  function money(n) {
    if (n === null || n === undefined || n === "") return "—";
    var v = Number(n);
    if (isNaN(v)) return "—";
    return "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 0 });
  }

  // ₹12.5 L / ₹1.2 Cr for compact KPIs
  function moneyShort(n) {
    var v = Number(n) || 0;
    if (v >= 10000000) return "₹" + (v / 10000000).toFixed(v >= 100000000 ? 0 : 1).replace(/\.0$/, "") + " Cr";
    if (v >= 100000) return "₹" + (v / 100000).toFixed(v >= 1000000 ? 0 : 1).replace(/\.0$/, "") + " L";
    return money(v);
  }

  function initials(name) {
    var parts = String(name || "?").trim().split(/\s+/);
    var s = (parts[0] || "?").charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : "");
    return s.toUpperCase();
  }

  // ---------- Icons ----------
  var ICON_PATHS = {
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22 6 12 13 2 6"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    board: '<rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="3" width="5" height="12" rx="1"/><rect x="17" y="3" width="4" height="8" rx="1"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    rupee: '<path d="M6 3h12"/><path d="M6 8h12"/><path d="M6 13l8.5 8"/><path d="M6 13h3a5 5 0 0 0 0-10"/>',
    trophy: '<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3"/><path d="M7 5H4v2a3 3 0 0 0 3 3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    arrowIn: '<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
    arrowOut: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
    swap: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    hash: '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
    note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>'
  };

  function icon(name, size) {
    var s = size || 16;
    return '<svg class="ws-ico" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[name] || "") + "</svg>";
  }

  // ---------- Small components ----------
  function btn(label, opts) {
    opts = opts || {};
    var cls = "ws-btn ws-btn--" + (opts.variant || "secondary") + (opts.size === "sm" ? " ws-btn--sm" : "") + (opts.className ? " " + opts.className : "");
    var node = el(opts.href ? "a" : "button", {
      className: cls,
      type: opts.href ? null : (opts.type || "button"),
      href: opts.href || null,
      target: opts.target || null,
      rel: opts.target ? "noopener" : null,
      title: opts.title || null,
      "aria-label": opts.ariaLabel || null,
      disabled: opts.disabled || null
    });
    node.innerHTML = (opts.icon ? icon(opts.icon, opts.size === "sm" ? 14 : 15) : "") + (label ? "<span>" + esc(label) + "</span>" : "");
    if (opts.onClick) node.addEventListener("click", opts.onClick);
    return node;
  }

  function badge(text, tone) {
    return el("span", { className: "ws-badge ws-badge--" + (tone || "muted"), text: text });
  }

  function dot(tone) {
    return el("span", { className: "ws-dot ws-dot--" + (tone || "muted"), "aria-hidden": "true" });
  }

  function avatar(name, size) {
    return el("span", { className: "ws-avatar" + (size === "lg" ? " ws-avatar--lg" : ""), text: initials(name), "aria-hidden": "true" });
  }

  function pageHeader(opts) {
    var head = el("div", { className: "ws-page-head" });
    var left = el("div", { className: "ws-page-head__text" });
    if (opts.back) {
      left.appendChild(el("a", { className: "ws-back", href: opts.back.href, html: icon("back", 14) + "<span>" + esc(opts.back.label) + "</span>" }));
    }
    var h = el("h1", { className: "ws-page-title" }, opts.title);
    if (opts.titleExtra) append(h, opts.titleExtra);
    left.appendChild(h);
    if (opts.subtitle) left.appendChild(el("p", { className: "ws-page-sub" }, opts.subtitle));
    head.appendChild(left);
    if (opts.actions && opts.actions.length) {
      head.appendChild(el("div", { className: "ws-page-actions" }, opts.actions));
    }
    return head;
  }

  function kpi(opts) {
    var card = el(opts.href ? "a" : "div", { className: "ws-kpi ws-kpi--" + (opts.tone || "blue"), href: opts.href || null });
    card.appendChild(el("div", { className: "ws-kpi__icon", html: icon(opts.icon || "target", 18) }));
    var body = el("div", { className: "ws-kpi__body" });
    body.appendChild(el("div", { className: "ws-kpi__label", text: opts.label }));
    body.appendChild(el("div", { className: "ws-kpi__value", text: opts.value }));
    if (opts.hint) body.appendChild(el("div", { className: "ws-kpi__hint", text: opts.hint }));
    card.appendChild(body);
    return card;
  }

  function card(title, opts, children) {
    opts = opts || {};
    var c = el("section", { className: "ws-card" + (opts.className ? " " + opts.className : "") });
    if (title || opts.actions) {
      var head = el("div", { className: "ws-card__head" });
      head.appendChild(el("h3", { className: "ws-card__title" }, title || ""));
      if (opts.actions) head.appendChild(el("div", { className: "ws-card__actions" }, opts.actions));
      c.appendChild(head);
    }
    var body = el("div", { className: "ws-card__body" + (opts.flush ? " ws-card__body--flush" : "") });
    append(body, children);
    c.appendChild(body);
    return c;
  }

  function emptyState(opts) {
    var box = el("div", { className: "ws-empty" + (opts.compact ? " ws-empty--compact" : "") });
    box.appendChild(el("div", { className: "ws-empty__icon", html: icon(opts.icon || "info", 22) }));
    box.appendChild(el("div", { className: "ws-empty__title", text: opts.title }));
    if (opts.text) box.appendChild(el("p", { className: "ws-empty__text", text: opts.text }));
    if (opts.action) box.appendChild(el("div", { className: "ws-empty__action" }, opts.action));
    return box;
  }

  function notice(text, tone, iconName) {
    return el("div", { className: "ws-notice ws-notice--" + (tone || "info"), html: icon(iconName || "info", 16) + "<span>" + esc(text) + "</span>" });
  }

  // Segmented control: options = [[value, label, iconName]]
  function segmented(options, value, onChange, ariaLabel) {
    var wrap = el("div", { className: "ws-seg", role: "group", "aria-label": ariaLabel || null });
    options.forEach(function (o) {
      var b = el("button", { type: "button", className: "ws-seg__btn" + (o[0] === value ? " is-active" : ""), "aria-pressed": o[0] === value ? "true" : "false" });
      b.innerHTML = (o[2] ? icon(o[2], 14) : "") + "<span>" + esc(o[1]) + "</span>";
      b.addEventListener("click", function () { onChange(o[0]); });
      wrap.appendChild(b);
    });
    return wrap;
  }

  // ---------- Form controls ----------
  function input(name, value, attrs) {
    var a = { className: "ws-input", name: name, id: "f_" + name, value: value === undefined || value === null ? "" : value, type: "text" };
    for (var k in attrs || {}) if (Object.prototype.hasOwnProperty.call(attrs, k)) a[k] = attrs[k];
    var node = el("input", a);
    if (value !== undefined && value !== null) node.value = value;
    return node;
  }

  function textarea(name, value, attrs) {
    var a = { className: "ws-input ws-textarea", name: name, id: "f_" + name, rows: 3 };
    for (var k in attrs || {}) if (Object.prototype.hasOwnProperty.call(attrs, k)) a[k] = attrs[k];
    var node = el("textarea", a);
    node.value = value || "";
    return node;
  }

  // options: [[value, label]] or [{value,label}] or ["value"]; groups: {label, options}
  function select(name, options, value, attrs) {
    var a = { className: "ws-input ws-select", name: name, id: "f_" + name };
    for (var k in attrs || {}) if (Object.prototype.hasOwnProperty.call(attrs, k)) a[k] = attrs[k];
    var node = el("select", a);
    function addOpt(parent, o) {
      var v, l;
      if (o instanceof Array) { v = o[0]; l = o[1]; }
      else if (typeof o === "object") { v = o.value; l = o.label; }
      else { v = o; l = o; }
      parent.appendChild(el("option", { value: v, text: l }));
    }
    (options || []).forEach(function (o) {
      if (o && o.options) {
        var g = el("optgroup", { label: o.label });
        o.options.forEach(function (x) { addOpt(g, x); });
        node.appendChild(g);
      } else addOpt(node, o);
    });
    if (value !== undefined && value !== null) node.value = String(value);
    return node;
  }

  function field(label, control, opts) {
    opts = opts || {};
    var f = el("div", { className: "ws-field" + (opts.full ? " ws-field--full" : "") + (opts.className ? " " + opts.className : "") });
    var id = control && control.id;
    f.appendChild(el("label", { className: "ws-label", "for": id || null }, [label, opts.required ? el("span", { className: "ws-req", text: " *" }) : null]));
    f.appendChild(control);
    if (opts.hint) f.appendChild(el("div", { className: "ws-hint", text: opts.hint }));
    return f;
  }

  function formGrid(children, cols) {
    return el("div", { className: "ws-form-grid" + (cols === 1 ? " ws-form-grid--1" : cols === 3 ? " ws-form-grid--3" : "") }, children);
  }

  function formValues(root) {
    var out = {};
    var fields = root.querySelectorAll("input[name], select[name], textarea[name]");
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (f.type === "checkbox") out[f.name] = f.checked;
      else if (f.type === "radio") { if (f.checked) out[f.name] = f.value; }
      else out[f.name] = typeof f.value === "string" ? f.value.trim() : f.value;
    }
    return out;
  }

  // ---------- Toast ----------
  function toast(message, type) {
    var host = document.getElementById("toast-container");
    if (!host) return;
    var t = el("div", { className: "toast toast-" + (type || "info"), role: "status" }, el("span", null, message));
    host.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3800);
  }

  // ---------- Modal ----------
  // opts: title, body (node), size ("sm"|"md"|"lg"), submitLabel, danger,
  // onSubmit(values, form) -> return a string to show an error and keep open,
  // or false to keep open silently. hideSubmit, cancelLabel, footerExtra.
  var openModals = [];

  function modal(opts) {
    var overlay = el("div", { className: "ws-modal-overlay" });
    var dialog = el("form", { className: "ws-modal ws-modal--" + (opts.size || "md"), role: "dialog", "aria-modal": "true", "aria-labelledby": "wsModalTitle" + openModals.length, novalidate: true });
    var head = el("div", { className: "ws-modal__head" });
    head.appendChild(el("h3", { className: "ws-modal__title", id: "wsModalTitle" + openModals.length, text: opts.title }));
    var x = el("button", { type: "button", className: "ws-icon-btn", "aria-label": "Close", html: icon("x", 18) });
    head.appendChild(x);
    dialog.appendChild(head);
    if (opts.subtitle) dialog.appendChild(el("p", { className: "ws-modal__sub", text: opts.subtitle }));

    var body = el("div", { className: "ws-modal__body" });
    append(body, opts.body);
    var err = el("div", { className: "ws-form-error", role: "alert" });
    body.appendChild(err);
    dialog.appendChild(body);

    var foot = el("div", { className: "ws-modal__foot" });
    if (opts.footerExtra) foot.appendChild(el("div", { className: "ws-modal__foot-left" }, opts.footerExtra));
    var cancel = btn(opts.cancelLabel || (opts.hideSubmit ? "Close" : "Cancel"), { variant: "ghost" });
    foot.appendChild(cancel);
    var submit = null;
    if (!opts.hideSubmit) {
      submit = btn(opts.submitLabel || "Save", { variant: opts.danger ? "danger" : "primary", type: "submit" });
      foot.appendChild(submit);
    }
    dialog.appendChild(foot);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    document.body.classList.add("ws-modal-open");

    var api = {
      root: dialog,
      close: close,
      setError: function (msg) {
        err.textContent = msg || "";
        err.classList.toggle("is-visible", !!msg);
      }
    };
    openModals.push(api);

    function close() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.removeEventListener("keydown", onKey);
      openModals = openModals.filter(function (m) { return m !== api; });
      if (!openModals.length) document.body.classList.remove("ws-modal-open");
      if (opts.onClose) opts.onClose();
    }

    function onKey(e) {
      if (e.key === "Escape" && openModals[openModals.length - 1] === api) close();
    }

    document.addEventListener("keydown", onKey);
    x.addEventListener("click", close);
    cancel.addEventListener("click", close);
    overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) close(); });
    dialog.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!opts.onSubmit) { close(); return; }
      api.setError("");
      var res = opts.onSubmit(formValues(dialog), dialog, api);
      if (typeof res === "string") {
        api.setError(res);
        return;
      }
      if (res === false) return;
      close();
    });

    setTimeout(function () {
      var first = dialog.querySelector(".ws-modal__body input:not([type=hidden]):not([type=checkbox]), .ws-modal__body select, .ws-modal__body textarea");
      (first || submit || cancel).focus();
    }, 30);
    return api;
  }

  function confirmDialog(opts) {
    return modal({
      title: opts.title,
      size: "sm",
      body: el("p", { className: "ws-confirm-text", text: opts.text }),
      submitLabel: opts.confirmLabel || "Confirm",
      danger: opts.danger,
      onSubmit: function () { opts.onConfirm(); }
    });
  }

  // ---------- Table ----------
  // columns: [{key, label, render(row) -> node|string, className, sortValue(row)}]
  // opts: rows, onRowClick(row), selectable, selected (object id->true), onSelect(selectedIds), empty (node)
  function table(columns, rows, opts) {
    opts = opts || {};
    var wrap = el("div", { className: "ws-table-wrap" });
    if (!rows.length && opts.empty) {
      wrap.appendChild(opts.empty);
      return wrap;
    }
    var t = el("table", { className: "ws-table" });
    var thead = el("thead");
    var hr = el("tr");
    var selected = opts.selected || {};
    var rowChecks = [];
    var all = null;
    if (opts.selectable) {
      all = el("input", { type: "checkbox", className: "ws-check", "aria-label": "Select all" });
      all.addEventListener("change", function () {
        rows.forEach(function (r) { if (all.checked) selected[r.id] = true; else delete selected[r.id]; });
        rowChecks.forEach(function (c) { c.checked = all.checked; });
        if (opts.onSelect) opts.onSelect(Object.keys(selected));
      });
      hr.appendChild(el("th", { className: "ws-col-check" }, all));
    }
    columns.forEach(function (c) {
      hr.appendChild(el("th", { className: c.className || null, text: c.label }));
    });
    thead.appendChild(hr);
    t.appendChild(thead);
    var tbody = el("tbody");
    rows.forEach(function (r) {
      var tr = el("tr", { className: opts.onRowClick ? "is-clickable" : null });
      if (opts.rowClass) {
        var rc = opts.rowClass(r);
        if (rc) tr.className += " " + rc;
      }
      if (opts.selectable) {
        var cb = el("input", { type: "checkbox", className: "ws-check", "aria-label": "Select row" });
        cb.checked = !!selected[r.id];
        cb.addEventListener("click", function (e) { e.stopPropagation(); });
        cb.addEventListener("change", function () {
          if (cb.checked) selected[r.id] = true; else delete selected[r.id];
          if (all) all.checked = rows.every(function (x) { return selected[x.id]; });
          if (opts.onSelect) opts.onSelect(Object.keys(selected));
        });
        rowChecks.push(cb);
        tr.appendChild(el("td", { className: "ws-col-check" }, cb));
      }
      columns.forEach(function (c) {
        var td = el("td", { className: c.className || null, "data-label": c.label });
        var v = c.render ? c.render(r) : r[c.key];
        if (v === null || v === undefined || v === "") v = "—";
        append(td, v);
        tr.appendChild(td);
      });
      if (opts.onRowClick) {
        tr.addEventListener("click", function (e) {
          if (e.target.closest("a, button, input, select, label")) return;
          opts.onRowClick(r);
        });
      }
      tbody.appendChild(tr);
    });
    if (all) all.checked = rows.length > 0 && rows.every(function (x) { return selected[x.id]; });
    t.appendChild(tbody);
    wrap.appendChild(t);
    return wrap;
  }

  // ---------- CSV ----------
  function csvCell(v) {
    if (v === null || v === undefined) return "";
    var s = String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // keep spreadsheet apps from running formulas
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  // columns: [[header, fn(row)]]
  function downloadCsv(filename, rows, columns) {
    var lines = [columns.map(function (c) { return csvCell(c[0]); }).join(",")];
    rows.forEach(function (r) {
      lines.push(columns.map(function (c) { return csvCell(c[1](r)); }).join(","));
    });
    var blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = el("a", { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 500);
  }

  // RFC-4180-ish parser; returns array of objects keyed by header.
  function parseCsv(text) {
    text = String(text || "").replace(/^﻿/, "");
    // Meta exports lead CSVs as UTF-16 tab-separated; detect tabs in the header.
    var firstLine = text.split(/\r?\n/)[0] || "";
    var sep = firstLine.split("\t").length > firstLine.split(",").length ? "\t" : ",";
    var rows = [];
    var row = [];
    var cell = "";
    var inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else inQ = false;
        } else cell += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === sep) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text.charAt(i + 1) === "\n") i++;
        row.push(cell); cell = "";
        if (row.length > 1 || row[0] !== "") rows.push(row);
        row = [];
      } else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    if (!rows.length) return { headers: [], rows: [] };
    var headers = rows[0].map(function (h) { return h.trim(); });
    var out = rows.slice(1).map(function (r) {
      var o = {};
      headers.forEach(function (h, idx) { o[h] = (r[idx] || "").trim(); });
      return o;
    });
    return { headers: headers, rows: out };
  }

  function readFileText(file, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var buf = new Uint8Array(reader.result);
      var text;
      try {
        if (buf[0] === 0xff && buf[1] === 0xfe) text = new TextDecoder("utf-16le").decode(buf);
        else if (buf[0] === 0xfe && buf[1] === 0xff) text = new TextDecoder("utf-16be").decode(buf);
        else text = new TextDecoder("utf-8").decode(buf);
      } catch (e) {
        cb(e);
        return;
      }
      cb(null, text);
    };
    reader.onerror = function () { cb(reader.error || new Error("Could not read the file")); };
    reader.readAsArrayBuffer(file);
  }

  // Digits only, keeps a leading + ; used for matching and WhatsApp links.
  function phoneDigits(phone) {
    return String(phone || "").replace(/[^\d]/g, "");
  }

  function whatsappLink(phone, text) {
    var d = phoneDigits(phone);
    if (!d) return null;
    if (d.length === 10) d = "91" + d; // Indian mobile without country code
    return "https://wa.me/" + d + (text ? "?text=" + encodeURIComponent(text) : "");
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 200);
    };
  }

  // Search box that keeps focus while the list re-renders.
  function searchBox(value, placeholder, onInput) {
    var wrap = el("label", { className: "ws-search" });
    wrap.innerHTML = icon("search", 15);
    var inp = el("input", { type: "search", className: "ws-search__input", placeholder: placeholder || "Search…", "aria-label": placeholder || "Search" });
    inp.value = value || "";
    inp.addEventListener("input", debounce(function () { onInput(inp.value); }, 180));
    wrap.appendChild(inp);
    return wrap;
  }

  global.SeagoWS = {
    el: el,
    append: append,
    esc: esc,
    setTitle: setTitle,
    load: load,
    save: save,
    notifyChanged: notifyChanged,
    uid: uid,
    nowIso: nowIso,
    byId: byId,
    today: today,
    localDate: localDate,
    addDays: addDays,
    parseDay: parseDay,
    fmtDate: fmtDate,
    fmtDateTime: fmtDateTime,
    timeAgo: timeAgo,
    dueLabel: dueLabel,
    num: num,
    money: money,
    moneyShort: moneyShort,
    initials: initials,
    icon: icon,
    btn: btn,
    badge: badge,
    dot: dot,
    avatar: avatar,
    pageHeader: pageHeader,
    kpi: kpi,
    card: card,
    emptyState: emptyState,
    notice: notice,
    segmented: segmented,
    input: input,
    textarea: textarea,
    select: select,
    field: field,
    formGrid: formGrid,
    formValues: formValues,
    toast: toast,
    modal: modal,
    confirm: confirmDialog,
    table: table,
    downloadCsv: downloadCsv,
    parseCsv: parseCsv,
    readFileText: readFileText,
    phoneDigits: phoneDigits,
    whatsappLink: whatsappLink,
    debounce: debounce,
    searchBox: searchBox
  };
})(window);
