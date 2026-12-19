/**
 * The share review card (Figma 2.1) and sent confirmation (Figma 2.2), as an MCP Apps view
 * (extension io.modelcontextprotocol/ui, SEP-1865). Hosts that support MCP Apps render it for
 * share_context results; every other client uses the text in the tool result (Figma 2.1a).
 *
 * The view is one self-contained HTML document: no external scripts, styles, fonts or network, so
 * the host's default CSP applies unchanged. Every value from the tool result is inserted with
 * textContent, never as HTML. Send calls share_context through the host with confirmed: true and
 * the draftId, so a draft is sent once and only on an explicit press.
 */

export const SHARE_REVIEW_URI = 'ui://context-bridge/share-review';
export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';

const css = String.raw`
:root {
  color-scheme: light dark;
  --bg: var(--color-background-primary, #ffffff);
  --bg2: var(--color-background-secondary, #f4f4f5);
  --info-bg: var(--color-background-info, #eef0ff);
  --text: var(--color-text-primary, #18181b);
  --muted: var(--color-text-secondary, #71717a);
  --info: var(--color-text-info, #4338ca);
  --border: var(--color-border-primary, #e4e4e7);
  --accent: #4f46e5;
  --accent-text: #ffffff;
  --ok-bg: #dcfce7; --ok: #15803d;
  --wait-bg: #fef3c7; --wait: #b45309;
  --bad-bg: #fee2e2; --bad: #b91c1c;
  --radius: var(--border-radius-lg, 12px);
  --font: var(--font-sans, Inter, system-ui, -apple-system, "Segoe UI", sans-serif);
  --mono: var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: var(--color-background-primary, #18181b); --bg2: var(--color-background-secondary, #27272a);
    --info-bg: var(--color-background-info, #1e1b4b); --text: var(--color-text-primary, #fafafa);
    --muted: var(--color-text-secondary, #a1a1aa); --info: var(--color-text-info, #c7d2fe);
    --border: var(--color-border-primary, #3f3f46);
  }
}
:root[data-theme="dark"] {
  --bg: var(--color-background-primary, #18181b); --bg2: var(--color-background-secondary, #27272a);
  --info-bg: var(--color-background-info, #1e1b4b); --text: var(--color-text-primary, #fafafa);
  --muted: var(--color-text-secondary, #a1a1aa); --info: var(--color-text-info, #c7d2fe);
  --border: var(--color-border-primary, #3f3f46);
}
* { box-sizing: border-box; }
html, body { margin: 0; background: transparent; }
body { font: 14px/1.45 var(--font); color: var(--text); }
.card { background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; display: grid; gap: 12px; }
.head { display: flex; align-items: center; gap: 8px; }
.logo { width: 24px; height: 24px; border-radius: 6px; background: var(--accent); flex: none; display: grid; place-items: center; }
.logo svg { width: 16px; height: 16px; }
.tool { color: var(--muted); font-size: 12px; flex: 1; }
.badge { font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
.badge.wait { background: var(--wait-bg); color: var(--wait); }
.badge.ok { background: var(--ok-bg); color: var(--ok); }
.badge.bad { background: var(--bad-bg); color: var(--bad); }
.badge.idle { background: var(--bg2); color: var(--muted); }
h1 { font-size: 18px; line-height: 1.3; margin: 0; overflow-wrap: anywhere; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { font-size: 12px; padding: 2px 8px; border-radius: 6px; background: var(--bg2); color: var(--muted); }
.chip.type { background: var(--info-bg); color: var(--info); }
.meta { color: var(--muted); font-size: 12px; }
pre { margin: 0; padding: 12px; background: var(--bg2); border-radius: 8px; font: 13px/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 22em; overflow: hidden; }
pre.open { max-height: none; }
.link { background: none; border: 0; padding: 0; color: var(--accent); font: inherit; font-size: 13px; cursor: pointer; justify-self: start; }
.label { color: var(--muted); font-size: 12px; margin-bottom: 4px; }
.people { display: flex; flex-wrap: wrap; gap: 6px; }
.person { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border); border-radius: 999px; padding: 3px 10px 3px 3px; font-size: 13px; max-width: 100%; }
.person span:last-child { overflow-wrap: anywhere; }
.initials { width: 22px; height: 22px; border-radius: 999px; background: var(--info-bg); color: var(--info); font-size: 10px; font-weight: 600; display: grid; place-items: center; flex: none; }
.row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.row svg { width: 16px; height: 16px; flex: none; color: var(--muted); }
.info { background: var(--info-bg); color: var(--info); border-radius: 8px; padding: 10px 12px; font-size: 13px; display: flex; gap: 8px; }
.info strong { display: block; }
.info svg { width: 16px; height: 16px; flex: none; margin-top: 2px; }
.actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
button.btn { font: inherit; font-weight: 600; border-radius: 8px; padding: 9px 12px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
button.primary { grid-column: 1 / -1; background: var(--accent); color: var(--accent-text); border: 1px solid var(--accent); }
button.secondary { background: var(--bg); color: var(--text); border: 1px solid var(--border); }
button.ghost { background: none; color: var(--text); border: 1px solid transparent; }
button:disabled { opacity: .55; cursor: default; }
button svg { width: 16px; height: 16px; }
.idbox { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
.id { font: 14px var(--mono); background: var(--bg2); border-radius: 8px; padding: 9px 12px; user-select: all; }
.error { color: var(--bad); font-size: 13px; }
.note { color: var(--muted); font-size: 13px; }
[hidden] { display: none !important; }
`;

