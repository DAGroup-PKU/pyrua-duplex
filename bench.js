// Every row compares the two harnesses within one recorded run.
(()=>{
const select=id=>document.getElementById(id);
const names=['PyRUA Coder Harness','PyRUA-Duplex+Coder'];
const modes=['release','pyrua_duplex'];
const fmtPP=n=>Math.abs(n)<.00001?'0 pp':(n>0?'+':'−')+Math.abs(n).toFixed(1)+' pp';
const pct=n=>(Math.round(1000*n+1e-8)/10).toFixed(1)+'%';
const legend='<div class="pair-legend"><span>'+names[0]+'</span><span>'+names[1]+'</span></div>';
const metricLabel={policy:'Policy time',total:'End-to-end time',budget:'Solved within budget',finish:'Finish success',dynamic:'Dynamic success',base:'Base success',wall:'Dynamic time'};
function segment(id,items,initial,callback){
 const group=select(id),buttons=[];
 for(const [key,name] of Object.entries(items)){
  const button=document.createElement('button');button.type='button';button.textContent=name;
  button.setAttribute('aria-pressed',String(key===initial));
  button.onclick=()=>{buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));callback(key)};
  buttons.push(button);group.append(button);
 }
}
function row(label,a,b,{scale,n,decimals=1,unit=' s',count=false,primary=false,note='',delta}={}){
 const isRate=n!==undefined;
 const win=isRate?b>a:b<a;
 const gap=isRate?fmtPP((b-a)*100/n):b>0?(a/b).toFixed(2)+'×':'0 left';
 function bar(value,i){
   const text=isRate?(count?value+'/'+n:pct(value/n)):value.toFixed(decimals)+unit;
   const title=isRate?value+' / '+n+' ('+pct(value/n)+')':text;
   return '<div class="bar-pair-line" aria-label="'+names[i]+' '+title+'" title="'+names[i]+' · '+title+'"><div class="meter"><i style="width:'+Math.min(100,value*100/(n??scale)).toFixed(3)+'%"></i></div><span>'+text+'</span></div>';
 }
 return '<div class="pair-row'+(primary?' primary':'')+'"><div class="pair-label">'+label+(note?'<small>'+note+'</small>':'')+'</div><div class="pair-lines">'+bar(a,0)+bar(b,1)+'</div><span class="gain '+(win?'favored':'')+'">'+(delta||gap)+'</span></div>';
}
function bench(id,items,below=''){
 select(id).innerHTML=legend+items.join('')+(below?'<div class="bench-foot">'+below+'</div>':'');
}
const events={receptacle_relocation:'Destination moved',camera_shift:'Camera shifted',target_relocation:'Target moved',distractor_burst:'Distractors added',visual_theme_switch:'Theme changed',sensor_noise_onset:'Sensor noise',illumination_switch:'Lighting changed',obstacle_insertion:'Obstacle added'};
// Select on Duplex success only. Carry both sides, including timing, from that same evaluation.
// The overall comparison is chosen from complete evaluations, never assembled by adding event rows.
function strongest(entries,score,time){
 return entries.reduce((a,b)=>score(b)>score(a)||(score(b)===score(a)&&time(b)<time(a))?b:a);
}
const maxRuns=results.max.evaluations;
function complete(arm){
 const winner=strongest(maxRuns,x=>x.by_mode.pyrua_duplex[arm].sr,x=>x.by_mode.pyrua_duplex[arm].wall_s_mean);
 return modes.map(m=>winner.by_mode[m][arm]);
}
function selectedEvent(event,arm){
 const winner=strongest(maxRuns.map(x=>x.by_event[event]),x=>x.pyrua_duplex[arm+'_sr'],x=>x.pyrua_duplex.dynamic_wall_s);
 return modes.map(m=>winner[m]);
}
const correct=x=>Math.round(x.n*x.sr);
const [control,duplex]=complete('dynamic');
select('max-overall').innerHTML='<div class="scope-title">LIBERO-MAX Lite-PRO · Dynamic success</div><div class="score-strip">'+
 [control,duplex].map((x,i)=>'<div><span>'+names[i]+'</span><b>'+pct(correct(x)/x.n)+'</b> <small>'+correct(x)+'/'+x.n+'</small></div>').join('')+
 '<div><span>Gain</span><b>'+fmtPP(100*(correct(duplex)-correct(control))/duplex.n)+'</b></div></div>';
