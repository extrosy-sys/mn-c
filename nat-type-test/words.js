// What the page says for each result of nat-test.js. The strings are HTML; the only values put into them are port numbers.
(function (root) {
  'use strict';

  var GUIDE = '<a href="/tips/fix-strict-nat-type/">How to fix a Strict or Moderate NAT type</a>';
  var WIFI = 'Join the same Wi-Fi your console uses, turn off any VPN, and test again.';
  var CONSOLE = 'Use the network test in your console\'s own settings for now. ';

  var WORDS = {
    same: {
      pill: 'SAME PORT', tone: 'pass', title: 'No sign of a Strict NAT',
      text: ['Both test servers saw your connection on the same public port ({0}). Consoles usually report a network like this as Open or Moderate, and PlayStation as Type 2.',
        'This test can\'t tell you which of the two you have. That depends on whether your router lets other players\' connections in, and a web page can\'t check that. A console can still report Strict if your provider shares your public address with other customers.'],
      next: ['Run the network test in your console\'s settings. If it says Open, Type 1 or Type 2 and friends can join you, there is nothing to change.',
        'If it says Moderate or Strict, the usual causes are UPnP being off, a second router, or a provider that shares your address. This guide covers all three: ' + GUIDE + '.']
    },
    strict: {
      pill: 'STRICT', tone: 'fail', title: 'Your network has a Strict NAT',
      text: ['One test server saw your connection on public port {0} and the other saw it on port {1}. Your network uses a new port for each destination, so another player\'s console can\'t tell which one to use. Consoles usually report this as Strict, and PlayStation as Type 3.',
        'The cause can be your router, your provider\'s network, or a VPN if one is on. Your console can still show Moderate or Open if your router has opened a port for it, so check its own network test too.'],
      next: ['If a VPN is on, turn it off and test again.',
        'Turn on UPnP in your router\'s settings, or forward the ports your game uses. The steps are in this guide: ' + GUIDE + '.',
        'If that changes nothing, ask your internet provider whether you share a public address with other customers, and whether you can have your own.']
    },
    'strict-address': {
      pill: 'STRICT', tone: 'fail', title: 'Your network has a Strict NAT',
      text: ['The two test servers saw your connection coming from two different public addresses. Other players\' consoles can\'t tell which one to use, and consoles usually report this as Strict, or Type 3 on PlayStation.',
        'This happens when a provider shares a group of addresses among its customers, when a router uses two internet connections at once, and with some VPNs.'],
      next: ['If a VPN is on, turn it off and test again.',
        'If your router has two internet connections, set it to send your console through only one of them.',
        'Otherwise, ask your internet provider for a public address of your own. This guide explains why that helps: ' + GUIDE + '.']
    },
    'one-silent': {
      pill: 'NO RESULT', tone: 'warn', title: 'The two answers couldn\'t be compared',
      text: ['The test needs an answer from both servers on the same connection, and it didn\'t get one. At least one server did reply, so your network isn\'t blocking this kind of traffic altogether.'],
      next: ['Wait a minute and test again.', 'If it happens every time, something on your network may be blocking one of the servers. ' + CONSOLE]
    },
    'no-answer': {
      pill: 'NO ANSWER', tone: 'warn', title: 'Neither test server answered',
      text: ['Your browser sent its requests over UDP, the kind of traffic most online games use, and nothing came back. A work or school network, a strict firewall or a VPN may be blocking UDP. If your console is on the same network, it will probably report Strict or fail its own test.'],
      next: ['If a VPN is on, turn it off and test again.', 'On a work, school or hotel network, this block is usually deliberate and you can\'t change it from your side.',
        'At home, look in your router\'s firewall settings for anything that blocks outgoing UDP.']
    },
    'ipv6-only': {
      pill: 'NO RESULT', tone: 'warn', title: 'Only IPv6 answered',
      text: ['The test servers answered over IPv6, the newer kind of internet address, but not over IPv4. NAT type describes how your network shares an IPv4 address, so there was nothing to compare.'],
      next: ['If you\'re on mobile data, or have a VPN on, join the Wi-Fi your console uses without the VPN and test again.', CONSOLE + 'It tests the connection your games will use.']
    },
    hidden: {
      pill: 'NO RESULT', tone: 'warn', title: 'Your browser kept its connection details private',
      text: ['The test uses WebRTC, the part of the browser that makes video calls. Yours didn\'t give this page anything to test with. Some browsers, privacy extensions and VPN extensions block it on purpose, so this says nothing about your router.'],
      next: ['Try a different browser, or pause the extension for this page and test again.', CONSOLE]
    },
    'no-webrtc': {
      pill: 'NO RESULT', tone: 'warn', title: 'WebRTC is off in this browser',
      text: ['The test needs WebRTC, the part of the browser that makes video calls. It is switched off or missing here, so the test couldn\'t start and nothing was sent.'],
      next: ['Open this page in a different browser, or turn WebRTC back on in this one.', CONSOLE]
    },
    offline: {
      pill: 'NO RESULT', tone: 'warn', title: 'You\'re offline',
      text: ['Your browser says this device has no connection, so there was nothing to test.'],
      next: ['Reconnect and test again.']
    },
    direct: {
      pill: 'NO ROUTER', tone: 'pass', title: 'This device seems to have its own public address',
      text: ['Your browser shows a public internet address on the device itself, which normally means no router is sharing the connection. A PlayStation connected this way reports Type 1. The test servers didn\'t add anything to that, and a firewall can still block other players.'],
      next: ['Run the network test in your console\'s settings to see what it gets.', 'If this device has a VPN on, the address may belong to the VPN. Turn it off and test again.']
    }
  };

  var MEASURED = ['same', 'strict', 'strict-address', 'direct'];   // the kinds that describe the network itself

  /** { pill, tone, title, text[], next[] } for a result. Pure. */
  function of(r) {
    var w = WORDS[r.kind];
    function fill(s) { return s.replace(/\{(\d)\}/g, function (_, i) { return String(Number(r.ports[i])); }); }
    var out = { pill: w.pill, tone: w.tone, title: w.title, text: w.text.map(fill), next: w.next.slice() };
    if (r.cellular && MEASURED.indexOf(r.kind) >= 0) {
      // The measurement stands, but it is the phone company's network, so the console advice does not fit.
      out.title = 'This is your mobile network, not your home router';
      if (out.tone === 'pass') { out.pill = 'MOBILE DATA'; out.tone = 'warn'; }
      out.text = ['You\'re on mobile data, so this test measured the phone company\'s network instead of your router. Phone companies usually share one public address among many customers, and then other players can\'t connect to you.'];
      if (r.kind === 'strict') out.text.push(fill('The two test servers saw different public ports ({0} and {1}), which means a Strict NAT, or Type 3 on PlayStation.'));
      if (r.kind === 'strict-address') out.text.push('The two test servers saw two different public addresses, which means a Strict NAT, or Type 3 on PlayStation.');
      if (r.kind === 'same') out.text.push(fill('The two test servers saw the same public port ({0}).'));
      out.next = [WIFI];
    }
    return out;
  }

  root.NatWords = { of: of };
})(window);
