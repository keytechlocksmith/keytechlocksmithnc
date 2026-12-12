/* Static replacement for the WordPress (MetForm) form handler.
   Set ENDPOINT to a form service URL (Web3Forms, Formspree, ...) to receive submissions by email.
   With no endpoint, the visitor's email app opens with the request filled in. */
(function () {
  var ENDPOINT = 'https://formsubmit.co/ajax/Charlottekeytechlocksmith@gmail.com';
  var EXTRA = { _template: 'table' };
  var TO = 'Charlottekeytechlocksmith@gmail.com';
  var PHONE = '(415) 827-2539';

  var LABELS = {
    'mf-listing-fname': 'Name', 'mf-first-name': 'First name', 'mf-last-name': 'Last name',
    'mf-email': 'Email', 'mf-telephone': 'Phone', 'mf-multi-select': 'Service',
    'mf-subject': 'Subject', 'mf-textarea': 'Message', 'mf-comment': 'Message'
  };

  function isSiteForm(form) {
    return form && (form.closest('.mf-form-wrapper, .elementor-widget-metform') ||
      /metform/i.test(form.className + ' ' + (form.getAttribute('action') || '')));
  }

  function collect(form) {
    var data = {}, fd = new FormData(form);
    fd.forEach(function (v, k) {
      if (/^(action|_wpnonce|form_nonce|hidden-fields|mf-|_honey|g-recaptcha-response)$/i.test(k) || !String(v).trim()) return;
      var label = LABELS[k] || k.replace(/^mf-/, '').replace(/[-_]/g, ' ');
      data[label] = data[label] ? data[label] + ', ' + v : String(v);
    });
    return data;
  }

  function note(form, text, ok) {
    var el = form.querySelector('.kt-form-note');
    if (!el) {
      el = document.createElement('p');
      el.className = 'kt-form-note';
      el.setAttribute('role', 'status');
      el.style.cssText = 'margin:12px 0 0;padding:12px 14px;border-radius:6px;font-weight:600;';
      form.appendChild(el);
    }
    el.style.background = ok ? '#e8f6ec' : '#fff4e5';
    el.style.color = ok ? '#14532d' : '#7c2d12';
    el.textContent = text;
  }

  function addTraps() {
    var forms = document.querySelectorAll('form');
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (!isSiteForm(f) || f.querySelector('input[name="_honey"]')) continue;
      var t = document.createElement('input');
      t.type = 'text'; t.name = '_honey'; t.tabIndex = -1; t.autocomplete = 'off';
      t.setAttribute('aria-hidden', 'true');
      t.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0;';
      f.appendChild(t);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addTraps); else addTraps();
  setTimeout(addTraps, 2500); // forms rendered late by scripts

  window.addEventListener('submit', function (e) {
    var form = e.target;
    if (!isSiteForm(form)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    // spam trap: bots fill every field, people never see this one
    var trap = form.querySelector('input[name="_honey"]');
    if (trap && trap.value) { form.reset(); note(form, 'Thanks! We got your request and will call you shortly.', true); return; }
    // the contact page shows a reCAPTCHA box: require it to be ticked
    if (form.querySelector('.g-recaptcha, [class*="recaptcha"]') && window.grecaptcha && grecaptcha.getResponse && !grecaptcha.getResponse()) {
      note(form, 'Please tick "I\'m not a robot" and send again.', false);
      return;
    }
    var data = collect(form);
    var body = Object.keys(data).map(function (k) { return k + ': ' + data[k]; }).join('\n');

    if (ENDPOINT) {
      var payload = Object.assign({ _subject: 'New quote request from keytechlocksmithnc.com', Page: location.pathname }, EXTRA, data);
      if (data.Email) payload._replyto = data.Email;
      var btn = form.querySelector('button[type="submit"], input[type="submit"]');
      if (btn) btn.disabled = true;
      note(form, 'Sending…', true);
      fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (String(j.success) !== 'true') throw 0;
          form.reset();
          note(form, 'Thanks! We got your request and will call you shortly.', true);
        })
        .finally(function () { if (btn) btn.disabled = false; })
        .catch(function () { note(form, 'Sorry, that did not send. Please call or text us at ' + PHONE + '.', false); });
      return;
    }
    location.href = 'mailto:' + TO + '?subject=' + encodeURIComponent('Service request from website') + '&body=' + encodeURIComponent(body);
    note(form, 'Your email app should open with your request filled in. For the fastest help, call or text ' + PHONE + '.', true);
  }, true);
})();
