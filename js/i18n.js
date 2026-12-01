(function () {
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, SVG: 1, CANVAS: 1 };
  var INLINE = { A: 1, STRONG: 1, EM: 1, B: 1, I: 1, CODE: 1, SPAN: 1, SMALL: 1, BR: 1 };
  var ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
  var LABELS = {
    en: { flag: '🇺🇸', code: 'EN', name: 'English' },
    pt: { flag: '🇧🇷', code: 'PT', name: 'Português (Brasil)' }
  };

  var lang = 'en';
  try { if (localStorage.getItem('lang') === 'pt') lang = 'pt'; } catch (e) {}
  var forced = /[?&]lang=(en|pt)\b/.exec(location.search);
  if (forced) {
    lang = forced[1];
    try { localStorage.setItem('lang', lang); } catch (e) {}
  }

  function dict() { return window.I18N_PT || {}; }
  function norm(s) { return s.replace(/\s+/g, ' ').trim(); }

  function t(key) {
    if (lang !== 'pt') return key;
    var hit = dict()[key];
    return hit === undefined ? key : hit;
  }

  function isRich(el) {
    var hasText = false, hasInline = false;
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue.trim()) hasText = true;
      else if (n.nodeType === 1) {
        if (!INLINE[n.tagName]) return false;
        if (n.textContent.trim()) hasInline = true;
      }
    }
    return hasText && hasInline;
  }

  function translateText(n) {
    var raw = n.nodeValue;
    var key = norm(raw);
    if (!key) return;
    var hit = dict()[key];
    if (hit === undefined) return;
    n.__i18nText = raw;
    n.nodeValue = /^\s*/.exec(raw)[0] + hit + /\s*$/.exec(raw)[0];
  }

  function translateAttrs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var name = ATTRS[i];
      if (!el.hasAttribute(name)) continue;
      var value = el.getAttribute(name);
      var hit = dict()[norm(value)];
      if (hit === undefined) continue;
      (el.__i18nAttrs = el.__i18nAttrs || {})[name] = value;
      el.setAttribute(name, hit);
    }
  }

  function walk(el) {
    if (el.hasAttribute('data-i18n-skip')) return;
    translateAttrs(el);
    if (SKIP[el.tagName.toUpperCase()]) return;
    if (isRich(el)) {
      var hit = dict()[norm(el.textContent)];
      if (hit !== undefined) {
        el.__i18nHtml = el.innerHTML;
        el.innerHTML = hit;
        return;
      }
    }
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) translateText(n);
      else if (n.nodeType === 1) walk(n);
    }
  }

  function translateHead() {
    var title = document.title;
    var hit = dict()[norm(title)];
    if (hit !== undefined) {
      document.__i18nTitle = title;
      document.title = hit;
    }
    var meta = document.querySelector('meta[name="description"]');
    if (meta) {
      var desc = meta.getAttribute('content');
      var hitDesc = dict()[norm(desc)];
      if (hitDesc !== undefined) {
        meta.__i18nContent = desc;
        meta.setAttribute('content', hitDesc);
      }
    }
  }

  function restore() {
    var found = [];
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (var n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.__i18nText !== undefined || n.__i18nHtml !== undefined || n.__i18nAttrs) found.push(n);
    }
    found.forEach(function (n) {
      if (n.__i18nText !== undefined) { n.nodeValue = n.__i18nText; delete n.__i18nText; }
      if (n.__i18nHtml !== undefined) { n.innerHTML = n.__i18nHtml; delete n.__i18nHtml; }
      if (n.__i18nAttrs) {
        for (var name in n.__i18nAttrs) n.setAttribute(name, n.__i18nAttrs[name]);
        delete n.__i18nAttrs;
      }
    });
    if (document.__i18nTitle !== undefined) { document.title = document.__i18nTitle; delete document.__i18nTitle; }
    var meta = document.querySelector('meta[name="description"]');
    if (meta && meta.__i18nContent !== undefined) {
      meta.setAttribute('content', meta.__i18nContent);
      delete meta.__i18nContent;
    }
  }

  var observer = null;

  function startObserver() {
    if (observer || !window.MutationObserver) return;
    observer = new MutationObserver(function (records) {
      if (lang !== 'pt') return;
      records.forEach(function (r) {
        r.addedNodes.forEach(function (n) {
          if (n.nodeType === 3) translateText(n);
          else if (n.nodeType === 1) walk(n);
        });
      });
      observer.takeRecords();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function updateButton() {
    var btn = document.getElementById('lang-toggle');
    if (!btn) return;
    var current = LABELS[lang];
    var other = LABELS[lang === 'pt' ? 'en' : 'pt'];
    var label = lang === 'pt'
      ? 'Idioma: ' + current.name + ' (clique para ' + other.name + ')'
      : 'Language: ' + current.name + ' (click for ' + other.name + ')';
    btn.querySelector('.lang-flag').textContent = current.flag;
    btn.querySelector('.lang-code').textContent = current.code;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }

  function apply() {
    document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
    if (lang === 'pt') {
      translateHead();
      walk(document.body);
    }
    if (observer) observer.takeRecords();
    updateButton();
    document.dispatchEvent(new Event('sitelangchange'));
  }

  function setLang(next) {
    if (next === lang) return;
    restore();
    lang = next;
    try { localStorage.setItem('lang', lang); } catch (e) {}
    apply();
  }

  window.i18n = {
    t: t,
    get lang() { return lang; },
    set: setLang
  };

  startObserver();
  apply();

  var btn = document.getElementById('lang-toggle');
  if (btn) {
    btn.addEventListener('click', function (e) {
      setLang(lang === 'pt' ? 'en' : 'pt');
      if (e.detail > 0) this.blur();
    });
  }
}());
