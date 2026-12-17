// The reader and the editor share one byline, one citation and the same saved overrides.
const paper=(()=>{
  const q=(s,root=document)=>root.querySelector(s);
  const all=(s,root=document)=>Array.from(root.querySelectorAll(s));
  const editor=!!q('#workbench-script');
  const template=editor?document.documentElement.cloneNode(true):null;
  const seed=JSON.parse(q('#article-state').textContent);
  const key='pyrua-duplex:edition:'+(seed.edition||'2026-12-16-v1');
  const defaults={
    changes:{},extra:[],notes:[],hidden:[],films:[],layout:3,
    authors:all('.authors > *').map(n=>({name:n.firstChild.textContent,url:n.getAttribute('href')||'',equal:!!q('sup.equal-star',n),corresponding:!!q('sup:not(.equal-star)',n)})),
    citation:{id:'zhang2026pyruaduplex',year:'2026',note:'Research preview, DAGroup, Peking University',url:'https://dagroup-pku.github.io/pyrua-duplex/'}
  };
  const initial={...defaults,...seed};
  let state=structuredClone(initial);
  if(editor)try{const saved=localStorage.getItem(key);if(saved)state=JSON.parse(saved)}catch{}
  // Keep local edits, dropping only the retired built-in montage.
  state.films=(state.films||[]).filter(f=>f.id!=='franka-franka'||f.asset!=='franka');
  if(state.changes['live-note']?.startsWith('The overview is edited.'))delete state.changes['live-note'];
  // Upgrade older local copies once. Keep a user-ordered list and any links already added.
  if(!state.layout){
    state.films ||= [];
    for(const name of ['Jiayu Huang','Hao Chen']){
      const current=state.authors.find(a=>a.name.trim().toLowerCase()===name.toLowerCase());
      if(current)current.name=name;
      else {
        const last=state.authors.findIndex(a=>a.name.trim().toLowerCase()==='daquan zhou');
        if(last>=0)state.authors.splice(last,0,{name,url:'',corresponding:false});
      }
    }
    state.layout=2;
  }
  // Update the previous published byline without replacing a customized author list.
  if(state.layout===2){
    const norm=a=>a.name.trim().toLowerCase();
    const previous=defaults.authors.filter(a=>norm(a)!=='yufan deng');
    if(state.authors.length===previous.length && state.authors.every((a,i)=>norm(a)===norm(previous[i]))){
      const added=defaults.authors.find(a=>norm(a)==='yufan deng');
      if(added)state.authors.splice(state.authors.length-1,0,{...added});
    }
    for(const a of state.authors){
      if(!a.url && ['ye huang','shukai gong'].includes(norm(a))){
        a.url=defaults.authors.find(b=>norm(a)===norm(b))?.url||'';
      }
    }
    state.layout=3;
  }
  for(const author of state.authors){
    if(author.equal===undefined)author.equal=defaults.authors.some(a=>a.equal && a.name===author.name);
  }
  const url=value=>/^https?:\/\/[^\s]+$/i.test(value||'')?value:'';
  const original=new Map(), nodes=new Map();
  function sanitize(html){
    const host=document.createElement('template');host.innerHTML=html;
    function scrub(src,dst){
      for(const n of src.childNodes){
        if(n.nodeType===3){dst.append(document.createTextNode(n.data));continue}
        if(n.nodeType!==1)continue;
        if(!['STRONG','EM','B','I','U','A','CODE','BR','SUP','SUB','S'].includes(n.tagName)){
          if(['DIV','P'].includes(n.tagName)&&dst.childNodes.length)dst.append(document.createElement('br'));
          scrub(n,dst); continue;
        }
        const item=document.createElement(n.localName);
        if(n.tagName==='A'&&url(n.getAttribute('href')))item.setAttribute('href',n.getAttribute('href'));
        scrub(n,item);dst.append(item);
      }
    }
    const result=document.createElement('div');scrub(host.content,result);return result.innerHTML;
  }
  function bind(id,n){
    n.dataset.field=id;
    if(!original.has(id))original.set(id,n.innerHTML);
    if(Object.hasOwn(state.changes,id))n.innerHTML=sanitize(state.changes[id]);
    nodes.set(id,n);n.hidden=state.hidden.includes(id);
    if(editor)document.dispatchEvent(new CustomEvent('bind-field',{detail:n}));
  }
  const tex=t=>t.replace(/[{}\\]/g,'').replace(/[&%$#_]/g,c=>'\\'+c);
  function refreshBib(){
    const c=state.citation, title=q('#blog-title').textContent.trim()||'PyRUA-Duplex';
    const people=state.authors.map(a=>{
      const parts=tex(a.name.trim()).split(/\s+/);
      return parts.length>1?parts.pop()+', '+parts.join(' '):parts[0];
    });
    const fields=['  title  = {{'+tex(title)+'}}','  author = {'+people.join(' and\n            ')+'}','  year   = {'+c.year+'}'];
    if(c.note)fields.push('  note   = {'+tex(c.note)+'}');
    if(url(c.url))fields.push('  url    = {'+c.url.replace(/[{}\\]/g,'')+'}');
    q('#bib-duplex').textContent='@misc{'+c.id+',\n'+fields.join(',\n')+'\n}';
    document.title=title+' — Real-Time Voice Control for Robots | DAGroup, PKU'+(editor && !document.body.classList.contains('studio-clean')?' · Editor':'');
  }
  function byline(){
    const root=q('.authors');root.replaceChildren();
    let line;
    const perLine=Math.ceil(state.authors.length/2);
    state.authors.forEach((a,i)=>{
      const link=url(a.url),n=document.createElement(link?'a':'span');
      if(link){n.href=link;n.target='_blank';n.rel='noopener';}
      n.textContent=a.name;n.dataset.person=i;
      if(a.equal){const star=document.createElement('sup');star.className='equal-star';star.textContent='*';n.append(star)}
      if(a.corresponding){const sup=document.createElement('sup');sup.textContent='†';n.append(sup)}
      if(i===0||i===perLine){
        line=document.createElement('span');line.className='author-row';root.append(line);
      }
      line.append(n);
    });
    q('.equal-contribution').hidden=!state.authors.some(a=>a.equal);
    q('.corresponding').hidden=!state.authors.some(a=>a.corresponding);
    refreshBib();
  }
  // Stable keys keep draft edits attached to their text when new figures are inserted.
  all('article [data-copy]').forEach(n=>bind(n.dataset.copy,n));
  bind('real-heading',q('#real h2'));
  function restore(){
    all('.paper-insert').forEach(n=>{nodes.delete(q('[data-field]',n)?.dataset.field);n.remove()});
    for(const [id,n] of nodes){
      if(!n.isConnected||n.dataset.field!==id)continue;
      n.innerHTML=Object.hasOwn(state.changes,id)?sanitize(state.changes[id]):original.get(id);
      n.hidden=state.hidden.includes(id);
    }
    for(const x of state.extra){
      const anchor=nodes.get(x.after);
      if(!anchor)continue;
      const box=document.createElement('div');box.className='paper-insert';
      if(x.media&&/^data:(image\/(png|jpeg|gif|webp)|video\/(mp4|webm));base64,/.test(x.media)){
        const m=document.createElement(x.media.startsWith('data:video')?'video':'img');
        m.src=x.media;if(m.tagName==='VIDEO'){m.controls=true;m.playsInline=true}else m.alt=x.label||'';
        box.append(m);
      }
      const t=document.createElement(x.media?'figcaption':x.type==='heading'?'h3':'p');
      t.textContent=x.label||'';box.append(t);
      (anchor.closest('.paper-insert')||anchor).after(box);
      bind(x.id,t);box.hidden=t.hidden;
    }
    byline();
  }
  restore();
  function download(data,name,type='text/plain;charset=utf-8'){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([data],{type}));link.download=name;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }
  function bib(k){return k==='all'?all('#citation pre').map(n=>n.textContent).join('\n\n'):q('#bib-'+k).textContent}
  all('[data-bib]').forEach(b=>b.onclick=()=>download(bib(b.dataset.bib)+'\n','pyrua-'+b.dataset.bib+'.bib','application/x-bibtex'));
  all('[data-cite-copy]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.citeCopy;
    try{await navigator.clipboard.writeText(bib(id));b.textContent='Copied'}
    catch{const range=new Range();range.selectNodeContents(q('#bib-'+id));getSelection().removeAllRanges();getSelection().addRange(range);b.textContent='Selected'}
    setTimeout(()=>b.textContent='Copy BibTeX',1800);
  });
  function asset(k,ext){
    const el=document.getElementById('pack-'+k+'-'+ext);
    if(!el)return 'assets/'+k+'.'+ext;
    return 'data:'+(ext==='jpg'?'image/jpeg':'video/mp4')+';base64,'+el.textContent;
  }
  const cache=new Map();
  let videoURL,selectedID,request=0;
  async function filmDB(id,file){
    return new Promise((resolve,reject)=>{
      const db=indexedDB.open('PyRUA-Duplex-video',1);
      db.onupgradeneeded=()=>db.result.createObjectStore('clips');
      db.onerror=()=>reject(db.error);
      db.onsuccess=()=>{
        const conn=db.result;
        const tx=conn.transaction('clips',file?'readwrite':'readonly');
        const files=tx.objectStore('clips');
        const op=file?files.put(file,id):files.get(id);
        tx.oncomplete=()=>{conn.close();resolve(op.result)};
        tx.onabort=()=>{conn.close();reject(tx.error)};
      };
    });
  }
  async function cacheFilm(id,file){
    cache.set(id,file);
    try{await filmDB(id,file);return true}catch{return false}
  }
  // A stored draft keeps its author edits when bundled videos are remastered.
  for(const film of state.films){
    const original=seed.films.find(i=>i.id===film.id&&i.asset===film.asset&&i.asset);
    if(original)film.size=original.size;
  }
  function filmSource(name,ext){
    const cacheKey=location.protocol==='file:'?'':ext==='jpg'?'?v=orbit-1':'?v=smooth-20261217';
    return 'assets/'+name+'.'+ext+cacheKey;
  }
  async function resolveFilm(clip,forExport=false){
    if(cache.has(clip.id))return cache.get(clip.id);
    const packed=document.getElementById('robot-video-'+clip.id);
    if(packed)return packed.textContent;
    if(clip.asset&&/^[a-z0-9-]+$/.test(clip.asset)){
      const path=filmSource(clip.asset,'mp4');
      if(!forExport)return path;
      const response=await fetch(path);
      if(!response.ok)throw Error('The real robot video is unavailable.');
      const blob=await response.blob();
      if(clip.size!==blob.size)throw Error('The real robot video is incomplete.');
      return blob;
    }
    try{return await filmDB(clip.id)}catch{return null}
  }
  // Posters form the carousel. Only the selected recording loads into the player.
  const filmSection=q('#real'), deck=q('.film-deck'), orbit=q('.orbit'), stage=q('.orbit-stage');
  const viewer=q('#film-viewer'), video=q('#franka-film'), label=q('.film-caption',viewer);
  const captionToggle=q('.caption-toggle',viewer),save=q('.film-file',viewer),badge=q('.film-speed',viewer);
  const choices=q('.film-choices'),cycle=q('.cycle'),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const hardware=new Set(['redirect-live','bimanual','refine','handover']);
  const svg=path=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="'+path+'"/></svg>';
  const play=svg('M6 3.5Q6 2 7.4 2.8L21 11Q22.5 12 21 13L7.4 21.2Q6 22 6 20.5Z');
  const pause=svg('M5 4h5v16H5zM14 4h5v16h-5z');
  const number=i=>String(i).padStart(2,'0');
  let films=[],position=0,english=true,track,auto=!motion.matches,shown=false,hover=false,drag=null,timer;
  const current=()=>films[position];
  function cover(f){
    const embedded=document.getElementById('real-poster-'+f.id);
    return embedded?.textContent || (f.asset&&/^[a-z0-9-]+$/.test(f.asset)?filmSource(f.asset,'jpg'):'');
  }
  function schedule(){
    clearTimeout(timer);
    cycle.innerHTML=auto?pause:play;
    cycle.title=auto?'Pause rotation':'Start rotation';
    cycle.setAttribute('aria-label',cycle.title);
    if(auto&&shown&&!document.hidden&&!viewer.open&&!hover&&!drag&&films.length>1)
      timer=setTimeout(()=>select(position+1,false),6200);
  }
  function select(index,manual=true){
    const n=films.length;
    if(!n)return;
    if(manual)auto=false;
    position=(index+n)%n;
    selectedID=current().id;
    const stamp=number(position+1)+' / '+number(n);
    q('.film-count').textContent=stamp;
    Array.from(stage.children).forEach((node,i)=>{
      const relative=(i-position+n)%n;
      const side=!relative?'front':relative===1?'right':relative===n-1?'left':'back';
      node.dataset.side=side;
      node.tabIndex=relative?-1:0;
      node.setAttribute('aria-hidden',String(side==='back'));
      node.setAttribute('aria-label',(relative?'Show ':'Play ')+films[i].label);
      node.toggleAttribute('inert',side==='back');
      choices.children[i].setAttribute('aria-pressed',String(!relative));
    });
    if(manual)q('.orbit-live').textContent=stamp+' · '+current().label;
    schedule();
  }
  function turn(by){
    if(!films.length)return;
    const inside=stage.contains(document.activeElement);
    select(position+by);
    if(inside)stage.children[position].focus({preventScroll:true});
  }
  cycle.onclick=()=>{auto=!auto;schedule()};
  q('.orb-prev').onclick=()=>turn(-1);q('.orb-next').onclick=()=>turn(1);
  motion.addEventListener?.('change',()=>{auto=!motion.matches;schedule()});
  deck.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=true;schedule()}});
  deck.addEventListener('pointerleave',()=>{hover=false;schedule()});
  filmSection.addEventListener('focusin',e=>{if(!viewer.open&&e.target!==cycle&&e.target.matches(':focus-visible')){auto=false;schedule()}});
  filmSection.addEventListener('keydown',e=>{
    if(viewer.open||e.target.closest('[contenteditable=true]'))return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();turn(e.key==='ArrowRight'?1:-1);
      if(choices.contains(e.target))choices.children[position].focus({preventScroll:true});
    }
  });
  new IntersectionObserver(([entry])=>{
    shown=entry.isIntersecting&&entry.intersectionRatio>.25;schedule();
  },{threshold:[0,.26]}).observe(orbit);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)video.pause();schedule()});
  let suppress=0;
  orbit.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||films.length<2)return;
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};clearTimeout(timer);
  });
  orbit.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(Math.abs(x)>10&&Math.abs(x)>Math.abs(y)*1.25){
      if(!orbit.hasPointerCapture(e.pointerId))orbit.setPointerCapture(e.pointerId);
      orbit.classList.add('dragging');
      stage.style.transform='translateX('+Math.max(-65,Math.min(65,x*.32))+'px)';
    }
  });
  function release(e){
    if(!drag||e.pointerId!==drag.id)return;
    const x=e.clientX-drag.x, y=e.clientY-drag.y,wasDrag=orbit.classList.contains('dragging');
    drag=null;stage.style.transform='';orbit.classList.remove('dragging');
    if(wasDrag)suppress=performance.now()+320;
    if(e.type==='pointerup'&&Math.abs(x)>32&&Math.abs(x)>Math.abs(y)*1.25)turn(x<0?1:-1);
    else schedule();
  }
  window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);
  function describeSpeed(){
    badge.hidden=!current()||!hardware.has(current().asset);
    q('b',badge).textContent=Number(video.playbackRate.toFixed(2))+'×';
    q('span',badge).textContent=video.playbackRate===1?'Original speed':'Playback';
  }
  video.addEventListener('ratechange',describeSpeed);
  function prepareCaptions(f){
    if(!track)track=video.addTextTrack('subtitles','English','en');
    track.mode='hidden';
    for(const cue of Array.from(track.cues||[]))track.removeCue(cue);
    const enabled=!!(f.asset&&f.cues?.length&&window.VTTCue);
    captionToggle.hidden=!enabled;
    if(enabled){
      for(const [a,b,text] of f.cues){
        const cue=new VTTCue(a,b,text);
        cue.snapToLines=false;cue.line=76;cue.lineAlign='end';cue.position=50;cue.size=90;cue.align='center';track.addCue(cue);
      }
    }
    track.mode=english&&enabled?'showing':'disabled';
    captionToggle.setAttribute('aria-pressed',String(english));
  }
  captionToggle.onclick=()=>{
    english=!english;if(track)track.mode=english?'showing':'disabled';
    captionToggle.setAttribute('aria-pressed',String(english));
  };
  function clearVideo(){
    request++;video.pause();video.removeAttribute('src');video.removeAttribute('poster');video.load();
    if(videoURL)URL.revokeObjectURL(videoURL);videoURL=null;save.removeAttribute('href');
  }
  function fail(message){label.hidden=false;label.textContent=message}
  async function watch(i){
    if(!films.length)return;
    select(i);clearVideo();
    const f=current(),token=request;
    if(!viewer.open)viewer.showModal();
    document.documentElement.classList.add('watching-film');
    q('.viewer-count').textContent=number(position+1)+' / '+number(films.length);
    q('#viewer-title').textContent=f.label;
    label.textContent=f.caption||'';label.hidden=!f.caption;
    video.setAttribute('aria-label',f.label);video.hidden=false;save.hidden=true;captionToggle.hidden=true;
    if(cover(f))video.poster=cover(f);
    describeSpeed();
    try{
      const file=await resolveFilm(f);
      if(token!==request||!viewer.open)return;
      if(!file){video.hidden=true;fail('Select the video again in the editor to play this local clip.');return}
      if(typeof file==='string')video.src=file;
      else{videoURL=URL.createObjectURL(file);video.src=videoURL}
      save.href=video.src;save.download=(f.asset||f.id)+(String(file.type).includes('webm')?'.webm':'.mp4');save.hidden=false;
      video.load();prepareCaptions(f);
      video.play().catch(()=>{ /* Native controls remain available if autoplay is blocked. */ });
    }catch{if(token===request)fail('This clip is unavailable. Please try again.')}
  }
  video.onerror=()=>{if(video.getAttribute('src'))fail('The video could not load. Try the MP4 link instead.')};
  q('.viewer-close').onclick=()=>viewer.close();
  q('.viewer-prev').onclick=()=>watch(position-1);
  q('.viewer-next').onclick=()=>watch(position+1);
  viewer.addEventListener('click',e=>{if(e.target===viewer)viewer.close()});
  viewer.addEventListener('keydown',e=>{
    if(e.target!==video&&['ArrowRight','ArrowLeft'].includes(e.key)){
      e.preventDefault();watch(position+(e.key==='ArrowRight'?1:-1));
    }
    e.stopPropagation();
  });
  viewer.addEventListener('close',()=>{
    if(viewer.open)return;
    clearVideo();document.documentElement.classList.remove('watching-film');
    stage.children[position]?.focus({preventScroll:true});schedule();
  });
  function showFilms(preferred){
    if(viewer.open)viewer.close();
    films=state.films||[];
    const draft=editor&&!document.body.classList.contains('studio-clean');
    const has=films.length>0;
    q('.nav-real').hidden=!has;filmSection.hidden=!draft&&!has;deck.hidden=!has;
    choices.hidden=q('.orbit-controls').hidden=q('.viewer-traverse').hidden=films.length<2;
    q('.film-reserve').hidden=!draft||has;q('.manage-films').hidden=!draft||!has;
    stage.replaceChildren();choices.replaceChildren();
    if(!has){clearTimeout(timer);selectedID=null;return}
    films.forEach((f,i)=>{
      const card=document.createElement('button'),name=document.createElement('span'),thumb=cover(f);
      card.className='demo-slide';card.type='button';card.dataset.film=f.id;
      card.setAttribute('aria-haspopup','dialog');
      if(thumb){
        const img=new Image();img.src=thumb;img.width=1600;img.height=900;img.alt='';img.draggable=false;
        card.append(img);
      }
      const playIcon=document.createElement('span');playIcon.className='demo-play';playIcon.innerHTML=play;
      name.className='demo-title';name.textContent=f.label;card.append(playIcon,name);
      if(f.duration){
        const time=document.createElement('span');time.className='demo-time';time.textContent=f.duration;card.append(time);
      }
      card.onclick=e=>{
        if(e.detail&&performance.now()<suppress)return;
        if(i===position)watch(i);else select(i);
      };
      stage.append(card);
      const nav=document.createElement('button');nav.type='button';nav.dataset.film=f.id;
      nav.setAttribute('aria-label','Play '+f.label);nav.setAttribute('aria-haspopup','dialog');
      const ix=document.createElement('span');ix.textContent=number(i+1);
      const word=document.createElement('strong');word.textContent=f.label;
      nav.append(ix,word);nav.onclick=()=>watch(i);choices.append(nav);
    });
    select(Math.max(0,films.findIndex(f=>f.id===(preferred||selectedID))),!!preferred);
  }
  showFilms();
  return {editor,template,state,key,initial,original,nodes,url,bind,byline,refreshBib,restore,sanitize,download,bib,asset,showFilms,cacheFilm,resolveFilm,filmSource};

})();
