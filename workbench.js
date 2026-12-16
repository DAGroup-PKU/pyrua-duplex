/* PyRUA-Duplex Paper Workbench & Inline Editing Toolkit (Zero-Dependency Client-Side) */
(function () {
  'use strict';

  const STORAGE_EDITS = 'pyrua_duplex_wb_edits_v1';
  const STORAGE_NOTES = 'pyrua_duplex_wb_notes_v1';
  const STORAGE_META  = 'pyrua_duplex_wb_meta_v1';

  const state = {
    editMode: false,
    drawerOpen: false,
    cleanMode: false,
    edits: {},    // { editId: { original, current, tag, section } }
    notes: [],    // [ { id, sectionId, sectionTitle, quote, text, tag, author, resolved, ts } ]
    mediaCount: 0
  };

  function loadState() {
    try {
      const e = JSON.parse(localStorage.getItem(STORAGE_EDITS) || '{}');
      if (e && typeof e === 'object') state.edits = e;
    } catch (_) {}
    try {
      const n = JSON.parse(localStorage.getItem(STORAGE_NOTES) || '[]');
      if (Array.isArray(n)) state.notes = n;
    } catch (_) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_EDITS, JSON.stringify(state.edits));
      localStorage.setItem(STORAGE_NOTES, JSON.stringify(state.notes));
      localStorage.setItem(STORAGE_META, JSON.stringify({ updatedAt: new Date().toISOString() }));
    } catch (_) {}
  }

  function toast(msg) {
    let el = document.getElementById('wb-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wb-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // Assign stable IDs to all editable blocks & cells in <main> and hero
  function tagEditableElements() {
    const selectors = [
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
    document.querySelectorAll(selectors.join(', ')).forEach(el => {
      if (el.closest('#wb-drawer') || el.closest('.wb-bar') || el.querySelector('pre')) return;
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
  }

  function countTBDs() {
    const matches = [];
    document.querySelectorAll('[data-wb-id]').forEach(el => {
      if (/\bTBD\b/i.test(el.textContent || '')) matches.push(el);
    });
    return matches;
  }

  function getSectionStats() {
    const secs = Array.from(document.querySelectorAll('main section[id]'));
    return secs.map(s => {
      const h2 = s.querySelector('h2');
      const title = h2 ? h2.textContent.trim() : s.id;
      const words = (s.innerText || '').trim().split(/\s+/).filter(Boolean).length;
      const tbds = Array.from(s.querySelectorAll('[data-wb-id]')).filter(el => /\bTBD\b/i.test(el.textContent || '')).length;
      const mods = s.querySelectorAll('.wb-modified').length;
      const notes = state.notes.filter(n => n.sectionId === s.id && !n.resolved).length;
      return { id: s.id, title, words, tbds, mods, notes };
    });
  }

  function setEditMode(on) {
    state.editMode = !!on;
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
    toast(state.editMode ? 'Inline Edit ON — click any text or [TBD] cell to modify' : 'Inline Edit OFF (changes auto-saved locally)');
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

  // Listen for inline edits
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
      // If user replaced TBD with real data, remove dashed red tbd-cell styling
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

  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || '').trim();
  }

  // Floating selection popover: select text anywhere to add a review comment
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
        if (!text || text.length < 3 || sel.anchorNode && sel.anchorNode.parentElement && sel.anchorNode.parentElement.closest('#wb-drawer')) {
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

  // Media slot uploader (swap Teaser, Pipeline, or Real Bi-Franka demo cards locally!)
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
        // Replace placeholder card with live preview image or video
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

    // Attach subtle "Replace Media" button on figure frames & demo placeholders (visible in Edit Mode or hover when Workbench is open)
    document.querySelectorAll('.teaser-card, .fig-frame, .demo-placeholder').forEach((box, idx) => {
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

  // Build Slide-Over Paper Workbench Drawer
  function buildWorkbenchUI() {
    const drawer = document.createElement('aside');
    drawer.id = 'wb-drawer';
    drawer.setAttribute('aria-label', 'Paper Workbench & Editing Tools');
    drawer.innerHTML = `
      <div class="wb-head">
        <div>
          <div class="wb-title">Paper Workbench</div>
          <div class="wb-sub">Live editing, TBD tracker &amp; co-author review</div>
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
        <div class="wb-stat"><span id="wb-stat-edits">0</span><label>Edits</label></div>
        <div class="wb-stat"><span id="wb-stat-notes">0</span><label>Open Notes</label></div>
      </div>

      <div class="wb-tabs">
        <button class="wb-tab active" data-wbtab="outline" type="button">Sections</button>
        <button class="wb-tab" data-wbtab="notes" type="button">Comments</button>
        <button class="wb-tab" data-wbtab="export" type="button">Export / Sync</button>
      </div>

      <div class="wb-body">
        <!-- TAB 1: Section Readiness & TBD Checklist -->
        <div id="wb-pane-outline" class="wb-pane active">
          <div class="wb-hint">Click any section to jump; turn on <strong>Edit Text &amp; Tables</strong> to edit prose or fill <code>TBD</code> cells directly in-page.</div>
          <div id="wb-sec-list" class="wb-list"></div>
        </div>

        <!-- TAB 2: Co-Author Review Comments -->
        <div id="wb-pane-notes" class="wb-pane">
          <div class="wb-form">
            <div class="wb-row">
              <select id="wb-note-sec"></select>
              <select id="wb-note-tag">
                <option value="Rewrite">Rewrite</option>
                <option value="Fill Data">Fill Data</option>
                <option value="Figure">Figure</option>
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

        <!-- TAB 3: Export / Sync / Print -->
        <div id="wb-pane-export" class="wb-pane">
          <div class="wb-export-group">
            <h4>Sync Back to Agent / Co-Authors</h4>
            <p>Copies every inline text/table diff and all open review comments as a crisp prompt you can paste directly into chat or GitHub Issues.</p>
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
            <button id="wb-reset-all" type="button" class="wb-danger-btn" style="width:100%">Discard All Local Edits &amp; Notes</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(drawer);

    // Wire events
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
      downloadFile('pyrua-duplex-workbench.json', JSON.stringify({ edits: state.edits, notes: state.notes }, null, 2), 'application/json');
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
      if (!confirm('Discard all local text/table edits and review comments in this browser?')) return;
      localStorage.removeItem(STORAGE_EDITS);
      localStorage.removeItem(STORAGE_NOTES);
      location.reload();
    });

    // Populate section dropdown
    const secSel = document.getElementById('wb-note-sec');
    secSel.innerHTML = '<option value="top">Hero / Teaser</option>' +
      getSectionStats().map(s => `<option value="${s.id}">${escapeHtml(s.title)}</option>`).join('');
  }

  function switchWorkbenchTab(name) {
    document.querySelectorAll('.wb-tab').forEach(b => b.classList.toggle('active', b.dataset.wbtab === name));
    document.querySelectorAll('.wb-pane').forEach(p => p.classList.toggle('active', p.id === 'wb-pane-' + name));
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function updateCounters() {
    const stats = getSectionStats();
    const totalWords = stats.reduce((a, b) => a + b.words, 0);
    const totalTbds = countTBDs().length;
    const totalEdits = Object.keys(state.edits).length;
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
        <a class="wb-sec-item" href="#${s.id}">
          <div class="wb-sec-name">${escapeHtml(s.title)}</div>
          <div class="wb-sec-meta">
            <span>${s.words}w</span>
            ${s.tbds ? `<span class="tag-tbd">${s.tbds} TBD</span>` : `<span class="tag-ok">Done</span>`}
            ${s.mods ? `<span class="tag-mod">${s.mods} edited</span>` : ''}
            ${s.notes ? `<span class="tag-note">${s.notes} note</span>` : ''}
          </div>
        </a>
      `).join('');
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
    if (!editEntries.length && !openNotes.length) {
      lines.push('(No inline edits or open review comments recorded yet.)');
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
    const rm = ['#wb-drawer', '#wb-sel-pop', '#wb-toast', '.wb-media-btn'];
    rm.forEach(sel => clone.querySelectorAll(sel).forEach(el => el.remove()));
    clone.querySelectorAll('[contenteditable]').forEach(el => {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.classList.remove('wb-modified', 'wb-pulse');
    });
    downloadFile('index.html', '<!doctype html>\n' + clone.outerHTML, 'text/html;charset=utf-8');
    toast('Downloaded updated index.html');
  }

  function downloadUpdatedMarkdown() {
    const out = [];
    const h1 = document.querySelector('.hero h1');
    if (h1) out.push(`# ${h1.textContent.trim()}\n`);
    const sub = document.querySelector('.hero-sub');
    if (sub) out.push(`> ${sub.textContent.trim()}\n`);
    const auth = document.querySelector('.hero-authors');
    if (auth) out.push(`**Authors:** ${auth.textContent.replace(/\s+/g, ' ').trim()}\n`);
    document.querySelectorAll('main section[id]').forEach(sec => {
      const h2 = sec.querySelector('h2');
      if (h2) out.push(`\n## ${h2.textContent.trim()}\n`);
      sec.childNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        const tag = node.tagName;
        if (tag === 'H3') out.push(`\n### ${node.textContent.trim()}\n`);
        else if (tag === 'P') out.push(`${node.textContent.trim()}\n`);
        else if (tag === 'OL' || tag === 'UL') {
          node.querySelectorAll('li').forEach((li, i) => {
            out.push(`${tag === 'OL' ? (i + 1) + '.' : '-'} ${li.textContent.trim()}`);
          });
          out.push('');
        } else if (node.classList.contains('tbl-wrap')) {
          const rows = Array.from(node.querySelectorAll('tr'));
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

  // Boot
  window.addEventListener('DOMContentLoaded', () => {
    loadState();
    tagEditableElements();
    buildWorkbenchUI();
    setupSelectionAnnotator();
    setupMediaSwapper();
    updateCounters();

    const wbBtn = document.getElementById('wb-top-btn');
    if (wbBtn) wbBtn.addEventListener('click', () => toggleDrawer());

    const topEditBtn = document.getElementById('top-edit-btn');
    if (topEditBtn) topEditBtn.addEventListener('click', () => setEditMode(!state.editMode));

    const cleanBtn = document.getElementById('togglePreview');
    if (cleanBtn) cleanBtn.addEventListener('click', () => setCleanMode(!state.cleanMode));

    // Keyboard shortcut: Shift+W opens Workbench, Shift+E toggles Inline Edit
    document.addEventListener('keydown', (e) => {
      if (e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
      if (e.shiftKey && e.key.toLowerCase() === 'w') toggleDrawer();
      if (e.shiftKey && e.key.toLowerCase() === 'e') setEditMode(!state.editMode);
    });
  });
})();
