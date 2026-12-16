/* PyRUA-Duplex Paper Workbench & Inline Editing Toolkit (Zero-Dependency Client-Side) */
(function () {
  'use strict';

  const STORAGE_EDITS   = 'pyrua_duplex_wb_edits_v1';
  const STORAGE_DELETED = 'pyrua_duplex_wb_deleted_v1';
  const STORAGE_NOTES   = 'pyrua_duplex_wb_notes_v1';
  const STORAGE_META    = 'pyrua_duplex_wb_meta_v1';

  const state = {
    editMode: false,
    drawerOpen: false,
    cleanMode: false,
    edits: {},    // { editId: { original, current, origText, curText, section, tag } }
    deleted: {},  // { delId: { label, section, tag, preview } }
    notes: [],    // [ { id, sectionId, sectionTitle, quote, text, tag, author, resolved, ts } ]
    lastDeletedId: null,
    mediaCount: 0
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
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_EDITS, JSON.stringify(state.edits));
      localStorage.setItem(STORAGE_DELETED, JSON.stringify(state.deleted));
      localStorage.setItem(STORAGE_NOTES, JSON.stringify(state.notes));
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
    el._t = setTimeout(() => el.classList.remove('show'), opts && opts.undoId ? 4800 : 2400);
  }

  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || '').trim();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  // Assign stable IDs to editable text elements AND deletable structural blocks
  function tagElements() {
    const editSelectors = [
      '.hero-header h1',
      '.hero-sub',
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
      if (el.closest('#wb-drawer') || el.querySelector('pre')) return;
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

    // Deletable structural blocks (cards, callouts, rows, figures, paragraphs, list items, whole sections)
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
      '.hero-sub'
    ];
    let didx = 0;
    document.querySelectorAll(delSelectors.join(', ')).forEach(el => {
      if (el.closest('#wb-drawer')) return;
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
        : el.tagName.toLowerCase();
      const delId = `del_${secId}_${kind}_${didx++}`;
      el.dataset.wbDelId = delId;
      el.dataset.wbDelKind = kind;
      if (state.deleted[delId]) {
        el.classList.add('wb-deleted');
      }
    });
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
    state.lastDeletedId = delId;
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
      // If it was an emptied paragraph, restore its original text too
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

  // Floating per-block action bar (Delete Block / Delete Parent Card or Row / Delete Section / Revert)
  let blockBar = null;
  let activeEditTarget = null;
  let activeBlockTarget = null;

  function setupBlockBar() {
    blockBar = document.createElement('div');
    blockBar.id = 'wb-block-bar';
    document.body.appendChild(blockBar);
    blockBar.addEventListener('mousedown', (e) => e.preventDefault());

    function showForTarget(target) {
      if (!state.editMode || state.cleanMode || !target) return;
      if (target.closest('#wb-drawer') || target.closest('#wb-block-bar')) return;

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
      const bw = blockBar.offsetWidth || 200;
      const left = Math.min(window.innerWidth - bw - 12, Math.max(12, rect.right - bw));
      const top = Math.max(66, rect.top - 36);
      blockBar.style.left = left + 'px';
      blockBar.style.top = top + 'px';
    }

    document.addEventListener('focusin', (e) => showForTarget(e.target));
    document.addEventListener('mouseover', (e) => {
      if (!state.editMode) return;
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

  // Auto-delete cleanly when user empties a block and hits Backspace or clicks away!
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
    toast(state.editMode ? 'Edit ON — click text to edit, or use Delete Block / Delete Section bar' : 'Edit OFF (changes auto-saved locally)');
  }

  function setCleanMode(on) {
    state.cleanMode = !!on;
    if (state.cleanMode && state.editMode) setEditMode(false);
    if (state.cleanMode && state.drawerOpen) toggleDrawer(false);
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
      if (state.cleanMode) { pop.style.display = 'none'; return; }
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : '';
        if (!text || text.length < 3 || (sel.anchorNode && sel.anchorNode.parentElement && sel.anchorNode.parentElement.closest('#wb-drawer'))) {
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
      state.mediaCount++;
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
          <div class="wb-sub">Live editing, block delete/restore &amp; co-author review</div>
        </div>
        <button id="wb-close" type="button" class="wb-icon-btn" title="Close">&times;</button>
      </div>

      <div class="wb-quickbar">
        <button id="wb-toggle-edit" type="button" class="wb-primary-btn">Edit Text &amp; Tables</button>
        <button id="wb-next-tbd" type="button" class="wb-ghost-btn">Next TBD &rarr;</button>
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
          <div class="wb-hint">In <strong>Edit Mode</strong>, hover or click any paragraph, card, row, or section to <strong>Delete</strong> it cleanly (or hit Backspace on an empty line). Deleted blocks can be restored below anytime.</div>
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
            <p>Copies every inline text/table edit, deleted block/section, and open review note as a crisp prompt you can paste right back into chat.</p>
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
            <button id="wb-reset-all" type="button" class="wb-danger-btn" style="width:100%">Discard All Local Edits, Deletions &amp; Notes</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(drawer);

    document.getElementById('wb-close').addEventListener('click', () => toggleDrawer(false));
    document.getElementById('wb-toggle-edit').addEventListener('click', () => setEditMode(!state.editMode));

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
      const prompt = buildRevisionPrompt();
      navigator.clipboard.writeText(prompt).then(() => toast('Copied revision prompt to clipboard!'));
    });

    document.getElementById('wb-dl-html').addEventListener('click', downloadUpdatedHtml);
    document.getElementById('wb-dl-md').addEventListener('click', downloadUpdatedMarkdown);
    document.getElementById('wb-dl-json').addEventListener('click', () => {
      downloadFile('pyrua-duplex-workbench.json', JSON.stringify({ edits: state.edits, deleted: state.deleted, notes: state.notes }, null, 2), 'application/json');
      toast('Exported pyrua-duplex-workbench.json');
    });
    document.getElementById('wb-imp-json').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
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
      if (!confirm('Discard all local text/table edits, deleted blocks, and review notes in this browser?')) return;
      localStorage.removeItem(STORAGE_EDITS);
      localStorage.removeItem(STORAGE_DELETED);
      localStorage.removeItem(STORAGE_NOTES);
      location.reload();
    });

    const secSel = document.getElementById('wb-note-sec');
    secSel.innerHTML = '<option value="top">Hero / Teaser</option>' +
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
    const totalEdits = Object.keys(state.edits).length + Object.keys(state.deleted).length;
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
        notesList.innerHTML = '<div class="wb-empty">No review notes yet. Highlight any sentence on the page or add a note above.</div>';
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
    if (!delEntries.length && !editEntries.length && !openNotes.length) {
      lines.push('(No inline edits, deleted blocks, or open review comments recorded yet.)');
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
    const clone = document.documentElement.cloneNode(true);
    clone.classList.remove('wb-editing');
    const rm = ['#wb-drawer', '#wb-sel-pop', '#wb-toast', '#wb-block-bar', '.wb-media-btn', '.wb-deleted'];
    rm.forEach(sel => clone.querySelectorAll(sel).forEach(el => el.remove()));
    clone.querySelectorAll('[contenteditable]').forEach(el => {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.classList.remove('wb-modified', 'wb-pulse');
    });
    downloadFile('index.html', '<!doctype html>\n' + clone.outerHTML, 'text/html;charset=utf-8');
    toast('Downloaded updated index.html (with deletions applied)');
  }

  function downloadUpdatedMarkdown() {
    const out = [];
    const h1 = document.querySelector('.hero h1');
    if (h1 && !h1.closest('.wb-deleted')) out.push(`# ${h1.textContent.trim()}\n`);
    const auth = document.querySelector('.hero-authors');
    if (auth) out.push(`**Authors:** ${auth.textContent.replace(/\s+/g, ' ').trim()}\n`);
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
    toast('Downloaded updated BLOG.md (with deletions applied)');
  }

  window.addEventListener('DOMContentLoaded', () => {
    loadState();
    tagElements();
    buildWorkbenchUI();
    setupBlockBar();
    setupSelectionAnnotator();
    setupMediaSwapper();
    updateCounters();

    const wbBtn = document.getElementById('wb-top-btn');
    if (wbBtn) wbBtn.addEventListener('click', () => toggleDrawer());

    const topEditBtn = document.getElementById('top-edit-btn');
    if (topEditBtn) topEditBtn.addEventListener('click', () => setEditMode(!state.editMode));

    const cleanBtn = document.getElementById('togglePreview');
    if (cleanBtn) cleanBtn.addEventListener('click', () => setCleanMode(!state.cleanMode));

    document.addEventListener('keydown', (e) => {
      if (e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
      if (e.shiftKey && e.key.toLowerCase() === 'w') toggleDrawer();
      if (e.shiftKey && e.key.toLowerCase() === 'e') setEditMode(!state.editMode);
    });
  });
})();
