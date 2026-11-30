/* Synchronisation internet partagée — DAFPIC / ACDET (Gestes qui sauvent 2027)
   Même base partagée que les forums / portail / adhésions (table "coordination").
   Chaque outil inclut ce fichier puis appelle, par exemple :
     DCLOUD.sync({ doc:"mon_outil_cloud_v1", keys:["cle_locale_1","cle_locale_2"] });
     DCLOUD.sync({ doc:"autre_outil_cloud_v1", prefix:["prefixe_"] });
   Fonctionnement :
   - chaque enregistrement local (localStorage) est poussé sur internet (différé 800 ms) ;
   - à l'ouverture, les données internet sont récupérées et fusionnées :
     · clés vides localement  -> remplies avec les données internet ;
     · clés inchangées depuis la dernière synchro -> mises à jour avec internet ;
     · clés modifiées localement (saisie en cours) -> conservées puis publiées (dernier enregistrement gagne).
*/
window.DCLOUD = (function () {
  var __reloading = false;
  var SB_URL = 'https://xyrvjilfbbnucmocacek.supabase.co';
  var SB_KEY = 'sb_publishable_ymyeN1YlxpYev6LAQq56DA_8rOcz2vP';

  function emit(doc, ok) {
    try { window.dispatchEvent(new CustomEvent("dcloud", { detail: { doc: doc, ok: !!ok } })); } catch (e) {}
  }

  function read(doc) {
    return fetch(SB_URL + '/rest/v1/coordination?select=data&key=eq.' + doc, { headers: { 'apikey': SB_KEY } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (a) { return (a && a.length && a[0].data) ? a[0].data : null; });
  }
  function write(doc, data) {
    return fetch(SB_URL + '/rest/v1/coordination?on_conflict=key', {
      method: 'POST',
      headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key: doc, data: data })
    }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); });
  }

  function sync(cfg) {
    var MARK = cfg.doc + '_maj';
    var orig = localStorage.setItem.bind(localStorage);
    function tracked(k) {
      if (cfg.keys && cfg.keys.indexOf(k) >= 0) return true;
      if (cfg.prefix) for (var i = 0; i < cfg.prefix.length; i++) if (k.indexOf(cfg.prefix[i]) === 0) return true;
      return false;
    }
    function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function snapshot() {
      var d = {};
      (cfg.keys || []).forEach(function (k) { var v = get(k); if (v != null && v !== "") d[k] = v; });
      (cfg.prefix || []).forEach(function (p) {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(p) === 0) { var v = get(k); if (v != null && v !== "") d[k] = v; }
        }
      });
      return d;
    }
    function marker() { try { return JSON.parse(get(MARK)) || null; } catch (e) { return null; } }
    function setMarker(o) { try { orig(MARK, JSON.stringify(o)); } catch (e) {} }

    var timer = null;
    var tries = 0;
    function schedule() { clearTimeout(timer); timer = setTimeout(push, 800); }
    function push() {
      if (cfg.readonly) return;
      var s = snapshot(); if (!Object.keys(s).length) return;
      var maj = new Date().toISOString();
      var d = {}; Object.keys(s).forEach(function (k) { d[k] = s[k]; }); d.maj = maj;
      write(cfg.doc, d).then(function () { tries = 0; setMarker({ maj: maj, vals: s }); emit(cfg.doc, true); })
        .catch(function () { emit(cfg.doc, false); if (tries < 3) { tries++; setTimeout(push, 20000); } });
    }
    function adopt() {
      return read(cfg.doc).then(function (d) {
        if (!d || !d.maj) { if (!cfg.readonly && Object.keys(snapshot()).length) push(); emit(cfg.doc, true); return; }
        var m = marker() || { maj: "", vals: {} };
        var changed = false, localNew = false;
        Object.keys(d).forEach(function (k) {
          if (k === "maj") return;
          var lv = get(k), cv = d[k];
          if (cv == null) return;
          if (typeof cv !== "string") cv = JSON.stringify(cv);
          if (lv == null || lv === "") { if (cv !== "") { orig(k, cv); changed = true; } }
          else if (lv !== cv) {
            if (m.vals[k] === lv) { orig(k, cv); changed = true; } // inchangé localement -> internet gagne
            else localNew = true;                                   // modifié localement -> conservé, sera publié
          }
        });
        setMarker({ maj: d.maj, vals: snapshot() });
        if (localNew && !cfg.readonly) push();
        if (changed && !__reloading) { __reloading = true; setTimeout(function () { location.reload(); }, 300); }
        emit(cfg.doc, true);   // émis APRÈS la fusion : les données internet sont déjà écrites localement
      }).catch(function () { emit(cfg.doc, false); });
    }

    if (!cfg.readonly) try {
      localStorage.setItem = function (k, v) { orig(k, v); if (tracked(k)) schedule(); };
    } catch (e) {}

    /* Compteur d'utilisation : chaque ouverture du logiciel (par n'importe qui)
       incrémente un compteur sur internet (doc <doc>_usage). Silencieux en cas d'échec. */
    function trackUse() {
      if (cfg.readonly) return;
      var LK = 'dcloud_opens_' + cfg.doc, n = 0;
      try { n = parseInt(localStorage.getItem(LK), 10) || 0; } catch (e) {}
      n++;
      try { orig(LK, String(n)); } catch (e) {}
      var now = new Date().toISOString();
      read(cfg.doc + '_usage').then(function (u) {
        u = (u && typeof u === 'object') ? u : {};
        return write(cfg.doc + '_usage', { opens: (u.opens || 0) + 1, last: now, maj: now });
      }).catch(function () {});
    }

    var ready = adopt();
    trackUse();
    return { push: push, ready: ready };
  }

  return { sync: sync, read: read, write: write };
})();
