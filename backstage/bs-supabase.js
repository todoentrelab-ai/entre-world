/* ENTRE Backstage · capa de datos sobre Supabase.
   Da a Backstage la misma interfaz que tenía en Claude (claude.use('db'|'user'|'assets')),
   pero guarda todo en Supabase y pide entrar con correo (link mágico). */
(function () {
  'use strict';
  var URL = 'https://iuzmmnnpcrjwklfinllm.supabase.co';
  var KEY = 'sb_publishable_9Lnmm6m8JwMckn-mTx5NJw_CMcWATW1';
  var BUCKET = 'backstage';
  var sb = window.supabase.createClient(URL, KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'implicit' } });
  window.__sb = sb;

  var TABLES = { team: 1, links: 1, tasks: 1, projects: 1, goals: 1, events: 1, folders: 1, messages: 1, notifs: 1, brands: 1, finanzas: 1, signatures: 1, agreement: 1 };
  // ruta de colección de Backstage -> { table, uid }
  function resolveCol(path) {
    var p = String(path).split('/');
    if (p.length === 1) {
      if (TABLES[p[0]]) return { table: p[0] };
      if (p[0] === 'docs') return { table: 'files' };
      if (p[0] === 'settings') return { table: 'app_settings' };
      if (p[0] === 'private') return { table: 'private_settings' };
    }
    if (path === 'private/data/explorers') return { table: 'explorers' };
    if (p[0] === 'personal' && p.length === 3 && p[2] === 'notes') return { table: 'personal_notes', uid: p[1] };
    if (p[0] === 'personal' && p.length === 3 && p[2] === 'goals') return { table: 'personal_goals', uid: p[1] };
    if (p[0] === 'pagos' && p.length === 3 && p[2] === 'items') return { table: 'pagos', uid: p[1] };
    if (p[0] === 'data' && p[1] === 'users' && p.length === 3) return { table: 'user_state', fixedId: p[2] };
    throw new Error('Ruta de datos desconocida: ' + path);
  }
  function resolveDoc(path) {
    var p = String(path).split('/'); var id = p.pop(); var c = resolveCol(p.join('/'));
    if (c.fixedId) { id = c.fixedId; }
    return { table: c.table, uid: c.uid, id: id };
  }
  function keyOf(table, uid) { return table + '|' + (uid || ''); }

  // ---------- caché + suscripciones ----------
  var cache = {};          // key -> { loaded, rows: {id: data} }
  var colListeners = {};   // key -> [cb]
  var docListeners = {};   // key|id -> [cb]
  var channels = {};       // table -> channel

  function snapOf(key) {
    var c = cache[key] || { rows: {} };
    return { docs: Object.keys(c.rows).map(function (id) { var d = c.rows[id]; return { id: id, data: function () { return d; }, exists: true }; }),
      metadata: { fromCache: false } };
  }
  function docSnap(key, id) {
    var c = cache[key] || { rows: {} }; var d = c.rows[id];
    return { id: id, exists: !!d, data: function () { return d; }, metadata: { fromCache: false } };
  }
  function emit(key, id) {
    (colListeners[key] || []).forEach(function (cb) { try { cb(snapOf(key)); } catch (e) { console.error(e); } });
    var dk = key + '|' + id;
    if (id != null) (docListeners[dk] || []).forEach(function (cb) { try { cb(docSnap(key, id)); } catch (e) { console.error(e); } });
    else Object.keys(docListeners).forEach(function (k) { if (k.indexOf(key + '|') === 0) { var i = k.slice(key.length + 1); docListeners[k].forEach(function (cb) { cb(docSnap(key, i)); }); } });
  }
  function apply(table, row, deleted) {
    if (!row || row.id == null) return;
    var key = keyOf(table, row.uid);
    if (!cache[key]) cache[key] = { loaded: false, rows: {} };
    if (deleted) delete cache[key].rows[row.id]; else cache[key].rows[row.id] = row.data || {};
    emit(key, row.id);
  }
  function ensureChannel(table) {
    if (channels[table]) return;
    channels[table] = sb.channel('bs-' + table)
      .on('postgres_changes', { event: '*', schema: 'public', table: table }, function (pl) {
        if (pl.eventType === 'DELETE') apply(table, pl.old, true); else apply(table, pl.new, false);
      }).subscribe();
  }
  function load(table, uid) {
    var key = keyOf(table, uid);
    var q = sb.from(table).select('*');
    if (uid) q = q.eq('uid', uid);
    return q.then(function (r) {
      if (r.error) throw r.error;
      var rows = {}; (r.data || []).forEach(function (x) { rows[x.id] = x.data || {}; });
      cache[key] = { loaded: true, rows: rows };
      emit(key, null);
    });
  }
  function err(e) {
    var code = (e && (e.code === '42501' || e.status === 401 || e.status === 403)) ? 'permission' : (e && e.code) || 'error';
    var x = new Error((e && e.message) || 'Error de datos'); x.code = code; return x;
  }

  function docRef(path) {
    var r = resolveDoc(path), key = keyOf(r.table, r.uid);
    function row(data) { var o = { id: r.id, data: data }; if (r.uid) o.uid = r.uid; return o; }
    return {
      id: r.id,
      set: function (data) {
        return sb.from(r.table).upsert(row(data)).then(function (res) { if (res.error) throw err(res.error); apply(r.table, row(data), false); });
      },
      update: function (patch) {
        return sb.rpc('bs_merge', { p_table: r.table, p_id: r.id, p_patch: patch, p_uid: r.uid || null }).then(function (res) {
          if (res.error) throw err(res.error);
          var cur = (cache[key] && cache[key].rows[r.id]) || {};
          apply(r.table, row(Object.assign({}, cur, patch)), false);
        });
      },
      delete: function () {
        var q = sb.from(r.table).delete().eq('id', r.id); if (r.uid) q = q.eq('uid', r.uid);
        return q.then(function (res) { if (res.error) throw err(res.error); apply(r.table, row({}), true); });
      },
      get: function () {
        var q = sb.from(r.table).select('*').eq('id', r.id); if (r.uid) q = q.eq('uid', r.uid);
        return q.maybeSingle().then(function (res) { if (res.error) throw err(res.error); if (res.data) apply(r.table, res.data, false); return docSnap(key, r.id); });
      },
      onSnapshot: function (cb, onErr) {
        var dk = key + '|' + r.id; (docListeners[dk] = docListeners[dk] || []).push(cb);
        ensureChannel(r.table);
        var q = sb.from(r.table).select('*').eq('id', r.id); if (r.uid) q = q.eq('uid', r.uid);
        q.maybeSingle().then(function (res) {
          if (res.error) { if (onErr) onErr(err(res.error)); return; }
          if (!cache[key]) cache[key] = { loaded: false, rows: {} };
          if (res.data) cache[key].rows[r.id] = res.data.data || {}; else delete cache[key].rows[r.id];
          cb(docSnap(key, r.id));
        });
        return function () { docListeners[dk] = (docListeners[dk] || []).filter(function (f) { return f !== cb; }); };
      }
    };
  }
  function colRef(path) {
    var c = resolveCol(path), key = keyOf(c.table, c.uid);
    return {
      doc: function (id) { return docRef(path + '/' + (id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7)))); },
      onSnapshot: function (cb, onErr) {
        (colListeners[key] = colListeners[key] || []).push(cb);
        ensureChannel(c.table);
        load(c.table, c.uid).catch(function (e) { if (onErr) onErr(err(e)); });
        return function () { colListeners[key] = (colListeners[key] || []).filter(function (f) { return f !== cb; }); };
      }
    };
  }
  var db = { collection: colRef, doc: docRef };
  // Resincroniza todo lo cargado al volver a la pestaña y cada 5 min: así lo borrado por otra persona
  // desaparece aunque se haya perdido el aviso en tiempo real (pestaña dormida, conexión intermitente).
  var lastSync = Date.now();
  function resync() {
    lastSync = Date.now();
    Object.keys(colListeners).forEach(function (key) {
      if (!(colListeners[key] || []).length) return;
      var i = key.indexOf('|'); var t = key.slice(0, i), u = key.slice(i + 1) || null;
      load(t, u).catch(function () {});
    });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - lastSync > 30000) resync(); });
  window.addEventListener('focus', function () { if (Date.now() - lastSync > 30000) resync(); });
  setInterval(function () { if (!document.hidden) resync(); }, 300000);

  // ---------- usuaria ----------
  var session = null;
  var user = {
    id: function () { return Promise.resolve(session && session.user.id); },
    me: function () { return Promise.resolve(session ? { id: session.user.id, email: session.user.email } : null); },
    isOwner: function () { return sb.rpc('is_admin').then(function (r) { return !!r.data; }); },
    can: function () { return Promise.resolve(true); },
    search: function () { return Promise.resolve([]); },
    profiles: function () { return Promise.resolve({}); }
  };

  // ---------- archivos ----------
  var assets = {
    upload: function (file) {
      var safe = String(file.name || 'archivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
      var id = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)) + '/' + safe;
      return sb.storage.from(BUCKET).upload(id, file, { contentType: file.type || undefined }).then(function (r) { if (r.error) throw r.error; return { id: id }; });
    },
    delete: function (id) { return sb.storage.from(BUCKET).remove([id]); }
  };
  // Los links /_blob/<id> abren el archivo con un enlace temporal y privado
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="/_blob/"]'); if (!a) return;
    e.preventDefault();
    var w = window.open('about:blank', '_blank');
    sb.storage.from(BUCKET).createSignedUrl(decodeURIComponent(a.getAttribute('href').slice(7)), 300).then(function (r) {
      if (r.error || !r.data) { if (w) w.close(); alert('No se pudo abrir el archivo.'); return; }
      if (w) w.location = r.data.signedUrl; else location.href = r.data.signedUrl;
    });
  }, true);

  // ---------- entrar ----------
  var LOGO = '/assets/entre-logo.png';
  function screen(html) {
    var m = document.getElementById('main'); if (m) m.innerHTML = '<div class="gate card" style="max-width:460px;margin:8vh auto">' + html + '</div>';
    var n = document.getElementById('nav'); if (n) n.innerHTML = '';
  }
  function loginScreen(msg) {
    screen('<img src="' + LOGO + '" alt="ENTRE" style="height:28px"><span class="hand" style="display:block;margin-top:18px">tras bambalinas</span><h1 style="margin:4px 0 8px">Backstage</h1>' +
      '<p class="meta">Escribe el correo con el que Ale te invitó. Te mandamos un link para entrar, sin contraseña.</p>' +
      '<form id="bs-login" style="display:flex;flex-direction:column;gap:10px;margin-top:14px"><label class="field">Correo<input type="email" name="email" required autocomplete="email" placeholder="tu@correo.com"></label>' +
      '<button class="btn solid">Mándame el link</button></form><p id="bs-msg" role="status" class="meta" style="margin-top:12px">' + (msg || '') + '</p>');
    document.getElementById('bs-login').addEventListener('submit', function (e) {
      e.preventDefault(); var email = e.target.email.value.trim().toLowerCase(); var out = document.getElementById('bs-msg');
      out.textContent = 'Enviando…';
      sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: location.origin + location.pathname } }).then(function (r) {
        out.textContent = r.error ? ('No se pudo enviar el link: ' + r.error.message) : 'Listo. Revisa tu correo (y la carpeta de spam) y abre el link desde este mismo dispositivo.';
      });
    });
  }
  function noAccess(email) {
    screen('<img src="' + LOGO + '" alt="ENTRE" style="height:28px"><h1 style="margin:18px 0 8px">Aún no tienes acceso</h1><p class="meta">Entraste como <strong>' +
      String(email).replace(/</g, '&lt;') + '</strong>, pero ese correo no está invitado a Backstage. Pídele a Ale que te agregue en Equipo con este correo.</p>' +
      '<button class="btn" id="bs-out" style="margin-top:14px">Salir y usar otro correo</button>');
    document.getElementById('bs-out').addEventListener('click', function () { sb.auth.signOut().then(function () { location.reload(); }); });
  }
  function addSignOut() {
    var who = document.getElementById('who'); if (!who || document.getElementById('bs-signout')) return;
    var b = document.createElement('button'); b.id = 'bs-signout'; b.className = 'link'; b.textContent = 'Cerrar sesión';
    b.style.cssText = 'display:block;margin-top:6px;font-size:13px';
    b.addEventListener('click', function () { sb.auth.signOut().then(function () { location.reload(); }); });
    who.parentNode.insertBefore(b, who.nextSibling);
  }

  var ready = null;
  function ensure() {
    if (ready) return ready;
    ready = new Promise(function (resolve) {
      function go(s) {
        session = s;
        sb.rpc('is_member').then(function (r) {
          if (!r.data) { noAccess(s.user.email); return; }
          resolve(true); setTimeout(addSignOut, 800);
        });
      }
      sb.auth.getSession().then(function (r) {
        var s = r.data && r.data.session;
        if (s) return go(s);
        var hashErr = /error_description=([^&]+)/.exec(location.hash);
        loginScreen(hashErr ? 'El link ya no sirve: ' + decodeURIComponent(hashErr[1].replace(/\+/g, ' ')) + '. Pide uno nuevo.' : '');
        var sub = sb.auth.onAuthStateChange(function (ev, s2) {
          if (s2 && !session) { if (sub && sub.data) sub.data.subscription.unsubscribe(); history.replaceState(null, '', location.pathname); go(s2); }
        });
      });
    });
    return ready;
  }

  window.claude = {
    use: function (name) {
      if (name === 'db') return ensure().then(function () { return db; });
      if (name === 'user') return ensure().then(function () { return user; });
      if (name === 'assets') return ensure().then(function () { return assets; });
      return Promise.resolve(null);
    }
  };
})();
