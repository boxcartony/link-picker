/* pick.js: the guest pair picker (card H-GUEST2). Its own small engine: it does not use the Hall's queue.
   Rules (Nate, 12-05, "move onto the next list"): at most PER_LIST duels in a list before the next list; never the same
   pair twice for one guest; never a picture in two consecutive duels; seeded per guest, so friends cover different pairs.
   Works in the browser (window.GuestPick) and in node (module.exports). */
(function (root) {
  "use strict";
  var PER_LIST = 8;
  function hash(s) { var h = 2166136261 >>> 0, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function mulberry(a) { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0; t = (t ^ ((t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0)) >>> 0)) >>> 0; return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a]; }
  function pairKey(a, b) { return a < b ? a + "\u0001" + b : b + "\u0001" + a; }

  /* lists: [{id, ids:[...]}]; state (optional, from toJSON): resumes a guest where they stopped */
  function Picker(lists, seed, state) {
    this.lists = lists.filter(function (l) { return l.ids.length >= 2; });
    var s = state || {};
    this.rs = s.rs != null ? s.rs : hash(String(seed));
    this.order = s.order || null;
    this.pos = s.pos || 0; this.inList = s.inList || 0;
    this.seen = s.seen || {}; this.count = s.count || {}; this.last = s.last || [];
    if (!this.order) { this.order = this.lists.map(function (_, i) { return i; }); this.shuffle(this.order); }
  }
  var P = Picker.prototype;
  P.rnd = function () { var r = mulberry(this.rs); this.rs = r[1]; return r[0]; };
  P.shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(this.rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } };
  P.candidates = function (l) {
    var out = [], ids = l.ids, i, j, a, b;
    for (i = 0; i < ids.length; i++) for (j = i + 1; j < ids.length; j++) {
      a = ids[i]; b = ids[j];
      if (this.seen[pairKey(a, b)]) { continue; }
      if (this.last.indexOf(a) >= 0 || this.last.indexOf(b) >= 0) { continue; }
      out.push([a, b, (this.count[a] || 0) + (this.count[b] || 0)]);
    }
    return out;
  };
  /* -> {list, a, b} or null when every list is used up (a friend who did everything) */
  P.next = function () {
    var tries = this.lists.length * 2 + 2, c, min, pool, k, p;
    while (tries-- > 0 && this.lists.length) {
      var l = this.lists[this.order[this.pos % this.order.length]];
      if (this.inList >= PER_LIST) { this.pos++; this.inList = 0; continue; }
      c = this.candidates(l);
      if (!c.length) { this.pos++; this.inList = 0; continue; }
      min = Math.min.apply(null, c.map(function (x) { return x[2]; }));
      pool = c.filter(function (x) { return x[2] <= min + 1; });
      p = pool[Math.floor(this.rnd() * pool.length)];
      k = this.rnd() < 0.5 ? [p[0], p[1]] : [p[1], p[0]];
      this.seen[pairKey(k[0], k[1])] = 1;
      this.count[k[0]] = (this.count[k[0]] || 0) + 1; this.count[k[1]] = (this.count[k[1]] || 0) + 1;
      this.last = k.slice(); this.inList++;
      return { list: l.id, a: k[0], b: k[1] };
    }
    return null;
  };
  P.toJSON = function () { return { rs: this.rs, order: this.order, pos: this.pos, inList: this.inList, seen: this.seen, count: this.count, last: this.last }; };

  /* Bradley-Terry strengths for one list: duels [{a,b,w}] (w a|b), a weak prior (half a win and half a loss against a
     virtual item of strength 1) keeps a 1-0 item finite. -> {id: strength} */
  function bt(ids, duels) {
    var p = {}, w = {}, it;
    ids.forEach(function (x) { p[x] = 1; w[x] = 0.5; });
    duels.forEach(function (d) {
      if (d.w !== "a" && d.w !== "b") { return; }
      var win = d.w === "a" ? d.a : d.b, lose = d.w === "a" ? d.b : d.a;
      if (!(win in p) || !(lose in p)) { return; }
      w[win]++;
    });
    for (it = 0; it < 60; it++) {
      var den = {}; ids.forEach(function (x) { den[x] = 1 / (p[x] + 1); });
      duels.forEach(function (d) {
        if ((d.w !== "a" && d.w !== "b") || !(d.a in p) || !(d.b in p)) { return; }
        var s = 1 / (p[d.a] + p[d.b]); den[d.a] += s; den[d.b] += s;
      });
      ids.forEach(function (x) { p[x] = w[x] / den[x]; });
    }
    return p;
  }
  var api = { Picker: Picker, PER_LIST: PER_LIST, hash: hash, bt: bt, pairKey: pairKey };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; } else { root.GuestPick = api; }
})(typeof window !== "undefined" ? window : this);
