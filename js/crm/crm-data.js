/**
 * Seagö CRM data layer.
 *
 * Everything is stored in this browser (localStorage) for now, in the
 * collections below. The shapes follow the planned api.seago.in tables so the
 * screens can move to the server later without changing how they work.
 *
 *   crm_leads          enquiries / opportunities
 *   crm_contacts       customers (people and companies)
 *   crm_tasks          follow-ups (calls, visits, quotations to send ...)
 *   crm_conversations  messages logged against a customer
 *   crm_team           sales team members leads can be assigned to
 */
(function (global) {
  "use strict";

  var WS = global.SeagoWS;
  var CURRENT_USER = "Admin";

  var STAGES = [
    { key: "new", label: "New", tone: "blue" },
    { key: "contacted", label: "Contacted", tone: "cyan" },
    { key: "qualified", label: "Qualified", tone: "violet" },
    { key: "quotation", label: "Quotation sent", tone: "amber" },
    { key: "negotiation", label: "Negotiation", tone: "orange" },
    { key: "won", label: "Won", tone: "green" },
    { key: "lost", label: "Lost", tone: "red" }
  ];
  var OPEN_STAGES = ["new", "contacted", "qualified", "quotation", "negotiation"];

  var SOURCES = [
    { key: "website", label: "Website form" },
    { key: "facebook", label: "Facebook" },
    { key: "instagram", label: "Instagram" },
    { key: "whatsapp", label: "WhatsApp" },
    { key: "phone", label: "Phone call" },
    { key: "email", label: "Email" },
    { key: "walk_in", label: "Walk-in / showroom" },
    { key: "referral", label: "Referral" },
    { key: "event", label: "Trade show / event" },
    { key: "tender", label: "Tender / government" },
    { key: "linkedin", label: "LinkedIn" },
    { key: "other", label: "Other" }
  ];

  var PRIORITIES = [
    { key: "low", label: "Low", tone: "muted" },
    { key: "normal", label: "Normal", tone: "blue" },
    { key: "high", label: "High", tone: "amber" },
    { key: "urgent", label: "Urgent", tone: "red" }
  ];

  var CUSTOMER_TYPES = [
    "Fisherman / boat owner",
    "Tourism operator",
    "Commercial operator",
    "Government / PSU",
    "Boat builder / OEM",
    "Dealer / distributor",
    "Research / institution",
    "Individual",
    "Other"
  ];

  var FOLLOWUP_TYPES = [
    { key: "call", label: "Call" },
    { key: "whatsapp", label: "WhatsApp" },
    { key: "email", label: "Email" },
    { key: "meeting", label: "Meeting" },
    { key: "site_visit", label: "Site visit" },
    { key: "demo", label: "Demo / sea trial" },
    { key: "quotation", label: "Send quotation" },
    { key: "other", label: "Other" }
  ];

  var LOST_REASONS = [
    "Price too high",
    "Chose a competitor",
    "Budget not approved",
    "No response",
    "Not a fit / wrong enquiry",
    "Timeline postponed",
    "Other"
  ];

  var ACTIVITY_LABELS = {
    note: "Note",
    call: "Call",
    whatsapp: "WhatsApp",
    email: "Email",
    meeting: "Meeting",
    message_in: "Message received",
    message_out: "Message sent",
    stage: "Stage changed",
    followup: "Follow-up",
    system: "Update"
  };

  function meta(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }

  function stageMeta(key) { return meta(STAGES, key) || STAGES[0]; }
  function sourceLabel(key) { var m = meta(SOURCES, key); return m ? m.label : (key ? String(key) : "—"); }
  function priorityMeta(key) { return meta(PRIORITIES, key) || PRIORITIES[1]; }
  function followupTypeLabel(key) { var m = meta(FOLLOWUP_TYPES, key); return m ? m.label : "Follow-up"; }
  function isOpen(lead) { return OPEN_STAGES.indexOf(lead.stage) !== -1; }

  // ---------- Normalisers (also upgrade records saved by the old CRM) ----------
  var LEGACY_CHANNELS = { direct: "phone", x: "other" };

  function normLead(l) {
    l.activity = l.activity instanceof Array ? l.activity : [];
    if (l.notes instanceof Array && l.notes.length) {
      l.notes.forEach(function (n) {
        l.activity.push({ id: n.id || WS.uid("act"), type: "note", text: n.text || "", at: n.created_at || l.created_at, by: n.author || CURRENT_USER });
      });
    }
    delete l.notes;
    if (!meta(STAGES, l.stage)) l.stage = l.stage === "qualification" ? "qualified" : l.stage === "quotation_demo" ? "quotation" : "new";
    if (!meta(PRIORITIES, l.priority)) l.priority = "normal";
    l.channel = LEGACY_CHANNELS[l.channel] || l.channel || "other";
    l.name = l.name || l.customer_name || "Unnamed enquiry";
    if (l.company === "—") l.company = "";
    l.product = l.product || l.product_model || l.product_interest || "";
    l.estimated_value = l.estimated_value === "" || l.estimated_value === undefined ? null : l.estimated_value;
    l.created_at = l.created_at || WS.nowIso();
    l.updated_at = l.updated_at || l.created_at;
    l.assigned_to = l.assigned_to || "";
    return l;
  }

  function normFollowup(t) {
    t.type = t.type || ({ phone_call: "call", whatsapp_followup: "whatsapp", email_followup: "email", site_visit: "site_visit" })[t.task_type] || "call";
    t.status = t.status === "completed" ? "completed" : "pending";
    t.due_date = t.due_date && /^\d{4}-\d{2}-\d{2}/.test(t.due_date) ? t.due_date.substring(0, 10) : (t.due_date ? WS.localDate(new Date(t.due_date)) : "");
    t.related_name = t.related_name || t.customer_name || "";
    t.priority = meta(PRIORITIES, t.priority) ? t.priority : "normal";
    t.assigned_to = t.assigned_to || "";
    return t;
  }

  function normConversation(c) {
    c.messages = (c.messages || []).map(function (m) {
      return {
        id: m.id || WS.uid("msg"),
        direction: m.direction === "inbound" || m.direction === "in" ? "in" : "out",
        channel: LEGACY_CHANNELS[m.channel] || m.channel || c.channel || "other",
        text: m.text || "",
        at: m.at || (m.timestamp && !isNaN(new Date(m.timestamp).getTime()) ? m.timestamp : c.last_message_at || c.created_at || WS.nowIso()),
        by: m.by || m.sender_name || ""
      };
    });
    c.name = c.name || c.customer_name || "Customer";
    c.phone = c.phone || c.customer_phone || "";
    c.updated_at = c.updated_at || c.last_message_at || WS.nowIso();
    return c;
  }

  // ---------- Collections ----------
  function leads() { return WS.load("crm_leads", []).map(normLead); }
  function contacts() { return WS.load("crm_contacts", []); }
  function followups() { return WS.load("crm_tasks", []).map(normFollowup); }
  function conversations() { return WS.load("crm_conversations", []).map(normConversation); }
  function team() { return WS.load("crm_team", []); }

  function saveLeads(list) { return WS.save("crm_leads", list); }
  function saveContacts(list) { return WS.save("crm_contacts", list); }
  function saveFollowups(list) { return WS.save("crm_tasks", list); }
  function saveConversations(list) { return WS.save("crm_conversations", list); }

  function byCreatedDesc(a, b) { return String(b.created_at || "").localeCompare(String(a.created_at || "")); }

  function activityEntry(type, text, extra) {
    var a = { id: WS.uid("act"), type: type, text: text || "", at: WS.nowIso(), by: CURRENT_USER };
    for (var k in extra || {}) if (Object.prototype.hasOwnProperty.call(extra, k)) a[k] = extra[k];
    return a;
  }

  // ---------- Contacts ----------
  function samePhone(a, b) {
    var da = WS.phoneDigits(a).slice(-10);
    var db = WS.phoneDigits(b).slice(-10);
    return da.length >= 6 && da === db;
  }

  function findContact(phone, email) {
    var list = contacts();
    for (var i = 0; i < list.length; i++) {
      if (phone && samePhone(list[i].phone, phone)) return list[i];
      if (email && list[i].email && list[i].email.toLowerCase() === String(email).toLowerCase()) return list[i];
    }
    return null;
  }

  function createContact(data) {
    var list = contacts();
    var c = {
      id: WS.uid("cust"),
      name: data.name || "Unnamed customer",
      company: data.company || "",
      phone: data.phone || "",
      email: data.email || "",
      location: data.location || "",
      customer_type: data.customer_type || "",
      gstin: data.gstin || "",
      address: data.address || "",
      notes: data.notes || "",
      created_at: WS.nowIso(),
      updated_at: WS.nowIso()
    };
    list.unshift(c);
    saveContacts(list);
    return c;
  }

  function updateContact(id, patch) {
    var list = contacts();
    var c = WS.byId(list, id);
    if (!c) return null;
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) c[k] = patch[k];
    c.updated_at = WS.nowIso();
    saveContacts(list);
    return c;
  }

  function deleteContact(id) {
    saveContacts(contacts().filter(function (c) { return c.id !== id; }));
    var ls = leads();
    var changed = false;
    ls.forEach(function (l) { if (l.contact_id === id) { l.contact_id = ""; changed = true; } });
    if (changed) saveLeads(ls);
  }

  function getContact(id) { return WS.byId(contacts(), id); }

  // ---------- Leads ----------
  function getLead(id) { return WS.byId(leads(), id); }

  function createLead(data, opts) {
    opts = opts || {};
    var list = leads();
    var contact = data.contact_id ? getContact(data.contact_id) : findContact(data.phone, data.email);
    if (!contact && (data.phone || data.email)) {
      contact = createContact({
        name: data.name, company: data.company, phone: data.phone, email: data.email,
        location: data.location, customer_type: data.customer_type
      });
    }
    var now = WS.nowIso();
    var lead = normLead({
      id: WS.uid("lead"),
      name: data.name,
      company: data.company || "",
      phone: data.phone || "",
      email: data.email || "",
      location: data.location || "",
      customer_type: data.customer_type || "",
      channel: data.channel || "other",
      campaign: data.campaign || "",
      product: data.product || "",
      quantity: data.quantity ? Number(data.quantity) : null,
      estimated_value: data.estimated_value ? Number(data.estimated_value) : null,
      stage: data.stage || "new",
      priority: data.priority || "normal",
      assigned_to: data.assigned_to || "",
      message: data.message || "",
      contact_id: contact ? contact.id : "",
      created_at: data.created_at || now,
      updated_at: now,
      activity: []
    });
    lead.activity.push(activityEntry("system", opts.importNote || ("Lead created from " + sourceLabel(lead.channel).toLowerCase())));
    if (lead.message) lead.activity.push(activityEntry("message_in", lead.message, { by: lead.name, at: lead.created_at }));
    list.unshift(lead);
    saveLeads(list);
    if (data.follow_up_date) {
      createFollowup({
        title: data.follow_up_title || ("Follow up with " + lead.name),
        type: data.follow_up_type || "call",
        due_date: data.follow_up_date,
        lead_id: lead.id,
        assigned_to: lead.assigned_to,
        priority: lead.priority
      });
    }
    return lead;
  }

  var FIELD_LABELS = {
    assigned_to: "Owner", priority: "Priority", estimated_value: "Value", product: "Product",
    quantity: "Quantity", channel: "Source", name: "Name", company: "Company", phone: "Phone",
    email: "Email", location: "Location", customer_type: "Customer type", campaign: "Campaign"
  };

  function displayValue(key, v) {
    if (v === null || v === undefined || v === "") return "none";
    if (key === "priority") return priorityMeta(v).label;
    if (key === "channel") return sourceLabel(v);
    if (key === "estimated_value") return WS.money(v);
    return String(v);
  }

  function updateLead(id, patch) {
    var list = leads();
    var lead = WS.byId(list, id);
    if (!lead) return null;
    var changes = [];
    for (var k in patch) {
      if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
      var nv = patch[k];
      if (k === "estimated_value" || k === "quantity") nv = nv === "" || nv === null || nv === undefined ? null : Number(nv);
      var ov = lead[k];
      if ((ov === undefined || ov === null ? "" : String(ov)) === (nv === null || nv === undefined ? "" : String(nv))) continue;
      if (k === "stage") {
        var text = "Stage: " + stageMeta(ov).label + " → " + stageMeta(nv).label;
        if (nv === "lost" && patch.lost_reason) text += " (" + patch.lost_reason + ")";
        lead.activity.push(activityEntry("stage", text));
        if (nv === "won") lead.won_at = WS.nowIso();
        if (nv === "lost") lead.lost_at = WS.nowIso();
        if (nv !== "lost") lead.lost_reason = "";
        lead.stage_changed_at = WS.nowIso();
      } else if (FIELD_LABELS[k]) {
        changes.push(FIELD_LABELS[k] + ": " + displayValue(k, nv));
      }
      lead[k] = nv;
    }
    if (changes.length) lead.activity.push(activityEntry("system", changes.join(" · ")));
    lead.updated_at = WS.nowIso();
    saveLeads(list);
    return lead;
  }

  function addActivity(leadId, type, text, extra) {
    var list = leads();
    var lead = WS.byId(list, leadId);
    if (!lead) return null;
    var a = activityEntry(type, text, extra);
    lead.activity.push(a);
    lead.updated_at = WS.nowIso();
    saveLeads(list);
    return a;
  }

  function deleteActivity(leadId, activityId) {
    var list = leads();
    var lead = WS.byId(list, leadId);
    if (!lead) return;
    lead.activity = lead.activity.filter(function (a) { return a.id !== activityId; });
    saveLeads(list);
  }

  function deleteLeads(ids) {
    var set = {};
    ids.forEach(function (i) { set[i] = true; });
    saveLeads(leads().filter(function (l) { return !set[l.id]; }));
    saveFollowups(followups().filter(function (t) { return !set[t.lead_id]; }));
  }

  function bulkUpdate(ids, patch) {
    ids.forEach(function (id) { updateLead(id, patch); });
  }

  function leadsForContact(contactId) {
    return leads().filter(function (l) { return l.contact_id === contactId; }).sort(byCreatedDesc);
  }

  // ---------- Follow-ups ----------
  function getFollowup(id) { return WS.byId(followups(), id); }

  function createFollowup(data) {
    var list = followups();
    var lead = data.lead_id ? getLead(data.lead_id) : null;
    var t = normFollowup({
      id: WS.uid("fu"),
      title: data.title || "Follow up",
      type: data.type || "call",
      due_date: data.due_date || WS.today(),
      due_time: data.due_time || "",
      lead_id: data.lead_id || "",
      contact_id: data.contact_id || (lead ? lead.contact_id : ""),
      related_name: data.related_name || (lead ? lead.name : ""),
      assigned_to: data.assigned_to || (lead ? lead.assigned_to : ""),
      priority: data.priority || "normal",
      notes: data.notes || "",
      status: "pending",
      created_at: WS.nowIso()
    });
    list.unshift(t);
    saveFollowups(list);
    if (lead) addActivity(lead.id, "followup", "Follow-up scheduled: " + t.title + " (" + WS.fmtDate(t.due_date) + ")");
    return t;
  }

  function updateFollowup(id, patch) {
    var list = followups();
    var t = WS.byId(list, id);
    if (!t) return null;
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) t[k] = patch[k];
    saveFollowups(list);
    return t;
  }

  function completeFollowup(id, outcome) {
    var t = updateFollowup(id, { status: "completed", completed_at: WS.nowIso(), outcome: outcome || "" });
    if (t && t.lead_id) {
      addActivity(t.lead_id, t.type === "whatsapp" || t.type === "email" || t.type === "call" || t.type === "meeting" ? t.type : "followup",
        "Done: " + t.title + (outcome ? " — " + outcome : ""));
    }
    return t;
  }

  function reopenFollowup(id) {
    return updateFollowup(id, { status: "pending", completed_at: null });
  }

  function deleteFollowup(id) {
    saveFollowups(followups().filter(function (t) { return t.id !== id; }));
  }

  function followupsFor(leadId, contactId) {
    return followups().filter(function (t) {
      return (leadId && t.lead_id === leadId) || (contactId && t.contact_id === contactId);
    }).sort(function (a, b) { return String(a.due_date).localeCompare(String(b.due_date)); });
  }

  function nextFollowup(leadId) {
    var open = followups().filter(function (t) { return t.lead_id === leadId && t.status === "pending"; });
    open.sort(function (a, b) { return String(a.due_date).localeCompare(String(b.due_date)); });
    return open[0] || null;
  }

  // ---------- Conversations (message log) ----------
  function conversationFor(contactId) {
    var list = conversations();
    for (var i = 0; i < list.length; i++) if (list[i].contact_id === contactId) return list[i];
    return null;
  }

  // Records a message in the CRM. It does not send anything: no messaging
  // channel is connected yet.
  function logMessage(contactId, msg) {
    var contact = getContact(contactId);
    if (!contact) return null;
    var list = conversations();
    var conv = null;
    for (var i = 0; i < list.length; i++) if (list[i].contact_id === contactId) conv = list[i];
    if (!conv) {
      conv = normConversation({ id: WS.uid("conv"), contact_id: contactId, name: contact.name, phone: contact.phone, channel: msg.channel, messages: [], created_at: WS.nowIso() });
      list.unshift(conv);
    }
    var m = { id: WS.uid("msg"), direction: msg.direction === "in" ? "in" : "out", channel: msg.channel || "whatsapp", text: msg.text, at: WS.nowIso(), by: msg.direction === "in" ? contact.name : CURRENT_USER };
    conv.messages.push(m);
    conv.channel = m.channel;
    conv.updated_at = m.at;
    conv.unread = m.direction === "in" ? (conv.unread || 0) + 1 : 0;
    saveConversations(list);
    // Mirror into the newest open lead for this customer so its timeline is complete.
    var ls = leadsForContact(contactId).filter(isOpen);
    if (ls.length) addActivity(ls[0].id, m.direction === "in" ? "message_in" : "message_out", m.text, { channel: m.channel });
    return m;
  }

  function markConversationRead(id) {
    var list = conversations();
    var c = WS.byId(list, id);
    if (c && c.unread) { c.unread = 0; saveConversations(list); }
  }

  // ---------- Team ----------
  function saveMember(data) {
    var list = team();
    var m = data.id ? WS.byId(list, data.id) : null;
    if (!m) {
      m = { id: WS.uid("tm"), created_at: WS.nowIso() };
      list.push(m);
    }
    m.name = data.name;
    m.role = data.role || "";
    m.phone = data.phone || "";
    m.email = data.email || "";
    WS.save("crm_team", list);
    return m;
  }

  function deleteMember(id) {
    WS.save("crm_team", team().filter(function (m) { return m.id !== id; }));
  }

  // Owner choices: team members plus any names already used on leads.
  function ownerOptions(includeAll) {
    var names = team().map(function (m) { return m.name; });
    leads().forEach(function (l) { if (l.assigned_to && names.indexOf(l.assigned_to) === -1) names.push(l.assigned_to); });
    if (names.indexOf(CURRENT_USER) === -1) names.unshift(CURRENT_USER);
    var opts = names.map(function (n) { return [n, n]; });
    opts.unshift(includeAll ? ["all", "All owners"] : ["", "Unassigned"]);
    if (includeAll) opts.splice(1, 0, ["__none", "Unassigned"]);
    return opts;
  }

  // Product choices for enquiries: the website catalogue plus inventory items.
  function productOptions() {
    var groups = [];
    function names(col, fn) {
      return WS.load(col, []).filter(function (x) { return x.published !== false; }).map(fn).filter(Boolean);
    }
    var motors = names("motors", function (m) { return m.title || (m.hp ? "Seagö " + m.hp + " HP" : ""); });
    var boats = names("boats", function (b) { return b.name; });
    var packs = names("battery_packs", function (p) { return p.voltage ? "Battery pack " + p.voltage + (p.capacity_range ? " " + p.capacity_range : "") : ""; });
    if (motors.length) groups.push({ label: "Electric outboards", options: motors });
    if (boats.length) groups.push({ label: "Boats", options: boats });
    if (packs.length) groups.push({ label: "Battery packs", options: packs });
    var seen = {};
    motors.concat(boats, packs).forEach(function (n) { seen[n] = true; });
    var inv = WS.load("inv_items", []).map(function (i) { return i.name; }).filter(function (n) { return n && !seen[n]; });
    if (inv.length) groups.push({ label: "Inventory items", options: inv });
    return groups;
  }

  // ---------- Summary numbers ----------
  function counts() {
    var today = WS.today();
    var ls = leads();
    return {
      newLeads: ls.filter(function (l) { return l.stage === "new"; }).length,
      followupsDue: followups().filter(function (t) { return t.status === "pending" && t.due_date && t.due_date <= today; }).length
    };
  }

  function metrics() {
    var ls = leads();
    var fus = followups();
    var today = WS.today();
    var weekAgo = WS.addDays(today, -7);
    var monthStart = today.substring(0, 8) + "01";
    var open = ls.filter(isOpen);
    var won = ls.filter(function (l) { return l.stage === "won"; });
    var lost = ls.filter(function (l) { return l.stage === "lost"; });
    var closed = won.length + lost.length;
    var byStage = {};
    var valueByStage = {};
    STAGES.forEach(function (s) { byStage[s.key] = 0; valueByStage[s.key] = 0; });
    ls.forEach(function (l) {
      byStage[l.stage]++;
      valueByStage[l.stage] += Number(l.estimated_value) || 0;
    });
    var bySource = {};
    ls.forEach(function (l) { bySource[l.channel] = (bySource[l.channel] || 0) + 1; });
    return {
      total: ls.length,
      open: open.length,
      newThisWeek: ls.filter(function (l) { return WS.localDate(new Date(l.created_at)) >= weekAgo; }).length,
      pipelineValue: open.reduce(function (s, l) { return s + (Number(l.estimated_value) || 0); }, 0),
      wonThisMonth: won.filter(function (l) { return WS.localDate(new Date(l.won_at || l.updated_at)) >= monthStart; }),
      winRate: closed ? Math.round((won.length / closed) * 100) : null,
      overdue: fus.filter(function (t) { return t.status === "pending" && t.due_date && t.due_date < today; }),
      dueToday: fus.filter(function (t) { return t.status === "pending" && t.due_date === today; }),
      upcoming: fus.filter(function (t) { return t.status === "pending" && t.due_date > today; }),
      byStage: byStage,
      valueByStage: valueByStage,
      bySource: bySource,
      unattended: open.filter(function (l) {
        return !nextFollowupFrom(fus, l.id) && l.stage !== "negotiation";
      })
    };
  }

  function nextFollowupFrom(fus, leadId) {
    for (var i = 0; i < fus.length; i++) if (fus[i].lead_id === leadId && fus[i].status === "pending") return fus[i];
    return null;
  }

  // Lead sources and how they reach the CRM. Honest status only: nothing is
  // connected until the matching backend phase is live.
  var SOURCE_CHANNELS = [
    { key: "website", name: "Website contact form", status: "planned", phase: "Phase 3",
      text: "Enquiries from the Contact Us page will arrive here automatically once the form posts to api.seago.in.",
      now: "Until then, add website enquiries with New lead." },
    { key: "facebook", name: "Facebook Lead Ads", status: "planned", phase: "Phase 4",
      text: "Leads from Facebook lead-form campaigns will be pulled in automatically through Meta's API.",
      now: "Today: download leads as CSV from Meta Business Suite and use Import CSV on the Leads page." },
    { key: "instagram", name: "Instagram Lead Ads", status: "planned", phase: "Phase 4",
      text: "Instagram lead forms run through the same Meta connection as Facebook.",
      now: "Today: download leads as CSV from Meta Business Suite and use Import CSV." },
    { key: "whatsapp", name: "WhatsApp Business", status: "planned", phase: "Later",
      text: "Two-way WhatsApp messages need the WhatsApp Business Platform (Cloud API) and a verified business number.",
      now: "Today: use the WhatsApp button on a lead to open a chat, then log the conversation." },
    { key: "csv", name: "CSV import", status: "available", phase: "Available now",
      text: "Import leads from any spreadsheet or ad platform export (Meta, Google, IndiaMART, trade-show lists).",
      now: "Leads page → Import CSV." },
    { key: "manual", name: "Manual entry", status: "available", phase: "Available now",
      text: "Phone calls, walk-ins, referrals and events can be added by hand with their source recorded.",
      now: "Leads page → New lead." }
  ];

  global.SeagoCrmData = {
    CURRENT_USER: CURRENT_USER,
    STAGES: STAGES,
    OPEN_STAGES: OPEN_STAGES,
    SOURCES: SOURCES,
    PRIORITIES: PRIORITIES,
    CUSTOMER_TYPES: CUSTOMER_TYPES,
    FOLLOWUP_TYPES: FOLLOWUP_TYPES,
    LOST_REASONS: LOST_REASONS,
    ACTIVITY_LABELS: ACTIVITY_LABELS,
    SOURCE_CHANNELS: SOURCE_CHANNELS,
    stageMeta: stageMeta,
    sourceLabel: sourceLabel,
    priorityMeta: priorityMeta,
    followupTypeLabel: followupTypeLabel,
    isOpen: isOpen,
    leads: leads,
    getLead: getLead,
    createLead: createLead,
    updateLead: updateLead,
    addActivity: addActivity,
    deleteActivity: deleteActivity,
    deleteLeads: deleteLeads,
    bulkUpdate: bulkUpdate,
    leadsForContact: leadsForContact,
    contacts: contacts,
    getContact: getContact,
    findContact: findContact,
    createContact: createContact,
    updateContact: updateContact,
    deleteContact: deleteContact,
    followups: followups,
    getFollowup: getFollowup,
    createFollowup: createFollowup,
    updateFollowup: updateFollowup,
    completeFollowup: completeFollowup,
    reopenFollowup: reopenFollowup,
    deleteFollowup: deleteFollowup,
    followupsFor: followupsFor,
    nextFollowup: nextFollowup,
    conversations: conversations,
    conversationFor: conversationFor,
    logMessage: logMessage,
    markConversationRead: markConversationRead,
    team: team,
    saveMember: saveMember,
    deleteMember: deleteMember,
    ownerOptions: ownerOptions,
    productOptions: productOptions,
    counts: counts,
    metrics: metrics,
    samePhone: samePhone
  };
})(window);