function maxPlot(metric){
 const isTime=metric==='wall',arm=metric==='base'?'base':'dynamic';
 const [a,b]=complete(arm);
 function line(label,x,y,denom,overall=false){
   const show=v=>isTime?v.toFixed(2)+' s':v+'/'+denom;
   const value=isTime?((x/y).toFixed(2)+'×'):fmtPP((y-x)*100/denom);
   const better=isTime?y<x:y>x;
   return '<tr'+(overall?' class="overall"':'')+'><th scope="row">'+label+'</th><td>'+show(x)+'</td><td>'+show(y)+'</td><td'+(better?' class="better"':'')+'>'+value+'</td></tr>';
 }
 const summary=line('Complete run',isTime?a.wall_s_mean:correct(a),isTime?b.wall_s_mean:correct(b),a.n,true);
 const breakdown=Object.entries(events).map(([k,title])=>{
   const pair=selectedEvent(k,arm);
   const n=pair[0]['n_'+arm];
   const vals=pair.map(x=>isTime?x.dynamic_wall_s:Math.round(x[arm+'_sr']*n));
   return line(title,...vals,n);
 }).join('');
 const trigger=arm==='base'?'Each layout was evaluated without its scheduled intervention.':
   'In the complete run, the event fired in '+Math.round(a.triggered_rate*a.n)+' of '+a.n+' baseline trials and '+Math.round(b.triggered_rate*b.n)+' of '+b.n+' Duplex trials.';
 const heading=isTime?'Mean episode time':'Tasks solved';
 select('max-body').innerHTML='<table class="event-table"><thead><tr><th scope="col">'+heading+'</th><th scope="col">'+names[0]+'</th><th scope="col">'+names[1]+'</th><th scope="col">'+(isTime?'Speedup':'Gap')+'</th></tr></thead><tbody>'+summary+breakdown+'</tbody></table><div class="bench-foot">'+trigger+'</div>';
}
segment('max-metric',{dynamic:'Dynamic success',base:'Base success',wall:'Episode time'},'dynamic',maxPlot);
maxPlot('dynamic');
const rt=results.rt.rt_redirect;
const redirect=m=>[rt.release[m],rt.skydive_duplex[m]];
const [delayA,delayB]=redirect('reaction_latency_s_mean');
bench('reaction-body',[
 row('Extra steps on the old goal',...redirect('wasted_steps_mean'),{unit:' steps',scale:16,delta:'−100%'}),
 row('Time to next tool call',delayA,delayB,{decimals:3,scale:1.5,delta:'−'+((1-delayB/delayA)*100).toFixed(1)+'%'})
]);
const tasks=results.robodojo.per_task,coreNames=Object.keys(results.dojo.tasks);
const labels={...taskNames,arrange_largest_number:'Arrange largest number',build_tower:'Build tower',deposit_coin:'Deposit coin',fold_clothes:'Fold clothes',fold_clothes_random:'Fold clothes (random)',insert_key:'Insert key',insert_tubes:'Insert tubes',organize_table:'Organize table',plug_in_charger:'Plug in charger',pour_by_language:'Pour by language',press_by_number:'Press by number',push_T:'Push T',stack_blocks_by_language:'Stack by language',stack_blocks_random:'Stack blocks (random)',stack_bowls_random:'Stack bowls (random)',swap_blocks:'Swap blocks'};
const columns={policy:'policy_wall_s_mean',total:'total_wall_s_mean',budget:'solved_within_budget',finish:'finish_success'};
let subset='core',measure='policy';
function dojoPlot(){
 const keys=subset==='core'?coreNames:Object.keys(tasks),number=keys.reduce((sum,k)=>sum+tasks[k].n,0);
 const total=pair=>['release','duplex'].map(m=>keys.reduce((sum,k)=>sum+tasks[k][m+'_'+columns[pair]]*(pair==='policy'||pair==='total'?tasks[k].n/number:1),0));
 const rate=['finish','budget'].includes(measure);
 const vals=key=>['release','duplex'].map(m=>tasks[key][m+'_'+columns[measure]]);
 const aggregate=total(measure);
 const mostly=keys.filter(k=>{const [a,b]=vals(k);return rate?b>a:b<a}).length;
 const label=rate?mostly+' tasks with more solves':mostly+' of '+keys.length+' tasks faster';
 const max=rate?10:Math.ceil(Math.max(...keys.flatMap(vals))/50)*50;
 const rows=[row('All '+keys.length+' tasks',...aggregate,{primary:true,scale:max,n:rate?number:undefined,note:number+' pairs · '+label})];
 const sorted=keys.slice().sort((k,l)=>tasks[l].policy_speedup_x-tasks[k].policy_speedup_x);
 for(const k of sorted)rows.push(row(labels[k]||k.replaceAll('_',' '),...vals(k),{scale:max,n:rate?tasks[k].n:undefined,count:true}));
 const [budgetA,budgetB]=total('budget'),[fa,fb]=total('finish');
 const times=total('policy'),all=total('total');
 bench('dojo-body',rows,'<b>'+number+' pairs</b> · Policy time '+times[0].toFixed(1)+' vs '+times[1].toFixed(1)+' s · Total time '+all[0].toFixed(1)+' vs '+all[1].toFixed(1)+' s · Solved in budget '+budgetA+' vs '+budgetB+' · Finish success '+fa+' vs '+fb+'.');
}
segment('dojo-scope',{core:'10 core tasks',all:'25 of 54 complete'},subset,k=>{subset=k;dojoPlot()});
segment('dojo-metric',metricLabelForDojo(),measure,k=>{measure=k;dojoPlot()});
function metricLabelForDojo(){return Object.fromEntries(Object.keys(columns).map(k=>[k,metricLabel[k]]))}
dojoPlot();
const coreMean=metric=>['release','duplex'].map(mode=>
 coreNames.reduce((total,k)=>total+tasks[k][mode+'_'+columns[metric]],0)/coreNames.length);
bench('core-body',[
 row('Policy time',...coreMean('policy'),{scale:170}),
 row('End-to-end time',...coreMean('total'),{scale:170})
]);
const longest=strongest(results.long.evaluations,x=>x.pyrua_duplex.solved,x=>x.pyrua_duplex.wall_s_mean);
const pair=field=>modes.map(m=>longest[m][field]);
bench('long-body',[
 row('First tool call',...pair('ttfa_s_mean'),{scale:2,decimals:3}),
 row('Mean episode time',...pair('wall_s_mean'),{scale:50,decimals:2}),
 row('Solved',...pair('solved'),{n:100,count:true})
]);
function revealAnchor(){
 const target=document.getElementById(location.hash.slice(1));
 if(!target)return;
 const panel=target.closest('details');
 if(panel&&!panel.open){panel.open=true;target.scrollIntoView({block:'start',behavior:'instant'})}
}
addEventListener('hashchange',revealAnchor);
revealAnchor();
})();
