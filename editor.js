function startWorkbench(paper){
  'use strict';
  const {state:s,byline,bind,restore,nodes,download,original}=paper;
  const $=(q,r=document)=>r.querySelector(q), $$=(q,r=document)=>[...r.querySelectorAll(q)];
  const el=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  };
  const button=(text,run,cls='')=>{
    const b=el('button',text,cls); b.type='button';b.onclick=run;return b;
  };
  const bar=el('div',undefined,'ed-bar');
  bar.innerHTML=`<div class="ed-inner">
    <button data-op="edit" title="Toggle inline editing (Shift+E)">Edit</button>
    <button data-op="authors">Authors</button>
    <button data-op="comment" title="Pin a comment to a paragraph or figure">Comment</button>
    <span class="ed-undo"><button data-op="undo" aria-label="Undo" title="Undo">↶</button><button data-op="redo" aria-label="Redo" title="Redo">↷</button></span>
    <span id="ed-status" role="status">Local draft</span>
    <button data-op="outline" title="Sections and comments (Shift+W)">Workbench</button>
    <button data-op="export" class="ed-accent">Export</button>
    <button data-op="clean">Clean view</button>
  </div>`;
  const drawer=el('aside',undefined,'ed-panel');
  drawer.setAttribute('aria-label','Paper workbench');
  drawer.hidden=true;
  drawer.innerHTML=`<div class="ed-panel-head"><strong>Paper workbench</strong><button aria-label="Close workbench">×</button></div>
    <div class="ed-tabs"></div><div class="ed-main"></div>`;
  const resume=button('Edit draft',()=>clean(false),'ed-resume');
  const tools=el('div',undefined,'ed-tools');
  tools.innerHTML=`<button data-act="bold" aria-label="Bold"><b>B</b></button><button data-act="italic" aria-label="Italic"><i>I</i></button>
    <button data-act="link">Link</button><button data-act="add">Insert</button><button data-act="note">Note</button><button data-act="hide">Remove</button>`;
  resume.hidden=tools.hidden=true;
  const toast=el('div','','ed-toast');toast.hidden=true;toast.setAttribute('role','status');
  document.body.prepend(bar);document.body.append(drawer,resume,tools,toast);
  const main=$('.ed-main',drawer), status=$('#ed-status'), op=k=>$('[data-op="'+k+'"]',bar);
  const stack=[],future=[];
  let active=true,cleaning=false,pointing=false,target=null,panel='',typing='',timestamp=0,noticeTimeout,highlighted;
  const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
  function notify(text){
    clearTimeout(noticeTimeout);toast.textContent=text;toast.hidden=false;
    noticeTimeout=setTimeout(()=>toast.hidden=true,3200);
  }
  function historyState(){
    op('undo').disabled=!stack.length;op('redo').disabled=!future.length;
    const cnt=s.notes.filter(n=>!n.done).length;
    op('comment').textContent='Comment'+(cnt?' ('+cnt+')':'');
  }
  function store(){
    try{
      localStorage.setItem(paper.key,JSON.stringify(s));
      status.textContent='Saved locally';
    }catch{
      status.textContent='Export to save';
      notify('Browser storage is unavailable or full. Export an editable copy to keep this draft.');
    }
    historyState();
  }
  function snapshot(){
    return {...s,changes:{...s.changes},citation:{...s.citation},authors:s.authors.map(a=>({...a})),extra:s.extra.slice(),films:s.films.map(f=>({...f})),notes:s.notes.map(a=>({...a})),hidden:s.hidden.slice()};
  }
  function before(group=''){
    if(!group||typing!==group||Date.now()-timestamp>1400){
      stack.push(snapshot());if(stack.length>100)stack.shift();
    }
    typing=group;timestamp=Date.now();future.length=0;
  }
  function updatePlots(){document.dispatchEvent(new CustomEvent('refresh-plots'))}
  function render(){
    restore();paper.showFilms();sync();updatePlots();markNotes();target=null;tools.hidden=true;store();
  }
  function undo(redo=false){
    const take=redo?future:stack,send=redo?stack:future;
    if(!take.length)return;
    send.push(snapshot());Object.assign(s,take.pop());typing='';render();
    if(!drawer.hidden)openPanel(panel==='authors'||panel==='notes'?panel:'outline');
  }
  function syncOne(n){
    n.contentEditable=active&&!cleaning&&!pointing?(n.matches('td,.val,pre,#blog-title')?'plaintext-only':'true'):'false';
  }
  document.addEventListener('bind-field',e=>{syncOne(e.detail);markNotes()});
  function sync(){
    document.body.classList.toggle('ed-edit',active&&!cleaning&&!pointing);
    document.body.classList.toggle('ed-pick',pointing);
    document.body.classList.toggle('ed-on',!cleaning);
    document.body.classList.toggle('studio-clean',cleaning);
    op('edit').setAttribute('aria-pressed',String(active&&!pointing));
    op('comment').setAttribute('aria-pressed',String(pointing));
    $$('[data-field]').forEach(syncOne);
    $$('.authors [data-person]').forEach(n=>{
      if(active&&!cleaning){n.tabIndex=0;n.title='Edit author'}
      else {n.removeAttribute('tabindex');n.removeAttribute('title')}
    });
    $('#real').hidden=!s.films.length&&cleaning;
    $('.manage-films').hidden=cleaning||!s.films.length;
    $('.film-reserve').hidden=cleaning||!!s.films.length;
    if(cleaning||pointing||!active)tools.hidden=true;
    historyState();
  }
  function close(){
    drawer.hidden=true;panel='';document.body.classList.remove('ed-open');
    if(highlighted)highlighted.classList.remove('ed-mark');
  }
  function clean(value){
    close();pointing=false;cleaning=value;bar.hidden=value;resume.hidden=!value;
    if(!value)active=true;
    sync();
  }
  function toggleEdit(){
    if(cleaning)return clean(false);
    active=!active;pointing=false;sync();
    if(active)notify('Click any paragraph to edit it.');
  }
  function pick(){
    if(pointing){pointing=false;sync();return}
    const selection=getSelection();
    if(selection.toString().trim()&&target?.contains(selection.anchorNode))return annotate(target,selection.toString());
    close();pointing=true;sync();notify('Select text, a figure, or a table cell to leave a comment. Escape cancels.');
  }
  const ops={edit:toggleEdit,authors:()=>openPanel('authors'),outline:()=>openPanel('outline'),comment:pick,undo:()=>undo(),redo:()=>undo(true),export:()=>openPanel('export'),clean:()=>clean(true)};
  Object.entries(ops).forEach(([k,f])=>{op(k).onclick=f;op(k).onmousedown=e=>e.preventDefault()});
  $('.ed-panel-head button',drawer).onclick=close;
  function editAuthor(n){
    openPanel('authors');const input=$$('.ed-person input',drawer)[Number(n.dataset.person)];
    input?.focus();input?.select();
  }
  document.addEventListener('click',e=>{
    if(cleaning||!e.target.closest('article'))return;
    if(pointing){
      const n=e.target.closest('[data-field],figure,.authors,#citation .bib-box');
      if(n){e.preventDefault();e.stopPropagation();annotate(n,getSelection().toString())}
      return;
    }
    if(!active)return;
    const author=e.target.closest('[data-person]');
    if(author){e.preventDefault();editAuthor(author);return}
    if(e.target.closest('[data-field] a'))e.preventDefault();
  },true);
  document.addEventListener('focusin',e=>{
    const n=e.target.closest('[data-field]');
    if(!n||!active||cleaning||pointing){
      if(!e.target.closest('.ed-tools'))tools.hidden=true;
      return;
    }
    target=n;tools.hidden=false;typing='';
    const simple=n.matches('td,.val,pre,#blog-title');
    $$('button',tools).forEach(b=>b.hidden=
        (['link','bold','italic'].includes(b.dataset.act)&&simple)||
        (['hide','add'].includes(b.dataset.act)&&!n.matches('.prose p,.prose h3,.paper-insert figcaption')));
  });
  document.addEventListener('focusout',e=>{
    if(e.target.matches('[data-field]'))setTimeout(()=>{if(!document.activeElement.closest('[data-field],.ed-tools'))tools.hidden=true},60);
  });
  document.addEventListener('paste',e=>{
    if(!e.target.closest('[data-field]'))return;
    e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
  });
  document.addEventListener('drop',e=>{if(e.target.closest('[data-field]'))e.preventDefault()});
  document.addEventListener('beforeinput',e=>{
    if(e.target.closest('[data-field]')&&['insertParagraph','insertLineBreak'].includes(e.inputType)&&e.target.tagName!=='PRE'){
      e.preventDefault();if(e.target.matches('p'))document.execCommand('insertLineBreak');else e.target.blur();
    }
  });
  function capture(n){
    const id=n.dataset.field;
    const html=paper.sanitize(n.innerHTML);
    if(html===(s.changes[id]??original.get(id)))return;
    before(id);
    if(html===original.get(id))delete s.changes[id];else s.changes[id]=html;
    if(n.id==='blog-title')paper.refreshBib();
    if(n.matches('td,.val'))updatePlots();
    store();
  }
  document.addEventListener('input',e=>{const n=e.target.closest('[data-field]');if(n)capture(n)});
  tools.onmousedown=e=>e.preventDefault();
  tools.onclick=e=>{
    const action=e.target.closest('button')?.dataset.act;
    if(!target||!action)return;
    if(action==='add')return openPanel('insert');
    if(action==='note')return annotate(target,getSelection().toString());
    if(action==='hide'){
      before();s.hidden.push(target.dataset.field);render();notify('Block removed. Undo restores it.');return;
    }
    if(action==='link'){
      if(getSelection().isCollapsed)return notify('Select the words you want to link first.');
      const href=prompt('Paste an https:// link or leave blank to remove the link.','https://');
      if(href===null)return;
      if(href&&!paper.url(href))return notify('Use an http or https link.');
      document.execCommand(href?'createLink':'unlink',false,href);
    }else document.execCommand(action,false);
    capture(target);
  };
  document.addEventListener('keydown',e=>{
    const name=e.key.toLowerCase(), typingInput=e.target.closest('input,textarea,[contenteditable=true],[contenteditable=plaintext-only]');
    if(document.getElementById('film-viewer')?.open)return;
    if(e.key==='Escape'){
      if(pointing){pointing=false;sync()}else if(!drawer.hidden)close();else if(cleaning)clean(false);else if(typingInput)e.target.blur();
      return;
    }
    if(e.key==='Enter'&&active&&!cleaning&&e.target.matches('[data-person]')){e.preventDefault();editAuthor(e.target);return}
    if(!cleaning&&(e.metaKey||e.ctrlKey)&&name==='z'&&!e.target.matches('input,textarea')){
      e.preventDefault();undo(e.shiftKey);return;
    }
    if(typingInput||e.ctrlKey||e.metaKey||e.altKey||!e.shiftKey)return;
    if(name==='e')toggleEdit();
    if(name==='w'&&!cleaning)drawer.hidden?openPanel('outline'):close();
  });

  function note(text){main.append(el('p',text,'ed-hint'))}
  function heading(text){main.append(el('h3',text))}
  function input(placeholder,value,oninput,kind='input'){
    const box=el(kind);box.setAttribute('aria-label',placeholder);box.placeholder=placeholder;box.value=value;
    if(oninput)box.oninput=()=>oninput(box.value);
    return box;
  }
  function label(text,box){
    const n=el('label',text,'ed-label');n.append(box);main.append(n);
  }
  function jump(n){
    if(!n)return;
    if(n.tagName==='DETAILS')n.open=true;
    for(let p=n;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    if(innerWidth<930)close();
    if(highlighted)highlighted.classList.remove('ed-mark');
    highlighted=n;n.classList.add('ed-mark');
    n.scrollIntoView({block:'center',behavior:'instant'});
  }
  function outline(){
    heading('Sections');
    note('Choose a section, then click a title, paragraph, caption or table cell to edit it. Use the text toolbar to insert or remove a block.');
    for(const [id,label] of [['top','Title and byline'],['real','Real robot videos'],['tldr','Opening'],['method'],['sim','Simulation · LIBERO'],['demos'],['results','Simulation results'],['reaction','RT-Bench'],['transfer'],['max','LIBERO-MAX'],['long','LIBERO-Long'],['resources'],['citation']]){
      const n=id==='top'?$('.opening'):document.getElementById(id);
      main.append(button(label||$('h2',n).textContent,()=>id==='real'?openPanel('films'):jump(n),'ed-list'));
    }
    heading('Draft');
    const count=Object.keys(s.changes).length+s.hidden.length+s.extra.length;
    note(count+' block edits · '+s.authors.length+' authors · '+s.notes.length+' comments');
    const actions=el('div',undefined,'ed-actions');
    actions.append(button('Undo',()=>undo()),button('Redo',()=>undo(true)),button('Add block',()=>openPanel('insert')));
    main.append(actions);
    main.append(button('Reset local draft',()=>{
      if(confirm('Restore the starting article, byline and comments? You can undo this reset.')){
        before();Object.assign(s,structuredClone(paper.initial));render();openPanel('outline');
      }
    },'ed-subtle'));
  }
  function authorPanel(){
    heading('Author order');
    note('Use given name followed by family name. Editing or reordering a name also updates the Duplex BibTeX.');
    s.authors.forEach((a,i)=>{
      const row=el('div',undefined,'ed-person');
      const name=input('Author '+(i+1),a.name,value=>{
        if(!value.trim()){name.setCustomValidity('Enter a name');return}
        name.setCustomValidity('');before('name'+i);a.name=value.trim();byline();sync();store();
      });
      name.onblur=()=>name.value=a.name;
      function move(step){
        before();s.authors.splice(i,1);s.authors.splice(i+step,0,a);
        byline();sync();store();openPanel('authors');
        $$('.ed-person input',drawer)[i+step]?.focus();
      }
      const back=button('↑',()=>move(-1)),next=button('↓',()=>move(1));
      back.title='Move '+a.name+' up';next.title='Move '+a.name+' down';
      back.setAttribute('aria-label',back.title);next.setAttribute('aria-label',next.title);back.disabled=i===0;next.disabled=i===s.authors.length-1;
      const more=button('•••',()=>{
        openPanel('person',i);
      });more.title='Edit link and role for '+a.name;more.setAttribute('aria-label',more.title);
      row.append(el('span',String(i+1)),name,back,next,more);main.append(row);
    });
    main.append(button('Add author',()=>openPanel('person',-1),'ed-primary'));
    heading('Citation details');
    note('The blog title and author list are linked to the first BibTeX entry.');
    for(const [field,desc] of [['id','Citation key'],['year','Year'],['note','Publication note'],['url','Public URL (optional)']]){
      const f=input(desc,s.citation[field],v=>{
        v=v.trim();
        const ok=field==='id'?/^[a-zA-Z0-9._:-]+$/.test(v):field==='year'?/^\d{4}$/.test(v):field==='url'?(!v||!!paper.url(v)):true;
        f.setCustomValidity(ok?'':'Enter a valid value');
        if(!ok)return;
        before('citation'+field);s.citation[field]=v;paper.refreshBib();store();
      });
      f.onblur=()=>{f.value=s.citation[field];f.setCustomValidity('')};
      label(desc,f);
    }
    main.append(button('View citation',()=>jump($('#citation')),'ed-list'));
  }
  function person(i){
    const a=s.authors[i]||{name:'',url:'',corresponding:false};
    heading(i<0?'Add author':a.name);
    const name=input('Full name',a.name),url=input('https://',a.url),cor=el('input');
    cor.type='checkbox';cor.checked=a.corresponding;
    const equal=el('input');equal.type='checkbox';equal.checked=!!a.equal;
    label('Full name',name);label('Homepage (optional)',url);
    const shared=el('label','Equal contribution','ed-check');shared.prepend(equal);main.append(shared);
    const who=el('label','Corresponding author','ed-check');who.prepend(cor);main.append(who);
    function finish(){byline();sync();store();openPanel('authors')}
    main.append(button('Save author',()=>{
      if(!name.value.trim())return notify('Enter a name.');
      if(url.value.trim()&&!paper.url(url.value.trim()))return notify('Use an http or https link.');
      before();const data={name:name.value.trim(),url:url.value.trim(),equal:equal.checked,corresponding:cor.checked};
      if(i>=0)s.authors[i]=data;else s.authors.push(data);
      finish();
    },'ed-primary'));
    if(i>=0&&s.authors.length>1)main.append(button('Remove author',()=>{
      before();s.authors.splice(i,1);finish();
    },'ed-subtle'));
    main.append(button('Back to authors',()=>openPanel('authors'),'ed-subtle'));
    name.focus();
  }
  // Existing comments refer to the ordinal of each figure before the architecture was added.
  const originalFigures=()=>$$('article figure:not(#architecture)');
  function anchor(n){
    if(n?.id==='architecture')return 'architecture';
    if(n?.dataset.field)return n.dataset.field;
    if(n?.matches('figure'))return 'figure-'+originalFigures().indexOf(n);
    if(n?.matches('.authors'))return 'byline';
    return 'citation';
  }
  function find(id){
    if(id==='architecture')return $('#architecture');
    if(id==='byline')return $('.authors');
    if(id==='citation')return $('#citation');
    if(id.startsWith('figure-'))return originalFigures()[Number(id.slice(7))];
    return nodes.get(id);
  }
  function markNotes(){
    $$('.ed-noted').forEach(n=>n.classList.remove('ed-noted'));
    s.notes.filter(note=>!note.done).forEach(note=>{
      const n=find(note.id);
      if(n&&(!n.dataset.field||n.dataset.field===note.id))n.classList.add('ed-noted');
    });
  }
  function annotate(n,selection){
    pointing=false;sync();tools.hidden=true;
    const quote=(selection.trim()||n.innerText||n.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ').slice(0,180);
    openPanel('annotate',{id:anchor(n),quote});
  }
  function comments(context){
    heading(context?'New comment':'Review notes');
    if(context){
      main.append(el('blockquote',context.quote));
      const box=input('Write a comment…','',null,'textarea');
      main.append(box,button('Save comment',()=>{
        if(!box.value.trim())return;
        before();s.notes.unshift({...context,text:box.value.trim(),done:false});store();markNotes();openPanel('notes');
      },'ed-primary'));box.focus();
    }else{
      note('Notes stay in this browser and editable exports. A clean HTML export omits them.');
      main.append(button('Select a block to comment',pick,'ed-primary'));
    }
    if(s.notes.length)main.append(button('Download notes',()=>download(JSON.stringify(s.notes,null,2),'review-notes.json','application/json'),'ed-subtle'));
    for(const n of s.notes){
      const row=el('div',undefined,'ed-note'+(n.done?' is-done':''));
      const b=button(n.quote,()=>{
        const node=find(n.id);
        if(!node||node.hidden||node.dataset.field&&node.dataset.field!==n.id)return notify('Open the matching replay or metric to view this note.');
        jump(node);
      },'ed-quote');
      const action=el('div',undefined,'ed-actions');
      action.append(button(n.done?'Reopen':'Resolve',()=>{before();n.done=!n.done;store();markNotes();openPanel('notes')}),
        button('Delete',()=>{before();s.notes.splice(s.notes.indexOf(n),1);store();markNotes();openPanel('notes')}));
      row.append(b,el('p',n.text),action);main.append(row);
    }
  }
  function insert(){
    const n=target?.matches('.prose p,.prose h3,.paper-insert figcaption')?target:$('#tldr p:last-child');
    heading('Insert after');main.append(el('blockquote',n.innerText.slice(0,140)));
    const value=input('New text or caption','',null,'textarea');
    const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm';
    main.append(value);
    function add(type,media){
      const id='added-'+uid(),label=value.value.trim();
      if(!label&&!media)return notify('Enter the new text first.');
      before();s.extra.push({id,after:n.dataset.field,label,type,media});render();close();
      const inserted=nodes.get(id);jump(inserted);inserted.focus();
    }
    const actions=el('div',undefined,'ed-actions');
    actions.append(button('Add paragraph',()=>add('paragraph')),button('Add heading',()=>add('heading')));main.append(actions);
    heading('Local media');note('Use the text above as a caption. Large media can exceed browser storage. Export an editable copy after adding a file.');
    main.append(file,button('Insert image or video',()=>{
      const f=file.files[0];if(!f)return notify('Choose an image or video.');
      if(!/^(image\/(png|jpeg|webp|gif)|video\/(mp4|webm))$/.test(f.type))return notify('Unsupported file type.');
      const r=new FileReader();r.onload=()=>add('media',r.result);r.readAsDataURL(f);
    },'ed-primary'));
  }

  function filmPanel(){
    heading('Real robot videos');
    note('Arrange up to four recordings. Select a title here to bring it to the front of the gallery.');
    const entry=(replace=-1)=>{
      const picker=el('input');picker.type='file';picker.multiple=replace<0;
      picker.accept='video/mp4,video/webm';picker.hidden=true;
      const b=button(replace<0?'Choose videos':'Replace',()=>picker.click(),replace<0?'ed-primary':'');
      picker.onchange=async()=>{
        const list=[...picker.files];
        if(!list.length)return;
        if(replace<0&&s.films.length+list.length>4)return notify('Choose up to four videos in total.');
        if(list.some(f=>!['video/mp4','video/webm'].includes(f.type)))return notify('Choose MP4 or WebM video files.');
        b.disabled=true;b.textContent='Saving…';
        const added=[];
        let durable=true;
        for(const f of list){
          const id=uid();
          const saved=await paper.cacheFilm(id,f);durable=durable&&saved;
          added.push({id,label:'Demo '+(s.films.length+added.length+1),caption:'',size:f.size});
        }
        before();
        if(replace>=0&&s.films[replace])s.films[replace]={...s.films[replace],asset:null,cues:[],duration:null,id:added[0].id,size:added[0].size};
        else s.films.push(...added);
        store();paper.showFilms(added[0].id);sync();
        openPanel('films');jump($('#real'));
        if(!durable)notify('This browser cannot persist the video. Export editable HTML before closing the tab.');
      };
      main.append(picker);return b;
    };
    if(s.films.length<4)main.append(entry());
    note('MP4 (H.264) or WebM. The files stay in this browser and travel with exported HTML.');
    s.films.forEach((item,i)=>{
      const row=el('div',undefined,'ed-film');
      row.append(button('Show clip '+(i+1)+' · '+(item.size/1e6).toFixed(1)+' MB',()=>{
        paper.showFilms(item.id);jump($('#real'));
      },'ed-list'));
      const name=input('Video title '+(i+1),item.label,v=>{
        if(!v.trim())return;
        before('film-name'+i);item.label=v.trim();paper.showFilms();store();
      });name.onblur=()=>name.value=item.label;
      const cap=input('Caption, task and playback speed',item.caption,v=>{
        before('film-text'+i);item.caption=v;paper.showFilms();store();
      },'textarea');
      const actions=el('div',undefined,'ed-actions');
      if(i>0)actions.append(button('Move up',()=>{
        before();s.films.splice(i,1);s.films.splice(i-1,0,item);
        paper.showFilms(item.id);store();openPanel('films');
      }));
      actions.append(entry(i),button('Remove',()=>{
        before();s.films.splice(i,1);paper.showFilms();store();sync();openPanel('films');
      }));
      row.append(name,cap,actions);main.append(row);
    });
    if(s.films.length)main.append(button('View on page',()=>{close();jump($('#real'))},'ed-list'));
  }

  function markdown(){
    const lines=['# '+$('#blog-title').textContent,$('.standfirst').textContent,s.authors.map(a=>(a.url?'['+a.name+']('+a.url+')':a.name)+(a.equal?'<sup>&#42;</sup>':'')+(a.corresponding?'†':'')).join(', ')];
    if(s.authors.some(a=>a.equal))lines.push('<sup>&#42;</sup> Equal contribution');
    if(s.authors.some(a=>a.corresponding))lines.push('† Corresponding author');
    for(const n of $$('article h2,article h3,.prose p,article figcaption,article pre,article summary,article table')){
      if(n.closest('[hidden]')||(n.closest('#real')&&!s.films.length))continue;
      if(n.closest('#real')){lines.push('## '+n.textContent,...s.films.map(f=>f.label+' — '+f.caption));continue;}
      if(n.closest('#architecture')){
        lines.push('!['+$('#arch-heading').textContent+']('+$('#architecture').dataset.vector+')',
          ...$$('.arch-notes [data-copy]').filter(x=>!x.hidden).map(x=>x.textContent));
        continue;
      }
      if(n.tagName==='TABLE'){
        const rows=$$('tr',n).map(tr=>'| '+$$('th,td',tr).map(c=>c.innerText.replaceAll('\n',' ')).join(' | ')+' |');
        rows.splice(1,0,'| --- | --- | --- |');lines.push(rows.join('\n'));continue;
      }
      const c=n.cloneNode(true);
      for(const [sel,br] of [['strong','**'],['b','**'],['em','*'],['i','*'],['code','`']])$$(sel,c).forEach(k=>k.replaceWith(br+k.textContent+br));
      $$('a',c).forEach(k=>k.replaceWith('['+k.textContent+']('+k.href+')'));
      let t=c.textContent;
      if(n.matches('pre'))t='```'+(n.closest('#citation')?'bibtex':'bash')+'\n'+t+'\n```';
      if(n.matches('h2'))t='## '+t;
      if(n.matches('h3,summary'))t='### '+t;
      lines.push(t);
    }
    lines.push('## Simulation data', ...Array.from(document.querySelectorAll('#resources .data-links [download]')).map(n=>'['+n.textContent+'](https://dagroup-pku.github.io/pyrua-duplex/data/'+n.getAttribute('download')+')'));
    download(lines.join('\n\n')+'\n','PyRUA-Duplex.md','text/markdown;charset=utf-8');
  }
  async function portable(editable,b){
    const title=b.textContent;b.disabled=true;
    try{
      const root=paper.template.cloneNode(true);
      // Public pages use cacheable files. Embed those files only for portable exports.
      async function embed(url){
        const response=await fetch(url);
        if(!response.ok)throw Error('Missing '+url);
        const blob=await response.blob();
        return new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
          reader.readAsDataURL(blob);
        });
      }
      const style=root.querySelector('style');
      if(style?.textContent.includes('assets/Inter.woff2')){
        const font=await embed('assets/Inter.woff2');
        style.textContent=style.textContent.replace('assets/Inter.woff2',font);
        root.querySelector('link[rel="preload"][as="font"]')?.remove();
      }
      root.querySelectorAll('meta[name="google-site-verification"],script[type="application/ld+json"],link[rel="sitemap"]').forEach(n=>n.remove());
      root.querySelector('meta[name="robots"]').content='noindex,follow';
      const user={...snapshot(),edition:uid()};
      if(!editable){
        delete user.notes;
        qRemove('#workbench-script');qRemove('#workbench-style');
      }
      function qRemove(sel){root.querySelector(sel)?.remove()}
      root.querySelector('#article-state').textContent=JSON.stringify(user).replaceAll('<','\\u003c');
      root.querySelector('title').textContent=document.title.replace(/ · Editor$/,'');
      const names=$$('.player').flatMap(n=>n.dataset.scenes.split(' '));
      for(const [i,key] of names.entries()){
        b.textContent='Packing replay '+(i+1)+' of '+names.length+'…';
        for(const ext of ['jpg','mp4']){
          const id='pack-'+key+'-'+ext;
          if(root.querySelector('#'+id))continue;
          const response=await fetch('assets/'+key+'.'+ext);
          if(!response.ok)throw Error('Missing '+key);
          const blob=await response.blob();
          const content=await new Promise((resolve,reject)=>{
            const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
            reader.onerror=reject;reader.readAsDataURL(blob);
          });
          const node=el('script');node.id=id;node.type='application/octet-stream';node.textContent=content;
          root.querySelector('body').append(node);
        }
      }
      root.querySelectorAll('script[id^="robot-video-"]').forEach(n=>n.remove());
      root.querySelectorAll('[id^=real-poster-]').forEach(n=>{if(!user.films.some(f=>'real-poster-'+f.id===n.id))n.remove()});
      for (const clip of user.films) {
        b.textContent='Packing robot videos…';
        const posterId='real-poster-'+clip.id;
        if(clip.asset && /^[a-z0-9-]+$/.test(clip.asset) && !Array.from(root.querySelectorAll('script[id^="real-poster-"]')).some(n=>n.id===posterId)){
          const poster=el('script');poster.id=posterId;poster.type='application/octet-stream';
          poster.textContent=await embed(paper.filmSource(clip.asset,'jpg'));
          root.querySelector('body').append(poster);
        }
        const existing=document.getElementById('robot-video-'+clip.id);
        if(existing){root.querySelector('body').append(existing.cloneNode(true));continue}
        const f=await paper.resolveFilm(clip,true);
        if(!f)throw Error('Missing robot clip');
        const data=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f);
        });
        const node=el('script');node.type='application/octet-stream';node.id='robot-video-'+clip.id;
        node.textContent=data;root.querySelector('body').append(node);
      }
      const html='<!doctype html>\n'+root.outerHTML;
      download(html,'PyRUA-Duplex-'+(editable?'editable':'reader')+'.html','text/html;charset=utf-8');
      notify('Prepared an offline HTML file with all selected media.');
    }catch(error){
      notify(location.protocol==='file:'?'Use the self-contained editor or open this edition through localhost.':'Export failed. Check that all replay files are available.');
    }finally{b.disabled=false;b.textContent=title}
  }
  function outputs(){
    heading('Export the article');
    note('Changes are saved in this browser. Export to keep the article and its videos together offline. Editing here does not change the published site.');
    main.append(button('Editable HTML',e=>portable(true,e.currentTarget),'ed-primary'));
    note('Keeps the workbench, changes and private comments. Use this copy to continue on another computer.');
    main.append(button('Clean HTML',e=>portable(false,e.currentTarget),'ed-primary'));
    note('Reader version without the workbench or comments. Includes the text and table edits.');
    heading('Text and citations');
    main.append(button('Article text · Markdown',markdown,'ed-list'),
      button('Both citations · BibTeX',()=>download(paper.bib('all')+'\n','PyRUA-Duplex.bib','application/x-bibtex'),'ed-list'),
      button('Comments · JSON',()=>download(JSON.stringify(s.notes,null,2),'comments.json','application/json'),'ed-list'));
    note('Markdown includes the current captions and prose. Use HTML to keep interactive figures.');
  }
  function openPanel(name,data){
    panel=name;pointing=false;sync();drawer.hidden=false;document.body.classList.add('ed-open');
    tools.hidden=true;
    const tabs=$('.ed-tabs',drawer);tabs.replaceChildren();
    for(const [id,title] of Object.entries({outline:'Sections',authors:'Authors',films:'Video',notes:'Notes',export:'Export'})){
      const t=button(title,()=>openPanel(id));tabs.append(t);
      t.setAttribute('aria-pressed',String(id===name||name==='person'&&id==='authors'||name==='annotate'&&id==='notes'));
    }
    main.replaceChildren();main.scrollTop=0;
    ({outline,authors:authorPanel,films:filmPanel,notes:comments,annotate:comments,person,insert,export:outputs})[name](data);
  }
  $$('.manage-films, .film-reserve button').forEach(b=>b.onclick=()=>openPanel('films'));
  sync();markNotes();historyState();
  if(location.pathname.endsWith('/')||location.pathname.endsWith('/index.html')){
    clean(true);
    $('footer').append(resume);document.title=document.title.replace(' · Editor','');
  }
  if(!location.hash)status.textContent='Local draft';
  try{if(localStorage.getItem(paper.key))status.textContent='Saved locally'}catch{}
  if(['#citation','#sim','#architecture','#pipeline','#real','#tldr','#results','#reaction','#transfer','#long','#max','#demos','#method','#resources','#transfer'].includes(location.hash))$(location.hash).scrollIntoView({behavior:'instant'});
}
