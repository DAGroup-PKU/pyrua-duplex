"use strict";
const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => Array.from(root.querySelectorAll(q));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const paths = {
  play:'<path fill="currentColor" stroke="none" d="M6 3.8v16.4a.8.8 0 0 0 1.2.7l13-8.2a.8.8 0 0 0 0-1.4l-13-8.2a.8.8 0 0 0-1.2.7"/>',
  pause:'<path stroke-width="4" stroke-linecap="butt" d="M8 4v16m8-16v16"/>',
  replay:'<path d="M4 10a8.3 8.3 0 1 1 .8 7M4 4v6h6"/>',
  expand:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  shrink:'<path d="M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5"/>'
};
function icon(id){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linejoin="round" stroke-linecap="round">'+paths[id]+'</svg>';
}
function say(button, svg, label, words=''){
  if(button.title===label) return;
  button.title=label;
  button.setAttribute('aria-label',label);
  button.innerHTML=icon(svg)+words;
}
function switches(parent, items, onChange){
  for(const [key,name] of Object.entries(items)){
    const btn = document.createElement('button');
    btn.type='button'; btn.textContent=name; btn.dataset.key=key;
    btn.onclick=()=>select(key); parent.append(btn);
  }
  function select(key){
    $$('button',parent).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.key===key)));
    onChange(key);
  }
  select(Object.keys(items)[0]);
}
const harnesses = ['PyRUA Coder Harness','PyRUA-Duplex+Coder'];
const scenes = {
  redirect:{title:'Change of plan', end:16.85, marks:[28/12,49/12], jump:1.65,
    alt:'PyRUA Coder Harness keeps reaching for the bottle after the goal changes. PyRUA-Duplex+Coder changes course and puts the bowl on the stove first.',
    cues:[
      [0,'First instruction','“Put the wine bottle on top of the drawer.”'],
      [28/12,'PyRUA-Duplex+Coder gets the update','“Actually, put the bowl on the stove.”'],
      [49/12,'Both have the new goal','“Actually, put the bowl on the stove.”'],
      [5.8,'After the update','PyRUA Coder Harness takes 19 more steps. PyRUA-Duplex+Coder takes none.'],
      [10.56,'PyRUA-Duplex+Coder finishes','The bowl is on the stove in 10.56 seconds.'],
      [16.84,'Both finish','PyRUA Coder Harness took 16.85 s and PyRUA-Duplex+Coder took 10.56 s.']
    ]},
  moving:{title:'Moving bowl',end:28.28,marks:[1.75,2.5],jump:1,
    alt:'The bowl slides away from its original position. PyRUA-Duplex+Coder adjusts its grasp and picks it up on the first try.',
    caption:'LIBERO simulation. The target shifts over eight control steps. The outlines show what the tracker follows. In this pair, PyRUA Coder Harness finishes in 28.28 s and PyRUA-Duplex+Coder in 8.38 s.',
    cues:[[0,'Task','Put the bowl on the stove.'],[1.75,'The bowl slides','The instruction stays the same, but the grasp point moves.'],[5,'First attempt','PyRUA Coder Harness misses the bowl. PyRUA-Duplex+Coder tracks it.'],[8.38,'PyRUA-Duplex+Coder finishes','The bowl is on the stove after 8.38 s. The other arm needs another try.'],[28.27,'Both finish','PyRUA Coder Harness took 28.28 s and PyRUA-Duplex+Coder took 8.38 s.']]},
  slip:{title:'Grasp slip',end:15.98,marks:[47/12,59/12],jump:3.2,
    alt:'During transport the bowl drops. Both arms have to grasp it again.',
    caption:'LIBERO simulation. The simulator drops the grasped object once. The runtime monitors finger separation after a confirmed grasp. Both runs succeed in this example.',
    cues:[[0,'Task','Pick up the bowl and place it on the stove.'],[3.9,'Grasp slip','Watch how far each empty gripper travels.'],[7.4,'Recovery','Both arms need a second grasp.'],[12.45,'PyRUA-Duplex+Coder finishes','The second grasp holds.']]},
  pause:{title:'Pause signal',end:15.01,marks:[5,7.5],jump:4.25,
    alt:'A simulated pause signal is sent to both robots for 2.5 seconds. PyRUA-Duplex+Coder waits while the other arm continues.',
    caption:'The illustrated hand represents an external pause signal. This selected 2.5-second demonstration differs from the 1.5-second RT-Bench test. Neither measures physical braking or hand detection.',
    cues:[[0,'Task','Move the bowl to the stove.'],[5,'Pause signal active','PyRUA-Duplex+Coder waits while PyRUA Coder Harness continues.'],[7.5,'Signal cleared','PyRUA-Duplex+Coder resumes the task.']]},
  static:{title:'No change',end:12.04,
    alt:'Both arms move the bowl to the stove in an undisturbed scene.',
    caption:'LIBERO simulation without an intervention. Both policies use eight turns in this example. The recording shows the time spent between actions as well as the motion itself.',
    cues:[[0,'Same goal throughout','Watch the pauses between movements.'],[8.84,'PyRUA-Duplex+Coder finishes','The bowl is on the stove in 8.84 s. PyRUA Coder Harness finishes in 12.04 s.']]},
  stack:{title:'Stack blocks',end:61.9,dojo:true,
    alt:'Two simulated robot arms stack blocks in RoboDojo.',
    caption:'RoboDojo, layout 2. Both runs use ten turns. PyRUA Coder Harness takes 61.9 seconds and PyRUA-Duplex+Coder takes 41.6 seconds.'},
  cover:{title:'Cover blocks',end:122.1,dojo:true,
    alt:'The simulated arms pick up covers and place them over blocks.',
    caption:'RoboDojo, layout 2. Both runtimes finish the task in all three layouts. In this pair, PyRUA Coder Harness takes 122.1 s and PyRUA-Duplex+Coder takes 67.1 s.'},
  conveyor:{title:'Conveyor pick',end:128.3,dojo:true,
    alt:'Simulated arms pick objects from a moving conveyor.',
    caption:'RoboDojo, layout 1. PyRUA Coder Harness takes 128.3 seconds and PyRUA-Duplex+Coder takes 51.4 seconds. The ten-task results include all three layouts.'}
};
function wall(s){
  const n=Math.max(0,Math.floor(s));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
}
function film(root){
  const keys=root.dataset.scenes.split(' ');
  const first=keys[0], isLead=first==='redirect';
  root.innerHTML=
  '<div class="switch" role="group" aria-label="Choose a replay"></div>'+
  '<div class="panes">'+harnesses.map((m,i)=>'<div class="pane"><div class="method-name"><span>'+m+'</span><small>'+(i?'Full-duplex':'Turn-based')+'</small></div><canvas width="446" height="258" aria-hidden="true"></canvas></div>').join('')+'</div>'+
  '<video class="raw" playsinline muted preload="metadata" disablepictureinpicture></video>'+
  '<div class="cue"><span></span><div></div></div>'+
  '<div class="controls"><button class="play"></button><button class="replay"></button>'+
  '<div class="trackbox"><input type="range" class="seek" min="0" max="1000" value="0" aria-label="Seek within the replay"></div>'+
  '<div class="time"><span class="elapsed">0:00</span><span class="duration"></span></div>'+
  '<button class="jump">Replay change</button><button class="rate" aria-label="Change playback speed">1×</button>'+
  '<button class="trace-toggle" title="Show both harnesses with code and timing">Show trace</button><button class="expand"></button></div>';
  const get=s=>$(s,root);
  const vid=get('video'), play=get('.play'), seek=get('input'), rate=get('.rate'), cue=get('.cue'), trace=get('.trace-toggle'), expand=get('.expand');
  const panels=$$('canvas',root).map(c=>c.getContext('2d',{alpha:false}));
  let item, key, active=false, manual=reduced, speed=1, frame, last=-1, cueItem=null;
  vid.muted=true;
  let restart;
  vid.onended=()=>{
    sync();
    clearTimeout(restart);
    restart=setTimeout(()=>{
      if(vid.ended && active && !manual && !reduced && !document.hidden)jump(0);
    },2000);
  };
  say(get('.replay'),'replay','Replay from the beginning');
  say(play,'play','Play replay'); say(expand,'expand','Full screen');
  function render(src){
    const rect=item.dojo?[14,116,296,162,330]:[20,169,446,258,494];
    panels.forEach((ctx,i)=>{
      ctx.drawImage(src, i?rect[4]:rect[0],rect[1],rect[2],rect[3],0,0,ctx.canvas.width,ctx.canvas.height);
    });
  }
  function sync(){
    const t=Math.min(vid.currentTime,item.end);
    const frac=t/item.end;
    seek.value=Math.round(frac*1000);
    seek.style.setProperty('--fill',frac*100+'%');
    seek.setAttribute('aria-valuetext',t.toFixed(1)+' seconds');
    get('.elapsed').textContent=wall(t>=item.end?Math.ceil(item.end):t);
    if(item.cues){
      const line=item.cues.filter(x=>x[0]<=t).pop();
      if(line && cueItem!==line){
        if(isLead) {
          const status=$$('.method-name small',root);
          status.forEach((tag,i)=>{
            const updated=t>=item.marks[1-i];
            const done=t>=(i?10.56:16.84);
            tag.textContent=done?'Placed':updated?'Goal · bowl':'Goal · bottle';
            tag.classList.toggle('updated',updated);
          });
        }
        $('span',cue).textContent=line[1]; $('div',cue).textContent=line[2]; cueItem=line;
      }
    }
  }
  function draw(){
    if(vid.readyState>=2 && !vid.seeking && vid.currentTime!==last){
      last=vid.currentTime; render(vid); sync();
    }
  }
  function tick(){
    draw();
    if(!vid.paused) frame=requestAnimationFrame(tick);
  }
  function start(){ vid.play().catch(()=>{if(vid.paused) say(play,'play','Play replay')}); }
  function toggle(){
    manual=!vid.paused;
    if(manual)vid.pause();else start();
  }
  vid.onplay=()=>{say(play,'pause','Pause replay'); cancelAnimationFrame(frame);tick()};
  vid.onpause=()=>{say(play,'play','Play replay');cancelAnimationFrame(frame);draw()};
  vid.onseeked=draw;
  vid.onloadeddata=()=>{last=-1;draw()};
  vid.onerror=()=>{
    if(!get('.error'))root.insertAdjacentHTML('beforeend','<a class="error">Open the replay</a>');
    get('.error').href=vid.src;
  };

  function jump(at){
    manual=false;vid.currentTime=at;sync();start();
  }
  play.onclick=toggle;get('.panes').onclick=toggle;
  get('.replay').onclick=()=>jump(0);
  get('.jump').onclick=()=>jump(item.jump||0);
  seek.oninput=()=>{vid.currentTime=(seek.value/1000)*Math.min(vid.duration||item.end,item.end);sync()};
  function setSpeed(x){
    speed=x;vid.defaultPlaybackRate=speed;vid.playbackRate=speed;
    rate.textContent=speed+'×';rate.title='Playback speed '+speed+'×. Click to cycle.';
  }
  rate.onclick=()=>{
    const rates=[.5,1,1.5,2,4];
    setSpeed(rates[(rates.indexOf(speed)+1)%rates.length]);
  };
  trace.onclick=()=>{
    const activeTrace=root.classList.toggle('trace');
    trace.textContent=activeTrace?'Hide trace':'Show trace';
    trace.setAttribute('aria-pressed',String(activeTrace));
    trace.title=activeTrace?'Return to camera views':'Show both harnesses with code and timing';

  };
  function updateFull(){
    const expanded=root.classList.contains('theater')||document.fullscreenElement===root;
    say(expand,expanded?'shrink':'expand',expanded?'Exit full screen':'Full screen');
  }
  expand.onclick=async()=>{
    if(document.fullscreenElement===root) await document.exitFullscreen();
    else if(root.classList.contains('theater'))root.classList.remove('theater');
    else {
      try {await root.requestFullscreen()}
      catch {root.classList.add('theater')}
    }
    updateFull();
  };
  document.addEventListener('fullscreenchange',updateFull);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){root.classList.remove('theater');updateFull()}});
  function loadScene(k){
    if(k===key) return;
    if(key)manual=reduced;
    key=k;item=scenes[key];last=-1;
    clearTimeout(restart);
    vid.pause();
    get('.error')?.remove();
    vid.setAttribute('aria-label',item.alt);
    const caption=$('.scene-caption',root.parentElement);
    if(caption){caption.textContent=item.caption;paper.bind('caption-'+k,caption)}
    cue.style.display=item.cues?'':'none';
    get('.jump').style.display=item.marks?'':'none';
    get('.jump').textContent=isLead?'Replay change':'Replay event';
    get('.duration').textContent=' / '+wall(Math.ceil(item.end));
    for(const el of $$('.marker',root)) el.remove();
    (item.marks||[]).forEach((s,i)=>{
      const mark=document.createElement('span');mark.className='marker'+(i?'':' first');
      mark.style.left='calc(6px + (100% - 12px) * '+(s/item.end)+' - 1px)';get('.trackbox').append(mark);
    });
    for(const ctx of panels){
      ctx.canvas.width=item.dojo?296:446;ctx.canvas.height=item.dojo?162:258;
    }
    const poster=new Image();
    poster.onload=()=>{if(k===key && last<0)render(poster)};
    poster.src=paper.asset(k,'jpg');
    vid.poster=poster.src;
    vid.src=paper.asset(k,'mp4');
    vid.load(); setSpeed(key==='cover'?1.5:key==='conveyor'?2:1);
    sync();
    if(active&&!manual)start();
  }
  if(keys.length>1) switches(get('.switch'),Object.fromEntries(keys.map(k=>[k,scenes[k].title])),loadScene);
  else {get('.switch').remove();loadScene(first)}
  const view=new IntersectionObserver(entries=>{
    active=entries[0].isIntersecting && entries[0].intersectionRatio>.26;
    if(!active)vid.pause();else if(!manual)start();
  },{threshold:[0,.27]});
  view.observe(root);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)vid.pause();else if(active&&!manual)start();
  });
}
$$('.player').forEach(film);

