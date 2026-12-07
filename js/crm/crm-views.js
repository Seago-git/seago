/**
 * Seagö CRM screens.
 * Routes (handled by admin.js → SeagoCRM.renderCrmScreen):
 *   #/crm/overview · #/crm/leads[/id] · #/crm/customers[/id] · #/crm/followups
 *   #/crm/inbox[/conversationId] · #/crm/integrations · #/crm/team
 */
(function (global) {
  "use strict";

  var WS = global.SeagoWS;
  var D = global.SeagoCrmData;
  var el = WS.el;

  var VIEW_KEY = "seago_crm_lead_view";
  var ui = {
    leadView: (function () { try { return localStorage.getItem(VIEW_KEY) || "table"; } catch (e) { return "table"; } })(),
    leadQ: "",
    leadStage: "all",
    leadSource: "all",
    leadOwner: "all",
    selected: {},
    custQ: "",
    custType: "all",
    fuTab: "due",
    fuOwner: "all",
    activityType: "note"
  };

  var current = { action: "", id: "" };

  function root() { return document.getElementById("page-root"); }

  function mount(node) {
    var r = root();
    if (!r) return;
    r.innerHTML = "";
    r.appendChild(node);
  }

  function rerender() { renderCrmScreen(current.action, current.id, true); }

  function go(hash) {
    if (location.hash === hash) rerender();
    else location.hash = hash;
  }

  // ---------- Shared bits ----------
  function stageBadge(key) {
    var m = D.stageMeta(key);
    return WS.badge(m.label, m.tone);
  }

  function priorityBadge(key) {
    if (!key || key === "normal") return null;
    var m = D.priorityMeta(key);
    return WS.badge(m.label, m.tone);
  }

  function dueChip(dateStr) {
    var d = WS.dueLabel(dateStr);
    return el("span", { className: "ws-due ws-due--" + d.tone, html: WS.icon("calendar", 13) + "<span>" + WS.esc(d.text) + "</span>" });
  }

  function personCell(name, sub, href) {
    var wrap = el("div", { className: "ws-person" });
    wrap.appendChild(WS.avatar(name));
    var t = el("div", { className: "ws-person__text" });
    t.appendChild(href ? el("a", { href: href, className: "ws-person__name", text: name }) : el("span", { className: "ws-person__name", text: name }));
    if (sub) t.appendChild(el("span", { className: "ws-person__sub", text: sub }));
    wrap.appendChild(t);
    return wrap;
  }

  function contactActions(rec, small) {
    var size = small ? "sm" : null;
    var out = [];
    if (rec.phone) out.push(WS.btn(small ? "" : "Call", { icon: "phone", href: "tel:" + rec.phone.replace(/[^\d+]/g, ""), size: size, title: "Call " + rec.phone, ariaLabel: "Call" }));
    var wa = WS.whatsappLink(rec.phone, "Hello " + String(rec.name || "").split(" ")[0] + ", this is the Seagö team.");
    if (wa) out.push(WS.btn(small ? "" : "WhatsApp", { icon: "chat", href: wa, target: "_blank", size: size, title: "Open WhatsApp chat", ariaLabel: "WhatsApp" }));
    if (rec.email) out.push(WS.btn(small ? "" : "Email", { icon: "mail", href: "mailto:" + rec.email, size: size, title: "Email " + rec.email, ariaLabel: "Email" }));
    return out;
  }

  function ownerLabel(name) { return name || "Unassigned"; }

  function sourceOptions(withAll) {
    var o = D.SOURCES.map(function (s) { return [s.key, s.label]; });
    if (withAll) o.unshift(["all", "All sources"]);
    return o;
  }

  function stageOptions(withAll) {
    var o = D.STAGES.map(function (s) { return [s.key, s.label]; });
    if (withAll) o.unshift(["all", "All stages"]);
    return o;
  }

  function priorityOptions() { return D.PRIORITIES.map(function (p) { return [p.key, p.label]; }); }

  function productInput(value) {
    var listId = "dlProducts" + Math.floor(Math.random() * 1e6);
    var inp = WS.input("product", value, { list: listId, placeholder: "Pick from the catalogue or type" });
    var dl = el("datalist", { id: listId });
    D.productOptions().forEach(function (g) {
      g.options.forEach(function (n) { dl.appendChild(el("option", { value: n })); });
    });
    var wrap = el("div", null, [inp, dl]);
    wrap.id = "";
    inp.id = "f_product";
    return { wrap: wrap, input: inp };
  }

  function storageNotice() {
    return WS.notice("CRM data is saved in this browser only, for now. Keep a copy with Settings → Export & Backups. It moves to the Seagö server in a later phase so the whole team sees the same data.", "info", "lock");
  }

  // ---------- Modals ----------
  function openLeadModal(prefill, onDone) {
    prefill = prefill || {};
    var p = productInput(prefill.product || "");
    var followCheck = el("input", { type: "checkbox", name: "schedule", className: "ws-check", id: "f_schedule" });
    followCheck.checked = true;
    var body = [
      WS.formGrid([
        WS.field("Name", WS.input("name", prefill.name, { placeholder: "Customer or contact person", autocomplete: "off" }), { required: true }),
        WS.field("Company / organisation", WS.input("company", prefill.company)),
        WS.field("Phone", WS.input("phone", prefill.phone, { type: "tel", placeholder: "+91 …" })),
        WS.field("Email", WS.input("email", prefill.email, { type: "email" })),
        WS.field("Location", WS.input("location", prefill.location, { placeholder: "City / harbour / state" })),
        WS.field("Customer type", WS.select("customer_type", [["", "Choose…"]].concat(D.CUSTOMER_TYPES.map(function (t) { return [t, t]; })), prefill.customer_type || ""))
      ]),
      el("h4", { className: "ws-form-section", text: "Enquiry" }),
      WS.formGrid([
        WS.field("Source", WS.select("channel", sourceOptions(false), prefill.channel || "phone"), { required: true }),
        WS.field("Campaign / reference", WS.input("campaign", prefill.campaign, { placeholder: "Optional, e.g. Kerala Feb ad" })),
        WS.field("Product interest", p.wrap, { className: "" }),
        WS.field("Quantity", WS.input("quantity", prefill.quantity, { type: "number", min: "1", step: "1", placeholder: "1" })),
        WS.field("Estimated value (₹)", WS.input("estimated_value", prefill.estimated_value, { type: "number", min: "0", step: "1000", placeholder: "Optional" })),
        WS.field("Priority", WS.select("priority", priorityOptions(), prefill.priority || "normal")),
        WS.field("Owner", WS.select("assigned_to", D.ownerOptions(false), prefill.assigned_to !== undefined ? prefill.assigned_to : D.CURRENT_USER)),
        WS.field("What did they ask for?", WS.textarea("message", prefill.message, { rows: 3, placeholder: "Requirement, boat type, timeline…" }), { full: true })
      ]),
      el("div", { className: "ws-inline-check" }, [
        followCheck,
        el("label", { "for": "f_schedule", text: "Schedule the first follow-up" }),
        WS.select("follow_up_type", D.FOLLOWUP_TYPES.map(function (t) { return [t.key, t.label]; }), "call", { className: "ws-input ws-select ws-input--inline", "aria-label": "Follow-up type" }),
        WS.input("follow_up_date", WS.addDays(WS.today(), 1), { type: "date", className: "ws-input ws-input--inline", "aria-label": "Follow-up date" })
      ])
    ];
    var dupConfirmed = false;
    WS.modal({
      title: prefill.contact_id ? "New lead for " + prefill.name : "New lead",
      size: "lg",
      body: body,
      submitLabel: "Save lead",
      onSubmit: function (v) {
        if (!v.name) return "Enter the customer's name.";
        if (!v.phone && !v.email) return "Add a phone number or an email so the team can follow up.";
        if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return "That email address doesn't look right.";
        if (!dupConfirmed && v.phone) {
          var dup = D.leads().filter(function (l) { return D.isOpen(l) && D.samePhone(l.phone, v.phone); })[0];
          if (dup) {
            dupConfirmed = true;
            return "An open lead with this phone number already exists: " + dup.name + " (" + D.stageMeta(dup.stage).label + "). Press Save lead again to add another one anyway.";
          }
        }
        if (prefill.contact_id) v.contact_id = prefill.contact_id;
        if (!v.schedule) v.follow_up_date = "";
        var lead = D.createLead(v);
        WS.toast("Lead saved: " + lead.name, "success");
        if (onDone) onDone(lead);
        else go("#/crm/leads/" + lead.id);
      }
    });
  }

  function openLostModal(lead, onDone) {
    WS.modal({
      title: "Mark as lost",
      subtitle: "Recording why a lead was lost helps spot patterns later.",
      size: "sm",
      body: WS.formGrid([
        WS.field("Reason", WS.select("lost_reason", D.LOST_REASONS.map(function (r) { return [r, r]; }), D.LOST_REASONS[0])),
        WS.field("Details (optional)", WS.textarea("detail", "", { rows: 2 }))
      ], 1),
      submitLabel: "Mark as lost",
      danger: true,
      onSubmit: function (v) {
        D.updateLead(lead.id, { stage: "lost", lost_reason: v.lost_reason });
        if (v.detail) D.addActivity(lead.id, "note", v.detail);
        WS.toast(lead.name + " marked as lost", "info");
        if (onDone) onDone();
      }
    });
  }

  function changeStage(lead, stage, onDone) {
    if (stage === lead.stage) return;
    if (stage === "lost") { openLostModal(lead, onDone); return; }
    D.updateLead(lead.id, { stage: stage });
    WS.toast(lead.name + " → " + D.stageMeta(stage).label, stage === "won" ? "success" : "info");
    if (onDone) onDone();
  }

  function openFollowupModal(existing, preset, onDone) {
    existing = existing || null;
    preset = preset || {};
    var f = existing || {};
    var openLeads = D.leads().filter(function (l) { return D.isOpen(l) || l.id === (f.lead_id || preset.lead_id); });
    var leadOpts = [["", "Not linked to a lead"]].concat(openLeads.map(function (l) { return [l.id, l.name + (l.company ? " · " + l.company : "")]; }));
    WS.modal({
      title: existing ? "Edit follow-up" : "New follow-up",
      size: "md",
      body: WS.formGrid([
        WS.field("What needs doing?", WS.input("title", f.title || preset.title || "", { placeholder: "e.g. Call to confirm sea-trial date" }), { required: true, full: true }),
        WS.field("Type", WS.select("type", D.FOLLOWUP_TYPES.map(function (t) { return [t.key, t.label]; }), f.type || preset.type || "call")),
        WS.field("Lead", WS.select("lead_id", leadOpts, f.lead_id || preset.lead_id || "")),
        WS.field("Due date", WS.input("due_date", f.due_date || preset.due_date || WS.addDays(WS.today(), 1), { type: "date" }), { required: true }),
        WS.field("Time (optional)", WS.input("due_time", f.due_time || "", { type: "time" })),
        WS.field("Owner", WS.select("assigned_to", D.ownerOptions(false), f.assigned_to !== undefined ? f.assigned_to : (preset.assigned_to !== undefined ? preset.assigned_to : D.CURRENT_USER))),
        WS.field("Priority", WS.select("priority", priorityOptions(), f.priority || "normal")),
        WS.field("Notes", WS.textarea("notes", f.notes || "", { rows: 2 }), { full: true })
      ]),
      submitLabel: existing ? "Save changes" : "Add follow-up",
      onSubmit: function (v) {
        if (!v.title) return "Describe the follow-up.";
        if (!v.due_date) return "Pick a due date.";
        if (existing) {
          var lead = v.lead_id ? D.getLead(v.lead_id) : null;
          v.related_name = lead ? lead.name : (existing.lead_id === v.lead_id ? existing.related_name : "");
          v.contact_id = lead ? lead.contact_id : existing.contact_id;
          D.updateFollowup(existing.id, v);
          WS.toast("Follow-up updated", "success");
        } else {
          if (preset.contact_id && !v.lead_id) v.contact_id = preset.contact_id;
          if (preset.related_name && !v.lead_id) v.related_name = preset.related_name;
          D.createFollowup(v);
          WS.toast("Follow-up scheduled for " + WS.fmtDate(v.due_date), "success");
        }
        if (onDone) onDone();
      }
    });
  }

  function openCompleteModal(t, onDone) {
    var next = el("input", { type: "checkbox", name: "schedule_next", className: "ws-check", id: "f_schedule_next" });
    WS.modal({
      title: "Complete follow-up",
      subtitle: t.title,
      size: "sm",
      body: [
        WS.field("Outcome (optional)", WS.textarea("outcome", "", { rows: 3, placeholder: "What happened? e.g. Asked for quotation for 2 × 10 HP" }), { full: true }),
        el("div", { className: "ws-inline-check" }, [
          next,
          el("label", { "for": "f_schedule_next", text: "Schedule the next follow-up on" }),
          WS.input("next_date", WS.addDays(WS.today(), 3), { type: "date", className: "ws-input ws-input--inline", "aria-label": "Next follow-up date" })
        ])
      ],
      submitLabel: "Mark done",
      onSubmit: function (v) {
        D.completeFollowup(t.id, v.outcome);
        if (v.schedule_next && v.next_date) {
          D.createFollowup({ title: "Follow up: " + (t.related_name || t.title), type: t.type, due_date: v.next_date, lead_id: t.lead_id, contact_id: t.contact_id, related_name: t.related_name, assigned_to: t.assigned_to, priority: t.priority });
        }
        WS.toast("Follow-up done", "success");
        if (onDone) onDone();
      }
    });
  }

  function openCustomerModal(existing, onDone) {
    var c = existing || {};
    WS.modal({
      title: existing ? "Edit customer" : "Add customer",
      size: "lg",
      body: WS.formGrid([
        WS.field("Name", WS.input("name", c.name), { required: true }),
        WS.field("Company / organisation", WS.input("company", c.company)),
        WS.field("Phone", WS.input("phone", c.phone, { type: "tel" })),
        WS.field("Email", WS.input("email", c.email, { type: "email" })),
        WS.field("Location", WS.input("location", c.location)),
        WS.field("Customer type", WS.select("customer_type", [["", "Choose…"]].concat(D.CUSTOMER_TYPES.map(function (t) { return [t, t]; })), c.customer_type || "")),
        WS.field("GSTIN", WS.input("gstin", c.gstin, { placeholder: "For quotations and invoices", maxlength: "15" })),
        WS.field("Billing address", WS.textarea("address", c.address, { rows: 2 })),
        WS.field("Notes", WS.textarea("notes", c.notes, { rows: 2 }), { full: true })
      ]),
      submitLabel: existing ? "Save changes" : "Add customer",
      onSubmit: function (v) {
        if (!v.name) return "Enter the customer's name.";
        if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return "That email address doesn't look right.";
        if (v.gstin && !/^[0-9A-Z]{15}$/i.test(v.gstin)) return "A GSTIN has 15 letters and digits.";
        v.gstin = v.gstin.toUpperCase();
        if (!existing) {
          var dup = (v.phone || v.email) ? D.findContact(v.phone, v.email) : null;
          if (dup) return "A customer with this phone or email already exists: " + dup.name + ".";
          var created = D.createContact(v);
          WS.toast("Customer added", "success");
          if (onDone) onDone(created); else go("#/crm/customers/" + created.id);
          return;
        }
        D.updateContact(existing.id, v);
        WS.toast("Customer updated", "success");
        if (onDone) onDone();
      }
    });
  }

  // ---------- CSV import ----------
  var IMPORT_FIELDS = [
    { key: "name", label: "Name", guess: ["full_name", "full name", "name", "customer name", "contact name", "lead name", "customer"] },
    { key: "first_name", label: "First name", guess: ["first_name", "first name", "firstname"] },
    { key: "last_name", label: "Last name", guess: ["last_name", "last name", "lastname", "surname"] },
    { key: "phone", label: "Phone", guess: ["phone_number", "phone number", "phone", "mobile", "mobile number", "contact number", "whatsapp", "contact"] },
    { key: "email", label: "Email", guess: ["email", "email address", "e-mail", "mail"] },
    { key: "company", label: "Company", guess: ["company_name", "company name", "company", "organisation", "organization", "business"] },
    { key: "location", label: "Location", guess: ["city", "location", "district", "state", "town", "place"] },
    { key: "product", label: "Product interest", guess: ["product", "product interest", "interest", "model", "requirement", "which_product_are_you_interested_in?"] },
    { key: "message", label: "Message / notes", guess: ["message", "comments", "comment", "notes", "enquiry", "inquiry", "details", "description"] },
    { key: "campaign", label: "Campaign", guess: ["campaign_name", "campaign", "ad_name", "form_name", "adset_name"] },
    { key: "created_at", label: "Date received", guess: ["created_time", "created at", "date", "submitted", "timestamp", "time"] }
  ];

  function guessHeader(headers, guesses) {
    var lower = headers.map(function (h) { return h.toLowerCase().replace(/\s+/g, " ").trim(); });
    for (var g = 0; g < guesses.length; g++) {
      var idx = lower.indexOf(guesses[g]);
      if (idx !== -1) return headers[idx];
    }
    for (var g2 = 0; g2 < guesses.length; g2++) {
      for (var i = 0; i < lower.length; i++) if (guesses[g2].length > 3 && lower[i].indexOf(guesses[g2]) !== -1) return headers[i];
    }
    return "";
  }

  function cleanPhone(p) {
    return String(p || "").replace(/^p:/i, "").trim();
  }

  function openImportModal() {
    var parsed = null;
    var fileInput = el("input", { type: "file", accept: ".csv,.tsv,text/csv,text/tab-separated-values", className: "ws-file", id: "f_csvfile" });
    var mapBox = el("div", { className: "ws-import-map" });
    var info = el("div", { className: "ws-hint" });
    var skipDup = el("input", { type: "checkbox", name: "skip_duplicates", className: "ws-check", id: "f_skipdup" });
    skipDup.checked = true;

    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      mapBox.innerHTML = "";
      info.textContent = "";
      parsed = null;
      if (!file) return;
      WS.readFileText(file, function (err, text) {
        if (err) { info.textContent = "Could not read this file."; return; }
        parsed = WS.parseCsv(text);
        if (!parsed.rows.length) { info.textContent = "No rows found. The first row must hold the column names."; parsed = null; return; }
        info.textContent = parsed.rows.length + " rows found. Check which column goes into each CRM field:";
        var opts = [["", "— not in file —"]].concat(parsed.headers.map(function (h) { return [h, h]; }));
        var grid = el("div", { className: "ws-form-grid ws-form-grid--3" });
        IMPORT_FIELDS.forEach(function (f) {
          grid.appendChild(WS.field(f.label, WS.select("map_" + f.key, opts, guessHeader(parsed.headers, f.guess))));
        });
        mapBox.appendChild(grid);
      });
    });

    WS.modal({
      title: "Import leads from CSV",
      subtitle: "Works with Meta (Facebook / Instagram) lead downloads, Google Sheets exports and most other lead lists.",
      size: "lg",
      body: [
        WS.field("CSV file", fileInput, { full: true, hint: "In Meta Business Suite: All tools → Instant Forms → Download leads (CSV)." }),
        info,
        mapBox,
        WS.formGrid([
          WS.field("Source for these leads", WS.select("channel", sourceOptions(false), "facebook")),
          WS.field("Assign to", WS.select("assigned_to", D.ownerOptions(false), D.CURRENT_USER))
        ]),
        el("div", { className: "ws-inline-check" }, [skipDup, el("label", { "for": "f_skipdup", text: "Skip rows whose phone or email is already a lead" })])
      ],
      submitLabel: "Import leads",
      onSubmit: function (v) {
        if (!parsed) return "Choose a CSV file first.";
        if (!v.map_name && !v.map_first_name) return "Choose the column that holds the name.";
        if (!v.map_phone && !v.map_email) return "Choose the phone or email column.";
        var existing = D.leads();
        var added = 0, skipped = 0, empty = 0;
        parsed.rows.forEach(function (r) {
          function get(k) { return v["map_" + k] ? (r[v["map_" + k]] || "").trim() : ""; }
          var name = get("name") || (get("first_name") + " " + get("last_name")).trim();
          var phone = cleanPhone(get("phone"));
          var email = get("email");
          if (!name && !phone && !email) { empty++; return; }
          if (v.skip_duplicates) {
            var dup = existing.some(function (l) {
              return (phone && D.samePhone(l.phone, phone)) || (email && l.email && l.email.toLowerCase() === email.toLowerCase());
            });
            if (dup) { skipped++; return; }
          }
          var created = get("created_at");
          var createdIso = created && !isNaN(new Date(created).getTime()) ? new Date(created).toISOString() : null;
          var lead = D.createLead({
            name: name || phone || email, phone: phone, email: email, company: get("company"),
            location: get("location"), product: get("product"), message: get("message"),
            campaign: get("campaign"), channel: v.channel, assigned_to: v.assigned_to, created_at: createdIso
          }, { importNote: "Imported from CSV (" + D.sourceLabel(v.channel) + ")" });
          existing.push(lead);
          added++;
        });
        WS.toast(added + " leads imported" + (skipped ? ", " + skipped + " duplicates skipped" : "") + (empty ? ", " + empty + " empty rows ignored" : ""), added ? "success" : "info");
        go("#/crm/leads");
      }
    });
  }

  function exportLeads(list) {
    WS.downloadCsv("seago-leads-" + WS.today() + ".csv", list, [
      ["Name", function (l) { return l.name; }],
      ["Company", function (l) { return l.company; }],
      ["Phone", function (l) { return l.phone; }],
      ["Email", function (l) { return l.email; }],
      ["Location", function (l) { return l.location; }],
      ["Customer type", function (l) { return l.customer_type; }],
      ["Source", function (l) { return D.sourceLabel(l.channel); }],
      ["Campaign", function (l) { return l.campaign; }],
      ["Product", function (l) { return l.product; }],
      ["Quantity", function (l) { return l.quantity; }],
      ["Estimated value (INR)", function (l) { return l.estimated_value; }],
      ["Stage", function (l) { return D.stageMeta(l.stage).label; }],
      ["Lost reason", function (l) { return l.lost_reason; }],
      ["Priority", function (l) { return D.priorityMeta(l.priority).label; }],
      ["Owner", function (l) { return l.assigned_to; }],
      ["Next follow-up", function (l) { var n = D.nextFollowup(l.id); return n ? n.due_date : ""; }],
      ["Enquiry", function (l) { return l.message; }],
      ["Created", function (l) { return WS.localDate(new Date(l.created_at)); }]
    ]);
  }

  // ======================================================================
  // OVERVIEW
  // ======================================================================
  function renderOverview() {
    WS.setTitle("CRM · Overview");
    var m = D.metrics();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "CRM overview",
      subtitle: "Your pipeline, follow-ups and new enquiries in one place.",
      actions: [
        WS.btn("Import CSV", { icon: "upload", onClick: openImportModal }),
        WS.btn("New lead", { icon: "plus", variant: "primary", onClick: function () { openLeadModal(); } })
      ]
    }));
    page.appendChild(storageNotice());

    var due = m.overdue.length + m.dueToday.length;
    var wonValue = m.wonThisMonth.reduce(function (s, l) { return s + (Number(l.estimated_value) || 0); }, 0);
    page.appendChild(el("div", { className: "ws-kpis" }, [
      WS.kpi({ label: "Open leads", value: WS.num(m.open), hint: m.newThisWeek + " new in the last 7 days", icon: "target", tone: "blue", href: "#/crm/leads" }),
      WS.kpi({ label: "Pipeline value", value: WS.moneyShort(m.pipelineValue), hint: "Estimated, open leads", icon: "rupee", tone: "cyan" }),
      WS.kpi({ label: "Follow-ups due", value: WS.num(due), hint: m.overdue.length ? m.overdue.length + " overdue" : "Nothing overdue", icon: "clock", tone: m.overdue.length ? "red" : "amber", href: "#/crm/followups" }),
      WS.kpi({ label: "Won this month", value: WS.num(m.wonThisMonth.length), hint: wonValue ? WS.moneyShort(wonValue) + " in orders" : (m.winRate === null ? "No closed leads yet" : "Win rate " + m.winRate + "%"), icon: "trophy", tone: "green" })
    ]));

    if (!m.total) {
      page.appendChild(WS.card(null, {}, WS.emptyState({
        icon: "users",
        title: "No leads yet",
        text: "Add your first enquiry by hand, or import a CSV of leads from Facebook / Instagram lead forms. Website enquiries will flow in automatically once the server connection is live.",
        action: [WS.btn("New lead", { icon: "plus", variant: "primary", onClick: function () { openLeadModal(); } }), WS.btn("Import CSV", { icon: "upload", onClick: openImportModal })]
      })));
      mount(page);
      return;
    }

    var grid = el("div", { className: "ws-grid ws-grid--2" });

    // Pipeline by stage
    var maxStage = 1;
    D.STAGES.forEach(function (s) { maxStage = Math.max(maxStage, m.byStage[s.key]); });
    var pipe = el("div", { className: "ws-bars" });
    D.STAGES.forEach(function (s) {
      var row = el("a", { className: "ws-bar-row", href: "#/crm/leads", title: "Show " + s.label + " leads" });
      row.addEventListener("click", function () { ui.leadStage = s.key; ui.leadView = "table"; });
      row.appendChild(el("span", { className: "ws-bar-row__label" }, [WS.dot(s.tone), s.label]));
      var track = el("span", { className: "ws-bar-row__track" });
      track.appendChild(el("span", { className: "ws-bar-row__fill ws-fill--" + s.tone, style: { width: Math.max(m.byStage[s.key] ? 4 : 0, Math.round(m.byStage[s.key] / maxStage * 100)) + "%" } }));
      row.appendChild(track);
      row.appendChild(el("span", { className: "ws-bar-row__value", text: m.byStage[s.key] }));
      row.appendChild(el("span", { className: "ws-bar-row__sub", text: m.valueByStage[s.key] ? WS.moneyShort(m.valueByStage[s.key]) : "" }));
      pipe.appendChild(row);
    });
    grid.appendChild(WS.card("Pipeline by stage", { actions: [WS.btn("Board", { icon: "board", size: "sm", onClick: function () { ui.leadView = "board"; saveView(); go("#/crm/leads"); } })] }, pipe));

    // Due follow-ups
    var dueList = m.overdue.concat(m.dueToday).sort(function (a, b) { return String(a.due_date).localeCompare(String(b.due_date)); });
    grid.appendChild(WS.card("Due now", { actions: [WS.btn("All follow-ups", { size: "sm", href: "#/crm/followups" })], flush: true },
      dueList.length ? followupList(dueList.slice(0, 7), rerender) : WS.emptyState({ icon: "check", title: "You're all caught up", text: "No follow-ups are due today.", compact: true })));
    page.appendChild(grid);

    var grid2 = el("div", { className: "ws-grid ws-grid--2" });
    // Needs attention: open leads without a scheduled follow-up
    var unattended = m.unattended.sort(function (a, b) { return String(a.created_at).localeCompare(String(b.created_at)); }).slice(0, 6);
    var ua = el("div", { className: "ws-list" });
    unattended.forEach(function (l) {
      var row = el("div", { className: "ws-list__row" });
      row.appendChild(personCell(l.name, [D.stageMeta(l.stage).label, l.product].filter(Boolean).join(" · "), "#/crm/leads/" + l.id));
      row.appendChild(el("span", { className: "ws-list__meta", text: "Added " + WS.timeAgo(l.created_at) }));
      row.appendChild(WS.btn("Schedule", { icon: "calendar", size: "sm", onClick: function () { openFollowupModal(null, { lead_id: l.id, title: "Follow up with " + l.name, assigned_to: l.assigned_to }, rerender); } }));
      ua.appendChild(row);
    });
    grid2.appendChild(WS.card("No follow-up planned", { flush: true },
      unattended.length ? ua : WS.emptyState({ icon: "check", title: "Every open lead has a next step", compact: true })));

    // Sources
    var srcKeys = Object.keys(m.bySource).sort(function (a, b) { return m.bySource[b] - m.bySource[a]; });
    var maxSrc = srcKeys.length ? m.bySource[srcKeys[0]] : 1;
    var src = el("div", { className: "ws-bars" });
    srcKeys.forEach(function (k) {
      var row = el("div", { className: "ws-bar-row" });
      row.appendChild(el("span", { className: "ws-bar-row__label", text: D.sourceLabel(k) }));
      var track = el("span", { className: "ws-bar-row__track" });
      track.appendChild(el("span", { className: "ws-bar-row__fill ws-fill--blue", style: { width: Math.max(4, Math.round(m.bySource[k] / maxSrc * 100)) + "%" } }));
      row.appendChild(track);
      row.appendChild(el("span", { className: "ws-bar-row__value", text: m.bySource[k] }));
      row.appendChild(el("span", { className: "ws-bar-row__sub", text: Math.round(m.bySource[k] / m.total * 100) + "%" }));
      src.appendChild(row);
    });
    grid2.appendChild(WS.card("Where leads come from", { actions: [WS.btn("Lead sources", { size: "sm", href: "#/crm/integrations" })] }, src));
    page.appendChild(grid2);

    // Recent leads
    var recent = D.leads().sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); }).slice(0, 6);
    page.appendChild(WS.card("Latest enquiries", { actions: [WS.btn("All leads", { size: "sm", href: "#/crm/leads" })], flush: true },
      WS.table([
        { label: "Lead", render: function (l) { return personCell(l.name, l.company || l.location, "#/crm/leads/" + l.id); } },
        { label: "Product", className: "ws-hide-sm", render: function (l) { return l.product; } },
        { label: "Source", className: "ws-hide-sm", render: function (l) { return D.sourceLabel(l.channel); } },
        { label: "Stage", render: function (l) { return stageBadge(l.stage); } },
        { label: "Received", className: "ws-nowrap", render: function (l) { return WS.timeAgo(l.created_at); } }
      ], recent, { onRowClick: function (l) { go("#/crm/leads/" + l.id); } })));

    mount(page);
  }

  function followupList(list, onChange) {
    var wrap = el("div", { className: "ws-list" });
    list.forEach(function (t) {
      var row = el("div", { className: "ws-list__row ws-fu" + (t.status === "completed" ? " is-done" : "") });
      var cb = el("input", { type: "checkbox", className: "ws-check ws-check--round", "aria-label": t.status === "completed" ? "Mark as not done" : "Mark as done" });
      cb.checked = t.status === "completed";
      cb.addEventListener("change", function () {
        if (cb.checked) { cb.checked = false; openCompleteModal(t, onChange); }
        else { D.reopenFollowup(t.id); WS.toast("Follow-up reopened", "info"); onChange(); }
      });
      row.appendChild(cb);
      var txt = el("div", { className: "ws-fu__text" });
      txt.appendChild(el("div", { className: "ws-fu__title", text: t.title }));
      var sub = el("div", { className: "ws-fu__sub" });
      sub.appendChild(WS.badge(D.followupTypeLabel(t.type), "muted"));
      if (t.lead_id) sub.appendChild(el("a", { href: "#/crm/leads/" + t.lead_id, text: t.related_name || "Lead" }));
      else if (t.contact_id) sub.appendChild(el("a", { href: "#/crm/customers/" + t.contact_id, text: t.related_name || "Customer" }));
      else if (t.related_name) sub.appendChild(el("span", { text: t.related_name }));
      if (t.assigned_to) sub.appendChild(el("span", { className: "ws-muted", text: "· " + t.assigned_to }));
      if (t.status === "completed" && t.outcome) sub.appendChild(el("span", { className: "ws-muted", text: "· " + t.outcome }));
      txt.appendChild(sub);
      row.appendChild(txt);
      var right = el("div", { className: "ws-fu__right" });
      if (t.status === "completed") right.appendChild(el("span", { className: "ws-muted ws-small", text: "Done " + WS.timeAgo(t.completed_at) }));
      else {
        right.appendChild(priorityBadge(t.priority) || el("span"));
        right.appendChild(dueChip(t.due_date));
        if (t.due_time) right.appendChild(el("span", { className: "ws-muted ws-small", text: t.due_time }));
      }
      var edit = el("button", { type: "button", className: "ws-icon-btn", title: "Edit", "aria-label": "Edit follow-up", html: WS.icon("edit", 15) });
      edit.addEventListener("click", function () { openFollowupModal(t, null, onChange); });
      right.appendChild(edit);
      row.appendChild(right);
      wrap.appendChild(row);
    });
    return wrap;
  }

  // ======================================================================
  // LEADS
  // ======================================================================
  function saveView() { try { localStorage.setItem(VIEW_KEY, ui.leadView); } catch (e) {} }

  function filteredLeads(ignoreStage) {
    var q = ui.leadQ.toLowerCase();
    return D.leads().filter(function (l) {
      if (!ignoreStage && ui.leadStage !== "all") {
        if (ui.leadStage === "open" ? !D.isOpen(l) : l.stage !== ui.leadStage) return false;
      }
      if (ui.leadSource !== "all" && l.channel !== ui.leadSource) return false;
      if (ui.leadOwner === "__none" ? !!l.assigned_to : (ui.leadOwner !== "all" && l.assigned_to !== ui.leadOwner)) return false;
      if (q) {
        var hay = [l.name, l.company, l.phone, l.email, l.location, l.product, l.campaign].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
  }

  function renderLeads() {
    WS.setTitle("CRM · Leads");
    var all = D.leads();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Leads",
      subtitle: all.length ? all.length + " enquiries · " + all.filter(D.isOpen).length + " open" : "Every enquiry, from first contact to order.",
      actions: [
        WS.btn("Import CSV", { icon: "upload", onClick: openImportModal }),
        WS.btn("Export", { icon: "download", onClick: function () { exportLeads(filteredLeads(ui.leadView === "board")); }, disabled: !all.length }),
        WS.btn("New lead", { icon: "plus", variant: "primary", onClick: function () { openLeadModal(); } })
      ]
    }));

    if (!all.length) {
      page.appendChild(WS.card(null, {}, WS.emptyState({
        icon: "target", title: "No leads yet",
        text: "Add enquiries as they come in by phone, WhatsApp, email or walk-in, or import a lead list.",
        action: [WS.btn("New lead", { icon: "plus", variant: "primary", onClick: function () { openLeadModal(); } }), WS.btn("Import CSV", { icon: "upload", onClick: openImportModal })]
      })));
      mount(page);
      return;
    }

    // Toolbar
    var bar = el("div", { className: "ws-toolbar" });
    bar.appendChild(WS.searchBox(ui.leadQ, "Search name, phone, company, product…", function (v) { ui.leadQ = v; refreshList(); }));
    var srcSel = WS.select("f_source", sourceOptions(true), ui.leadSource, { "aria-label": "Source", className: "ws-input ws-select ws-select--compact" });
    srcSel.addEventListener("change", function () { ui.leadSource = srcSel.value; refreshList(); });
    var ownSel = WS.select("f_owner", D.ownerOptions(true), ui.leadOwner, { "aria-label": "Owner", className: "ws-input ws-select ws-select--compact" });
    ownSel.addEventListener("change", function () { ui.leadOwner = ownSel.value; refreshList(); });
    bar.appendChild(srcSel);
    bar.appendChild(ownSel);
    bar.appendChild(el("span", { className: "ws-toolbar__spacer" }));
    bar.appendChild(WS.segmented([["table", "Table", "list"], ["board", "Board", "board"]], ui.leadView, function (v) { ui.leadView = v; saveView(); rerender(); }, "Layout"));
    page.appendChild(bar);

    var listHost = el("div");
    page.appendChild(listHost);

    function refreshList() {
      listHost.innerHTML = "";
      if (ui.leadView === "board") listHost.appendChild(leadBoard(filteredLeads(true)));
      else listHost.appendChild(leadTable());
    }

    refreshList();
    mount(page);
  }

  function stagePills(onPick) {
    var all = filteredLeadsIgnoring();
    var counts = { all: all.length, open: all.filter(D.isOpen).length };
    D.STAGES.forEach(function (s) { counts[s.key] = all.filter(function (l) { return l.stage === s.key; }).length; });
    var wrap = el("div", { className: "ws-pills", role: "tablist", "aria-label": "Filter by stage" });
    [["all", "All"], ["open", "Open"]].concat(D.STAGES.map(function (s) { return [s.key, s.label]; })).forEach(function (o) {
      var b = el("button", { type: "button", role: "tab", className: "ws-pill" + (ui.leadStage === o[0] ? " is-active" : ""), "aria-selected": ui.leadStage === o[0] ? "true" : "false" });
      b.appendChild(el("span", { text: o[1] }));
      b.appendChild(el("span", { className: "ws-pill__count", text: counts[o[0]] }));
      b.addEventListener("click", function () { ui.leadStage = o[0]; ui.selected = {}; onPick(); });
      wrap.appendChild(b);
    });
    return wrap;
  }

  function filteredLeadsIgnoring() {
    var keep = ui.leadStage;
    ui.leadStage = "all";
    var r = filteredLeads(true);
    ui.leadStage = keep;
    return r;
  }

  function leadTable() {
    var host = el("div");
    function draw() {
      host.innerHTML = "";
      host.appendChild(stagePills(draw));
      var rows = filteredLeads(false);
      var ids = {};
      rows.forEach(function (r) { ids[r.id] = true; });
      Object.keys(ui.selected).forEach(function (k) { if (!ids[k]) delete ui.selected[k]; });
      var bulk = bulkBar(draw);
      host.appendChild(bulk);
      var fus = D.followups();
      function nextFu(id) {
        var best = null;
        fus.forEach(function (t) { if (t.lead_id === id && t.status === "pending" && (!best || t.due_date < best.due_date)) best = t; });
        return best;
      }
      host.appendChild(WS.card(null, { flush: true }, WS.table([
        { label: "Lead", render: function (l) { return personCell(l.name, l.company || l.location || "", "#/crm/leads/" + l.id); } },
        { label: "Contact", className: "ws-hide-md", render: function (l) { return el("div", { className: "ws-stack-sm" }, [l.phone ? el("span", { text: l.phone }) : null, l.email ? el("span", { className: "ws-muted ws-small", text: l.email }) : null]); } },
        { label: "Product", className: "ws-hide-sm", render: function (l) { return l.product ? el("span", { text: l.product + (l.quantity > 1 ? " × " + l.quantity : "") }) : ""; } },
        { label: "Source", className: "ws-hide-md", render: function (l) { return D.sourceLabel(l.channel); } },
        { label: "Stage", render: function (l) { return el("span", { className: "ws-stack-row" }, [stageBadge(l.stage), priorityBadge(l.priority)]); } },
        { label: "Value", className: "ws-num ws-hide-sm", render: function (l) { return l.estimated_value ? WS.money(l.estimated_value) : ""; } },
        { label: "Owner", className: "ws-hide-md", render: function (l) { return l.assigned_to ? l.assigned_to : el("span", { className: "ws-muted", text: "Unassigned" }); } },
        { label: "Next step", render: function (l) {
          if (!D.isOpen(l)) return el("span", { className: "ws-muted", text: "—" });
          var n = nextFu(l.id);
          return n ? dueChip(n.due_date) : el("span", { className: "ws-due ws-due--warning-soft", text: "None planned" });
        } },
        { label: "Received", className: "ws-nowrap ws-hide-sm", render: function (l) { return WS.timeAgo(l.created_at); } }
      ], rows, {
        selectable: true,
        selected: ui.selected,
        onSelect: function () { var nb = bulkBar(draw); host.replaceChild(nb, host.querySelector(".ws-bulk")); },
        onRowClick: function (l) { go("#/crm/leads/" + l.id); },
        empty: WS.emptyState({ icon: "search", title: "No leads match these filters", compact: true, action: WS.btn("Clear filters", { size: "sm", onClick: function () { ui.leadQ = ""; ui.leadStage = "all"; ui.leadSource = "all"; ui.leadOwner = "all"; rerender(); } }) })
      })));
    }
    draw();
    return host;
  }

  function bulkBar(redraw) {
    var ids = Object.keys(ui.selected);
    var bar = el("div", { className: "ws-bulk" + (ids.length ? " is-visible" : "") });
    if (!ids.length) return bar;
    bar.appendChild(el("strong", { text: ids.length + " selected" }));
    var stageSel = WS.select("bulk_stage", [["", "Move to stage…"]].concat(stageOptions(false).filter(function (o) { return o[0] !== "lost"; })), "", { className: "ws-input ws-select ws-select--compact", "aria-label": "Move to stage" });
    stageSel.addEventListener("change", function () {
      if (!stageSel.value) return;
      D.bulkUpdate(ids, { stage: stageSel.value });
      WS.toast(ids.length + " leads moved to " + D.stageMeta(stageSel.value).label, "success");
      ui.selected = {};
      redraw();
    });
    var ownerSel = WS.select("bulk_owner", [["__pick", "Assign to…"]].concat(D.ownerOptions(false)), "__pick", { className: "ws-input ws-select ws-select--compact", "aria-label": "Assign to" });
    ownerSel.addEventListener("change", function () {
      if (ownerSel.value === "__pick") return;
      D.bulkUpdate(ids, { assigned_to: ownerSel.value });
      WS.toast(ids.length + " leads assigned to " + ownerLabel(ownerSel.value), "success");
      ui.selected = {};
      redraw();
    });
    bar.appendChild(stageSel);
    bar.appendChild(ownerSel);
    bar.appendChild(WS.btn("Export", { icon: "download", size: "sm", onClick: function () { exportLeads(D.leads().filter(function (l) { return ui.selected[l.id]; })); } }));
    bar.appendChild(WS.btn("Delete", { icon: "trash", size: "sm", variant: "danger-ghost", onClick: function () {
      WS.confirm({ title: "Delete " + ids.length + " leads?", text: "Their activity and follow-ups are deleted too. Customers stay. This can't be undone.", confirmLabel: "Delete", danger: true, onConfirm: function () {
        D.deleteLeads(ids); ui.selected = {}; WS.toast(ids.length + " leads deleted", "info"); redraw();
      } });
    } }));
    bar.appendChild(WS.btn("Clear", { size: "sm", variant: "ghost", onClick: function () { ui.selected = {}; redraw(); } }));
    return bar;
  }

  function leadBoard(rows) {
    var board = el("div", { className: "ws-board" });
    board.appendChild(el("p", { className: "ws-hint ws-board__hint", text: "Drag a card to another column, or onto a stage in the bar that appears, to change its stage." }));
    // While dragging, a bar with every stage appears so off-screen columns are reachable too.
    var dropbar = el("div", { className: "ws-board__dropbar", "aria-hidden": "true" });
    D.STAGES.forEach(function (s) {
      var zone = el("div", { className: "ws-dropzone ws-dropzone--" + s.tone }, [WS.dot(s.tone), s.label]);
      zone.addEventListener("dragover", function (e) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; zone.classList.add("is-over"); });
      zone.addEventListener("dragleave", function () { zone.classList.remove("is-over"); });
      zone.addEventListener("drop", function (e) {
        e.preventDefault();
        zone.classList.remove("is-over");
        var lead = D.getLead(e.dataTransfer.getData("text/plain"));
        if (lead) changeStage(lead, s.key, rerender);
      });
      dropbar.appendChild(zone);
    });
    board.appendChild(dropbar);
    var cols = el("div", { className: "ws-board__cols" });
    var fus = D.followups();
    D.STAGES.forEach(function (s) {
      var items = rows.filter(function (l) { return l.stage === s.key; });
      var total = items.reduce(function (sum, l) { return sum + (Number(l.estimated_value) || 0); }, 0);
      var col = el("section", { className: "ws-board__col", "data-stage": s.key, "aria-label": s.label });
      var head = el("header", { className: "ws-board__head" });
      head.appendChild(el("span", { className: "ws-board__title" }, [WS.dot(s.tone), s.label]));
      head.appendChild(el("span", { className: "ws-board__count", text: items.length }));
      col.appendChild(head);
      col.appendChild(el("div", { className: "ws-board__sum", text: total ? WS.moneyShort(total) : " " }));
      var list = el("div", { className: "ws-board__list" });
      items.forEach(function (l) {
        var cardEl = el("a", { className: "ws-board__card ws-edge--" + s.tone, href: "#/crm/leads/" + l.id, draggable: "true", "data-id": l.id });
        cardEl.appendChild(el("div", { className: "ws-board__name", text: l.name }));
        if (l.company || l.location) cardEl.appendChild(el("div", { className: "ws-board__sub", text: l.company || l.location }));
        if (l.product) cardEl.appendChild(el("div", { className: "ws-board__product", text: l.product + (l.quantity > 1 ? " × " + l.quantity : "") }));
        var foot = el("div", { className: "ws-board__foot" });
        foot.appendChild(el("span", { className: "ws-board__value", text: l.estimated_value ? WS.moneyShort(l.estimated_value) : "" }));
        var n = null;
        fus.forEach(function (t) { if (t.lead_id === l.id && t.status === "pending" && (!n || t.due_date < n.due_date)) n = t; });
        if (n && D.isOpen(l)) foot.appendChild(dueChip(n.due_date));
        if (l.assigned_to) foot.appendChild(el("span", { title: l.assigned_to }, WS.avatar(l.assigned_to)));
        cardEl.appendChild(foot);
        cardEl.addEventListener("dragstart", function (e) {
          e.dataTransfer.setData("text/plain", l.id);
          e.dataTransfer.effectAllowed = "move";
          cardEl.classList.add("is-dragging");
          setTimeout(function () { board.classList.add("is-dragging"); }, 0);
        });
        cardEl.addEventListener("dragend", function () {
          cardEl.classList.remove("is-dragging");
          board.classList.remove("is-dragging");
        });
        list.appendChild(cardEl);
      });
      if (!items.length) list.appendChild(el("div", { className: "ws-board__empty", text: "No leads" }));
      col.appendChild(list);
      col.addEventListener("dragover", function (e) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; col.classList.add("is-over"); });
      col.addEventListener("dragleave", function (e) { if (!col.contains(e.relatedTarget)) col.classList.remove("is-over"); });
      col.addEventListener("drop", function (e) {
        e.preventDefault();
        col.classList.remove("is-over");
        var id = e.dataTransfer.getData("text/plain");
        var lead = D.getLead(id);
        if (lead) changeStage(lead, s.key, rerender);
      });
      cols.appendChild(col);
    });
    board.appendChild(cols);
    return board;
  }

  // ---------- Lead detail ----------
  var ACTIVITY_ICONS = { note: "note", call: "phone", whatsapp: "chat", email: "mail", meeting: "users", message_in: "chat", message_out: "chat", stage: "layers", followup: "calendar", system: "info" };

  function renderLeadDetail(id) {
    var lead = D.getLead(id);
    if (!lead) {
      mount(el("div", { className: "ws-page" }, WS.card(null, {}, WS.emptyState({ icon: "search", title: "Lead not found", text: "It may have been deleted.", action: WS.btn("Back to leads", { href: "#/crm/leads" }) }))));
      return;
    }
    WS.setTitle("CRM · " + lead.name);
    var page = el("div", { className: "ws-page" });
    var subBits = [lead.company, lead.location, D.sourceLabel(lead.channel) + (lead.campaign ? " · " + lead.campaign : ""), "received " + WS.fmtDate(lead.created_at)].filter(Boolean);
    page.appendChild(WS.pageHeader({
      back: { href: "#/crm/leads", label: "Leads" },
      title: lead.name,
      titleExtra: [stageBadge(lead.stage), priorityBadge(lead.priority)],
      subtitle: subBits.join(" · "),
      actions: contactActions(lead).concat([
        WS.btn("", { icon: "trash", variant: "danger-ghost", title: "Delete lead", ariaLabel: "Delete lead", onClick: function () {
          WS.confirm({ title: "Delete this lead?", text: "Its activity and follow-ups are deleted too. The customer record stays.", confirmLabel: "Delete lead", danger: true, onConfirm: function () {
            D.deleteLeads([lead.id]); WS.toast("Lead deleted", "info"); go("#/crm/leads");
          } });
        } })
      ])
    }));

    // Stage stepper
    page.appendChild(stageStepper(lead));

    var layout = el("div", { className: "ws-detail" });
    var main = el("div", { className: "ws-detail__main" });
    var side = el("div", { className: "ws-detail__side" });

    // Activity composer + timeline
    main.appendChild(activityCard(lead));

    // Follow-ups
    var fus = D.followupsFor(lead.id).sort(function (a, b) {
      if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
      return String(a.due_date).localeCompare(String(b.due_date));
    });
    side.appendChild(WS.card("Follow-ups", {
      flush: true,
      actions: [WS.btn("Add", { icon: "plus", size: "sm", onClick: function () { openFollowupModal(null, { lead_id: lead.id, title: "Follow up with " + lead.name, assigned_to: lead.assigned_to }, rerender); } })]
    }, fus.length ? followupList(fus, rerender) : WS.emptyState({ icon: "calendar", title: D.isOpen(lead) ? "No follow-up planned" : "No follow-ups", text: D.isOpen(lead) ? "Plan the next call, visit or quotation so this lead doesn't go cold." : null, compact: true })));

    side.appendChild(leadDetailsCard(lead));

    if (lead.contact_id) {
      var c = D.getContact(lead.contact_id);
      if (c) {
        var others = D.leadsForContact(c.id).filter(function (l) { return l.id !== lead.id; });
        side.appendChild(WS.card("Customer", { actions: [WS.btn("Open", { size: "sm", href: "#/crm/customers/" + c.id })] },
          el("div", null, [
            personCell(c.name, c.company || c.customer_type || ""),
            others.length ? el("p", { className: "ws-hint", text: others.length + " other " + (others.length === 1 ? "lead" : "leads") + " from this customer" }) : null
          ])));
      }
    }

    layout.appendChild(main);
    layout.appendChild(side);
    page.appendChild(layout);
    mount(page);
  }

  function stageStepper(lead) {
    var wrap = el("div", { className: "ws-stepper-wrap" });
    var steps = el("ol", { className: "ws-stepper", "aria-label": "Lead stage" });
    var openIdx = D.OPEN_STAGES.indexOf(lead.stage);
    var reached = lead.stage === "won" ? D.OPEN_STAGES.length : openIdx;
    D.OPEN_STAGES.forEach(function (key, i) {
      var m = D.stageMeta(key);
      var li = el("li", { className: "ws-step" + (i < reached ? " is-done" : "") + (key === lead.stage ? " is-current" : "") });
      var b = el("button", { type: "button", className: "ws-step__btn", title: "Move to " + m.label, "aria-current": key === lead.stage ? "step" : null });
      b.innerHTML = '<span class="ws-step__dot">' + (i < reached ? WS.icon("check", 12) : (i + 1)) + "</span><span class=\"ws-step__label\">" + WS.esc(m.label) + "</span>";
      b.addEventListener("click", function () { changeStage(lead, key, rerender); });
      li.appendChild(b);
      steps.appendChild(li);
    });
    wrap.appendChild(steps);
    var outcome = el("div", { className: "ws-stepper__outcome" });
    if (lead.stage === "won") {
      outcome.appendChild(el("span", { className: "ws-outcome ws-outcome--won", html: WS.icon("trophy", 15) + "<span>Won " + WS.esc(WS.fmtDate(lead.won_at || lead.updated_at)) + "</span>" }));
      outcome.appendChild(WS.btn("Reopen", { size: "sm", variant: "ghost", onClick: function () { changeStage(lead, "negotiation", rerender); } }));
    } else if (lead.stage === "lost") {
      outcome.appendChild(el("span", { className: "ws-outcome ws-outcome--lost", html: WS.icon("x", 15) + "<span>Lost" + (lead.lost_reason ? ": " + WS.esc(lead.lost_reason) : "") + "</span>" }));
      outcome.appendChild(WS.btn("Reopen", { size: "sm", variant: "ghost", onClick: function () { changeStage(lead, "contacted", rerender); } }));
    } else {
      outcome.appendChild(WS.btn("Mark won", { icon: "trophy", size: "sm", variant: "success", onClick: function () { changeStage(lead, "won", rerender); } }));
      outcome.appendChild(WS.btn("Mark lost", { icon: "x", size: "sm", variant: "danger-ghost", onClick: function () { changeStage(lead, "lost", rerender); } }));
    }
    wrap.appendChild(outcome);
    return wrap;
  }

  function activityCard(lead) {
    var types = [["note", "Note", "note"], ["call", "Call", "phone"], ["whatsapp", "WhatsApp", "chat"], ["email", "Email", "mail"], ["meeting", "Meeting", "users"]];
    var composer = el("form", { className: "ws-composer" });
    var segHost = el("div");
    var placeholders = { note: "Add a note for the team…", call: "Call summary: what did they say?", whatsapp: "What was discussed on WhatsApp?", email: "What was sent or received by email?", meeting: "Meeting or visit notes…" };
    var ta = el("textarea", { className: "ws-input ws-textarea", rows: 3, name: "text", "aria-label": "Activity details" });
    function drawSeg() {
      segHost.innerHTML = "";
      segHost.appendChild(WS.segmented(types, ui.activityType, function (v) { ui.activityType = v; drawSeg(); ta.placeholder = placeholders[v]; ta.focus(); }, "Activity type"));
    }
    drawSeg();
    ta.placeholder = placeholders[ui.activityType];
    composer.appendChild(segHost);
    composer.appendChild(ta);
    var foot = el("div", { className: "ws-composer__foot" });
    foot.appendChild(el("span", { className: "ws-hint", text: "Logs it on the timeline. Nothing is sent to the customer." }));
    foot.appendChild(WS.btn("Add to timeline", { variant: "primary", size: "sm", type: "submit", icon: "plus" }));
    composer.appendChild(foot);
    composer.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = ta.value.trim();
      if (!text) { ta.focus(); return; }
      D.addActivity(lead.id, ui.activityType, text);
      if (lead.stage === "new" && ui.activityType !== "note") D.updateLead(lead.id, { stage: "contacted" });
      WS.toast("Added to timeline", "success");
      rerender();
    });

    var items = lead.activity.slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    var tl = el("ol", { className: "ws-timeline" });
    items.forEach(function (a) {
      var li = el("li", { className: "ws-tl ws-tl--" + a.type });
      li.appendChild(el("span", { className: "ws-tl__icon", html: WS.icon(ACTIVITY_ICONS[a.type] || "info", 14) }));
      var body = el("div", { className: "ws-tl__body" });
      var head = el("div", { className: "ws-tl__head" });
      head.appendChild(el("strong", { text: D.ACTIVITY_LABELS[a.type] || "Update" }));
      head.appendChild(el("span", { className: "ws-muted", text: (a.by ? a.by + " · " : "") + WS.fmtDateTime(a.at) }));
      if (["note", "call", "whatsapp", "email", "meeting"].indexOf(a.type) !== -1) {
        var del = el("button", { type: "button", className: "ws-icon-btn ws-tl__del", title: "Delete entry", "aria-label": "Delete entry", html: WS.icon("trash", 13) });
        del.addEventListener("click", function () {
          WS.confirm({ title: "Delete this entry?", text: "It is removed from the timeline.", confirmLabel: "Delete", danger: true, onConfirm: function () { D.deleteActivity(lead.id, a.id); rerender(); } });
        });
        head.appendChild(del);
      }
      body.appendChild(head);
      if (a.text) body.appendChild(el("div", { className: "ws-tl__text" + (a.type === "system" || a.type === "stage" ? " ws-muted" : ""), text: a.text }));
      li.appendChild(body);
      tl.appendChild(li);
    });
    return WS.card("Activity", {}, [composer, items.length ? tl : el("p", { className: "ws-hint", text: "No activity yet." })]);
  }

  function leadDetailsCard(lead) {
    var p = productInput(lead.product);
    var form = el("form", { className: "ws-details-form", novalidate: true });
    form.appendChild(WS.formGrid([
      WS.field("Owner", WS.select("assigned_to", D.ownerOptions(false), lead.assigned_to)),
      WS.field("Priority", WS.select("priority", priorityOptions(), lead.priority)),
      WS.field("Product interest", p.wrap, { full: true }),
      WS.field("Quantity", WS.input("quantity", lead.quantity, { type: "number", min: "1" })),
      WS.field("Est. value (₹)", WS.input("estimated_value", lead.estimated_value, { type: "number", min: "0", step: "1000" })),
      WS.field("Name", WS.input("name", lead.name)),
      WS.field("Company", WS.input("company", lead.company)),
      WS.field("Phone", WS.input("phone", lead.phone, { type: "tel" })),
      WS.field("Email", WS.input("email", lead.email, { type: "email" })),
      WS.field("Location", WS.input("location", lead.location)),
      WS.field("Customer type", WS.select("customer_type", [["", "—"]].concat(D.CUSTOMER_TYPES.map(function (t) { return [t, t]; })), lead.customer_type || "")),
      WS.field("Source", WS.select("channel", sourceOptions(false), lead.channel)),
      WS.field("Campaign", WS.input("campaign", lead.campaign))
    ]));
    if (lead.message) {
      form.appendChild(el("div", { className: "ws-quote" }, [el("div", { className: "ws-label", text: "Original enquiry" }), el("p", { text: lead.message })]));
    }
    var err = el("div", { className: "ws-form-error", role: "alert" });
    form.appendChild(err);
    var saveBtn = WS.btn("Save changes", { variant: "primary", size: "sm", type: "submit" });
    saveBtn.disabled = true;
    form.appendChild(el("div", { className: "ws-form-actions" }, saveBtn));
    form.addEventListener("input", function () { saveBtn.disabled = false; });
    form.addEventListener("change", function () { saveBtn.disabled = false; });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = WS.formValues(form);
      if (!v.name) { err.textContent = "Name can't be empty."; err.classList.add("is-visible"); return; }
      D.updateLead(lead.id, v);
      WS.toast("Lead updated", "success");
      rerender();
    });
    return WS.card("Details", {}, form);
  }

  // ======================================================================
  // CUSTOMERS
  // ======================================================================
  function renderCustomers() {
    WS.setTitle("CRM · Customers");
    var list = D.contacts();
    var ls = D.leads();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Customers",
      subtitle: list.length ? list.length + " customers and organisations" : "People and organisations you sell to.",
      actions: [
        WS.btn("Export", { icon: "download", disabled: !list.length, onClick: function () {
          WS.downloadCsv("seago-customers-" + WS.today() + ".csv", list, [
            ["Name", function (c) { return c.name; }], ["Company", function (c) { return c.company; }],
            ["Phone", function (c) { return c.phone; }], ["Email", function (c) { return c.email; }],
            ["Location", function (c) { return c.location; }], ["Customer type", function (c) { return c.customer_type; }],
            ["GSTIN", function (c) { return c.gstin; }], ["Address", function (c) { return c.address; }],
            ["Added", function (c) { return WS.localDate(new Date(c.created_at)); }]
          ]);
        } }),
        WS.btn("Add customer", { icon: "plus", variant: "primary", onClick: function () { openCustomerModal(null); } })
      ]
    }));
    if (!list.length) {
      page.appendChild(WS.card(null, {}, WS.emptyState({ icon: "users", title: "No customers yet", text: "Customers are created automatically when you add a lead with a phone or email, or you can add one directly.", action: WS.btn("Add customer", { icon: "plus", variant: "primary", onClick: function () { openCustomerModal(null); } }) })));
      mount(page);
      return;
    }
    var bar = el("div", { className: "ws-toolbar" });
    var host = el("div");
    bar.appendChild(WS.searchBox(ui.custQ, "Search name, company, phone, location…", function (v) { ui.custQ = v; draw(); }));
    var typeSel = WS.select("f_ctype", [["all", "All customer types"]].concat(D.CUSTOMER_TYPES.map(function (t) { return [t, t]; })), ui.custType, { className: "ws-input ws-select ws-select--compact", "aria-label": "Customer type" });
    typeSel.addEventListener("change", function () { ui.custType = typeSel.value; draw(); });
    bar.appendChild(typeSel);
    page.appendChild(bar);
    page.appendChild(host);

    var leadStats = {};
    ls.forEach(function (l) {
      if (!l.contact_id) return;
      var s = leadStats[l.contact_id] || (leadStats[l.contact_id] = { total: 0, open: 0, won: 0, last: "" });
      s.total++;
      if (D.isOpen(l)) s.open++;
      if (l.stage === "won") s.won++;
      if (String(l.updated_at) > s.last) s.last = l.updated_at;
    });

    function draw() {
      host.innerHTML = "";
      var q = ui.custQ.toLowerCase();
      var rows = list.filter(function (c) {
        if (ui.custType !== "all" && c.customer_type !== ui.custType) return false;
        if (!q) return true;
        return [c.name, c.company, c.phone, c.email, c.location].join(" ").toLowerCase().indexOf(q) !== -1;
      });
      host.appendChild(WS.card(null, { flush: true }, WS.table([
        { label: "Customer", render: function (c) { return personCell(c.name, c.company || "", "#/crm/customers/" + c.id); } },
        { label: "Phone", className: "ws-nowrap", render: function (c) { return c.phone; } },
        { label: "Email", className: "ws-hide-md", render: function (c) { return c.email; } },
        { label: "Location", className: "ws-hide-sm", render: function (c) { return c.location; } },
        { label: "Type", className: "ws-hide-md", render: function (c) { return c.customer_type; } },
        { label: "Leads", render: function (c) {
          var s = leadStats[c.id];
          if (!s) return el("span", { className: "ws-muted", text: "0" });
          return el("span", { className: "ws-stack-row" }, [el("span", { text: String(s.total) }), s.open ? WS.badge(s.open + " open", "blue") : null, s.won ? WS.badge(s.won + " won", "green") : null]);
        } },
        { label: "Last activity", className: "ws-nowrap ws-hide-sm", render: function (c) { var s = leadStats[c.id]; return WS.timeAgo((s && s.last > c.updated_at ? s.last : c.updated_at) || c.created_at); } }
      ], rows, {
        onRowClick: function (c) { go("#/crm/customers/" + c.id); },
        empty: WS.emptyState({ icon: "search", title: "No customers match", compact: true })
      })));
    }
    draw();
    mount(page);
  }

  function renderCustomerDetail(id) {
    var c = D.getContact(id);
    if (!c) {
      mount(el("div", { className: "ws-page" }, WS.card(null, {}, WS.emptyState({ icon: "search", title: "Customer not found", action: WS.btn("Back to customers", { href: "#/crm/customers" }) }))));
      return;
    }
    WS.setTitle("CRM · " + c.name);
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      back: { href: "#/crm/customers", label: "Customers" },
      title: c.name,
      titleExtra: c.customer_type ? WS.badge(c.customer_type, "muted") : null,
      subtitle: [c.company, c.location, "customer since " + WS.fmtDate(c.created_at)].filter(Boolean).join(" · "),
      actions: contactActions(c).concat([
        WS.btn("Edit", { icon: "edit", onClick: function () { openCustomerModal(c, rerender); } }),
        WS.btn("", { icon: "trash", variant: "danger-ghost", title: "Delete customer", ariaLabel: "Delete customer", onClick: function () {
          WS.confirm({ title: "Delete this customer?", text: "Their leads are kept but no longer linked to a customer record.", confirmLabel: "Delete customer", danger: true, onConfirm: function () {
            D.deleteContact(c.id); WS.toast("Customer deleted", "info"); go("#/crm/customers");
          } });
        } })
      ])
    }));

    var layout = el("div", { className: "ws-detail" });
    var main = el("div", { className: "ws-detail__main" });
    var side = el("div", { className: "ws-detail__side" });

    var leads = D.leadsForContact(c.id);
    main.appendChild(WS.card("Leads & orders", {
      flush: true,
      actions: [WS.btn("New lead", { icon: "plus", size: "sm", onClick: function () {
        openLeadModal({ contact_id: c.id, name: c.name, company: c.company, phone: c.phone, email: c.email, location: c.location, customer_type: c.customer_type });
      } })]
    }, WS.table([
      { label: "Product", render: function (l) { return el("a", { href: "#/crm/leads/" + l.id, text: l.product || "Enquiry" }); } },
      { label: "Stage", render: function (l) { return stageBadge(l.stage); } },
      { label: "Value", className: "ws-num", render: function (l) { return l.estimated_value ? WS.money(l.estimated_value) : ""; } },
      { label: "Source", className: "ws-hide-sm", render: function (l) { return D.sourceLabel(l.channel); } },
      { label: "Received", className: "ws-nowrap", render: function (l) { return WS.fmtDate(l.created_at); } }
    ], leads, { onRowClick: function (l) { go("#/crm/leads/" + l.id); }, empty: WS.emptyState({ icon: "target", title: "No leads for this customer yet", compact: true }) })));

    var conv = D.conversationFor(c.id);
    var msgs = conv ? conv.messages.slice(-4) : [];
    main.appendChild(WS.card("Recent messages", {
      actions: [WS.btn(conv ? "Open conversation" : "Log a message", { size: "sm", href: "#/crm/inbox/" + c.id })]
    }, msgs.length ? messageThread(msgs) : el("p", { className: "ws-hint", text: "No messages logged with this customer yet." })));

    var profile = el("dl", { className: "ws-dl" });
    [["Phone", c.phone], ["Email", c.email], ["Company", c.company], ["Location", c.location], ["Customer type", c.customer_type], ["GSTIN", c.gstin], ["Billing address", c.address], ["Notes", c.notes]].forEach(function (r) {
      profile.appendChild(el("dt", { text: r[0] }));
      profile.appendChild(el("dd", { text: r[1] || "—" }));
    });
    side.appendChild(WS.card("Profile", {}, profile));

    var fus = D.followupsFor(null, c.id).concat(leads.reduce(function (acc, l) { return acc.concat(D.followupsFor(l.id)); }, []));
    var seen = {};
    fus = fus.filter(function (t) { if (seen[t.id]) return false; seen[t.id] = true; return t.status === "pending"; });
    side.appendChild(WS.card("Open follow-ups", {
      flush: true,
      actions: [WS.btn("Add", { icon: "plus", size: "sm", onClick: function () {
        var openLead = leads.filter(D.isOpen)[0];
        openFollowupModal(null, { lead_id: openLead ? openLead.id : "", contact_id: c.id, related_name: c.name, title: "Follow up with " + c.name }, rerender);
      } })]
    }, fus.length ? followupList(fus, rerender) : WS.emptyState({ icon: "calendar", title: "Nothing planned", compact: true })));

    layout.appendChild(main);
    layout.appendChild(side);
    page.appendChild(layout);
    mount(page);
  }

  // ======================================================================
  // FOLLOW-UPS
  // ======================================================================
  function renderFollowups() {
    WS.setTitle("CRM · Follow-ups");
    var all = D.followups();
    var today = WS.today();
    var weekEnd = WS.addDays(today, 7);
    var byOwner = function (t) {
      if (ui.fuOwner === "all") return true;
      if (ui.fuOwner === "__none") return !t.assigned_to;
      return t.assigned_to === ui.fuOwner;
    };
    var pool = all.filter(byOwner);
    var groups = {
      due: pool.filter(function (t) { return t.status === "pending" && t.due_date <= today; }),
      week: pool.filter(function (t) { return t.status === "pending" && t.due_date > today && t.due_date <= weekEnd; }),
      later: pool.filter(function (t) { return t.status === "pending" && t.due_date > weekEnd; }),
      done: pool.filter(function (t) { return t.status === "completed"; })
    };
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Follow-ups",
      subtitle: "Calls, visits, demos and quotations to send, in date order.",
      actions: [WS.btn("New follow-up", { icon: "plus", variant: "primary", onClick: function () { openFollowupModal(null, null, rerender); } })]
    }));
    var bar = el("div", { className: "ws-toolbar" });
    var overdueCount = groups.due.filter(function (t) { return t.due_date < today; }).length;
    bar.appendChild(WS.segmented([
      ["due", "Due now (" + groups.due.length + ")"],
      ["week", "Next 7 days (" + groups.week.length + ")"],
      ["later", "Later (" + groups.later.length + ")"],
      ["done", "Done (" + groups.done.length + ")"]
    ], ui.fuTab, function (v) { ui.fuTab = v; rerender(); }, "Show"));
    bar.appendChild(el("span", { className: "ws-toolbar__spacer" }));
    var ownSel = WS.select("f_fuowner", D.ownerOptions(true), ui.fuOwner, { className: "ws-input ws-select ws-select--compact", "aria-label": "Owner" });
    ownSel.addEventListener("change", function () { ui.fuOwner = ownSel.value; rerender(); });
    bar.appendChild(ownSel);
    page.appendChild(bar);

    var list = groups[ui.fuTab] || [];
    if (ui.fuTab === "done") list.sort(function (a, b) { return String(b.completed_at).localeCompare(String(a.completed_at)); });
    else list.sort(function (a, b) { return (String(a.due_date) + (a.due_time || "99")).localeCompare(String(b.due_date) + (b.due_time || "99")); });

    if (ui.fuTab === "due" && overdueCount) {
      page.appendChild(WS.notice(overdueCount + (overdueCount === 1 ? " follow-up is" : " follow-ups are") + " overdue. Complete them or move the date.", "warning", "alert"));
    }

    if (!list.length) {
      var emptyText = { due: "Nothing is due. Nice work.", week: "Nothing planned for the coming week.", later: "Nothing planned further ahead.", done: "Completed follow-ups appear here." };
      page.appendChild(WS.card(null, {}, WS.emptyState({ icon: ui.fuTab === "done" ? "check" : "calendar", title: all.length ? emptyText[ui.fuTab] : "No follow-ups yet", text: all.length ? null : "Schedule calls, visits and quotations against leads so nothing slips.", action: all.length ? null : WS.btn("New follow-up", { icon: "plus", variant: "primary", onClick: function () { openFollowupModal(null, null, rerender); } }) })));
      mount(page);
      return;
    }

    // Group by date
    var sections = [];
    var cur = null;
    list.forEach(function (t) {
      var key = ui.fuTab === "done" ? WS.localDate(new Date(t.completed_at || t.created_at)) : (t.due_date < today ? "overdue" : t.due_date);
      if (!cur || cur.key !== key) { cur = { key: key, items: [] }; sections.push(cur); }
      cur.items.push(t);
    });
    sections.forEach(function (s) {
      var label;
      if (s.key === "overdue") label = "Overdue";
      else if (s.key === today) label = ui.fuTab === "done" ? "Today" : "Today";
      else if (s.key === WS.addDays(today, 1)) label = "Tomorrow";
      else if (s.key === WS.addDays(today, -1)) label = "Yesterday";
      else label = WS.fmtDate(s.key);
      page.appendChild(WS.card(label + " · " + s.items.length, { flush: true, className: s.key === "overdue" ? "ws-card--alert" : "" }, followupList(s.items, rerender)));
    });
    mount(page);
  }

  // ======================================================================
  // CONVERSATIONS (message log)
  // ======================================================================
  var MSG_CHANNELS = [["whatsapp", "WhatsApp"], ["phone", "Phone call"], ["email", "Email"], ["sms", "SMS"], ["instagram", "Instagram DM"], ["facebook", "Facebook Messenger"], ["in_person", "In person"]];

  function channelLabel(k) {
    for (var i = 0; i < MSG_CHANNELS.length; i++) if (MSG_CHANNELS[i][0] === k) return MSG_CHANNELS[i][1];
    return D.sourceLabel(k);
  }

  function messageThread(msgs) {
    var t = el("div", { className: "ws-thread" });
    msgs.forEach(function (m) {
      var b = el("div", { className: "ws-msg ws-msg--" + m.direction });
      b.appendChild(el("div", { className: "ws-msg__text", text: m.text }));
      b.appendChild(el("div", { className: "ws-msg__meta", text: channelLabel(m.channel) + " · " + (m.by ? m.by + " · " : "") + WS.fmtDateTime(m.at) }));
      t.appendChild(b);
    });
    return t;
  }

  function renderInbox(contactId) {
    WS.setTitle("CRM · Conversations");
    var convs = D.conversations().sort(function (a, b) { return String(b.updated_at).localeCompare(String(a.updated_at)); });
    // Old conversations used their own id in the URL; accept either.
    if (contactId && !D.getContact(contactId)) {
      var byConv = WS.byId(convs, contactId);
      contactId = byConv ? byConv.contact_id : "";
    }
    if (!contactId && convs.length && window.innerWidth > 900) contactId = convs[0].contact_id;
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Conversations",
      subtitle: "A record of what was said with each customer, on any channel.",
      actions: [WS.btn("Log a conversation", { icon: "plus", variant: "primary", onClick: pickCustomer })]
    }));
    page.appendChild(WS.notice("WhatsApp, Instagram and Facebook messaging aren't connected yet, so messages are not sent or received here. Use this page to log what was said; the WhatsApp button opens a real chat on your phone or WhatsApp Web.", "info", "info"));

    var shell = el("div", { className: "ws-inbox" + (contactId ? " has-thread" : "") });
    var listPane = el("aside", { className: "ws-inbox__list", "aria-label": "Conversations" });
    if (!convs.length) listPane.appendChild(WS.emptyState({ icon: "chat", title: "No conversations yet", text: "Log a call or message to start a customer's history.", compact: true }));
    convs.forEach(function (cv) {
      var last = cv.messages[cv.messages.length - 1];
      var item = el("a", { className: "ws-inbox__item" + (cv.contact_id === contactId ? " is-active" : ""), href: "#/crm/inbox/" + cv.contact_id });
      item.appendChild(WS.avatar(cv.name));
      var t = el("div", { className: "ws-inbox__item-text" });
      t.appendChild(el("div", { className: "ws-inbox__item-head" }, [el("strong", { text: cv.name }), el("span", { className: "ws-muted ws-small", text: WS.timeAgo(cv.updated_at) })]));
      t.appendChild(el("div", { className: "ws-inbox__preview", text: last ? (last.direction === "out" ? "You: " : "") + last.text : "" }));
      item.appendChild(t);
      if (cv.unread) item.appendChild(el("span", { className: "ws-unread", text: cv.unread }));
      listPane.appendChild(item);
    });
    shell.appendChild(listPane);

    var threadPane = el("section", { className: "ws-inbox__thread" });
    var contact = contactId ? D.getContact(contactId) : null;
    if (!contact) {
      threadPane.appendChild(WS.emptyState({ icon: "chat", title: "Choose a conversation", text: "Or log a new one with a customer.", compact: true }));
    } else {
      var conv = D.conversationFor(contact.id);
      if (conv && conv.unread) D.markConversationRead(conv.id);
      var head = el("header", { className: "ws-inbox__head" });
      head.appendChild(el("a", { className: "ws-icon-btn ws-inbox__back", href: "#/crm/inbox", "aria-label": "Back to list", html: WS.icon("back", 16) }));
      head.appendChild(personCell(contact.name, [contact.phone, contact.company].filter(Boolean).join(" · "), "#/crm/customers/" + contact.id));
      head.appendChild(el("div", { className: "ws-inbox__head-actions" }, contactActions(contact, true)));
      threadPane.appendChild(head);
      var body = el("div", { className: "ws-inbox__body" });
      body.appendChild(conv && conv.messages.length ? messageThread(conv.messages) : el("p", { className: "ws-hint ws-center", text: "No messages logged yet." }));
      threadPane.appendChild(body);

      var form = el("form", { className: "ws-inbox__composer" });
      var dir = "out";
      var dirHost = el("div");
      function drawDir() {
        dirHost.innerHTML = "";
        dirHost.appendChild(WS.segmented([["out", "We said"], ["in", "Customer said"]], dir, function (v) { dir = v; drawDir(); }, "Who said it"));
      }
      drawDir();
      var chSel = WS.select("channel", MSG_CHANNELS, conv ? conv.channel : "whatsapp", { className: "ws-input ws-select ws-select--compact", "aria-label": "Channel" });
      var ta = el("textarea", { className: "ws-input ws-textarea", rows: 2, placeholder: "Type the message or a summary of the call…", "aria-label": "Message" });
      var row1 = el("div", { className: "ws-inbox__composer-row" }, [dirHost, chSel]);
      form.appendChild(row1);
      form.appendChild(ta);
      var actions = el("div", { className: "ws-inbox__composer-row ws-inbox__composer-actions" });
      var waBtn = WS.btn("Send via WhatsApp", { icon: "chat", size: "sm", disabled: !contact.phone, title: contact.phone ? "Opens WhatsApp with this text, then logs it here" : "Add a phone number to use WhatsApp" });
      waBtn.addEventListener("click", function () {
        var text = ta.value.trim();
        if (!text) { ta.focus(); return; }
        var link = WS.whatsappLink(contact.phone, text);
        if (link) window.open(link, "_blank", "noopener");
        D.logMessage(contact.id, { direction: "out", channel: "whatsapp", text: text });
        WS.toast("Opened WhatsApp and logged the message", "success");
        rerender();
      });
      actions.appendChild(waBtn);
      actions.appendChild(WS.btn("Log message", { variant: "primary", size: "sm", type: "submit" }));
      form.appendChild(actions);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var text = ta.value.trim();
        if (!text) { ta.focus(); return; }
        D.logMessage(contact.id, { direction: dir, channel: chSel.value, text: text });
        WS.toast("Message logged", "success");
        rerender();
      });
      threadPane.appendChild(form);
      setTimeout(function () { body.scrollTop = body.scrollHeight; }, 0);
    }
    shell.appendChild(threadPane);
    page.appendChild(shell);
    mount(page);

    function pickCustomer() {
      var cs = D.contacts().sort(function (a, b) { return a.name.localeCompare(b.name); });
      if (!cs.length) {
        WS.toast("Add a customer or lead first", "info");
        return;
      }
      WS.modal({
        title: "Log a conversation",
        size: "sm",
        body: WS.field("Customer", WS.select("contact_id", cs.map(function (c) { return [c.id, c.name + (c.company ? " · " + c.company : "")]; }), cs[0].id), { full: true }),
        submitLabel: "Continue",
        onSubmit: function (v) { go("#/crm/inbox/" + v.contact_id); }
      });
    }
  }

  // ======================================================================
  // LEAD SOURCES
  // ======================================================================
  function renderSources() {
    WS.setTitle("CRM · Lead sources");
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Lead sources",
      subtitle: "How enquiries reach the CRM, what works today, and what is being connected."
    }));
    var counts = D.metrics().bySource;
    var grid = el("div", { className: "ws-grid ws-grid--3" });
    D.SOURCE_CHANNELS.forEach(function (s) {
      var c = el("section", { className: "ws-card ws-source" });
      var head = el("div", { className: "ws-source__head" });
      head.appendChild(el("h3", { className: "ws-card__title", text: s.name }));
      head.appendChild(WS.badge(s.status === "available" ? "Available" : "Planned · " + s.phase, s.status === "available" ? "green" : "muted"));
      c.appendChild(head);
      c.appendChild(el("p", { className: "ws-source__text", text: s.text }));
      c.appendChild(el("p", { className: "ws-source__now", html: WS.icon("info", 14) + "<span>" + WS.esc(s.now) + "</span>" }));
      if (counts[s.key]) c.appendChild(el("div", { className: "ws-source__count", text: counts[s.key] + " leads so far" }));
      if (s.key === "csv") c.appendChild(WS.btn("Import CSV", { icon: "upload", size: "sm", onClick: openImportModal }));
      if (s.key === "manual") c.appendChild(WS.btn("New lead", { icon: "plus", size: "sm", onClick: function () { openLeadModal(); } }));
      grid.appendChild(c);
    });
    page.appendChild(grid);
    page.appendChild(WS.notice("API keys and access tokens are never stored in this browser. When a channel is connected, its credentials live on the Seagö server only.", "info", "lock"));
    mount(page);
  }

  // ======================================================================
  // TEAM
  // ======================================================================
  function renderTeam() {
    WS.setTitle("Settings · Sales team");
    var members = D.team();
    var ls = D.leads();
    var fus = D.followups();
    var page = el("div", { className: "ws-page" });
    page.appendChild(WS.pageHeader({
      title: "Sales team",
      subtitle: "People you can assign leads and follow-ups to.",
      actions: [WS.btn("Add member", { icon: "plus", variant: "primary", onClick: function () { memberModal(null); } })]
    }));
    page.appendChild(WS.notice("Team members don't have their own login yet. Staff logins come with the server phase; for now this list is used for assigning work.", "info", "info"));
    page.appendChild(WS.card(null, { flush: true }, WS.table([
      { label: "Name", render: function (m) { return personCell(m.name, m.role); } },
      { label: "Phone", render: function (m) { return m.phone; } },
      { label: "Email", className: "ws-hide-sm", render: function (m) { return m.email; } },
      { label: "Open leads", className: "ws-num", render: function (m) { return String(ls.filter(function (l) { return D.isOpen(l) && l.assigned_to === m.name; }).length); } },
      { label: "Due follow-ups", className: "ws-num", render: function (m) { return String(fus.filter(function (t) { return t.status === "pending" && t.assigned_to === m.name && t.due_date <= WS.today(); }).length); } },
      { label: "", className: "ws-actions-col", render: function (m) {
        return el("span", { className: "ws-stack-row" }, [
          WS.btn("", { icon: "edit", size: "sm", variant: "ghost", ariaLabel: "Edit " + m.name, onClick: function () { memberModal(m); } }),
          WS.btn("", { icon: "trash", size: "sm", variant: "danger-ghost", ariaLabel: "Remove " + m.name, onClick: function () {
            WS.confirm({ title: "Remove " + m.name + "?", text: "Leads assigned to them keep their name until you reassign them.", confirmLabel: "Remove", danger: true, onConfirm: function () { D.deleteMember(m.id); rerender(); } });
          } })
        ]);
      } }
    ], members, { empty: WS.emptyState({ icon: "users", title: "No team members yet", text: "Add the people who handle enquiries so leads can be assigned to them.", compact: true }) })));
    mount(page);

    function memberModal(m) {
      var oldName = m ? m.name : null;
      WS.modal({
        title: m ? "Edit team member" : "Add team member",
        size: "md",
        body: WS.formGrid([
          WS.field("Name", WS.input("name", m ? m.name : ""), { required: true }),
          WS.field("Role", WS.input("role", m ? m.role : "", { placeholder: "e.g. Sales, Service" })),
          WS.field("Phone", WS.input("phone", m ? m.phone : "", { type: "tel" })),
          WS.field("Email", WS.input("email", m ? m.email : "", { type: "email" }))
        ]),
        onSubmit: function (v) {
          if (!v.name) return "Enter a name.";
          var clash = D.team().filter(function (x) { return x.name.toLowerCase() === v.name.toLowerCase() && (!m || x.id !== m.id); })[0];
          if (clash) return "Someone with this name is already on the team.";
          v.id = m ? m.id : null;
          D.saveMember(v);
          if (oldName && oldName !== v.name) {
            var affected = D.leads().filter(function (l) { return l.assigned_to === oldName; }).map(function (l) { return l.id; });
            D.bulkUpdate(affected, { assigned_to: v.name });
            D.followups().filter(function (t) { return t.assigned_to === oldName; }).forEach(function (t) { D.updateFollowup(t.id, { assigned_to: v.name }); });
          }
          WS.toast(m ? "Saved" : v.name + " added", "success");
          rerender();
        }
      });
    }
  }

  // ======================================================================
  // ROUTER
  // ======================================================================
  function renderCrmScreen(action, id) {
    current = { action: action || "overview", id: id || "" };
    var a = current.action;
    if (a !== "leads") ui.selected = {};
    var scroller = document.scrollingElement || document.documentElement;
    if (a === "leads" && id) renderLeadDetail(id);
    else if (a === "leads") renderLeads();
    else if ((a === "customers" || a === "contacts") && id) renderCustomerDetail(id);
    else if (a === "customers" || a === "contacts") renderCustomers();
    else if (a === "followups" || a === "tasks") renderFollowups();
    else if (a === "inbox") renderInbox(id);
    else if (a === "integrations" || a === "sources") renderSources();
    else if (a === "team") renderTeam();
    else renderOverview();
    if (!arguments[2]) scroller.scrollTop = 0;
    WS.notifyChanged("crm_view");
  }

  global.SeagoCRM = {
    renderCrmScreen: renderCrmScreen,
    openNewInquiryModal: function () { openLeadModal(); },
    openNewTaskModal: function () { openFollowupModal(null, null, rerender); },
    exportLeadsCsv: function () { exportLeads(D.leads()); }
  };
})(window);
