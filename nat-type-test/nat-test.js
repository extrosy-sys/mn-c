// The NAT type test behind /nat-type-test/. No DOM in here, so _tests/nat-type-test.html can run it.
//
// One RTCPeerConnection asks two STUN servers, run by different companies, which public port they see.
// The browser asks both from the same local port, so two different answers mean the network picks a
// new port for each destination: symmetric NAT, the kind consoles call Strict.
//
// When both servers give the same answer, browsers report it once. That looks the same as one server
// not answering, so each server is also asked alone, on a connection of its own, to see that it replies.
(function (root) {
  'use strict';

  var SERVERS = [
    { name: 'Google', url: 'stun:stun.l.google.com:19302' },
    { name: 'Cloudflare', url: 'stun:stun.cloudflare.com:3478' }
  ];
  var DEADLINE_MS = 8000;    // a server that has said nothing by then counts as silent; Chrome itself keeps asking for more than 12 seconds
  var GRACE_MS = 3000;       // see look() in run()

  /** One candidate line, as the browser writes it, or null when it is not one. Pure. */
  function parse(line, url) {
    var p = String(line || '').replace(/^a=/, '').replace(/^candidate:/, '').trim().split(/\s+/);
    if (p.length < 8 || p[6] !== 'typ') return null;
    var c = { protocol: p[2].toLowerCase(), address: p[4], port: Number(p[5]), type: p[7], base: '', url: url || '' };
    var at = p.indexOf('raddr'), pt = p.indexOf('rport');
    c.base = (at > 0 ? p[at + 1] : '') + '|' + (pt > 0 ? p[pt + 1] : '');   // the local end; browsers often hide it as 0.0.0.0 port 0
    return c;
  }

  function isV4(a) { return /^\d+\.\d+\.\d+\.\d+$/.test(a); }
  function isV6(a) { return a.indexOf(':') >= 0; }

  /** True for an IPv4 address that is used on the internet itself, not inside a home or a provider. Pure. */
  function isPublicV4(a) {
    if (!isV4(a)) return false;
    var b = a.split('.').map(Number);
    return !(b[0] === 0 || b[0] === 10 || b[0] === 127 || b[0] >= 224 || (b[0] === 100 && b[1] >= 64 && b[1] <= 127) ||
      (b[0] === 169 && b[1] === 254) || (b[0] === 172 && b[1] >= 16 && b[1] <= 31) || (b[0] === 192 && b[1] === 168));
  }

  /** What the servers saw: UDP candidates of the "server reflexive" type. */
  function seenByServers(list, family) {
    return list.filter(function (c) { return c && c.type === 'srflx' && c.protocol === 'udp' && family(c.address); });
  }

  /**
   * Two answers for one local port that differ, or null. Pure.
   * Answers are compared only within one local port, and never two answers from the same server.
   */
  function differing(answers) {
    for (var i = 0; i < answers.length; i++) for (var j = i + 1; j < answers.length; j++) {
      var a = answers[i], b = answers[j];
      if (a.base !== b.base || (a.url && a.url === b.url)) continue;
      if (a.address !== b.address || a.port !== b.port) return [a, b];
    }
    return null;
  }

  /**
   * The result, from what was seen. Pure.
   *   o.supported   the browser has WebRTC
   *   o.online      false only when the browser says it is offline
   *   o.cellular    the browser says this is mobile data
   *   o.finished    the shared connection finished asking both servers
   *   o.waited      it did not say so, but both servers had answered elsewhere and it was given GRACE_MS more
   *   o.shared      candidates from the connection that asked both servers
   *   o.alone       candidates from the connections that asked one server each, in the order of SERVERS
   * kind: no-webrtc, offline, strict, strict-address, same, one-silent, direct, ipv6-only, hidden, no-answer
   */
  function classify(o) {
    function result(kind, ports) { return { kind: kind, ports: ports || [], cellular: !!o.cellular }; }
    if (!o.supported) return result('no-webrtc');

    var v4 = seenByServers(o.shared, isV4);
    var two = differing(v4);
    if (two) return result(two[0].address === two[1].address ? 'strict' : 'strict-address', [two[0].port, two[1].port]);

    var replied = o.alone.map(function (list) { return seenByServers(list, isV4).length > 0; });
    if (v4.length && (o.finished || o.waited) && replied[0] && replied[1]) return result('same', [v4[0].port]);
    if (v4.length || replied[0] || replied[1]) return result('one-silent');

    var all = o.shared.concat(o.alone[0], o.alone[1]).filter(Boolean);
    if (all.some(function (c) { return c.type === 'host' && c.protocol === 'udp' && isPublicV4(c.address); })) return result('direct');
    if (seenByServers(all, isV6).length) return result('ipv6-only');
    if (o.online === false) return result('offline');
    return result(all.length ? 'no-answer' : 'hidden');
  }

  /** Asks the given servers from one connection. onChange runs at each new candidate and at the end. */
  function gather(urls, onChange) {
    var g = { list: [], finished: false, close: function () {} };
    var pc = new root.RTCPeerConnection({ iceServers: urls.map(function (u) { return { urls: u }; }) });
    g.close = function () { try { pc.close(); } catch (e) { /* already closed */ } };
    function done() { if (!g.finished) { g.finished = true; onChange(); } }
    pc.onicecandidate = function (e) {
      if (!e.candidate) { done(); return; }
      if (!e.candidate.candidate) return;      // the end-of-candidates marker some browsers send
      var c = parse(e.candidate.candidate, e.candidate.url || e.url);
      if (c) { g.list.push(c); onChange(); }
    };
    pc.onicegatheringstatechange = function () { if (pc.iceGatheringState === 'complete') done(); };
    pc.createDataChannel('nat');
    pc.createOffer().then(function (offer) { return pc.setLocalDescription(offer); }).catch(done);
    return g;
  }

  /** Runs the test and resolves with classify()'s result. It contacts the servers, so call it only from a click. */
  function run(options) {
    var servers = (options && options.servers) || SERVERS;
    var nav = root.navigator || {};
    var link = nav.connection;
    var seen = { supported: true, online: nav.onLine, cellular: !!link && link.type === 'cellular', finished: false, waited: false, shared: [], alone: [[], []] };
    if (!root.RTCPeerConnection) { seen.supported = false; return Promise.resolve(classify(seen)); }

    return new Promise(function (resolve) {
      var open = [], ended = false, timer = 0, grace = 0;
      function end() {
        if (ended) return;
        ended = true;
        root.clearTimeout(timer); root.clearTimeout(grace);
        open.forEach(function (g) { g.close(); });
        resolve(classify(seen));
      }
      function look() {
        if (ended || open.length < 3) return;
        seen.shared = open[0].list; seen.finished = open[0].finished;
        seen.alone = [open[1].list, open[2].list];
        var v4 = function (g) { return seenByServers(g.list, isV4).length > 0; };
        // Where IPv6 is half working, the browser goes on asking over IPv6 long after IPv4 is settled. Once both servers
        // have answered on their own connections, a different answer on the shared one would be here within GRACE_MS.
        if (!grace && open.every(v4)) grace = root.setTimeout(function () { seen.waited = true; end(); }, (options && options.graceMs) || GRACE_MS);
        var settled = function (g) { return g.finished || v4(g); };
        if (differing(seenByServers(seen.shared, isV4)) || (seen.finished && settled(open[1]) && settled(open[2]))) end();
      }
      try {
        [[servers[0].url, servers[1].url], [servers[0].url], [servers[1].url]].forEach(function (urls) { open.push(gather(urls, look)); });
      } catch (e) { seen.supported = false; end(); return; }   // some privacy settings make the constructor throw
      timer = root.setTimeout(end, (options && options.deadlineMs) || DEADLINE_MS);
      look();
    });
  }

  root.NatTest = { SERVERS: SERVERS, parse: parse, isPublicV4: isPublicV4, classify: classify, run: run };
})(window);