function setupArchitecture() {
  const root = document.getElementById('architecture');
  if (!root) return;
  const modes = {all:'Overview', goal:'New goal', shift:'Target shift'};
  const notes = root.querySelectorAll('[data-note-for]');
  switches(root.querySelector('.switch'), modes, key => {
    root.dataset.focus = key;
    notes.forEach(n => { n.hidden = n.dataset.noteFor !== key; });
  });
}
setupArchitecture();

function createDiagram(){
  const scrub=$('#scrub'), lanes=$('.lanes'), btn=$('#animate');
  let frame=null,prev=0,progress=1;
  const lines=[
    [0,'The model is writing the first statement. Both runtimes are waiting for the locate call.'],
    [.12,'PyRUA-Duplex+Coder starts looking for the bottle. The model can keep writing while the camera image is processed.'],
    [.28,'PyRUA-Duplex+Coder can start reaching. PyRUA Coder Harness waits for the full cell.'],
    [.47,'Both arms are now reaching for the bottle. The next instruction will make that reach obsolete.'],
    [.6,'The goal changes. PyRUA-Duplex+Coder replans while PyRUA Coder Harness continues toward the bottle.'],
    [.8,'PyRUA-Duplex+Coder starts on the new goal. PyRUA Coder Harness is still finishing the old cell.'],
    [.83,'Both have switched goals. The striped region marks the work PyRUA-Duplex+Coder avoided after the update.']
  ];
  function update(v){
    progress=Math.max(0,Math.min(1,v));scrub.value=progress*1000;
    lanes.style.setProperty('--t',progress*100+'%');scrub.style.setProperty('--fill',progress*100+'%');
    const text=lines.filter(pair=>pair[0]<=progress).pop()[1];
    if($('.explain').textContent!==text){$('.explain').textContent=text;scrub.setAttribute('aria-valuetext',text)}
  }
  function stop(){
    cancelAnimationFrame(frame);frame=null;
    const verb=progress>=1?'Replay':'Play'; say(btn,progress>=1?'replay':'play',verb+' illustration',verb);
  }
  function animate(now){
    if(prev)update(progress+(now-prev)/12000);
    prev=now;if(progress>=1)stop();else frame=requestAnimationFrame(animate);
  }
  function run(){
    if(progress>=1)update(0);
    prev=0;say(btn,'pause','Pause illustration','Pause');frame=requestAnimationFrame(animate);
  }
  btn.onclick=()=>frame!==null?stop():run();
  scrub.oninput=()=>{update(scrub.value/1000);stop()};
  update(1);stop();
  if(!reduced){
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.intersectionRatio>.75){
        observer.disconnect();if(progress===1&&frame===null)run();
      }
    },{threshold:.76});observer.observe(lanes);
  }
}
createDiagram();
const suite=[
 ['Goal change','rt_redirect'],['Moving target','rt_moving_target'],['Grasp slip','rt_grasp_slip'],
 ['Pause signal','rt_safety_hazard'],['Static scene','rt_static_libero']
];
const metrics={
 wall:['wall_s_mean','Mean time','Mean wall time per episode, including failed attempts. Lower is faster. Each dynamic scenario has 15 pairs. The static condition has 30.'],
 start:['ttfa_s_mean','First tool call','Mean time until the first measured tool call, including perception. Lower is faster. Only episodes with a recorded call enter this metric.'],
 solved:['solved','Solved','Final task success as a count of trials. Bar lengths show proportions. A task can succeed even if the arm moved during a pause signal.']
};
switches($('#measures'),Object.fromEntries(Object.entries(metrics).map(([k,m])=>[k,m[1]])),k=>{
  const [field,,text]=metrics[k], counts=k==='solved', max=counts?1:k==='start'?1.2:24;
  const length=obj=>100*obj[field]/(counts?obj.n:max);
  const fmt=obj=>counts?obj.solved+'/'+obj.n:obj[field].toFixed(k==='start'?3:2)+' s';
  $('#comparison').innerHTML='<div class="data-row heading"><span>Scenario</span><span class="val">'+harnesses[0]+'</span><span></span><span class="val">'+harnesses[1]+'</span></div>'+
    suite.map(([label,key])=>{
      const {release:l,skydive_duplex:r}=results.rt[key];
      return '<div class="data-row"><span class="name">'+label+' <small>n='+l.n+'</small></span>'+
        '<span class="val">'+fmt(l)+'</span><div class="plot" aria-hidden="true"><span style="--w:'+length(l)+'%"></span><span style="--w:'+length(r)+'%"></span></div><span class="val">'+fmt(r)+'</span></div>';
    }).join('');
  $('#chart-note').textContent=text;
  paper.bind('chart-note-'+k,$('#chart-note'));
  $$('.data-row:not(.heading)',$('#comparison')).forEach((row,i)=>{
    $$('.val',row).forEach((v,j)=>{
      v.dataset.scale=String(max);v.dataset.metric=k;
      paper.bind('chart-'+k+'-'+i+'-'+j,v);
    });
  });
  paintChart();
});

