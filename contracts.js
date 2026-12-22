const PER=['Mon 08–16','Mon 16–24'];['Tue','Wed','Thu','Fri'].forEach(d=>['00–08','08–16','16–24'].forEach(h=>PER.push(d+' '+h)));
const req=d=>Math.ceil(d.demand*d.coef-1e-9),pc=x=>(x*100).toFixed(1)+'%';
const tbl=(head,rows)=>`<div class="scroll"><table><tr>${head.map(h=>'<th>'+h).join('')}</tr>${rows.join('')||'<tr><td>Nothing yet'}</table></div>`;
const row=(k,action)=>`<tr><td>${k.producer} → ${k.receiver}<td>${PER[k.first_rnd]}${k.last_rnd>k.first_rnd?' to '+PER[k.last_rnd]:''}<td>${k.qty}<td>${k.treat}% / ${k.trans}%<td>€${k.pay}<td>${k.status}${k.status==='offered'?' by '+k.offered_by:''}<td>${action}</tr>`;
const HEAD=['Producer → receiver','Periods','t / period','Producer pays treatment / transport','Receiver pays producer','Status',''];
const DASH=['','8 4','2 4','12 4 2 4'],INK=['#0A0A0A','#FF3EA5','#00818A','#7B2FBE'];
function chart(history,codes,i,title){
  const vals=history.flatMap(h=>codes.map(c=>h[c]?.[i]||0)),lo=Math.floor(Math.min(0,...vals)*4)/4,hi=Math.ceil(Math.max(1,...vals)*4)/4;
  const X=n=>70+(history.length<2?280:n*560/(history.length-1)),Y=v=>220-(v-lo)/(hi-lo)*200;
  let s=`<svg viewBox="0 0 660 270" width="100%" font-size="13" role="img" aria-label="${title}"><path d="M70 20V220H630" fill="none" stroke="#0A0A0A" stroke-width="3"/>`;
  for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;s+=`<path d="M70 ${Y(v)}H630" stroke="#0A0A0A" opacity=".2"/><text x="62" y="${Y(v)+4}" text-anchor="end">${Math.round(v*100)}%</text>`}
  history.forEach((h,n)=>s+=`<text x="${X(n)}" y="238" text-anchor="middle">${n+1}</text>`);
  codes.forEach((c,n)=>{const st=`stroke="${INK[n%4]}" stroke-width="3" stroke-dasharray="${DASH[(n+Math.floor(n/4))%4]}"`;
    s+=`<polyline fill="none" ${st} points="${history.map((h,x)=>X(x)+','+Y(h[c]?.[i]||0)).join(' ')}"/>`+history.map((h,x)=>`<circle cx="${X(x)}" cy="${Y(h[c]?.[i]||0)}" r="4" fill="${INK[n%4]}"><title>${c}, period ${x+1}: ${pc(h[c]?.[i]||0)}</title></circle>`).join('')});
  s+=`<text x="350" y="262" text-anchor="middle">Closed period</text><text transform="translate(14 120) rotate(-90)" text-anchor="middle">Score</text></svg>`;
  const key=codes.map((c,n)=>`<span class="key"><svg width="36" height="10"><path d="M0 5H36" stroke="${INK[n%4]}" stroke-width="3" stroke-dasharray="${DASH[(n+Math.floor(n/4))%4]}"/></svg> ${c}</span>`).join('');
  return `<div class="panel"><h3>${title}</h3><p>${key}</p>${s}</div>`;
}
function board(history){
  const last=history.at(-1);if(!last)return'<p>Scores appear after the first period is closed.</p>';
  const avg=c=>(last[c][0]+last[c][1])/2,codes=Object.keys(last).sort((a,b)=>avg(b)-avg(a));
  const group=p=>Object.keys(last).filter(c=>c.startsWith(p)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  return '<h2>Ranking</h2>'+tbl(['#','Company','Environmental','Economic','Last closed period'],codes.map((c,n)=>`<tr><td>${n+1}<td>${c}<td>${pc(last[c][0])}<td>${pc(last[c][1])}<td>${last[c][2]||'—'}`))
   +'<h2>Score history</h2>'+[['WP','Producers'],['WR','Receivers']].map(([p,name])=>['environmental','economic'].map((t,i)=>chart(history,group(p),i,`${name}: ${t}`)).join('')).join('');
}
let timer;
const infoPage=group;
group=async function(token){
  await infoPage(token);
  let g=must(await db.rpc('get_company',{p_token:token}));if(!g)return;
  const start=g.rnd,prod=g.role==='producer',opts=PER.map((p,i)=>i<start?'':`<option value="${i}">${p}</option>`).join('');
  const num=(t,id,v)=>`<label>${t} <input id="${id}" type="number" step="any" value="${v}"></label> `;
  $('app').insertAdjacentHTML('beforeend',`<h2>Make an offer</h2><p><label>Partner <select id="to">${(g.partners||[]).map(o=>`<option>${o.code}</option>`).join('')}</select></label> <label>From <select id="f">${opts}</select></label> <label>Until <select id="l">${opts}</select></label></p><p>${num('Tonnes per period','q',10)}${num('Producer pays treatment %','g',50)}${num('Producer pays transport %','a',50)}${num('Receiver pays producer € (once)','pay',0)}</p><p id="calc"></p><button id="send">Send offer</button><div id="live"></div>`);
  const calc=()=>{const q=+$('q').value,n=+$('l').value- +$('f').value+1,p=g.params,d=g.data,partner=$('to').value;
    const code=prod?g.code:partner,s=prod?1:+d['s'+g.partners.find(o=>o.code===partner).waste];
    const km=prod?p.dist[partner][code]:p.dist[g.code][code],sg=prod?+$('g').value:100- +$('g').value,sa=prod?+$('a').value:100- +$('a').value;
    const without=n*req(d)*d.cost,w=n*(Math.ceil(req(d)-q*s-1e-9)*d.cost+q*p.urc*sg/100+q*p.utc*km*sa/100)+p.cc+(prod?-1:1)*+$('pay').value;
    $('calc').textContent=n<1?'"Until" is before "From".':q*s>req(d)?`Too much: your limit is ${req(d)} t.`:`Your estimate for this contract alone: cost without it €${without.toFixed(0)}, with it €${w.toFixed(0)}. Economic score ${pc(1-w/without)}, environmental ${pc(q*s/req(d))}.`};
  ['to','f','l','q','g','a','pay'].forEach(i=>$(i).oninput=calc);calc();
  let seen='';
  const paint=()=>{const s=JSON.stringify([g.contracts,g.history]);if(s===seen)return;seen=s;
    $('live').innerHTML=`<h2>Your contracts</h2>`+tbl(HEAD,g.contracts.map(k=>row(k,k.status==='offered'?(k.offered_by===g.code?`<button data-id="${k.id}">Withdraw</button>`:`<button data-id="${k.id}" data-yes="1">Accept</button> <button data-id="${k.id}">Reject</button>`):'')))+board(g.history);};
  const refresh=async()=>{g=must(await db.rpc('get_company',{p_token:token}));if(g.rnd!==start){clearInterval(timer);return route()}paint()};
  $('app').querySelector('h2').insertAdjacentHTML('beforebegin',`<p><b>${start>13?'Game finished':'Current period: '+PER[start]}</b></p>`);
  $('send').onclick=async()=>{must(await db.rpc('offer_contract',{p_token:token,p_partner:$('to').value,p_first:+$('f').value,p_last:+$('l').value,p_qty:+$('q').value,p_treat:+$('g').value,p_trans:+$('a').value,p_pay:+$('pay').value}));say('Offer sent.');scrollTo(0,0);refresh()};
  $('live').onclick=async e=>{const id=e.target.dataset.id;if(!id)return;say('');must(await db.rpc('answer_contract',{p_token:token,p_id:id,p_accept:!!e.target.dataset.yes}));refresh()};
  paint();timer=setInterval(refresh,5000);
};
const companyList=list;
list=async function(game){
  await companyList(game);clearInterval(timer);
  $('round')?.remove();$('list').insertAdjacentHTML('afterend','<div id="round"></div>');
  const id=game.id;let seen='';
  const paint=async()=>{const g=must(await db.from('games').select('*').eq('id',id).single()),ks=must(await db.from('contracts').select('*').eq('game_id',id).order('created_at'));
    const s=JSON.stringify([g.rnd,ks]);if(s===seen||$('pick')?.value!==id)return;seen=s;
    $('round').innerHTML=`<h2>${g.rnd>13?'Game finished':'Current period: '+PER[g.rnd]}</h2>${g.rnd>13?'':'<button id="close">Close period and score</button>'}<h3>All contracts</h3>`+tbl(HEAD,ks.map(k=>row(k,k.status==='agreed'&&k.last_rnd>=g.rnd?`<button data-id="${k.id}">End</button>`:'')))+board(g.history);
    $('round').onclick=async e=>{const t=e.target;
      if(t.id==='close'){t.disabled=true;await close(g)}
      else if(t.dataset.id){const k=ks.find(x=>x.id===t.dataset.id);must(await db.from('contracts').update(k.first_rnd<g.rnd?{last_rnd:g.rnd-1}:{status:'cancelled'}).eq('id',k.id))}else return;
      paint()}};
  await paint();timer=setInterval(paint,5000);
};
async function close(g){
  const cs=must(await db.from('companies').select('*').eq('game_id',g.id)),t=g.rnd,p=g.params;
  const act=must(await db.from('contracts').select('*').eq('game_id',g.id).eq('status','agreed')).filter(k=>k.first_rnd<=t&&t<=k.last_rnd);
  const by=code=>cs.find(c=>c.code===code),side=c=>c.role==='producer'?'producer':'receiver';
  const use=(c,ks)=>ks.filter(k=>k[side(c)]===c.code).reduce((s,k)=>s+k.qty*(c.role==='producer'?1:by(k.producer).data['s'+by(k.producer).data.waste]),0);
  const bad=cs.filter(c=>use(c,act)>req(c.data)+1e-9).map(c=>c.code),valid=act.filter(k=>!bad.includes(k.producer)&&!bad.includes(k.receiver));
  const totals=g.totals,snap={};
  for(const c of cs){const prod=c.role==='producer',r=req(c.data),u=use(c,valid);let w=(prod?r-u:Math.ceil(r-u-1e-9))*c.data.cost;
    for(const k of act.filter(k=>k[side(c)]===c.code)){if(k.first_rnd===t)w+=p.cc+(prod?-1:1)*k.pay;
      if(valid.includes(k))w+=k.qty*p.urc*(prod?k.treat:100-k.treat)/100+k.qty*p.utc*p.dist[k.receiver][k.producer]*(prod?k.trans:100-k.trans)/100}
    const a=totals[c.code]||{u:0,r:0,w:0,o:0};a.u+=u;a.r+=r;a.w+=w;a.o+=r*c.data.cost;totals[c.code]=a;
    snap[c.code]=[a.r?a.u/a.r:0,a.o?1-a.w/a.o:0,bad.includes(c.code)?'Over limit, deals ignored':!act.some(k=>k[side(c)]===c.code)?'No agreed contract':u?+u.toFixed(1)+(prod?' t exchanged':' t replaced'):'Partner over limit']}
  must(await db.from('games').update({rnd:t+1,totals,history:[...g.history,snap]}).eq('id',g.id).eq('rnd',t));
  say(bad.length?'Over the limit, deals ignored: '+bad.join(', '):'Period closed.');
}
const baseMaster=master;
master=async function(){
  clearInterval(timer);await baseMaster();
  const p=$('pick');if(!p)return;
  p.insertAdjacentHTML('afterend',' <button id="del" class="danger">Delete this game</button>');
  $('del').onclick=async()=>{if(!confirm(`Delete "${p.selectedOptions[0].text}" with all its contracts, scores and group links? This cannot be undone.`))return;
    clearInterval(timer);must(await db.from('games').delete().eq('id',p.value));await master();say('Game deleted.')};
};
const baseRoute=route;
const go=()=>{clearInterval(timer);baseRoute()};
onhashchange=go;go();
