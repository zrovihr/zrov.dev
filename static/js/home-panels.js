// HOME SIDE PANELS: keep "LATEST.BLOG" and "WIKI" current without editing index.html.
// index.html ships a static copy of both lists (works without JS, and for crawlers); this script
// replaces them with the newest entries from the same sources the blog and wiki pages use:
//   blog: /blogs/posts/manifest.json (newest first, the blog's own registry)
//   wiki: /en/wiki/index.html (the generated wiki listing; wiki-manifest.json is not deployed)
// On any fetch error the static copy stays.
(function () {
  'use strict';
  var MAX = 5; // entries per panel: my pick, fits the side column without scrolling

  function el(tag, text, attrs) {
    var e = document.createElement(tag);
    if (text) e.textContent = text;
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    return e;
  }

  var blogList = document.querySelector('[data-home="blog"]');
  if (blogList) {
    fetch('/blogs/posts/manifest.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (posts) {
        if (!Array.isArray(posts) || !posts.length) return;
        blogList.textContent = '';
        posts.slice(0, MAX).forEach(function (p) {
          var li = el('li');
          li.appendChild(el('a', p.title, { href: '/blogs/blogs.html#' + encodeURIComponent(p.slug) }));
          // "Saturday, July 18 2026" -> "July 18 2026"
          var date = String(p.dateLabel || '').split(',').slice(1).join(',').trim();
          if (date) li.appendChild(el('small', date));
          blogList.appendChild(li);
        });
      })
      .catch(function () { });
  }

  var wikiList = document.querySelector('[data-home="wiki"]');
  if (wikiList) {
    fetch('/en/wiki/index.html', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (htmlText) {
        var doc = new DOMParser().parseFromString(htmlText, 'text/html');
        var cards = doc.querySelectorAll('a.w-card');
        if (!cards.length) return;
        wikiList.textContent = '';
        Array.prototype.slice.call(cards, 0, MAX).forEach(function (card) {
          var title = card.querySelector('.w-card__title');
          var li = el('li');
          li.appendChild(el('a', (title ? title.textContent : card.textContent).trim(), { href: card.getAttribute('href') }));
          wikiList.appendChild(li);
        });
      })
      .catch(function () { });
  }
})();
