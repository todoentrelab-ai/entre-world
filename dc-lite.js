/* dc-lite: runtime mínimo para publicar las páginas del lienzo de ENTRE como sitio normal.
   Soporta {{ huecos }}, <sc-if>, <sc-for>, eventos onX="{{ fn }}", ref="{{ fn }}",
   state/setState y componentDidMount/WillUnmount. */
(function () {
  'use strict';
  var comp = null, tpl = null, host = null, pending = false, refs = [];
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g, WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  var SVG = 'http://www.w3.org/2000/svg';

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (u) {
    var n = typeof u === 'function' ? u(this.state, this.props) : u;
    this.state = Object.assign({}, this.state, n || {});
    schedule();
  };
  DCLogic.prototype.forceUpdate = function () { schedule(); };
  window.DCLogic = DCLogic;

  function schedule() {
    if (pending) return; pending = true;
    Promise.resolve().then(function () { pending = false; render(); });
  }
  function lookup(vals, path, scope) {
    path = path.trim();
    if (path === 'true') return true; if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^'.*'$|^".*"$/.test(path)) return path.slice(1, -1);
    var parts = path.split('.');
    var v = Object.prototype.hasOwnProperty.call(scope, parts[0]) ? scope[parts[0]] : vals[parts[0]];
    for (var i = 1; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function interp(s, vals, scope) {
    return s.replace(HOLE, function (m, p) { var v = lookup(vals, p, scope); return v == null ? '' : String(v); });
  }
  function build(node, vals, scope, svg) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      return [document.createTextNode(t.indexOf('{{') >= 0 ? interp(t, vals, scope) : t)];
    }
    if (node.nodeType !== 1) return [];
    var tag = node.localName;
    var kids = function (sc, sv) {
      var out = [];
      node.childNodes.forEach(function (c) { out.push.apply(out, build(c, vals, sc, sv)); });
      return out;
    };
    if (tag === 'sc-if') {
      var m = WHOLE.exec(node.getAttribute('value') || '');
      return (m ? lookup(vals, m[1], scope) : false) ? kids(scope, svg) : [];
    }
    if (tag === 'sc-for') {
      var lm = WHOLE.exec(node.getAttribute('list') || '');
      var list = lm ? lookup(vals, lm[1], scope) : [];
      var as = node.getAttribute('as') || 'item', out = [];
      (list || []).forEach(function (item, i) {
        var sc = Object.assign({}, scope); sc[as] = item; sc.$index = i;
        out.push.apply(out, kids(sc, svg));
      });
      return out;
    }
    var isSvg = svg || tag === 'svg';
    var el = isSvg ? document.createElementNS(SVG, node.tagName === node.localName ? tag : node.tagName) : document.createElement(tag);
    el.__h = {};
    for (var i = 0; i < node.attributes.length; i++) {
      var a = node.attributes[i], name = a.name, raw = a.value;
      if (name.indexOf('hint-') === 0) continue;
      var w = WHOLE.exec(raw);
      if (w) {
        var v = lookup(vals, w[1], scope);
        if (name.indexOf('on') === 0 && name.length > 2) { if (typeof v === 'function') el.__h[name.slice(2).toLowerCase()] = v; continue; }
        if (name === 'ref') { if (typeof v === 'function') refs.push([v, el]); continue; }
        if (v === false || v == null) continue;
        el.setAttribute(name, v === true ? '' : String(v));
      } else {
        el.setAttribute(name, raw.indexOf('{{') >= 0 ? interp(raw, vals, scope) : raw);
      }
    }
    var src = tag === 'template' ? node.content : node;
    src.childNodes.forEach(function (c) { build(c, vals, scope, isSvg && tag !== 'foreignobject').forEach(function (k) { el.appendChild(k); }); });
    return [el];
  }
  function listen(el) {
    el.__ls = el.__ls || {};
    Object.keys(el.__h || {}).forEach(function (type) {
      if (el.__ls[type]) return;
      el.__ls[type] = true;
      el.addEventListener(type, function (e) { var f = el.__h && el.__h[type]; if (f) f(e); });
    });
  }
  function same(o, n) {
    return o.nodeType === n.nodeType && (o.nodeType !== 1 || o.nodeName === n.nodeName);
  }
  function morph(o, n) {
    if (o.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    var i, a;
    for (i = o.attributes.length - 1; i >= 0; i--) { a = o.attributes[i]; if (!n.hasAttribute(a.name)) o.removeAttribute(a.name); }
    for (i = 0; i < n.attributes.length; i++) { a = n.attributes[i]; if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value); }
    o.__h = n.__h; listen(o); n.__live = o;
    morphChildren(o, Array.prototype.slice.call(n.childNodes));
  }
  function morphChildren(parent, fresh) {
    var old = Array.prototype.slice.call(parent.childNodes);
    fresh.forEach(function (n, i) {
      var o = old[i];
      if (!o) { parent.appendChild(n); wire(n); return; }
      if (same(o, n)) morph(o, n); else { parent.replaceChild(n, o); wire(n); }
    });
    for (var i = fresh.length; i < old.length; i++) parent.removeChild(old[i]);
  }
  function wire(n) {
    if (n.nodeType !== 1) return;
    listen(n); n.__live = n;
    Array.prototype.forEach.call(n.querySelectorAll('*'), function (c) { if (c.__h) { listen(c); c.__live = c; } });
  }
  function render() {
    if (!comp) return;
    refs = [];
    var vals = comp.renderVals() || {}, nodes = [];
    tpl.content.childNodes.forEach(function (c) { nodes.push.apply(nodes, build(c, vals, {}, false)); });
    morphChildren(host, nodes);
    refs.forEach(function (r) { try { r[0](r[1].__live || r[1]); } catch (e) { } });
  }
  window.DCMount = function (Component) {
    tpl = document.getElementById('dc-tpl'); host = document.getElementById('dc-root');
    comp = new Component({});
    render();
    if (comp.componentDidMount) comp.componentDidMount();
    window.addEventListener('pagehide', function () { if (comp.componentWillUnmount) comp.componentWillUnmount(); });
    if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) setTimeout(function () { t.scrollIntoView(); }, 50); }
  };
})();