const icons = {
  logo: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M4 16a8 8 0 0 1 16 0"/><path d="M8 16a4 4 0 0 1 8 0"/><path d="M12 16v0"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
};

const body = `
<div class="card" id="card" aria-live="polite">
  <div class="head">
    <div class="logo" aria-hidden="true">${icons.logo}</div>
    <div class="tool" id="tool">share_context</div>
    <span class="badge idle" id="badge">Preparing draft</span>
  </div>
  <h1 id="title">Preparing your share…</h1>
  <div class="chips" id="chips"></div>
  <div class="meta" id="meta"></div>

  <section id="draft" hidden>
    <div style="display:grid;gap:12px">
      <pre id="markdown"></pre>
      <button class="link" id="more" hidden></button>
      <div><div class="label">Recipients</div><div class="people" id="people"></div></div>
      <div><div class="label">Expires</div><div class="row">${icons.clock}<span id="expires"></span></div></div>
      <div class="info">${icons.shield}<div><strong>Recipients get an email notice, never the content</strong>They see your name, the title and the share ID, then fetch it in their own AI. You can revoke it any time.</div></div>
      <div class="error" id="error" role="alert" hidden></div>
      <div class="actions" id="actions">
        <button class="btn primary" id="send">${icons.send}<span id="sendLabel">Send</span></button>
        <button class="btn secondary" id="edit">${icons.edit}Edit</button>
        <button class="btn ghost" id="cancel">Cancel</button>
      </div>
      <div class="note" id="editNote" hidden>Tell the AI in the chat what to change. It will draft the share again for you to review.</div>
    </div>
  </section>

  <section id="sent" hidden>
    <div style="display:grid;gap:12px">
      <div id="sentText"></div>
      <div class="idbox"><div class="id" id="shareId"></div><button class="btn secondary" id="copy">${icons.copy}<span id="copyLabel">Copy</span></button></div>
      <div class="row">${icons.clock}<span id="sentExpires"></span></div>
      <button class="btn secondary" id="manage">${icons.open}Manage in context-bridge</button>
    </div>
  </section>

  <section id="cancelled" hidden><div class="note">Cancelled. Nothing was sent.</div></section>
  <section id="failed" hidden><div class="error" id="failedText"></div></section>
</div>`;

