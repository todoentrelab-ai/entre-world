/* ENTRE · aviso de cookies + Google Analytics solo con consentimiento.
   GA no se carga hasta que la visitante acepta. La elección se guarda en este navegador. */
(function () {
  var GA_ID = window.ENTRE_GA_ID;
  var KEY = 'entre-cookies';
  if (!GA_ID) return;

  function get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  function loadGA() {
    if (window.__entreGA) return; window.__entreGA = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', GA_ID, { anonymize_ip: true });
    var s = document.createElement('script'); s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
  }

  function banner() {
    if (document.getElementById('entre-cookies')) return;
    var d = document.createElement('div');
    d.id = 'entre-cookies';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', 'Aviso de cookies');
    d.innerHTML =
      '<p style="margin:0;font-family:Fraunces,Georgia,serif;font-size:20px;line-height:1.2">¿Nos dejas ver cómo se usa el sitio?</p>' +
      '<p style="margin:10px 0 0;font-size:14px;line-height:1.55;color:#6E5E5B">Usamos Google Analytics para saber qué páginas se visitan y mejorar el sitio. No lo activamos sin tu permiso. ' +
      '<a href="/privacidad/#cookies" style="color:#A8472A">Más detalles</a></p>' +
      '<div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">' +
      '<button type="button" data-c="si" style="background:#493A38;color:#FAF5EF;border:none;border-radius:999px;padding:11px 20px;font:inherit;font-size:14px;font-weight:500;cursor:pointer">Aceptar</button>' +
      '<button type="button" data-c="no" style="background:transparent;color:#493A38;border:1.5px solid #493A38;border-radius:999px;padding:10px 18px;font:inherit;font-size:14px;cursor:pointer">Solo las necesarias</button>' +
      '</div>';
    d.style.cssText = 'position:fixed;left:20px;bottom:20px;z-index:9999;max-width:380px;box-sizing:border-box;margin-right:20px;' +
      'background:#FAF5EF;color:#493A38;border:1px solid #E9E1D6;border-radius:10px;padding:22px;' +
      'box-shadow:0 12px 40px rgba(73,58,56,.18);font-family:"Instrument Sans",system-ui,sans-serif';
    d.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-c]'); if (!b) return;
      var v = b.getAttribute('data-c'); set(v); d.remove();
      if (v === 'si') loadGA();
    });
    document.body.appendChild(d);
  }

  // Para reabrir la elección (por ejemplo desde el aviso de privacidad)
  window.entreCookies = function () { try { localStorage.removeItem(KEY); } catch (e) {} banner(); };

  var c = get();
  if (c === 'si') loadGA();
  else if (c !== 'no') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner); else banner();
  }
})();
