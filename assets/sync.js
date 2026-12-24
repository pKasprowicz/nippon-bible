/* Automatic progress sync between devices, without accounts (docs/sync.md).
   A random sync code lives only on the paired devices. From it each device derives the id of one
   server record and an AES-GCM key, so the server stores progress it cannot read. Syncing is
   "fetch, merge (NBProgress.apply), write back if anything differs"; the write is refused if
   another device wrote in between, and then it starts again. */
(function () {
  'use strict';

  var URL_BASE = 'https://klreujqsfhdzyhwwaggn.supabase.co/rest/v1/rpc/';
  var API_KEY = 'sb_publishable_C6slhb41Lm0U1ZclJhtZQw_pA7ds0RP'; // public by design: it only allows calling the sync functions
  var KEY = 'nb-sync'; // { code, version, hash, at, error }
  var P = window.NBProgress;
  var supported = !!(P && window.crypto && crypto.subtle && window.fetch);
  var listeners = [], running = null, again = false, lastRun = 0, soon = 0;

  function state() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function setState(s) {
    if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY);
    listeners.forEach(function (fn) { fn('state'); });
  }
  function fail(message) { var e = new Error(message); e.friendly = true; return e; }

  /* ---------- code, keys, encryption ---------- */
  function toB64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64url(s) {
    var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Accepts a pairing link or the bare code.
  function extractCode(text) {
    text = String(text || '').trim();
    var m = text.match(/#\/sync\/([A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]{22}$/.test(text) ? text : '';
  }
  function derive(code) {
    return crypto.subtle.importKey('raw', fromB64url(code), 'HKDF', false, ['deriveBits']).then(function (master) {
      function bits(label) {
        var enc = new TextEncoder();
        return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('nippon-bible'), info: enc.encode(label) }, master, 256);
      }
      return Promise.all([bits('id'), bits('key')]);
    }).then(function (b) {
      return crypto.subtle.importKey('raw', b[1], 'AES-GCM', false, ['encrypt', 'decrypt']).then(function (key) {
        return { id: toB64url(new Uint8Array(b[0])), key: key };
      });
    });
  }
  function encrypt(key, text) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(text)).then(function (buf) {
      var out = new Uint8Array(12 + buf.byteLength);
      out.set(iv); out.set(new Uint8Array(buf), 12);
      return toB64url(out);
    });
  }
  function decrypt(key, data) {
    var bytes = fromB64url(data);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12))
      .then(function (buf) { return new TextDecoder().decode(buf); });
  }

  /* ---------- comparing two copies of the progress ---------- */
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  // The same progress gives the same text, whatever order it was saved in.
  function canonical(data) {
    return stable({ done: data.done.slice().sort(), doneAt: data.doneAt, hira: data.hira, kata: data.kata, kanji: data.kanji });
  }
  function digest(text) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (b) { return toB64url(new Uint8Array(b)); });
  }

  /* ---------- server ---------- */
  function rpc(name, args) {
    var body = JSON.stringify(args);
    return fetch(URL_BASE + name, {
      method: 'POST', body: body,
      headers: { apikey: API_KEY, 'Content-Type': 'application/json' },
      keepalive: body.length < 60000 // lets a save finish while the app is being closed
    }).then(function (r) {
      return r.text().then(function (text) {
        if (!r.ok) {
          if (/sync_invite_invalid/.test(text)) throw fail('That invitation code isn\'t valid. Check it and try again.');
          if (/sync_invite_used/.test(text)) {
            var used = fail('That invitation already has a synced copy.');
            used.used = true;
            throw used;
          }
          throw fail('The sync service didn\'t answer (HTTP ' + r.status + ').');
        }
        return text ? JSON.parse(text) : null;
      });
    }, function () { throw fail('No connection to the sync service.'); });
  }

  /* ---------- one round of syncing ---------- */
  // mode: 'create' (new code), 'join' (code from another device) or nothing (already paired).
  // invite: { code, replace }, needed to create.
  function round(s, keys, mode, attempt, invite) {
    var known = mode ? 0 : s.version || 0;
    return rpc('sync_get', { p_id: keys.id, p_known: known }).then(function (remote) {
      if (!remote && mode === 'join') throw fail('No synced progress found for this code. Check that you copied the whole link.');
      if (!remote && !mode) {
        var gone = fail('The synced copy was deleted, so sync is off on this device. Your progress here is kept.');
        gone.gone = true;
        throw gone;
      }
      var merged = remote && remote.data
        ? decrypt(keys.key, remote.data).then(P.decode).then(function (data) {
          P.apply(data);
          listeners.forEach(function (fn) { fn('progress'); });
          return canonical(data);
        })
        : Promise.resolve(null);
      return merged.then(function (theirs) {
        var mine = canonical(P.current()), snapshot = P.collect(), version = remote ? remote.version : 0;
        return digest(mine).then(function (hash) {
          var upToDate = remote && (theirs === null ? hash === s.hash : theirs === mine);
          if (upToDate) return { version: version, hash: hash };
          return P.encode(snapshot).then(function (text) { return encrypt(keys.key, text); }).then(function (data) {
            var args = { p_id: keys.id, p_expected: version, p_data: data };
            if (!version) { args.p_invite = invite.code; args.p_replace = invite.replace; }
            return rpc('sync_put', args);
          }).then(function (next) {
            if (next) return { version: next, hash: hash };
            if (attempt >= 3) throw fail('Another device keeps changing the synced copy. Try again in a moment.');
            // Another device wrote first: read its copy and merge again.
            return round({ code: s.code, version: 0 }, keys, mode === 'create' ? 'join' : mode, attempt + 1);
          });
        });
      });
    });
  }
  function exclusive(fn) {
    return navigator.locks ? navigator.locks.request('nb-sync', fn) : fn();
  }
  function run(code, mode, invite) {
    return exclusive(function () {
      var s = mode ? { code: code } : state();
      if (!s) return Promise.resolve();
      lastRun = Date.now();
      return derive(s.code).then(function (keys) { return round(s, keys, mode, 0, invite); }).then(function (res) {
        if (!mode && !state()) return; // turned off while syncing
        setState({ code: s.code, version: res.version, hash: res.hash, at: Date.now() });
      }).catch(function (e) {
        if (e.gone) setState(null);
        else if (!mode && state()) setState(Object.assign(state(), { error: e.friendly ? e.message : 'Sync failed.' }));
        throw e;
      });
    });
  }

  // A call during a running round asks for one more: what just changed may have missed it.
  function sync() {
    if (!supported || !state()) return Promise.resolve();
    if (running) again = true;
    else {
      var round = function () { again = false; return run().then(function () { return again ? round() : undefined; }); };
      running = round().then(function () { running = null; }, function (e) { running = null; throw e; });
    }
    return running;
  }
  function quietly() { sync().catch(function () { /* shown on the Sync progress page */ }); }

  window.NBSync = {
    supported: supported,
    state: state,
    extractCode: extractCode,
    sync: sync,
    // replace: give up the copy this invitation already has (its devices stop syncing).
    start: function (invite, replace) { return run(toB64url(crypto.getRandomValues(new Uint8Array(16))), 'create', { code: invite, replace: !!replace }); },
    join: function (code) { return run(code, 'join'); },
    stop: function () { setState(null); },
    remove: function () {
      var s = state();
      if (!s) return Promise.resolve();
      return exclusive(function () {
        return derive(s.code).then(function (keys) { return rpc('sync_delete', { p_id: keys.id }); }).then(function () { setState(null); });
      });
    },
    onChange: function (fn) { listeners.push(fn); }
  };

  if (!supported) return;
  window.addEventListener('online', quietly);
  // Moving to another page usually follows something worth saving.
  window.addEventListener('hashchange', function () { clearTimeout(soon); soon = setTimeout(quietly, 10000); });
  document.addEventListener('visibilitychange', function () {
    // Leaving: save what was just done. Coming back: fetch what other devices did meanwhile.
    if (document.visibilityState === 'hidden' || Date.now() - lastRun > 30000) quietly();
  });
  setInterval(function () { if (document.visibilityState === 'visible') quietly(); }, 5 * 60000);
  setTimeout(quietly, 0); // after app.js has subscribed
})();
