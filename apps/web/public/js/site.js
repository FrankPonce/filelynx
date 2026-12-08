// FileLynx public site: theme toggle, mobile menu, route picker, privacy settings. Sends nothing itself.
(function () {
  'use strict';
  var KEY = 'filelynx.theme';
  var root = document.documentElement;

  // White on black is the default; 'light' (black on white) is an explicit opt-in.
  function readPref() {
    try {
      return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
    } catch (e) {
      return 'dark';
    }
  }
  function applyPref(pref) {
    if (pref === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    try {
      if (pref === 'light') localStorage.setItem(KEY, 'light');
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }

  function initTheme() {
    var btn = document.querySelector('[data-theme-toggle]');
    if (!btn) return;
    var sync = function (pref) {
      btn.setAttribute('data-pref', pref);
      btn.setAttribute('aria-label', pref === 'light' ? 'Switch to white on black' : 'Switch to black on white');
    };
    sync(readPref());
    btn.addEventListener('click', function () {
      var next = readPref() === 'light' ? 'dark' : 'light';
      applyPref(next);
      sync(next);
    });
  }

  function initMenu() {
    var btn = document.querySelector('[data-nav-toggle]');
    var nav = document.getElementById('site-nav');
    if (!btn || !nav) return;
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) {
        nav.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
      }
    });
  }

  function initPicker() {
    var form = document.querySelector('[data-route-picker]');
    if (!form) return;
    var routes = JSON.parse(form.getAttribute('data-routes') || '{}');
    var pages = JSON.parse(form.getAttribute('data-pages') || '{}');
    var from = form.querySelector('[data-from]');
    var to = form.querySelector('[data-to]');
    var link = form.querySelector('[data-page-link]');
    var all = Array.prototype.map.call(to.options, function (o) {
      return { value: o.value, label: o.textContent };
    });
    function update() {
      var allowed = routes[from.value] || [];
      var keep = to.value;
      to.textContent = '';
      all.forEach(function (o) {
        if (allowed.indexOf(o.value) === -1) return;
        var opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        to.appendChild(opt);
      });
      if (allowed.indexOf(keep) !== -1) to.value = keep;
      var page = pages[from.value + '>' + to.value];
      if (link) {
        if (page) {
          link.href = page;
          link.textContent = 'Read the ' + from.options[from.selectedIndex].textContent + ' to ' + to.options[to.selectedIndex].textContent + ' guide';
          link.hidden = false;
        } else {
          link.hidden = true;
        }
      }
    }
    from.addEventListener('change', update);
    to.addEventListener('change', update);
    update();
  }

  // ---------- motion ----------
  // Reveal on scroll: elements start lower, transparent and blurred, then settle
  // as they enter the viewport. Siblings stagger. CSS does the animating; this only
  // tags elements and flips data-in. Without JS (or with reduced motion) nothing hides.
  var REVEAL = [
    '.hero__title .word',
    '.hero__lede',
    '.hero__actions',
    '.shot',
    '.split > *',
    '.band__title',
    '.index > li',
    '.pillars__item',
    '.pick',
    '.faq__item',
    '.page-head > *',
    '.tool-hero__copy > *',
    '.facts',
    '.article > .section',
    '.cards > li',
    '.format',
    '.plan',
    '.cta-band',
    '.stats-strip__item',
  ].join(',');

  function splitWords(el) {
    var words = el.textContent.trim().split(/\s+/);
    el.setAttribute('aria-label', el.textContent.trim());
    el.textContent = '';
    words.forEach(function (w, i) {
      var span = document.createElement('span');
      span.className = 'word';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = w;
      el.appendChild(span);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
  }

  function initReveal() {
    document.querySelectorAll('[data-split]').forEach(splitWords);
    var els = Array.prototype.slice.call(document.querySelectorAll(REVEAL));
    var hero = 0;
    els.forEach(function (el) {
      el.setAttribute('data-reveal', '');
      // Stagger index: position among revealed siblings (the hero runs as one sequence).
      var i;
      if (el.closest('.hero')) i = hero++;
      else {
        i = 0;
        for (var p = el.previousElementSibling; p; p = p.previousElementSibling) if (p.hasAttribute('data-reveal')) i++;
      }
      el.style.setProperty('--i', String(Math.min(i, 10)));
    });
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.setAttribute('data-in', ''); });
      return;
    }
    // The hero is on screen at load: start it on the next frame instead of waiting for the
    // observer, so the headline and subtitle (the largest paint) show as early as possible.
    var heroEls = els.filter(function (el) { return el.closest('.hero') && !el.closest('.pick'); });
    requestAnimationFrame(function () {
      heroEls.forEach(function (el) { el.setAttribute('data-in', ''); });
    });
    els = els.filter(function (el) { return heroEls.indexOf(el) < 0; });
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.setAttribute('data-in', '');
          io.unobserve(e.target);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    els.forEach(function (el) { io.observe(el); });
  }

  // Skeleton placeholders fade out once the image they cover has loaded.
  function initSkeletons() {
    document.querySelectorAll('[data-skeleton]').forEach(function (sk) {
      var imgs = Array.prototype.slice.call(sk.parentElement.querySelectorAll('img'));
      var done = function () { sk.setAttribute('data-done', 'true'); };
      var visible = imgs.filter(function (img) { return img.offsetParent !== null; });
      var target = visible[0] || imgs[0];
      if (!target) return done();
      if (target.complete && target.naturalWidth) return done();
      target.addEventListener('load', done, { once: true });
      target.addEventListener('error', done, { once: true });
    });
  }

  // The glass header firms up once the page has scrolled under it.
  function initHeader() {
    var header = document.querySelector('.site-header');
    if (!header) return;
    var sync = function () { header.toggleAttribute('data-scrolled', window.scrollY > 8); };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
  }

  // Stat numbers count up once when they scroll into view. The HTML already holds the
  // final value, so without JS or with reduced motion nothing changes.
  function initCountUp() {
    var els = Array.prototype.slice.call(document.querySelectorAll('[data-count]'));
    if (!els.length || !('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var run = function (el) {
      var target = Number(el.getAttribute('data-count')) || 0;
      if (target < 2) return;
      var start = performance.now();
      var dur = 1400;
      var tick = function (now) {
        var t = Math.min(1, (now - start) / dur);
        var eased = 1 - Math.pow(1 - t, 4);
        el.textContent = String(Math.round(target * eased));
        if (t < 1) requestAnimationFrame(tick);
      };
      el.textContent = '0';
      requestAnimationFrame(tick);
    };
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        run(e.target);
      });
    }, { threshold: 0.6 });
    els.forEach(function (el) { io.observe(el); });
  }

  // "Privacy and cookie settings": reopens Google's consent message (served with AdSense).
  function initPrivacySettings() {
    var btns = document.querySelectorAll('[data-privacy-settings]');
    Array.prototype.forEach.call(btns, function (b) {
      b.addEventListener('click', function () {
        var fc = (window.googlefc = window.googlefc || {});
        fc.callbackQueue = fc.callbackQueue || [];
        fc.callbackQueue.push(function () {
          if (typeof window.googlefc.showRevocationMessage === 'function') window.googlefc.showRevocationMessage();
        });
      });
    });
  }

  // Fill AdSense units (only present when ads are switched on).
  function initAds() {
    var units = document.querySelectorAll('ins.adsbygoogle:not([data-adsbygoogle-status])');
    Array.prototype.forEach.call(units, function () {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (e) {}
    });
  }

  initTheme();
  initPrivacySettings();
  initAds();
  initMenu();
  initPicker();
  initReveal();
  initSkeletons();
  initHeader();
  initCountUp();
})();
