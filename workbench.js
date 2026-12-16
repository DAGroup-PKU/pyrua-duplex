/* PyRUA-Duplex Paper Workbench, Editable Authors & Box-Select -> Gemini Toolkit */
(function () {
  'use strict';

  const STORAGE_EDITS   = 'pyrua_duplex_wb_edits_v1';
  const STORAGE_DELETED = 'pyrua_duplex_wb_deleted_v1';
  const STORAGE_NOTES   = 'pyrua_duplex_wb_notes_v1';
  const STORAGE_AUTHORS = 'pyrua_duplex_wb_authors_v1';
  const STORAGE_GEMINI  = 'pyrua_duplex_wb_gemini_cfg_v1';
  const STORAGE_META    = 'pyrua_duplex_wb_meta_v1';

  const state = {
    editMode: false,
    drawerOpen: false,
    cleanMode: false,
    boxSelectMode: false,
    edits: {},      // { editId: { original, current, origText, curText, section, tag } }
    deleted: {},    // { delId: { kind, section, preview } }
    notes: [],      // [ { id, sectionId, sectionTitle, quote, text, tag, author, resolved, ts } ]
    authors: null,  // [ { name, url, sup } ]
    geminiCfg: { apiKey: '', model: 'gemini-2.5-flash' },
    boxedTargets: [],
    pendingGeminiOps: null
  };

  function loadState() {
    try {
      const e = JSON.parse(localStorage.getItem(STORAGE_EDITS) || '{}');
      if (e && typeof e === 'object') state.edits = e;
    } catch (_) {}
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE_DELETED) || '{}');
      if (d && typeof d === 'object') state.deleted = d;
    } catch (_) {}
    try {
      const n = JSON.parse(localStorage.getItem(STORAGE_NOTES) || '[]');
      if (Array.isArray(n)) state.notes = n;
    } catch (_) {}
    try {
      const a = JSON.parse(localStorage.getItem(STORAGE_AUTHORS) || 'null');
      if (Array.isArray(a)) state.authors = a;
    } catch (_) {}
    try {
      const g = JSON.parse(localStorage.getItem(STORAGE_GEMINI) || 'null');
      if (g && typeof g === 'object') state.geminiCfg = Object.assign(state.geminiCfg, g);
    } catch (_) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_EDITS, JSON.stringify(state.edits));
      localStorage.setItem(STORAGE_DELETED, JSON.stringify(state.deleted));
      localStorage.setItem(STORAGE_NOTES, JSON.stringify(state.notes));
      if (state.authors) localStorage.setItem(STORAGE_AUTHORS, JSON.stringify(state.authors));
      localStorage.setItem(STORAGE_GEMINI, JSON.stringify(state.geminiCfg));
      localStorage.setItem(STORAGE_META, JSON.stringify({ updatedAt: new Date().toISOString() }));
    } catch (_) {}
  }

  function toast(msg, opts) {
    let el = document.getElementById('wb-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wb-toast';
      document.body.appendChild(el);
    }
    el.innerHTML = '';
    el.appendChild(document.createTextNode(msg));
    if (opts && opts.undoId) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wb-toast-undo';
      b.textContent = 'Undo';
      b.addEventListener('click', () => {
        restoreBlock(opts.undoId);
        el.classList.remove('show');
      });
      el.appendChild(b);
      el.style.pointerEvents = 'auto';
    } else {
      el.style.pointerEvents = 'none';
    }
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), opts && opts.undoId ? 4800 : 2500);
  }

  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || '').trim();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  // =========================================================================
  // 1. EDITABLE AUTHOR LIST (Inline rename, superscript, URL, reorder, add/del)
  // =========================================================================
  let defaultAuthorsSnapshot = [];

  function parseAuthorsFromDom() {
    const list = [];
    document.querySelectorAll('.author-names .au').forEach(span => {
      const a = span.querySelector('a');
      const sup = span.querySelector('sup');
      const clone = span.cloneNode(true);
      clone.querySelectorAll('sup').forEach(s => s.remove());
      const name = (clone.textContent || '').trim();
      list.push({
        name,
        url: a ? (a.getAttribute('href') || '') : '',
        sup: sup ? (sup.textContent || '').trim() : ''
      });
    });
    return list;
  }

  function initAuthors() {
    defaultAuthorsSnapshot = parseAuthorsFromDom();
    if (!state.authors) {
      state.authors = defaultAuthorsSnapshot.map(x => Object.assign({}, x));
    }
    renderAuthors();
  }

  function syncBibtexAuthors() {
    const pre = document.querySelector('#limitations pre');
    if (!pre || !state.authors) return;
    const formatted = state.authors.map(a => {
      const parts = a.name.trim().split(/\s+/);
      if (parts.length < 2) return a.name.trim();
      return `${parts[parts.length - 1]}, ${parts.slice(0, -1).join(' ')}`;
    }).join(' and ');
    const txt = pre.textContent || '';
    const updated = txt.replace(
      /(@misc\{pyrua_duplex_2026[\s\S]*?author\s*=\s*\{)[^}]*(\})/,
      `$1${formatted}$2`
    );
    if (updated !== txt) pre.textContent = updated;
  }

  function renderAuthors() {
    const box = document.querySelector('.author-names');
    if (!box || !state.authors) return;
    box.innerHTML = '';

    state.authors.forEach((au, idx) => {
      const wrap = document.createElement('span');
      wrap.className = 'au-wrap';

      const span = document.createElement('span');
      span.className = 'au';
      span.dataset.auIdx = String(idx);

      if (au.url && !state.editMode) {
        const a = document.createElement('a');
        a.href = au.url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = au.name;
        span.appendChild(a);
      } else {
        const nameEl = document.createElement('span');
        nameEl.className = 'au-name';
        nameEl.textContent = au.name;
        nameEl.contentEditable = state.editMode ? 'true' : 'false';
        nameEl.addEventListener('input', () => {
          state.authors[idx].name = (nameEl.textContent || '').trim();
          saveState();
          syncBibtexAuthors();
          updateCounters();
        });
        span.appendChild(nameEl);
      }

      if (au.sup) {
        const sup = document.createElement('sup');
        sup.textContent = au.sup;
        span.appendChild(sup);
      }
      wrap.appendChild(span);

      // Controls visible in Edit Mode: move left/right, edit link/sup, remove
      const ctl = document.createElement('span');
      ctl.className = 'au-ctl';

      const bLeft = document.createElement('button');
      bLeft.type = 'button';
      bLeft.title = 'Move left';
      bLeft.textContent = '←';
      bLeft.disabled = idx === 0;
      bLeft.addEventListener('click', () => {
        if (idx === 0) return;
        const tmp = state.authors[idx - 1];
        state.authors[idx - 1] = state.authors[idx];
        state.authors[idx] = tmp;
        saveState();
        renderAuthors();
        syncBibtexAuthors();
      });

      const bRight = document.createElement('button');
      bRight.type = 'button';
      bRight.title = 'Move right';
      bRight.textContent = '→';
      bRight.disabled = idx === state.authors.length - 1;
      bRight.addEventListener('click', () => {
        if (idx >= state.authors.length - 1) return;
        const tmp = state.authors[idx + 1];
        state.authors[idx + 1] = state.authors[idx];
        state.authors[idx] = tmp;
        saveState();
        renderAuthors();
        syncBibtexAuthors();
      });

      const bMeta = document.createElement('button');
      bMeta.type = 'button';
      bMeta.title = 'Edit homepage URL & marker (*, †, 1)';
      bMeta.textContent = '⚙';
      bMeta.addEventListener('click', () => {
        const newUrl = prompt(`Homepage URL for ${au.name} (leave blank for none):`, au.url || '');
        if (newUrl === null) return;
        const newSup = prompt(`Superscript marker for ${au.name} (e.g. *, †, 1 — blank for none):`, au.sup || '');
        if (newSup === null) return;
        state.authors[idx].url = newUrl.trim();
        state.authors[idx].sup = newSup.trim();
        saveState();
        renderAuthors();
      });

      const bDel = document.createElement('button');
      bDel.type = 'button';
      bDel.className = 'del';
      bDel.title = 'Remove author';
      bDel.textContent = '×';
      bDel.addEventListener('click', () => {
        state.authors.splice(idx, 1);
        saveState();
        renderAuthors();
        syncBibtexAuthors();
        updateCounters();
        toast(`Removed author: ${au.name}`);
      });

      ctl.append(bLeft, bRight, bMeta, bDel);
      wrap.appendChild(ctl);
      box.appendChild(wrap);
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'wb-add-author';
    addBtn.textContent = '+ Author';
    addBtn.addEventListener('click', () => {
      const name = prompt('New author full name:');
      if (!name || !name.trim()) return;
      const sup = prompt('Superscript marker (optional, e.g. *, †, 1):', '') || '';
      const url = prompt('Homepage URL (optional):', '') || '';
      state.authors.push({ name: name.trim(), sup: sup.trim(), url: url.trim() });
      saveState();
      renderAuthors();
      syncBibtexAuthors();
      updateCounters();
      toast(`Added author: ${name.trim()}`);
    });
    box.appendChild(addBtn);
    syncBibtexAuthors();
  }

  function authorsChanged() {
    return JSON.stringify(state.authors) !== JSON.stringify(defaultAuthorsSnapshot);
  }

  // =========================================================================
  // 2. EDITABLE & DELETABLE ELEMENTS
  // =========================================================================
  function tagElements() {
    const editSelectors = [
      '.hero-header h1',
      '.author-aff span',
      '.author-note',
      '.teaser-card .fig-cap',
      'main section h2',
      'main section h3',
      'main section p',
      'main section li',
      'main section .fig-cap',
      'main section .kpi .val',
      'main section .kpi .lbl',
      'main section .mech-title',
      'main section .demo-meta h4',
      'main section .lesson h4',
      'main section td'
    ];
    let idx = 0;
    document.querySelectorAll(editSelectors.join(', ')).forEach(el => {
      if (el.closest('#wb-drawer') || el.closest('#wb-gemini-modal') || el.querySelector('pre')) return;
      if (el.dataset.wbId) return;
      const sec = el.closest('section[id]');
      const secId = sec ? sec.id : 'hero';
      const id = `${secId}__${el.tagName.toLowerCase()}_${idx++}`;
      el.dataset.wbId = id;
      el.dataset.wbOrig = el.innerHTML;
      if (state.edits[id] && typeof state.edits[id].current === 'string') {
        el.innerHTML = state.edits[id].current;
        el.classList.add('wb-modified');
      }
    });

    const delSelectors = [
      'main section[id]',
      'main section .callout',
      'main section .kpi',
      'main section .mech-card',
      'main section .demo-card',
      'main section .lesson',
      'main section .fig-frame',
      'main section .tbl-wrap',
      'main section tbody tr',
      'main section > p',
      'main section > h3',
      'main section li',
      '.teaser-card',
      '.author-note'
    ];
    let didx = 0;
    document.querySelectorAll(delSelectors.join(', ')).forEach(el => {
      if (el.closest('#wb-drawer') || el.closest('#wb-gemini-modal')) return;
      if (el.dataset.wbDelId) return;
      const sec = el.closest('section[id]');
      const secId = sec ? sec.id : 'hero';
      const kind = el.tagName === 'SECTION' ? 'section'
        : el.tagName === 'TR' ? 'row'
        : el.tagName === 'LI' ? 'item'
        : el.classList.contains('demo-card') ? 'demo'
        : el.classList.contains('mech-card') ? 'card'
        : el.classList.contains('kpi') ? 'kpi'
        : el.classList.contains('lesson') ? 'lesson'
        : el.classList.contains('tbl-wrap') ? 'table'
        : el.classList.contains('fig-frame') || el.classList.contains('teaser-card') ? 'figure'
        : el.classList.contains('callout') ? 'callout'
        : el.classList.contains('author-note') ? 'note'
        : el.tagName.toLowerCase();
      const delId = `del_${secId}_${kind}_${didx++}`;
      el.dataset.wbDelId = delId;
      el.dataset.wbDelKind = kind;
      if (state.deleted[delId]) {
        el.classList.add('wb-deleted');
      }
    });
  }

  function applyEditToElement(el, newHtml) {
    if (!el || !el.dataset.wbId) return;
    const id = el.dataset.wbId;
    const orig = el.dataset.wbOrig || '';
    el.innerHTML = newHtml;
    if (newHtml !== orig) {
      const sec = el.closest('section[id]');
      state.edits[id] = {
        original: orig,
        current: newHtml,
        origText: stripHtml(orig),
        curText: (el.textContent || '').trim(),
        section: sec ? sec.id : 'hero',
        tag: el.tagName.toLowerCase()
      };
      el.classList.add('wb-modified');
      if (el.classList.contains('tbd-cell') && !/\bTBD\b/i.test(el.textContent || '')) {
        el.classList.remove('tbd-cell');
        el.classList.add('wb-filled-tbd');
      }
    } else {
      delete state.edits[id];
      el.classList.remove('wb-modified');
    }
  }

  function deleteBlock(el) {
    if (!el || !el.dataset.wbDelId) return;
    const delId = el.dataset.wbDelId;
    const kind = el.dataset.wbDelKind || el.tagName.toLowerCase();
    const sec = el.closest('section[id]');
    const secId = sec ? sec.id : 'hero';
    const preview = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) || `[${kind}]`;
    el.classList.add('wb-deleted');
    el.blur && el.blur();
    state.deleted[delId] = { kind, section: secId, preview };
    hideBlockBar();
    saveState();
    updateCounters();
    if (state.drawerOpen) renderDrawer();
    toast(`Deleted ${kind}`, { undoId: delId });
  }

  function restoreBlock(delId) {
    const el = document.querySelector(`[data-wb-del-id="${CSS.escape(delId)}"]`);
    if (el) {
      el.classList.remove('wb-deleted');
      if (el.dataset.wbId && !(el.textContent || '').trim() && el.dataset.wbOrig) {
        el.innerHTML = el.dataset.wbOrig;
        delete state.edits[el.dataset.wbId];
        el.classList.remove('wb-modified');
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('wb-pulse');
      setTimeout(() => el.classList.remove('wb-pulse'), 1200);
    }
    delete state.deleted[delId];
    saveState();
    updateCounters();
    if (state.drawerOpen) renderDrawer();
    toast('Restored block');
  }

  function revertEditable(el) {
    if (!el || !el.dataset.wbId) return;
    el.innerHTML = el.dataset.wbOrig || '';
    el.classList.remove('wb-modified', 'wb-filled-tbd');
    delete state.edits[el.dataset.wbId];
    saveState();
    updateCounters();
    if (state.drawerOpen) renderDrawer();
    toast('Reverted to original text');
  }

  // =========================================================================
  // 3. FLOATING BLOCK TOOLBAR (Edit / Delete / Send Single Block to Gemini)
  // =========================================================================
  let blockBar = null;
  let activeEditTarget = null;
  let activeBlockTarget = null;

  function setupBlockBar() {
    blockBar = document.createElement('div');
    blockBar.id = 'wb-block-bar';
    document.body.appendChild(blockBar);
    blockBar.addEventListener('mousedown', (e) => e.preventDefault());

    function showForTarget(target) {
      if (!state.editMode || state.cleanMode || state.boxSelectMode || !target) return;
      if (target.closest('#wb-drawer') || target.closest('#wb-block-bar') || target.closest('#wb-gemini-modal')) return;

      const editEl = target.closest('[data-wb-id]');
      const delEl = target.closest('[data-wb-del-id]');
      if (!editEl && !delEl) return;

      activeEditTarget = editEl;
      activeBlockTarget = delEl;

      const anchor = delEl || editEl;
      const rect = anchor.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const secEl = anchor.closest('section[id]');
      const kind = delEl ? delEl.dataset.wbDelKind : editEl.tagName.toLowerCase();

      blockBar.innerHTML = '';
      const tag = document.createElement('span');
      tag.className = 'wb-btag';
      tag.textContent = kind;
      blockBar.appendChild(tag);

      const askBtn = document.createElement('button');
      askBtn.type = 'button';
      askBtn.textContent = '✨ Gemini';
      askBtn.addEventListener('click', () => {
        const chosen = editEl ? [editEl] : Array.from(anchor.querySelectorAll('[data-wb-id]'));
        hideBlockBar();
        openGeminiModal(chosen.length ? chosen : [anchor]);
      });
      blockBar.appendChild(askBtn);

      if (editEl && editEl.classList.contains('wb-modified')) {
        const rev = document.createElement('button');
        rev.type = 'button';
        rev.textContent = 'Revert';
        rev.addEventListener('click', () => {
          revertEditable(editEl);
          hideBlockBar();
        });
        blockBar.appendChild(rev);
      }

      if (delEl && delEl.tagName !== 'SECTION') {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'del';
        delBtn.textContent = `Delete ${kind}`;
        delBtn.addEventListener('click', () => deleteBlock(delEl));
        blockBar.appendChild(delBtn);
      }

      if (secEl && secEl.dataset.wbDelId) {
        const secBtn = document.createElement('button');
        secBtn.type = 'button';
        secBtn.className = delEl === secEl ? 'del' : '';
        secBtn.textContent = 'Delete Section';
        secBtn.addEventListener('click', () => deleteBlock(secEl));
        blockBar.appendChild(secBtn);
      }

      blockBar.classList.add('show');
      const bw = blockBar.offsetWidth || 220;
      const left = Math.min(window.innerWidth - bw - 12, Math.max(12, rect.right - bw));
      const top = Math.max(66, rect.top - 36);
      blockBar.style.left = left + 'px';
      blockBar.style.top = top + 'px';
    }

    document.addEventListener('focusin', (e) => showForTarget(e.target));
    document.addEventListener('mouseover', (e) => {
      if (!state.editMode || state.boxSelectMode) return;
      if (document.activeElement && document.activeElement.isContentEditable) return;
      showForTarget(e.target);
    });
    document.addEventListener('scroll', () => {
      if (blockBar && blockBar.classList.contains('show')) {
        if (activeBlockTarget || activeEditTarget) showForTarget(activeEditTarget || activeBlockTarget);
      }
    }, { passive: true });
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest('#wb-block-bar') && !e.target.closest('[data-wb-id]') && !e.target.closest('[data-wb-del-id]')) {
        hideBlockBar();
      }
    });
  }

  function hideBlockBar() {
    if (blockBar) blockBar.classList.remove('show');
    activeEditTarget = null;
    activeBlockTarget = null;
  }

  document.addEventListener('keydown', (e) => {
    if (!state.editMode) return;
    if (e.key === 'Backspace') {
      const el = e.target.closest && e.target.closest('[data-wb-id]');
      if (el && !(el.textContent || '').trim()) {
        const delTarget = el.closest('[data-wb-del-id]');
        if (delTarget && delTarget.tagName !== 'SECTION' && delTarget.tagName !== 'TR') {
          e.preventDefault();
          deleteBlock(delTarget);
        }
      }
    }
  });

  document.addEventListener('focusout', (e) => {
    if (!state.editMode) return;
    const el = e.target.closest && e.target.closest('[data-wb-id]');
    if (el && !(el.textContent || '').trim()) {
      const delTarget = el.dataset.wbDelId ? el : null;
      if (delTarget && delTarget.tagName !== 'TD' && delTarget.tagName !== 'SECTION') {
        deleteBlock(delTarget);
      }
    }
  });

  // =========================================================================
  // 4. ONE-CLICK MARQUEE BOX-SELECT -> SEND TO GEMINI (Live API + Copy Prompt)
  // =========================================================================
  function clearBoxHighlights() {
    document.querySelectorAll('.wb-box-hit').forEach(el => el.classList.remove('wb-box-hit'));
  }

  function setupBoxSelectToGemini() {
    // Overlay + marquee rectangle
    const overlay = document.createElement('div');
    overlay.id = 'wb-marquee-overlay';
    overlay.innerHTML = `<div id="wb-marquee-hint">Drag a box over any text, authors, figure, or table to send to Gemini &nbsp;·&nbsp; Press Esc to cancel</div>`;
    document.body.appendChild(overlay);

    const rectEl = document.createElement('div');
    rectEl.id = 'wb-marquee-rect';
    document.body.appendChild(rectEl);

    // Floating Gemini composer modal
    const modal = document.createElement('div');
    modal.id = 'wb-gemini-modal';
    modal.innerHTML = `
      <div class="gm-head">
        <div>
          <div class="gm-head-title">✨ Send Selection to Gemini</div>
          <div class="gm-head-sub" id="gm-sub">0 elements selected</div>
        </div>
        <button id="gm-close" type="button" title="Close">&times;</button>
      </div>
      <div class="gm-body">
        <div id="gm-sel-box" class="gm-sel-box"></div>
        <div class="gm-presets">
          <button type="button" data-p="Make this more concise and crisp in academic blog style.">Concise</button>
          <button type="button" data-p="Polish English phrasing to sound like a top robotics research blog (Physical Intelligence / PyRUA style).">Polish Tone</button>
          <button type="button" data-p="Tighten into punchier bullet points without losing technical facts.">Bulletize</button>
          <button type="button" data-p="Delete the selected redundant content cleanly.">Delete Selected</button>
          <button type="button" data-p="Expand with clearer technical intuition and numbers.">Elaborate</button>
        </div>
        <textarea id="gm-instr" rows="3" placeholder="Tell Gemini how to revise the boxed region (e.g., '精简成两句话，强调零重训', 'delete this block', 'rewrite in crisper academic English')..."></textarea>
        <div class="gm-actions">
          <button id="gm-copy-btn" type="button" class="gm-btn-copy">Copy Prompt for Gemini</button>
          <button id="gm-run-btn" type="button" class="gm-btn-primary">Ask Gemini Live ✨</button>
        </div>
        <div id="gm-diff-area"></div>
        <div class="gm-key-row">
          <span>API Key:</span>
          <input id="gm-apikey" type="password" placeholder="Optional AIza... (saved locally)" style="flex:1" />
          <select id="gm-model" title="Gemini model">
            <option value="gemini-2.5-flash">2.5-flash</option>
            <option value="gemini-2.5-pro">2.5-pro</option>
          </select>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const apiInput = document.getElementById('gm-apikey');
    const modelSel = document.getElementById('gm-model');
    apiInput.value = state.geminiCfg.apiKey || '';
    modelSel.value = state.geminiCfg.model || 'gemini-2.5-flash';
    apiInput.addEventListener('change', () => {
      state.geminiCfg.apiKey = apiInput.value.trim();
      saveState();
      toast('Saved Gemini API key in local browser storage');
    });
    modelSel.addEventListener('change', () => {
      state.geminiCfg.model = modelSel.value;
      saveState();
    });

    modal.querySelectorAll('.gm-presets button').forEach(b => {
      b.addEventListener('click', () => {
        document.getElementById('gm-instr').value = b.dataset.p;
        document.getElementById('gm-instr').focus();
      });
    });

    document.getElementById('gm-close').addEventListener('click', closeGeminiModal);
    document.getElementById('gm-copy-btn').addEventListener('click', () => {
      const prompt = buildBoxGeminiPrompt(state.boxedTargets, document.getElementById('gm-instr').value.trim());
      navigator.clipboard.writeText(prompt).then(() => {
        toast('Copied boxed selection prompt — paste straight into Gemini / chat!');
      });
    });
    document.getElementById('gm-run-btn').addEventListener('click', runGeminiLiveRevision);

    // Drag logic on overlay
    let dragging = false;
    let sx = 0, sy = 0;

    function getIntersectingElements(rx1, ry1, rx2, ry2) {
      const candidates = Array.from(document.querySelectorAll(
        '[data-wb-id], .hero-authors, .teaser-card, .fig-frame, .demo-card'
      )).filter(el => !el.closest('.wb-deleted') && !el.closest('#wb-drawer') && !el.closest('#wb-gemini-modal'));

      const hits = candidates.filter(el => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        return !(r.right < rx1 || r.left > rx2 || r.bottom < ry1 || r.top > ry2);
      });

      // Remove ancestor duplicates if child editable elements were already matched
      return hits.filter(el => !hits.some(other => other !== el && el.contains(other)));
    }

    overlay.addEventListener('mousedown', (e) => {
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      rectEl.style.left = sx + 'px';
      rectEl.style.top = sy + 'px';
      rectEl.style.width = '0px';
      rectEl.style.height = '0px';
      rectEl.style.display = 'block';
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const x1 = Math.min(sx, e.clientX), y1 = Math.min(sy, e.clientY);
      const x2 = Math.max(sx, e.clientX), y2 = Math.max(sy, e.clientY);
      rectEl.style.left = x1 + 'px';
      rectEl.style.top = y1 + 'px';
      rectEl.style.width = (x2 - x1) + 'px';
      rectEl.style.height = (y2 - y1) + 'px';

      clearBoxHighlights();
      getIntersectingElements(x1, y1, x2, y2).forEach(el => el.classList.add('wb-box-hit'));
    });

    window.addEventListener('mouseup', (e) => {
      if (!dragging) return;
      dragging = false;
      rectEl.style.display = 'none';
      const x1 = Math.min(sx, e.clientX), y1 = Math.min(sy, e.clientY);
      const x2 = Math.max(sx, e.clientX), y2 = Math.max(sy, e.clientY);
      setBoxSelectMode(false);

      // Click without dragging: pick element under cursor
      const pad = (x2 - x1 < 6 && y2 - y1 < 6) ? 6 : 0;
      const hits = getIntersectingElements(x1 - pad, y1 - pad, x2 + pad, y2 + pad);
      clearBoxHighlights();
      if (!hits.length) {
        toast('No editable block inside box — drag again over text, authors, or tables');
        return;
      }
      openGeminiModal(hits);
    });
  }

  function setBoxSelectMode(on) {
    state.boxSelectMode = !!on;
    if (state.boxSelectMode) hideBlockBar();
    const ov = document.getElementById('wb-marquee-overlay');
    if (ov) ov.classList.toggle('active', state.boxSelectMode);
    const btn = document.getElementById('top-box-btn');
    if (btn) btn.classList.toggle('active', state.boxSelectMode);
    if (!state.boxSelectMode) {
      const r = document.getElementById('wb-marquee-rect');
      if (r) r.style.display = 'none';
    }
  }

  function openGeminiModal(elements) {
    clearBoxHighlights();
    state.boxedTargets = elements;
    state.pendingGeminiOps = null;
    elements.forEach(el => el.classList.add('wb-box-hit'));

    const sub = document.getElementById('gm-sub');
    const selBox = document.getElementById('gm-sel-box');
    const diffArea = document.getElementById('gm-diff-area');
    sub.textContent = `${elements.length} block${elements.length > 1 ? 's' : ''} selected`;
    diffArea.innerHTML = '';

    selBox.innerHTML = elements.map((el, i) => {
      const sec = el.closest('section[id]');
      const tag = el.classList.contains('hero-authors') ? 'authors' : el.tagName.toLowerCase();
      const label = `${sec ? sec.id : 'hero'} · ${tag}`;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      return `<div class="gm-sel-item"><b>[${i + 1}: ${escapeHtml(label)}]</b>${escapeHtml(txt)}</div>`;
    }).join('');

    document.getElementById('wb-gemini-modal').classList.add('open');
    document.getElementById('gm-instr').focus();
  }

  function closeGeminiModal() {
    clearBoxHighlights();
    document.getElementById('wb-gemini-modal').classList.remove('open');
    state.boxedTargets = [];
    state.pendingGeminiOps = null;
  }

  function buildBoxGeminiPrompt(elements, instruction) {
    const lines = [
      'Please revise the following selected block(s) in `ytr-zhang/pyrua-duplex-preview` (`index.html` / `BLOG.md`):',
      '',
      `**Instruction:** ${instruction || 'Improve clarity, conciseness, and polish.'}`,
      '',
      '**Selected Elements:**'
    ];
    elements.forEach((el, i) => {
      const sec = el.closest('section[id]');
      const secId = sec ? sec.id : 'hero';
      const id = el.dataset.wbId || el.dataset.wbDelId || el.className || el.tagName.toLowerCase();
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      lines.push(`${i + 1}. \`[${secId} | ${el.tagName.toLowerCase()} | ${id}]\``);
      lines.push(`   > ${txt}`);
    });
    return lines.join('\n');
  }

  async function runGeminiLiveRevision() {
    const instr = document.getElementById('gm-instr').value.trim();
    if (!instr) { toast('Type an instruction for Gemini first'); return; }
    const apiKey = (document.getElementById('gm-apikey').value || '').trim();
    const model = document.getElementById('gm-model').value || 'gemini-2.5-flash';

    if (!apiKey) {
      // Zero-friction fallback: copy prompt right away so user can paste into Gemini / Antigravity chat!
      const prompt = buildBoxGeminiPrompt(state.boxedTargets, instr);
      navigator.clipboard.writeText(prompt).then(() => {
        toast('No API key set — copied structured prompt! Paste to Gemini chat (or add AIza... key below for live in-page apply)');
      });
      return;
    }

    state.geminiCfg.apiKey = apiKey;
    state.geminiCfg.model = model;
    saveState();

    const editableItems = state.boxedTargets
      .map((el, i) => ({
        idx: i,
        el,
        id: el.dataset.wbId || el.dataset.wbDelId || `item_${i}`,
        tag: el.tagName.toLowerCase(),
        html: el.innerHTML.trim(),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim()
      }))
      .filter(it => it.el.dataset.wbId || it.el.dataset.wbDelId);

    const runBtn = document.getElementById('gm-run-btn');
    runBtn.disabled = true;
    runBtn.textContent = 'Calling Gemini...';

    const sysPrompt =
      'You are an expert robotics research blog editor (Physical Intelligence / PyRUA-Coder editorial style). ' +
      'Revise the provided HTML snippets according to the user instruction. ' +
      'Return STRICT JSON ONLY (no markdown fences) as an array of objects: ' +
      '[{"id":"<exact id>","action":"replace"|"delete","html":"<revised innerHTML keeping inline <strong>/<code>/<em> tags cleanly>"}].';

    const userPayload = JSON.stringify({
      instruction: instr,
      blocks: editableItems.map(it => ({ id: it.id, tag: it.tag, html: it.html }))
    });

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: sysPrompt + '\n\n' + userPayload }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3 }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data.error && data.error.message) || `HTTP ${res.status}`);
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const ops = JSON.parse(cleaned);
      if (!Array.isArray(ops) || !ops.length) throw new Error('Gemini returned empty edits');

      const byId = new Map(editableItems.map(it => [it.id, it]));
      const resolvedOps = ops.filter(op => byId.has(op.id)).map(op => ({ op, item: byId.get(op.id) }));
      if (!resolvedOps.length) throw new Error('No matching element IDs in Gemini response');

      state.pendingGeminiOps = resolvedOps;
      renderGeminiDiff(resolvedOps);
    } catch (err) {
      toast(`Gemini API error: ${err.message}`);
    } finally {
      runBtn.disabled = false;
      runBtn.textContent = 'Ask Gemini Live ✨';
    }
  }

  function renderGeminiDiff(resolvedOps) {
    const area = document.getElementById('gm-diff-area');
    area.innerHTML = `
      <div class="gm-diff">
        <strong>Gemini Proposal (${resolvedOps.length} change${resolvedOps.length > 1 ? 's' : ''}):</strong>
        ${resolvedOps.map(({ op, item }) => `
          <div class="gm-diff-row">
            <div class="gm-diff-old">${escapeHtml(item.text.slice(0, 160))}</div>
            <div class="gm-diff-new">${op.action === 'delete' ? '[DELETE THIS BLOCK]' : escapeHtml(stripHtml(op.html || '').slice(0, 220))}</div>
          </div>
        `).join('')}
        <div class="gm-apply-row">
          <button id="gm-apply-yes" type="button" class="gm-btn-primary" style="flex:1">Apply to Page</button>
          <button id="gm-apply-no" type="button" class="wb-ghost-btn" style="flex:0.6">Discard</button>
        </div>
      </div>
    `;
    document.getElementById('gm-apply-yes').addEventListener('click', () => {
      resolvedOps.forEach(({ op, item }) => {
        if (op.action === 'delete') {
          const delTarget = item.el.dataset.wbDelId ? item.el : item.el.closest('[data-wb-del-id]');
          if (delTarget) deleteBlock(delTarget);
        } else if (typeof op.html === 'string' && item.el.dataset.wbId) {
          applyEditToElement(item.el, op.html);
        }
      });
      saveState();
      updateCounters();
      if (state.drawerOpen) renderDrawer();
      closeGeminiModal();
      toast(`Applied ${resolvedOps.length} Gemini revision(s)!`);
    });
    document.getElementById('gm-apply-no').addEventListener('click', () => {
      area.innerHTML = '';
      state.pendingGeminiOps = null;
    });
  }

  // =========================================================================
  // 5. COUNTERS, MODES, SELECTION COMMENTS, MEDIA SWAPPER, DRAWER
  // =========================================================================
  function countTBDs() {
    const matches = [];
    document.querySelectorAll('[data-wb-id]').forEach(el => {
      if (el.closest('.wb-deleted')) return;
      if (/\bTBD\b/i.test(el.textContent || '')) matches.push(el);
    });
    return matches;
  }

  function getSectionStats() {
    const secs = Array.from(document.querySelectorAll('main section[id]'));
    return secs.map(s => {
      const hidden = s.classList.contains('wb-deleted');
      const h2 = s.querySelector('h2');
      const title = h2 ? h2.textContent.trim() : s.id;
      const words = hidden ? 0 : (s.innerText || '').trim().split(/\s+/).filter(Boolean).length;
      const tbds = hidden ? 0 : Array.from(s.querySelectorAll('[data-wb-id]')).filter(el => !el.closest('.wb-deleted') && /\bTBD\b/i.test(el.textContent || '')).length;
      const mods = hidden ? 0 : s.querySelectorAll('.wb-modified:not(.wb-deleted)').length;
      const notes = state.notes.filter(n => n.sectionId === s.id && !n.resolved).length;
      return { id: s.id, title, words, tbds, mods, notes, hidden };
    });
  }

  function setEditMode(on) {
    state.editMode = !!on;
    if (!state.editMode) hideBlockBar();
    document.documentElement.classList.toggle('wb-editing', state.editMode);
    document.querySelectorAll('[data-wb-id]').forEach(el => {
      el.contentEditable = state.editMode ? 'true' : 'false';
      el.spellcheck = state.editMode;
    });
    renderAuthors();
    const btn = document.getElementById('wb-toggle-edit');
    if (btn) {
      btn.classList.toggle('active', state.editMode);
      btn.textContent = state.editMode ? '✓ Editing Active' : 'Edit Text & Tables';
    }
    const topBtn = document.getElementById('top-edit-btn');
    if (topBtn) {
      topBtn.classList.toggle('active', state.editMode);
      topBtn.textContent = state.editMode ? 'Editing: ON' : 'Edit';
    }
    toast(state.editMode ? 'Edit ON — click text/authors to edit, or hover to Delete / Send to Gemini' : 'Edit OFF (auto-saved locally)');
  }

  function setCleanMode(on) {
    state.cleanMode = !!on;
    if (state.cleanMode && state.editMode) setEditMode(false);
    if (state.cleanMode && state.drawerOpen) toggleDrawer(false);
    if (state.cleanMode && state.boxSelectMode) setBoxSelectMode(false);
    if (state.cleanMode) closeGeminiModal();
    document.documentElement.classList.toggle('clean-mode', state.cleanMode);
    const btn = document.getElementById('togglePreview');
    if (btn) btn.textContent = state.cleanMode ? 'Draft View' : 'Clean View';
  }

  function toggleDrawer(force) {
    state.drawerOpen = typeof force === 'boolean' ? force : !state.drawerOpen;
    document.getElementById('wb-drawer').classList.toggle('open', state.drawerOpen);
    document.getElementById('wb-top-btn').classList.toggle('active', state.drawerOpen);
    if (state.drawerOpen) renderDrawer();
  }

  document.addEventListener('input', (e) => {
    if (!state.editMode) return;
    const el = e.target.closest && e.target.closest('[data-wb-id]');
    if (!el) return;
    const id = el.dataset.wbId;
    const orig = el.dataset.wbOrig || '';
    const cur = el.innerHTML;
    if (cur !== orig) {
      const sec = el.closest('section[id]');
      state.edits[id] = {
        original: orig,
        current: cur,
        origText: stripHtml(orig),
        curText: (el.textContent || '').trim(),
        section: sec ? sec.id : 'hero',
        tag: el.tagName.toLowerCase()
      };
      el.classList.add('wb-modified');
      if (el.classList.contains('tbd-cell') && !/\bTBD\b/i.test(el.textContent || '')) {
        el.classList.remove('tbd-cell');
        el.classList.add('wb-filled-tbd');
      }
    } else {
      delete state.edits[id];
      el.classList.remove('wb-modified');
    }
    saveState();
    updateCounters();
  });

  function setupSelectionAnnotator() {
    const pop = document.createElement('button');
    pop.id = 'wb-sel-pop';
    pop.type = 'button';
    pop.innerHTML = '+ Comment / Revise';
    document.body.appendChild(pop);

    let pendingQuote = '';
    let pendingSec = 'hero';

    document.addEventListener('mouseup', () => {
      if (state.cleanMode || state.boxSelectMode) { pop.style.display = 'none'; return; }
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : '';
        if (!text || text.length < 3 || (sel.anchorNode && sel.anchorNode.parentElement && (sel.anchorNode.parentElement.closest('#wb-drawer') || sel.anchorNode.parentElement.closest('#wb-gemini-modal')))) {
          pop.style.display = 'none';
          return;
        }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        const hostEl = (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
        const sec = hostEl && hostEl.closest ? hostEl.closest('section[id]') : null;
        pendingQuote = text.slice(0, 180);
        pendingSec = sec ? sec.id : 'hero';
        pop.style.left = Math.min(window.innerWidth - 170, Math.max(12, rect.left + rect.width / 2 - 75)) + 'px';
        pop.style.top = Math.max(68, rect.top - 40) + 'px';
        pop.style.display = 'block';
      }, 20);
    });

    pop.addEventListener('mousedown', (e) => {
      e.preventDefault();
      pop.style.display = 'none';
      toggleDrawer(true);
      switchWorkbenchTab('notes');
      const secSel = document.getElementById('wb-note-sec');
      const quoteEl = document.getElementById('wb-note-quote');
      const txtEl = document.getElementById('wb-note-text');
      if (secSel) secSel.value = pendingSec;
      if (quoteEl) quoteEl.value = pendingQuote;
      if (txtEl) txtEl.focus();
    });
  }

  function setupMediaSwapper() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*,video/mp4,video/webm';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);

    let activeSlot = null;

    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f || !activeSlot) return;
      const url = URL.createObjectURL(f);
      if (activeSlot.tagName === 'IMG') {
        activeSlot.src = url;
      } else {
        activeSlot.innerHTML = '';
        activeSlot.style.padding = '0';
        activeSlot.style.background = '#0E1318';
        if (f.type.startsWith('video/')) {
          const v = document.createElement('video');
          v.src = url;
          v.autoplay = true;
          v.loop = true;
          v.muted = true;
          v.playsInline = true;
          v.controls = true;
          v.style.width = '100%';
          v.style.height = '100%';
          v.style.objectFit = 'cover';
          activeSlot.appendChild(v);
        } else {
          const im = document.createElement('img');
          im.src = url;
          im.style.width = '100%';
          im.style.height = '100%';
          im.style.objectFit = 'cover';
          activeSlot.appendChild(im);
        }
      }
      toast(`Loaded local preview: ${f.name}`);
      fileInput.value = '';
    });

    document.querySelectorAll('.teaser-card, .fig-frame, .demo-placeholder').forEach((box) => {
      box.style.position = 'relative';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-media-btn';
      btn.textContent = box.classList.contains('demo-placeholder') ? 'Upload Demo Media' : 'Swap Figure';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        activeSlot = box.classList.contains('demo-placeholder') ? box : box.querySelector('img');
        fileInput.click();
      });
      box.appendChild(btn);
    });
  }

  function buildWorkbenchUI() {
    const drawer = document.createElement('aside');
    drawer.id = 'wb-drawer';
    drawer.setAttribute('aria-label', 'Paper Workbench & Editing Tools');
    drawer.innerHTML = `
      <div class="wb-head">
        <div>
          <div class="wb-title">Paper Workbench</div>
          <div class="wb-sub">Edit authors/text, box-select &rarr; Gemini &amp; review</div>
        </div>
        <button id="wb-close" type="button" class="wb-icon-btn" title="Close">&times;</button>
      </div>

      <div class="wb-quickbar">
        <button id="wb-toggle-edit" type="button" class="wb-primary-btn">Edit Text &amp; Tables</button>
        <button id="wb-box-select" type="button" class="wb-ghost-btn" style="border-color:#B8C7F0;color:#2946A6;background:#EEF3FF">Box &rarr; Gemini</button>
      </div>
      <div style="padding:0 16px 10px;border-bottom:1px solid var(--line);display:flex;gap:8px;">
        <button id="wb-next-tbd" type="button" class="wb-ghost-btn" style="flex:1">Jump Next TBD &rarr;</button>
      </div>

      <div class="wb-metrics">
        <div class="wb-stat"><span id="wb-stat-words">0</span><label>Words</label></div>
        <div class="wb-stat"><span id="wb-stat-tbd">0</span><label>TBDs Left</label></div>
        <div class="wb-stat"><span id="wb-stat-edits">0</span><label>Edits / Del</label></div>
        <div class="wb-stat"><span id="wb-stat-notes">0</span><label>Open Notes</label></div>
      </div>

      <div class="wb-tabs">
        <button class="wb-tab active" data-wbtab="outline" type="button">Sections</button>
        <button class="wb-tab" data-wbtab="notes" type="button">Comments</button>
        <button class="wb-tab" data-wbtab="export" type="button">Export / Sync</button>
      </div>

      <div class="wb-body">
        <div id="wb-pane-outline" class="wb-pane active">
          <div class="wb-hint"><strong>Box &rarr; Gemini (Shift+B)</strong>: drag a box over any area to copy a pinpoint prompt or rewrite live with Gemini.<br><strong>Edit (Shift+E)</strong>: edit authors (rename / reorder / ⚙ link / + Author), text, tables, or delete any block/section.</div>
          <div id="wb-sec-list" class="wb-list"></div>
          <div id="wb-deleted-wrap"></div>
        </div>

        <div id="wb-pane-notes" class="wb-pane">
          <div class="wb-form">
            <div class="wb-row">
              <select id="wb-note-sec"></select>
              <select id="wb-note-tag">
                <option value="Rewrite">Rewrite</option>
                <option value="Fill Data">Fill Data</option>
                <option value="Figure">Figure</option>
                <option value="Delete">Delete</option>
                <option value="Check">Check</option>
              </select>
            </div>
            <input id="wb-note-author" type="text" placeholder="Reviewer (e.g. Yintianrun, Kewei, Wenbo...)" />
            <input id="wb-note-quote" type="text" placeholder="Selected quote (optional — highlight text on page)" />
            <textarea id="wb-note-text" rows="3" placeholder="Write revision instruction or comment..."></textarea>
            <button id="wb-add-note" type="button" class="wb-primary-btn" style="width:100%">+ Add Review Note</button>
          </div>
          <div id="wb-notes-list" class="wb-list"></div>
        </div>

        <div id="wb-pane-export" class="wb-pane">
          <div class="wb-export-group">
            <h4>Sync Back to Agent / Co-Authors</h4>
            <p>Copies every author change, inline edit, deleted block/section, and open review note as a structured prompt.</p>
            <button id="wb-copy-prompt" type="button" class="wb-primary-btn" style="width:100%">Copy Revision Prompt</button>
          </div>
          <div class="wb-export-group">
            <h4>Download Clean Files</h4>
            <div class="wb-btn-stack">
              <button id="wb-dl-html" type="button" class="wb-ghost-btn">Download Updated index.html</button>
              <button id="wb-dl-md" type="button" class="wb-ghost-btn">Download Updated BLOG.md</button>
              <button id="wb-dl-json" type="button" class="wb-ghost-btn">Export Workbench JSON</button>
              <label class="wb-ghost-btn wb-file-lbl">Import Workbench JSON<input id="wb-imp-json" type="file" accept="application/json" style="display:none"></label>
              <button id="wb-print-pdf" type="button" class="wb-ghost-btn">Print / Save Clean PDF</button>
            </div>
          </div>
          <div class="wb-export-group danger">
            <h4>Reset Local Workspace</h4>
            <button id="wb-reset-all" type="button" class="wb-danger-btn" style="width:100%">Discard All Local Edits, Authors &amp; Notes</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(drawer);

    document.getElementById('wb-close').addEventListener('click', () => toggleDrawer(false));
    document.getElementById('wb-toggle-edit').addEventListener('click', () => setEditMode(!state.editMode));
    document.getElementById('wb-box-select').addEventListener('click', () => {
      toggleDrawer(false);
      setBoxSelectMode(true);
    });

    let tbdCursor = 0;
    document.getElementById('wb-next-tbd').addEventListener('click', () => {
      const list = countTBDs();
      if (!list.length) { toast('Zero TBDs remaining! Ready to publish.'); return; }
      const el = list[tbdCursor % list.length];
      tbdCursor++;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('wb-pulse');
      setTimeout(() => el.classList.remove('wb-pulse'), 1400);
      if (state.editMode) el.focus();
      toast(`TBD ${((tbdCursor - 1) % list.length) + 1} / ${list.length}`);
    });

    drawer.querySelectorAll('.wb-tab').forEach(btn => {
      btn.addEventListener('click', () => switchWorkbenchTab(btn.dataset.wbtab));
    });

    document.getElementById('wb-add-note').addEventListener('click', () => {
      const secId = document.getElementById('wb-note-sec').value;
      const tag = document.getElementById('wb-note-tag').value;
      const author = (document.getElementById('wb-note-author').value || 'Author').trim();
      const quote = (document.getElementById('wb-note-quote').value || '').trim();
      const text = (document.getElementById('wb-note-text').value || '').trim();
      if (!text) { toast('Please enter a comment first'); return; }
      const secEl = document.getElementById(secId);
      const secTitle = secEl && secEl.querySelector('h2') ? secEl.querySelector('h2').textContent.trim() : secId;
      state.notes.unshift({
        id: 'n_' + Date.now(),
        sectionId: secId,
        sectionTitle: secTitle,
        quote,
        text,
        tag,
        author,
        resolved: false,
        ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
      document.getElementById('wb-note-quote').value = '';
      document.getElementById('wb-note-text').value = '';
      saveState();
      renderDrawer();
      toast('Review comment added');
    });

    document.getElementById('wb-copy-prompt').addEventListener('click', () => {
      navigator.clipboard.writeText(buildRevisionPrompt()).then(() => toast('Copied full revision prompt to clipboard!'));
    });

    document.getElementById('wb-dl-html').addEventListener('click', downloadUpdatedHtml);
    document.getElementById('wb-dl-md').addEventListener('click', downloadUpdatedMarkdown);
    document.getElementById('wb-dl-json').addEventListener('click', () => {
      downloadFile('pyrua-duplex-workbench.json', JSON.stringify({ authors: state.authors, edits: state.edits, deleted: state.deleted, notes: state.notes }, null, 2), 'application/json');
      toast('Exported pyrua-duplex-workbench.json');
    });
    document.getElementById('wb-imp-json').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (Array.isArray(parsed.authors)) state.authors = parsed.authors;
          if (parsed.edits) state.edits = parsed.edits;
          if (parsed.deleted) state.deleted = parsed.deleted;
          if (Array.isArray(parsed.notes)) state.notes = parsed.notes;
          saveState();
          location.reload();
        } catch (err) {
          toast('Invalid workbench JSON file');
        }
      };
      reader.readAsText(f);
    });
    document.getElementById('wb-print-pdf').addEventListener('click', () => {
      const wasClean = state.cleanMode;
      setCleanMode(true);
      setTimeout(() => {
        window.print();
        if (!wasClean) setCleanMode(false);
      }, 120);
    });
    document.getElementById('wb-reset-all').addEventListener('click', () => {
      if (!confirm('Discard all local author edits, text/table edits, deleted blocks, and review notes?')) return;
      localStorage.removeItem(STORAGE_EDITS);
      localStorage.removeItem(STORAGE_DELETED);
      localStorage.removeItem(STORAGE_NOTES);
      localStorage.removeItem(STORAGE_AUTHORS);
      location.reload();
    });

    const secSel = document.getElementById('wb-note-sec');
    secSel.innerHTML = '<option value="top">Hero / Authors / Teaser</option>' +
      getSectionStats().map(s => `<option value="${s.id}">${escapeHtml(s.title)}</option>`).join('');
  }

  function switchWorkbenchTab(name) {
    document.querySelectorAll('.wb-tab').forEach(b => b.classList.toggle('active', b.dataset.wbtab === name));
    document.querySelectorAll('.wb-pane').forEach(p => p.classList.toggle('active', p.id === 'wb-pane-' + name));
  }

  function updateCounters() {
    const stats = getSectionStats();
    const totalWords = stats.reduce((a, b) => a + b.words, 0);
    const totalTbds = countTBDs().length;
    const totalEdits = Object.keys(state.edits).length + Object.keys(state.deleted).length + (authorsChanged() ? 1 : 0);
    const openNotes = state.notes.filter(n => !n.resolved).length;

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    set('wb-stat-words', totalWords);
    set('wb-stat-tbd', totalTbds);
    set('wb-stat-edits', totalEdits);
    set('wb-stat-notes', openNotes);

    const badge = document.getElementById('wb-badge-count');
    if (badge) {
      const total = totalEdits + openNotes;
      badge.textContent = total > 0 ? String(total) : '';
      badge.style.display = total > 0 ? 'inline-flex' : 'none';
    }
  }

  function renderDrawer() {
    updateCounters();
    const stats = getSectionStats();
    const secList = document.getElementById('wb-sec-list');
    if (secList) {
      secList.innerHTML = stats.map(s => `
        <a class="wb-sec-item" href="#${s.id}" style="${s.hidden ? 'opacity:.52' : ''}">
          <div class="wb-sec-name">${escapeHtml(s.title)} ${s.hidden ? '<em>(deleted)</em>' : ''}</div>
          <div class="wb-sec-meta">
            <span>${s.words}w</span>
            ${s.hidden ? `<span class="tag-tbd">Deleted</span>` : (s.tbds ? `<span class="tag-tbd">${s.tbds} TBD</span>` : `<span class="tag-ok">Done</span>`)}
            ${s.mods ? `<span class="tag-mod">${s.mods} edited</span>` : ''}
            ${s.notes ? `<span class="tag-note">${s.notes} note</span>` : ''}
          </div>
        </a>
      `).join('');
    }

    const delWrap = document.getElementById('wb-deleted-wrap');
    const delEntries = Object.entries(state.deleted);
    if (delWrap) {
      if (!delEntries.length) {
        delWrap.innerHTML = '';
      } else {
        delWrap.innerHTML = `<div class="wb-del-section">
          <h4>Deleted Blocks (${delEntries.length})</h4>
          ${delEntries.map(([id, d]) => `
            <div class="wb-del-item">
              <span title="${escapeHtml(d.preview)}"><strong>[${escapeHtml(d.kind)}]</strong> ${escapeHtml(d.preview)}</span>
              <button type="button" data-restore="${escapeHtml(id)}">Restore</button>
            </div>
          `).join('')}
        </div>`;
        delWrap.querySelectorAll('button[data-restore]').forEach(b => {
          b.addEventListener('click', () => restoreBlock(b.dataset.restore));
        });
      }
    }

    const notesList = document.getElementById('wb-notes-list');
    if (notesList) {
      if (!state.notes.length) {
        notesList.innerHTML = '<div class="wb-empty">No review notes yet. Highlight any sentence on the page or use Box &rarr; Gemini.</div>';
      } else {
        notesList.innerHTML = state.notes.map(n => `
          <div class="wb-note-card ${n.resolved ? 'resolved' : ''}">
            <div class="wb-note-top">
              <span class="wb-note-tag">${escapeHtml(n.tag)}</span>
              <span class="wb-note-who">${escapeHtml(n.author)} &middot; ${escapeHtml(n.ts)}</span>
            </div>
            <a class="wb-note-sec" href="#${escapeHtml(n.sectionId)}">&sect; ${escapeHtml(n.sectionTitle)}</a>
            ${n.quote ? `<blockquote class="wb-note-quote">&ldquo;${escapeHtml(n.quote)}&rdquo;</blockquote>` : ''}
            <p class="wb-note-txt">${escapeHtml(n.text)}</p>
            <div class="wb-note-actions">
              <button type="button" data-act="toggle" data-id="${n.id}">${n.resolved ? 'Reopen' : 'Resolve'}</button>
              <button type="button" data-act="del" data-id="${n.id}">Delete</button>
            </div>
          </div>
        `).join('');
        notesList.querySelectorAll('button[data-act]').forEach(b => {
          b.addEventListener('click', () => {
            const id = b.dataset.id;
            if (b.dataset.act === 'toggle') {
              const item = state.notes.find(x => x.id === id);
              if (item) item.resolved = !item.resolved;
            } else {
              state.notes = state.notes.filter(x => x.id !== id);
            }
            saveState();
            renderDrawer();
          });
        });
      }
    }
  }

  function buildRevisionPrompt() {
    const lines = ['# PyRUA-Duplex Blog Revision Request', ''];
    if (authorsChanged() && state.authors) {
      lines.push('## Updated Author List');
      lines.push(state.authors.map(a => `${a.name}${a.sup ? `^${a.sup}` : ''}${a.url ? ` (${a.url})` : ''}`).join(', '));
      lines.push('');
    }
    const delEntries = Object.entries(state.deleted);
    if (delEntries.length) {
      lines.push(`## Deleted Blocks / Sections (${delEntries.length})`);
      delEntries.forEach(([id, d], i) => {
        lines.push(`${i + 1}. DELETE [${d.section} · ${d.kind}]: "${d.preview}"`);
      });
      lines.push('');
    }
    const editEntries = Object.entries(state.edits);
    if (editEntries.length) {
      lines.push(`## Inline Text & Table Edits (${editEntries.length})`);
      editEntries.forEach(([id, e], i) => {
        lines.push(`${i + 1}. [${e.section} · ${e.tag}]`);
        lines.push(`   - Before: ${e.origText}`);
        lines.push(`   - After:  ${e.curText}`);
      });
      lines.push('');
    }
    const openNotes = state.notes.filter(n => !n.resolved);
    if (openNotes.length) {
      lines.push(`## Review Comments (${openNotes.length} open)`);
      openNotes.forEach((n, i) => {
        lines.push(`${i + 1}. [${n.tag} · ${n.sectionTitle} · by ${n.author}] ${n.text}`);
        if (n.quote) lines.push(`   > "${n.quote}"`);
      });
      lines.push('');
    }
    if (!authorsChanged() && !delEntries.length && !editEntries.length && !openNotes.length) {
      lines.push('(No edits, deleted blocks, or open review comments recorded yet.)');
    }
    return lines.join('\n');
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function downloadUpdatedHtml() {
    const wasEditing = state.editMode;
    if (wasEditing) setEditMode(false);
    const clone = document.documentElement.cloneNode(true);
    clone.classList.remove('wb-editing');
    const rm = ['#wb-drawer', '#wb-sel-pop', '#wb-toast', '#wb-block-bar', '#wb-marquee-overlay', '#wb-marquee-rect', '#wb-gemini-modal', '.wb-media-btn', '.wb-deleted', '.au-ctl', '.wb-add-author'];
    rm.forEach(sel => clone.querySelectorAll(sel).forEach(el => el.remove()));
    clone.querySelectorAll('[contenteditable]').forEach(el => {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.classList.remove('wb-modified', 'wb-pulse', 'wb-box-hit');
    });
    downloadFile('index.html', '<!doctype html>\n' + clone.outerHTML, 'text/html;charset=utf-8');
    if (wasEditing) setEditMode(true);
    toast('Downloaded updated index.html');
  }

  function downloadUpdatedMarkdown() {
    const out = [];
    const h1 = document.querySelector('.hero h1');
    if (h1 && !h1.closest('.wb-deleted')) out.push(`# ${h1.textContent.trim()}\n`);
    if (state.authors) {
      out.push(`**Authors:** ${state.authors.map(a => `${a.name}${a.sup || ''}`).join(', ')}\n`);
    }
    document.querySelectorAll('main section[id]:not(.wb-deleted)').forEach(sec => {
      const h2 = sec.querySelector('h2');
      if (h2) out.push(`\n## ${h2.textContent.trim()}\n`);
      sec.childNodes.forEach(node => {
        if (node.nodeType !== 1 || node.classList.contains('wb-deleted')) return;
        const tag = node.tagName;
        if (tag === 'H3') out.push(`\n### ${node.textContent.trim()}\n`);
        else if (tag === 'P') out.push(`${node.textContent.trim()}\n`);
        else if (tag === 'OL' || tag === 'UL') {
          let i = 1;
          node.querySelectorAll('li:not(.wb-deleted)').forEach(li => {
            out.push(`${tag === 'OL' ? (i++) + '.' : '-'} ${li.textContent.trim()}`);
          });
          out.push('');
        } else if (node.classList.contains('tbl-wrap')) {
          const rows = Array.from(node.querySelectorAll('tr:not(.wb-deleted)'));
          rows.forEach((tr, ri) => {
            const cells = Array.from(tr.children).map(c => c.textContent.trim().replace(/\|/g, '\\|'));
            out.push('| ' + cells.join(' | ') + ' |');
            if (ri === 0) out.push('| ' + cells.map(() => '---').join(' | ') + ' |');
          });
          out.push('');
        }
      });
    });
    downloadFile('BLOG.md', out.join('\n'), 'text/markdown;charset=utf-8');
    toast('Downloaded updated BLOG.md');
  }

  window.addEventListener('DOMContentLoaded', () => {
    loadState();
    initAuthors();
    tagElements();
    buildWorkbenchUI();
    setupBlockBar();
    setupBoxSelectToGemini();
    setupSelectionAnnotator();
    setupMediaSwapper();
    updateCounters();

    const wbBtn = document.getElementById('wb-top-btn');
    if (wbBtn) wbBtn.addEventListener('click', () => toggleDrawer());

    const topEditBtn = document.getElementById('top-edit-btn');
    if (topEditBtn) topEditBtn.addEventListener('click', () => setEditMode(!state.editMode));

    const boxBtn = document.getElementById('top-box-btn');
    if (boxBtn) boxBtn.addEventListener('click', () => setBoxSelectMode(!state.boxSelectMode));

    const cleanBtn = document.getElementById('togglePreview');
    if (cleanBtn) cleanBtn.addEventListener('click', () => setCleanMode(!state.cleanMode));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (state.boxSelectMode) setBoxSelectMode(false);
        else closeGeminiModal();
        return;
      }
      if (e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
      if (e.shiftKey && e.key.toLowerCase() === 'w') toggleDrawer();
      if (e.shiftKey && e.key.toLowerCase() === 'e') setEditMode(!state.editMode);
      if (e.shiftKey && e.key.toLowerCase() === 'b') setBoxSelectMode(!state.boxSelectMode);
    });
  });
})();
