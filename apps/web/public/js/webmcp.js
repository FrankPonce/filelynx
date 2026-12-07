/*
 * WebMCP (experimental): exposes FileLynx's discovery actions to browser agents as structured
 * tools, using the page's own data (/capabilities.json). Registered on load only where the
 * browser provides document.modelContext (or the older navigator.modelContext); elsewhere this
 * does nothing. No tool here touches files: processing happens in the separate workspace.
 */
(function () {
  'use strict';
  var mc = document.modelContext || navigator.modelContext;
  if (!mc || typeof mc.registerTool !== 'function') return;

  var WORKSPACE = 'https://work.filelynx.app';
  var catalog = null;
  function load() {
    if (!catalog) catalog = fetch('/capabilities.json', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); });
    return catalog;
  }
  function ok(value) {
    return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
  }
  function fail(message) {
    return { content: [{ type: 'text', text: message }], isError: true };
  }
  function words(s) {
    return String(s || '').toLowerCase().split(/[^a-z0-9.+]+/).filter(Boolean);
  }
  // Accept a format id ("jpeg"), an extension ("jpg", ".jpg") or a label ("JPG").
  function formatId(cat, raw) {
    var q = String(raw || '').toLowerCase().replace(/^\./, '').trim();
    for (var i = 0; i < cat.formats.length; i++) {
      var f = cat.formats[i];
      if (f.id === q || f.label.toLowerCase() === q || f.extensions.indexOf(q) >= 0) return f.id;
    }
    return null;
  }
  function conversionLink(from, to) {
    return WORKSPACE + '/?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to);
  }

  var tools = [
    {
      name: 'search_tools',
      description: 'Find FileLynx tools and conversions matching a plain-language query, e.g. "compress pdf" or "heic to jpg".',
      inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'What the user wants to do' } }, required: ['query'] },
      execute: function (args) {
        return load().then(function (cat) {
          var q = words(args && args.query);
          if (!q.length) return fail('Give a query, for example "merge pdf".');
          var score = function (text) {
            var t = words(text);
            return q.reduce(function (n, w) { return n + (t.indexOf(w) >= 0 ? 2 : t.some(function (x) { return x.indexOf(w) === 0; }) ? 1 : 0); }, 0);
          };
          var tools = cat.tools.map(function (t) { return { kind: 'tool', id: t.id, title: t.title, summary: t.summary, guide: t.page, open: t.app, score: score(t.title + ' ' + t.summary + ' ' + t.id) }; });
          var labels = {};
          cat.formats.forEach(function (f) { labels[f.id] = f.label + ' ' + f.extensions.join(' ') + ' ' + f.id; });
          var convs = cat.conversions.map(function (c) { return { kind: 'conversion', id: c.id, from: c.from, to: c.to, loss: c.loss, open: conversionLink(c.from, c.to), score: score((labels[c.from] || c.from) + ' to ' + (labels[c.to] || c.to) + ' convert') }; });
          var hits = tools.concat(convs).filter(function (h) { return h.score > 0; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 10);
          hits.forEach(function (h) { delete h.score; });
          return ok({ query: args.query, results: hits });
        });
      },
    },
    {
      name: 'list_supported_formats',
      description: 'List the file formats FileLynx can read or write, optionally for one category (image, document, data, archive, font, video, audio).',
      inputSchema: { type: 'object', properties: { category: { type: 'string' } } },
      execute: function (args) {
        return load().then(function (cat) {
          var c = args && args.category ? String(args.category).toLowerCase() : null;
          return ok(cat.formats.filter(function (f) { return !c || f.category === c; }).map(function (f) { return { id: f.id, label: f.label, category: f.category, extensions: f.extensions }; }));
        });
      },
    },
    {
      name: 'find_conversion',
      description: 'Check whether FileLynx converts one format to another. Returns what is kept and lost and a link that opens the converter ready to go.',
      inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'Source format: id, extension or name (e.g. "heic", ".png", "PDF")' }, to: { type: 'string', description: 'Target format' } }, required: ['from', 'to'] },
      execute: function (args) {
        return load().then(function (cat) {
          var from = formatId(cat, args.from), to = formatId(cat, args.to);
          if (!from) return fail('FileLynx does not read "' + args.from + '".');
          if (!to) return fail('FileLynx does not write "' + args.to + '".');
          var c = cat.conversions.find(function (x) { return x.from === from && x.to === to; });
          if (!c) return ok({ supported: false, from: from, to: to, note: 'No tested conversion for this pair. Only listed conversions are offered.' });
          return ok({ supported: true, id: c.id, from: from, to: to, loss: c.loss, preserves: c.preserves, discards: c.discards, open: conversionLink(from, to), privacy: 'Runs in the browser; the file is not uploaded.' });
        });
      },
    },
    {
      name: 'get_tool_details',
      description: 'Details of one FileLynx tool by id (from search_tools): summary, guide page and workspace link.',
      inputSchema: { type: 'object', properties: { tool_id: { type: 'string' } }, required: ['tool_id'] },
      execute: function (args) {
        return load().then(function (cat) {
          var t = cat.tools.find(function (x) { return x.id === args.tool_id; });
          return t ? ok(t) : fail('No tool with id "' + args.tool_id + '". Use search_tools first.');
        });
      },
    },
    {
      name: 'get_processing_limits',
      description: 'Maximum file sizes, pages and rows per category, on desktop and on mobile.',
      inputSchema: { type: 'object', properties: { category: { type: 'string', description: 'image, pdf, data, office, archive, media or qr' } } },
      execute: function (args) {
        return load().then(function (cat) {
          var c = args && args.category;
          if (c && !cat.limits[c]) return fail('Unknown category. Use one of: ' + Object.keys(cat.limits).join(', ') + '.');
          return ok(c ? { [c]: cat.limits[c] } : cat.limits);
        });
      },
    },
    {
      name: 'open_workspace_tool',
      description: 'Open a FileLynx tool (tool_id) or a conversion (from + to) in the private workspace, in this tab. The user then adds their files there.',
      inputSchema: { type: 'object', properties: { tool_id: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } },
      execute: function (args) {
        return load().then(function (cat) {
          var url = null;
          if (args.tool_id) {
            var t = cat.tools.find(function (x) { return x.id === args.tool_id; });
            if (!t) return fail('No tool with id "' + args.tool_id + '".');
            url = t.app;
          } else if (args.from && args.to) {
            var from = formatId(cat, args.from), to = formatId(cat, args.to);
            if (!from || !to || !cat.conversions.some(function (x) { return x.from === from && x.to === to; })) return fail('That conversion is not available.');
            url = conversionLink(from, to);
          } else return fail('Give tool_id, or from and to.');
          setTimeout(function () { location.assign(url); }, 50);
          return ok({ opened: url });
        });
      },
    },
  ];

  tools.forEach(function (t) {
    try {
      var r = mc.registerTool(t);
      if (r && typeof r.catch === 'function') r.catch(function () {});
    } catch (e) {
      /* An agent API that refuses a tool must not break the page. */
    }
  });
})();