const script = String.raw`
(function () {
  'use strict';
  var PROTOCOL_VERSION = '2026-01-26';
  var COLLAPSED_LINES = 14;
  var TYPE_LABELS = { meeting_recap: 'Meeting recap', decision: 'Decision', spec: 'Spec', notes: 'Notes', other: 'Other' };
  var $ = function (id) { return document.getElementById(id); };
  var nextId = 1, pending = {}, draft = null, phase = 'loading', manageUrl = null;

  function post(msg) { window.parent.postMessage(msg, '*'); }
  function request(method, params) {
    var id = nextId++;
    post({ jsonrpc: '2.0', id: id, method: method, params: params || {} });
    return new Promise(function (resolve, reject) { pending[id] = { resolve: resolve, reject: reject }; });
  }
  function notify(method, params) { post({ jsonrpc: '2.0', method: method, params: params || {} }); }

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var m = event.data;
    if (!m || m.jsonrpc !== '2.0') return;
    if (m.id !== undefined && !m.method && pending[m.id]) {
      var p = pending[m.id]; delete pending[m.id];
      if (m.error) p.reject(new Error(m.error.message || 'Request failed')); else p.resolve(m.result);
      return;
    }
    if (m.method === 'ui/notifications/tool-input') onInput(m.params && m.params.arguments);
    else if (m.method === 'ui/notifications/tool-result') onResult(m.params);
    else if (m.method === 'ui/notifications/tool-cancelled') onCancelled();
    else if (m.method === 'ui/notifications/host-context-changed') applyContext(m.params);
    else if (m.method === 'ui/resource-teardown' && m.id !== undefined) post({ jsonrpc: '2.0', id: m.id, result: {} });
    else if (m.method === 'ping' && m.id !== undefined) post({ jsonrpc: '2.0', id: m.id, result: {} });
  });

  function applyContext(ctx) {
    if (!ctx) return;
    if (ctx.theme) document.documentElement.setAttribute('data-theme', ctx.theme);
    var vars = ctx.styles && ctx.styles.variables;
    if (vars) for (var k in vars) if (vars[k] && /^--[a-z0-9-]+$/.test(k)) document.documentElement.style.setProperty(k, vars[k]);
  }

  function text(id, value) { $(id).textContent = value == null ? '' : String(value); }
  function show(id, on) { $(id).hidden = !on; }
  function badge(label, kind) { var b = $('badge'); b.textContent = label; b.className = 'badge ' + kind; }
  function initials(email) {
    var name = String(email).split('@')[0].split(/[._-]+/).filter(Boolean);
    return ((name[0] || '?')[0] + (name[1] ? name[1][0] : '')).toUpperCase();
  }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return String(iso).slice(0, 10); }
  }
  function fmtSize(s) {
    var n = new Blob([s || '']).size;
    return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
  }
  function list(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  function renderHeader(d) {
    text('title', d.title || 'Untitled');
    var chips = $('chips'); chips.textContent = '';
    if (d.type) { var t = document.createElement('span'); t.className = 'chip type'; t.textContent = TYPE_LABELS[d.type] || d.type; chips.appendChild(t); }
    (d.tags || []).forEach(function (tag) { var c = document.createElement('span'); c.className = 'chip'; c.textContent = '#' + tag; chips.appendChild(c); });
    var meta = [];
    if (d.sourceTool) meta.push('Source: ' + d.sourceTool);
    if (typeof d.markdown === 'string') meta.push(fmtSize(d.markdown));
    text('meta', meta.join(' · '));
  }

  function onInput(args) {
    if (phase !== 'loading' || !args) return;
    renderHeader(args);
  }

  function renderDraft(d) {
    draft = d; phase = 'draft';
    text('tool', 'share_context · draft');
    badge('Waiting for your OK', 'wait');
    renderHeader(d);
    var lines = String(d.markdown || '').split('\n');
    var pre = $('markdown'); pre.textContent = d.markdown || ''; pre.classList.remove('open');
    var more = $('more');
    if (lines.length > COLLAPSED_LINES) { more.textContent = 'Show all ' + lines.length + ' lines'; show('more', true); }
    else { pre.classList.add('open'); show('more', false); }
    var people = $('people'); people.textContent = '';
    (d.recipients || []).forEach(function (email) {
      var p = document.createElement('span'); p.className = 'person';
      var i = document.createElement('span'); i.className = 'initials'; i.textContent = initials(email);
      var e = document.createElement('span'); e.textContent = email;
      p.appendChild(i); p.appendChild(e); people.appendChild(p);
    });
    text('expires', fmtDate(d.expiresAt) + (d.defaultExpiry ? ' · 30 days (default). Any date up to 1 year.' : ''));
    var n = (d.recipients || []).length;
    text('sendLabel', n === 1 ? 'Send to 1 person' : 'Send to ' + n + ' people');
    show('draft', true); show('sent', false); show('cancelled', false); show('failed', false); show('error', false);
    setBusy(false);
  }

  function renderSent(s) {
    phase = 'sent'; manageUrl = s.manageUrl || null;
    text('tool', 'share_context');
    badge('Sent', 'ok');
    renderHeader({ title: s.title, type: s.type, tags: s.tags, sourceTool: s.sourceTool, markdown: draft && draft.markdown });
    var emails = (s.recipients || []).map(function (r) { return r.email; });
    var failed = (s.recipients || []).filter(function (r) { return r.notified === false; }).map(function (r) { return r.email; });
    text('sentText', 'Shared with ' + list(emails) + '. ' +
      (failed.length ? 'The email notice could not reach ' + list(failed) + ', so give them the share ID yourself. ' : 'They get an email notice now, never the content. ') +
      'You can see who has fetched it in your dashboard.');
    text('shareId', s.shareId);
    text('sentExpires', 'Expires ' + fmtDate(s.expiresAt));
    show('manage', !!manageUrl);
    show('draft', false); show('sent', true); show('cancelled', false); show('failed', false);
  }

  function renderFailed(message) {
    phase = 'failed';
    badge('Not sent', 'bad');
    text('failedText', message);
    show('draft', false); show('sent', false); show('failed', true);
  }

  function resultText(r) {
    return ((r && r.content) || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('\n');
  }

  function onResult(r) {
    var s = r && r.structuredContent;
    if (r && r.isError) { if (phase === 'loading') renderFailed(resultText(r) || 'The share could not be prepared.'); return; }
    if (s && s.state === 'draft') renderDraft(s);
    else if (s && s.state === 'sent') renderSent(s);
  }

  function onCancelled() { if (phase === 'loading' || phase === 'draft') { phase = 'cancelled'; text('tool', 'share_context'); badge('Cancelled', 'idle'); show('draft', false); show('cancelled', true); } }

  function setBusy(busy) { ['send', 'edit', 'cancel'].forEach(function (id) { $(id).disabled = busy; }); }

  $('more').addEventListener('click', function () { $('markdown').classList.add('open'); show('more', false); });

  $('send').addEventListener('click', function () {
    if (phase !== 'draft' || !draft) return;
    phase = 'sending'; setBusy(true); show('error', false); badge('Sending', 'wait');
    var args = { title: draft.title, type: draft.type, tags: draft.tags, markdown: draft.markdown, recipients: draft.recipients, confirmed: true, draftId: draft.draftId };
    if (draft.sourceTool) args.sourceTool = draft.sourceTool;
    if (!draft.defaultExpiry) args.expiresAt = draft.expiresAt;
    request('tools/call', { name: 'share_context', arguments: args }).then(function (r) {
      var s = r && r.structuredContent;
      if (r && !r.isError && s && s.state === 'sent') {
        renderSent(s);
        request('ui/update-model-context', { content: [{ type: 'text', text: 'The user pressed Send on the review card. ' + resultText(r) }] }).catch(function () {});
      } else if (s && s.state === 'already_sent') {
        renderFailed('This draft was already sent. You can find it in your dashboard.');
      } else {
        phase = 'draft'; setBusy(false); badge('Waiting for your OK', 'wait');
        text('error', resultText(r) || 'Not sent. Try again.'); show('error', true);
      }
    }, function () {
      phase = 'draft'; setBusy(false); badge('Waiting for your OK', 'wait');
      text('error', 'Not sent: this app could not reach context-bridge. Reply "yes" in the chat to send instead.'); show('error', true);
    });
  });

  $('edit').addEventListener('click', function () {
    if (phase !== 'draft') return;
    show('editNote', true);
    request('ui/message', { role: 'user', content: { type: 'text', text: 'I want to change this share before sending.' } }).catch(function () {});
  });

  $('cancel').addEventListener('click', function () {
    if (phase !== 'draft') return;
    phase = 'cancelled'; text('tool', 'share_context'); badge('Cancelled', 'idle'); show('draft', false); show('cancelled', true);
    request('ui/update-model-context', { content: [{ type: 'text', text: 'The user pressed Cancel on the share review card. Nothing was sent. Do not send this share unless they ask again.' }] }).catch(function () {});
  });

  $('copy').addEventListener('click', function () {
    var id = $('shareId').textContent;
    var done = function () { text('copyLabel', 'Copied'); setTimeout(function () { text('copyLabel', 'Copy'); }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(id).then(done, selectId); else selectId();
    function selectId() { var r = document.createRange(); r.selectNodeContents($('shareId')); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); }
  });

  $('manage').addEventListener('click', function () { if (manageUrl) request('ui/open-link', { url: manageUrl }).catch(function () {}); });

  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      var el = document.documentElement;
      notify('ui/notifications/size-changed', { width: el.scrollWidth, height: el.scrollHeight });
    }).observe(document.body);
  }

  request('ui/initialize', { appCapabilities: {}, appInfo: { name: 'context-bridge share review', version: '1.0.0' }, protocolVersion: PROTOCOL_VERSION })
    .then(function (r) { applyContext(r && r.hostContext); notify('ui/notifications/initialized', {}); })
    .catch(function () { notify('ui/notifications/initialized', {}); });
})();
`;

/** The whole view as one HTML5 document. */
export const shareReviewHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Review share</title>
<style>${css}</style>
</head>
<body>${body}
<script>${script}</script>
</body>
</html>`;
