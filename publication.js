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
    const cacheKey=location.protocol==='file:'?'':'?v=smooth-20261217';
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
  // A shared player loads only the selected recording. Never advance a trial automatically.
  const filmSection=q('#real'),deck=q('.film-deck'),tabs=q('.takes',deck),video=q('video',deck),label=q('.film-caption',deck);
  const stage=q('.real-stage',deck),launch=q('.launch',deck),captionToggle=q('.caption-toggle',deck),save=q('.film-file',deck);
  const badge=document.createElement('span'), speedNumber=document.createElement('b'), speedNote=document.createElement('span');
  badge.className='film-speed';badge.hidden=true;badge.append(speedNumber,speedNote);stage.append(badge);
  const recordedTrials=new Set(['bimanual','redirect-live','handover','refine']);
  let currentAsset;
  function describeSpeed(){
    const reel=currentAsset==='franka';
    badge.hidden=!reel&&!recordedTrials.has(currentAsset);
    badge.classList.toggle('is-reel',reel);
    const multiplier=video.playbackRate;
    speedNumber.textContent=Number(multiplier.toFixed(2))+'×';
    speedNote.textContent=reel?'Edited highlights':multiplier===1?'Original speed':'Playback';
    badge.setAttribute('aria-label',speedNumber.textContent+' · '+speedNote.textContent);
  }
  video.addEventListener('ratechange',describeSpeed);
  let english=true,track,hasTrack=false;
  function prepareCaptions(f){
    if(!track)track=video.addTextTrack('subtitles','English','en');
    track.mode='hidden';
    for(const cue of Array.from(track.cues||[]))track.removeCue(cue);
    hasTrack=!!(f.asset&&f.cues?.length&&window.VTTCue);
    captionToggle.hidden=!hasTrack;
    if(hasTrack){
      for(const [a,b,text] of f.cues){
        const cue=new VTTCue(a,b,text);
        cue.line=69;cue.position=50;cue.size=90;cue.align='center';
        track.addCue(cue);
      }
    }
    track.mode=english&&hasTrack?'showing':'disabled';
    captionToggle.setAttribute('aria-pressed',String(english));
  }
  captionToggle.onclick=()=>{
    english=!english;
    if(track)track.mode=english?'showing':'disabled';
    captionToggle.setAttribute('aria-pressed',String(english));
  };
  function watch(){
    if(video.ended)video.currentTime=0;
    video.controls=true;
    video.play().catch(()=>{launch.hidden=false;video.controls=true});
  }
  launch.onclick=watch;
  video.onplay=()=>{launch.hidden=true;video.controls=true};
  video.onended=()=>{video.controls=false;launch.hidden=false;launch.querySelector('span').textContent='Replay'};
  video.onerror=()=>{if(video.getAttribute('src')){label.hidden=false;label.textContent='This video could not load. Select a different take or open the MP4 directly.'}};
  const visibility=new IntersectionObserver(entries=>{
    if(!entries[0].isIntersecting&&!document.fullscreenElement&&!video.webkitDisplayingFullscreen)video.pause();
  });
  visibility.observe(stage);
  function drawTabs(clips,selected){
    tabs.replaceChildren();
    for(const [idx,f] of clips.entries()){
      const b=document.createElement('button');b.type='button';b.dataset.film=f.id;
      b.setAttribute('aria-pressed',String(f.id===selected.id));b.setAttribute('aria-controls','franka-film');
      const cover=document.getElementById('real-poster-'+f.id);
      if(f.asset&&cover){
        const thumb=document.createElement('img');thumb.alt='';thumb.width=96;thumb.height=54;thumb.src=cover.textContent;b.append(thumb);
      }else if(f.asset){
        const thumb=document.createElement('img');thumb.alt='';thumb.width=96;thumb.height=54;thumb.src=filmSource(f.asset,'jpg');b.append(thumb);
      }else{
        const count=document.createElement('span');count.textContent=String(idx+1).padStart(2,'0');b.append(count);
      }
      const text=document.createElement('span');text.className='take-name';text.textContent=f.label;b.append(text);
      if(f.duration){const time=document.createElement('span');time.className='take-time';time.textContent=f.duration;b.append(time)}
      b.onclick=()=>showFilms(f.id,true);
      tabs.append(b);
    }
  }
  async function showFilms(preferred,start=false){
    const clips=state.films||[], draft=editor&&!document.body.classList.contains('studio-clean');
    const token=++request;
    q('.nav-real').hidden=!clips.length;
    filmSection.hidden=!draft&&!clips.length;
    deck.hidden=!clips.length;tabs.hidden=clips.length<2;
    q('.film-reserve').hidden=!draft||!!clips.length;
    q('.manage-films').hidden=!draft||!clips.length;
    if(!clips.length){
      video.pause();video.removeAttribute('src');video.load();tabs.replaceChildren();
      if(videoURL)URL.revokeObjectURL(videoURL);videoURL=null;selectedID=null;return;
    }
    const clip=clips.find(x=>x.id===(preferred||selectedID))||clips[0];
    if(!start||tabs.children.length!==clips.length)drawTabs(clips,clip);
    else for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.film===clip.id));
    currentAsset=clip.asset;describeSpeed();
    label.textContent=clip.caption;label.hidden=!clip.caption;
    video.setAttribute('aria-label',clip.label);
    launch.setAttribute('aria-label','Play '+clip.label+' with sound');
    launch.querySelector('span').textContent=clip.asset==='franka'?'Play overview':'Play video';
    if(clip.id===selectedID&&video.getAttribute('src')){
      if(start){video.currentTime=0;watch()}
      return;
    }
    video.pause();video.removeAttribute('poster');
    const poster=document.getElementById('real-poster-'+clip.id);
    if(clip.asset)video.poster=poster?.textContent||filmSource(clip.asset,'jpg');
    launch.hidden=false;video.controls=false;
    const file=await resolveFilm(clip);
    if(token!==request)return;
    selectedID=clip.id;video.hidden=!file;save.hidden=!file;
    if(videoURL)URL.revokeObjectURL(videoURL);videoURL=null;
    if(!file){video.removeAttribute('src');label.hidden=false;label.textContent='This local clip is unavailable. Please select the video again.';return}
    if(typeof file==='string')video.src=file;
    else {videoURL=URL.createObjectURL(file);video.src=videoURL}
    save.href=video.src;save.download=(clip.asset||clip.id)+(String(file.type).includes('webm')?'.webm':'.mp4');
    video.load();prepareCaptions(clip);
    if(start)watch();
  }
  showFilms();
  return {editor,template,state,key,initial,original,nodes,url,bind,byline,refreshBib,restore,sanitize,download,bib,asset,showFilms,cacheFilm,resolveFilm,filmSource};

})();
