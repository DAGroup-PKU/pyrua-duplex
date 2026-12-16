// Every row compares the two harnesses within one recorded run.
(()=>{
const select=id=>document.getElementById(id);
const names=['PyRUA Coder Harness','PyRUA-Duplex+Coder'];
const modes=['release','pyrua_duplex'];
const vnames={max_v33:'v3.3',max_v32:'v3.2',max_v3:'v3',max_v21:'v2.1'};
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
const correct=entry=>Math.round(entry.sr*entry.n);
let variant='max_v33', metric='dynamic';
function maxPlot(){
 const d=results[variant],time=metric==='wall',condition=time?'dynamic':metric;
 const arms=modes.map(mode=>d.by_mode[mode][condition]);
 const [a,b]=arms;
 const values=arms.map(x=>time?x.wall_s_mean:correct(x));
 const rows=[row('All eight events',...values,{primary:true,n:time?undefined:240,scale:80,note:time?'Mean per episode':correct(a)+' vs '+correct(b)+' of 240'})];
 for(const [key,label] of Object.entries(events)){
  const pair=modes.map(mode=>d.by_event[key][mode]);
  const vals=pair.map(x=>time?x.dynamic_wall_s:Math.round(x[metric+'_sr']*x['n_'+metric]));
  rows.push(row(label,...vals,{n:time?undefined:30,scale:80,note:time?'':vals[0]+' vs '+vals[1]+' of 30'}));
 }
 const extra=condition==='dynamic'?'The intervention fired in '+Math.round(a.triggered_rate*a.n)+' and '+Math.round(b.triggered_rate*b.n)+' of 240 trials, respectively.':'Each base trial starts from the corresponding layout without the scheduled intervention.';
 bench('max-body',rows,'<b>'+vnames[variant]+' · '+metricLabel[metric]+'</b> &nbsp; '+extra);
}
segment('max-variant',vnames,variant,k=>{variant=k;maxPlot()});
segment('max-metric',{dynamic:'Dynamic success',base:'Base success',wall:'Episode time'},metric,k=>{metric=k;maxPlot()});
maxPlot();
const allRuns=Object.entries(vnames).map(([key,name])=>{
 const d=results[key].by_mode;
 return '<tr><th scope="row">'+name+'</th>'+['base','dynamic'].map(c=>'<td>'+modes.map((m,i)=>'<span class="ink-'+i+'">'+correct(d[m][c])+'</span>').join(' / ')+'<small>'+fmtPP((correct(d.pyrua_duplex[c])-correct(d.release[c]))/2.4)+'</small></td>').join('')+
  '<td>'+modes.map((m,i)=>'<span class="ink-'+i+'">'+d[m].dynamic.wall_s_mean.toFixed(2)+'</span>').join(' / ')+'<small>'+(d.release.dynamic.wall_s_mean/d.pyrua_duplex.dynamic.wall_s_mean).toFixed(2)+'×</small></td></tr>';
});
select('max-all-table').innerHTML=legend+'<table class="run-table"><thead><tr><th>Run</th><th>Base<br>/ 240</th><th>Dynamic<br>/ 240</th><th>Dynamic<br>mean (s)</th></tr></thead><tbody>'+allRuns.join('')+'</tbody></table>';
const rt=results.rt.rt_redirect;
const redirect=m=>[rt.release[m],rt.skydive_duplex[m]];
const [delayA,delayB]=redirect('reaction_latency_s_mean');
bench('reaction-body',[
 row('Extra steps on the old goal',...redirect('wasted_steps_mean'),{unit:' steps',scale:16,delta:'−100%'}),
 row('Time to next tool call',delayA,delayB,{decimals:3,scale:1.5,delta:'−'+((1-delayB/delayA)*100).toFixed(1)+'%'})
]);
const tasks=results.dojo_v4.per_task,coreNames=Object.keys(results.dojo.tasks);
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
function longPlot(k){
 const x=results.long[k].libero_long;
 const pair=field=>modes.map(m=>x[m][field]);
 bench('long-body',[
  row('First tool call',...pair('ttfa_s_mean'),{scale:2,decimals:3}),
  row('Mean episode time',...pair('wall_s_mean'),{scale:50,decimals:2}),
  row('Solved',...pair('solved'),{n:100,count:true})
 ]);
}
segment('long-variant',{v33:'v3.3',v3:'v3'},'v33',longPlot);longPlot('v33');
})();