function paintChart(){
  $$('.data-row:not(.heading)').forEach(row=>$$('.val',row).forEach((v,j)=>{
    const parts=v.textContent.trim().split('/');
    const r=parseFloat(parts[0])/(v.dataset.metric==='solved'?Number(parts[1]):Number(v.dataset.scale));
    if(Number.isFinite(r))$$('.plot span',row)[j].style.setProperty('--w',Math.min(100,Math.max(0,100*r))+'%');
  }));
  for(const prefix of ['chart','dojo']){
    const block=prefix==='chart'?$('#comparison'):$('#dojo-table');
    block.classList.toggle('adjusted',Object.keys(paper.state.changes).some(id=>id.startsWith(prefix+'-') && !id.startsWith('chart-note')));
  }
}
document.addEventListener('refresh-plots',paintChart);
const taskNames={general_pickup:'Pick up',swap_T:'Swap T',stack_blocks:'Stack blocks',align_blocks:'Align blocks',solve_equation:'Solve equation',stack_bowls:'Stack bowls',put_bottles_into_dustbin:'Discard bottles',match_and_pick_from_conveyor:'Conveyor pick',cover_blocks:'Cover blocks',fold_clothes_random:'Fold clothes'};
$('#dojo-table').innerHTML='<table><thead><tr><th scope="col">Task</th>'+
 harnesses.map(name=>'<th scope="col">'+name+'<small>Solved · Warm time</small></th>').join('')+'</tr></thead><tbody>'+
 Object.entries(results.dojo.tasks).map(([key,t])=>'<tr><td>'+taskNames[key]+'</td>'+
 [t.rel_fin+' · '+t.rel_warm_mean_s.toFixed(1)+' s',t.sky_fin+' · '+t.sky_warm_mean_s.toFixed(1)+' s'].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
$$('#dojo-table td').forEach((n,i)=>paper.bind('dojo-'+i,n));
paintChart();
$$('.copy').forEach(b=>b.onclick=async()=>{
  const pre=$('pre',b.parentElement);
  try{await navigator.clipboard.writeText(pre.textContent);b.textContent='Copied'}
  catch{
    const range=document.createRange();range.selectNodeContents(pre);
    window.getSelection().removeAllRanges();window.getSelection().addRange(range);
    b.textContent='Text selected';
  }
  setTimeout(()=>b.textContent='Copy',2200);
});
function progress(){
  $('.read-progress').style.transform='scaleX('+Math.max(0,Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)))+')';
}
addEventListener('scroll',progress,{passive:true});addEventListener('resize',progress);progress();
