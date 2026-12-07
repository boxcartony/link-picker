/* guest.js: the guest duel page (card H-GUEST2). Phone first, calm. Votes queue in localStorage, are POSTed to the
   Apps Script (text/plain, no-cors: no answer can be read) and RESENT until the Sheet's doGet shows them. */
(function () {
  "use strict";
  var D = window.GUEST_DATA, GP = window.GuestPick;
  var $ = function (id) { return document.getElementById(id); };
  var LS = window.localStorage;
  function get(k, d) { try { var v = LS.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function put(k, v) { try { LS.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or private mode: the page still works */ } }

  var setOf = {}, listOf = {};
  D.lists.forEach(function (l) { l.ids.forEach(function (i) { setOf[i] = l.id; }); listOf[l.id] = l; });
  var FOCUS_LABELS = { boss: "Bosses", enemy: "Enemies", link: "Link", mix: "Mix" };
  function normFocus(f) { return f && FOCUS_LABELS[f] ? f : "mix"; }
  var client = get("gq.client", null);
  if (!client) { client = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8); put("gq.client", client); }
  var name = get("gq.name", "");
  var focus = normFocus(get("gq.focus", "mix"));
  var rows = get("gq.rows", []);             // [{r: row, ok: bool, sent: ms}]
  var picker = null, cur = null, lastT = 0, via = "";

  $("rubric").textContent = D.rubric;

  function listsFor(f) {
    return f === "mix" ? D.lists : D.lists.filter(function (l) { return l.g === f; });
  }
  function updateMenu() {
    $("menuBtn").textContent = FOCUS_LABELS[focus] + " \u25BE";
    Array.prototype.forEach.call(document.querySelectorAll("#menuChoices button"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-focus") === focus);
    });
  }
  function setMenu(open) {
    $("menu").hidden = !open;
    $("menuBtn").setAttribute("aria-expanded", open ? "true" : "false");
  }

  /* ---------- the pair ---------- */
  function mkCard(host, id) {
    var it = D.items[id];
    host.textContent = "";
    var b = document.createElement("button"); b.type = "button"; b.className = "pic"; b.setAttribute("aria-label", "I'd rather see this one");
    var img = document.createElement("img"); img.alt = ""; img.src = it.i; if (it.px) { img.className = "px"; }
    b.appendChild(img); host.appendChild(b);
    var held = 0, timer = null, k = 0;
    function stop() { if (timer) { clearInterval(timer); timer = null; img.src = it.i; } }
    if (it.f) {
      b.addEventListener("pointerdown", function () {
        held = Date.now(); k = 0;
        timer = setInterval(function () { k = (k + 1) % it.f.length; img.src = it.f[k]; }, 110);
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { b.addEventListener(ev, stop); });
      var h = document.createElement("span"); h.className = "hint"; h.textContent = "hold to play"; host.appendChild(h);
    }
    b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    b.addEventListener("click", function () { if (held && Date.now() - held > 450) { held = 0; return; } held = 0; vote(id === cur.a ? "a" : "b"); });
    if (it.o) {
      var ov = document.createElement("div"); ov.className = "orig"; var oi = document.createElement("img"); oi.alt = ""; oi.src = it.o;
      var sp = document.createElement("span"); sp.textContent = "Zelda II (1987)"; ov.appendChild(oi); ov.appendChild(sp); host.appendChild(ov);
      var nb = document.createElement("button"); nb.type = "button"; nb.className = "nes"; nb.textContent = "Zelda II original";
      nb.addEventListener("click", function (e) { e.stopPropagation(); var on = !ov.classList.contains("on"); ov.classList.toggle("on", on); nb.classList.toggle("on", on); });
      host.appendChild(nb);
    }
  }
  function show() {
    var n = picker.next();
    if (!n) {
      $("pair").textContent = ""; $("listname").textContent = "All done";
      $("status").textContent = focus === "mix" ? "You did every duel. Thank you!" : "You did every " + FOCUS_LABELS[focus] + " duel! Pick another from the menu.";
      $("verdicts").hidden = true; save(); return;
    }
    cur = n;
    $("verdicts").hidden = false;
    $("listname").textContent = listOf[n.list].title;
    $("pair").textContent = "";
    var A = document.createElement("div"), B = document.createElement("div"); A.className = B.className = "card"; A.id = "cardA"; B.id = "cardB";
    $("pair").appendChild(A); $("pair").appendChild(B);
    mkCard(A, n.a); mkCard(B, n.b);
    save(); status();
  }
  function save() { var s = picker.toJSON(); s.ballot = D.ballot; s.focus = focus; put("gq.pick", s); }

  /* ---------- votes ---------- */
  function vote(w) {
    if (!cur) { return; }
    var t = Math.max(Date.now(), lastT + 1); lastT = t;
    rows.push({ r: { name: name, ballot: D.ballot, kind: "duel", a: cur.a, b: cur.b, w: w, stars: "", t: t, client: client }, ok: false, sent: 0 });
    put("gq.rows", rows);
    if (rows.filter(function (x) { return !x.ok && !x.sent; }).length >= 10) { flush(); }
    show();
  }
  function status() {
    var mine = rows.length, wait = rows.filter(function (x) { return !x.ok; }).length;
    $("status").textContent = (mine ? mine + (mine === 1 ? " vote, thanks!" : " votes, thanks!") : "") + (wait && D.votes_url ? "  ·  " + wait + " waiting to send" : "");
  }
  function key(r) { return String(r.name).trim().toLowerCase() + "|" + r.t + "|" + r.a + "|" + r.b; }
  function flush(force) {
    if (!D.votes_url) { return; }
    var now = Date.now(), due = rows.filter(function (x) { return !x.ok && (!x.sent || now - x.sent > (force ? 3000 : 20000)); }).slice(0, 100);
    if (!due.length) { return; }
    due.forEach(function (x) { x.sent = now; });
    put("gq.rows", rows);
    try {
      fetch(D.votes_url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, keepalive: true,
        body: JSON.stringify({ rows: due.map(function (x) { return x.r; }) }) })
        .catch(function () { due.forEach(function (x) { x.sent = 0; }); put("gq.rows", rows); });
    } catch (e) { due.forEach(function (x) { x.sent = 0; }); }
  }
  function confirm(sheet) {
    var have = {}; sheet.forEach(function (r) { have[key(r)] = 1; });
    var changed = false;
    rows.forEach(function (x) { if (!x.ok && have[key(x.r)]) { x.ok = true; changed = true; } });
    if (changed) { put("gq.rows", rows); }
  }
  function sepOf(u) { return u.indexOf("?") < 0 ? "?" : "&"; }
  function jsonp(u) {
    return new Promise(function (res, rej) {
      var cb = "gq_cb_" + Date.now() + "_" + Math.floor(Math.random() * 1e6), s = document.createElement("script");
      var to = setTimeout(function () { clean(); rej(new Error("timeout")); }, 15000);
      function clean() { clearTimeout(to); delete window[cb]; if (s.parentNode) { s.parentNode.removeChild(s); } }
      window[cb] = function (d) { clean(); via = "jsonp"; res(d.rows || d); };
      s.onerror = function () { clean(); rej(new Error("jsonp")); };
      s.src = u + sepOf(u) + "callback=" + cb + "&_=" + Date.now();
      document.head.appendChild(s);
    });
  }
  /* the plain GET first; if the browser blocks it (CORS), the JSONP script tag (votes.gs answers ?callback=) */
  function fetchRows() {
    var u = D.votes_url;
    if (!u) { return Promise.reject(new Error("no votes_url")); }
    return fetch(u + sepOf(u) + "_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (d) { via = "fetch"; return d.rows || d; }).catch(function () { return jsonp(u); })
      .then(function (list) { window.__crowdVia = via; return list.filter(function (r) { return r && r.kind === "duel"; }); });
  }
  function tick() {
    if (!D.votes_url || !rows.some(function (x) { return !x.ok; })) { return; }
    fetchRows().then(confirm, function () { /* offline: try the POST anyway below */ }).then(function () { flush(); status(); });
  }

  /* ---------- crowd ---------- */
  var crowdTimer = null;
  function crowd() {
    if (!D.votes_url) { $("crowdnote").textContent = "The crowd isn't connected yet."; return; }
    fetchRows().then(function (list) {
      confirm(list);
      var seen = {}, all = [];
      list.forEach(function (r) { var k = key(r); if (!seen[k]) { seen[k] = 1; all.push(r); } });
      renderCrowd(all);
      status();
    }, function () { $("crowdnote").textContent = "Can't reach the crowd right now. Your votes are safe and will be sent."; });
  }
  function renderCrowd(all) {
    var today = new Date().toDateString(), names = {}, td = 0, byList = {};
    all.forEach(function (r) {
      names[String(r.name).trim().toLowerCase()] = 1;
      if (new Date(Number(r.t)).toDateString() === today) { td++; }
      var s = setOf[r.a]; if (!s || s !== setOf[r.b]) { return; }
      (byList[s] = byList[s] || []).push({ a: r.a, b: r.b, w: r.w, who: String(r.name).trim().toLowerCase() });
    });
    var st = $("stats"); st.textContent = "";
    [[td, "votes today"], [Object.keys(names).length, "friends"], [all.length, "votes in all"]].forEach(function (p) {
      var d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span"); b.textContent = p[0]; s.textContent = p[1]; d.appendChild(b); d.appendChild(s); st.appendChild(d);
    });
    var me = name.trim().toLowerCase(), agree = 0, tot = 0, lists = Object.keys(byList);
    lists.forEach(function (sid) {
      var ids = listOf[sid].ids, others = byList[sid].filter(function (d) { return d.who !== me; }), p = GP.bt(ids, others);
      byList[sid].forEach(function (d) {
        if (d.who !== me || (d.w !== "a" && d.w !== "b")) { return; }
        var diff = p[d.a] - p[d.b]; if (Math.abs(diff) < 1e-6) { return; }
        tot++; if ((d.w === "a") === (diff > 0)) { agree++; }
      });
    });
    $("agree").textContent = tot >= 5 ? "You agree with the crowd on " + Math.round(100 * agree / tot) + "% of your picks." : "Vote a bit more and I'll tell you how much you agree with the crowd.";
    var tops = $("tops"); tops.textContent = "";
    lists.sort(function (x, y) { return byList[y].length - byList[x].length; });
    lists.filter(function (s) { return byList[s].filter(function (d) { return d.w === "a" || d.w === "b"; }).length >= 3; }).slice(0, 6).forEach(function (sid) {
      var ids = listOf[sid].ids, p = GP.bt(ids, byList[sid]), o = ids.slice().sort(function (x, y) { return p[y] - p[x] || (x < y ? -1 : 1); }).slice(0, 3);
      var box = document.createElement("div"), h = document.createElement("h3"), row = document.createElement("div"); box.className = "top"; row.className = "row";
      h.textContent = listOf[sid].title + " (" + byList[sid].length + " votes)"; box.appendChild(h);
      o.forEach(function (id, k) {
        var c = document.createElement("div"), im = document.createElement("img"); im.alt = ""; im.src = D.items[id].i; if (D.items[id].px) { im.className = "px"; }
        c.appendChild(im); c.appendChild(document.createTextNode("#" + (k + 1))); row.appendChild(c);
      });
      box.appendChild(row); tops.appendChild(box);
    });
    $("crowdnote").textContent = "Updates by itself every minute while this tab is open.";
  }
  function tab(which) {
    var c = which === "crowd";
    $("duel").hidden = c; $("crowd").hidden = !c; $("tabDuel").classList.toggle("on", !c); $("tabCrowd").classList.toggle("on", c);
    if (crowdTimer) { clearInterval(crowdTimer); crowdTimer = null; }
    if (c) { crowd(); crowdTimer = setInterval(crowd, 60000); }
  }
  $("tabDuel").addEventListener("click", function () { setMenu(false); tab("duel"); });
  $("tabCrowd").addEventListener("click", function () { setMenu(false); tab("crowd"); });
  $("menuBtn").addEventListener("click", function (e) { e.stopPropagation(); setMenu($("menu").hidden); });
  Array.prototype.forEach.call(document.querySelectorAll("#menuChoices button"), function (b) {
    b.addEventListener("click", function () {
      focus = normFocus(b.getAttribute("data-focus"));
      put("gq.focus", focus);
      setMenu(false);
      if (picker) { start(); tab("duel"); } else { updateMenu(); }
    });
  });
  document.addEventListener("click", function (e) {
    if (!$("menu").hidden && !$("menu").contains(e.target) && e.target !== $("menuBtn")) { setMenu(false); }
  });
  Array.prototype.forEach.call(document.querySelectorAll("#verdicts button"), function (b) { b.addEventListener("click", function () { vote(b.getAttribute("data-w")); }); });

  /* ---------- start ---------- */
  function start() {
    var st = get("gq.pick", null), keep = null;
    if (st && st.ballot === D.ballot && st.focus === focus) { keep = st; } else if (st) { keep = { seen: st.seen, count: st.count }; }
    picker = new GP.Picker(listsFor(focus), name.trim().toLowerCase() + "|" + client, keep);
    updateMenu();
    show();
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { flush(true); } });
  window.addEventListener("pagehide", function () { flush(true); });
  window.addEventListener("online", function () { tick(); });
  setInterval(tick, 15000);
  updateMenu();
  if (!name) {
    $("hello").hidden = false;
    var r = document.querySelector('#helloForm input[name="focus"][value="' + focus + '"]');
    if (r) { r.checked = true; }
    $("helloForm").addEventListener("submit", function (e) {
      e.preventDefault(); name = $("nm").value.trim().slice(0, 30); if (!name) { return; }
      var sel = document.querySelector('#helloForm input[name="focus"]:checked');
      focus = normFocus(sel ? sel.value : "mix");
      put("gq.name", name); put("gq.focus", focus); $("hello").hidden = true; start();
    });
  } else { start(); }
  window.__guest = { rows: function () { return rows; }, via: function () { return via; }, focus: function () { return focus; }, curList: function () { return cur ? listOf[cur.list] : null; }, tick: tick, flush: flush };
})();
