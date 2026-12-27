// Supabase connection, form validation and classroom defaults
const $ = (id) => document.getElementById(id);
let db;
try {
  if (!window.supabase?.createClient) throw new Error("Missing supabase.js");
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
} catch {
  startupError("Could not start Supabase. Check supabase.js and the project URL and publishable key in config.js.");
}
const say = (t) => {
  $("msg").textContent = t;
  if (t) scrollTo(0, 0);
};
// Keep field feedback in English regardless of browser locale.
let reporting = false;
document.addEventListener("invalid", (event) => {
  event.preventDefault();
  if (reporting) return;
  reporting = true;
  setTimeout(() => { reporting = false; }, 0);
  const field = event.target;
  const v = field.validity;
  const label = field.labels?.[0]?.textContent.trim() ||
    (field.dataset.r ? "Route distance" : LABEL[field.dataset.k]) || "Value";
  const hint = v.rangeUnderflow ? "Enter at least " + field.min + "." :
    v.rangeOverflow ? "Enter no more than " + field.max + "." :
    v.stepMismatch ? (field.step === "0.01" || field.step === ".01" ?
      "Use at most two decimal places." : "Enter a whole number.") :
    field.type === "number" ? "Enter a valid number." : "Enter a value.";
  say(label + " — " + hint);
  field.focus({preventScroll:true});
}, true);
const must = ({ data, error }) => {
  if (error) {
    say(error.message);
    throw error;
  }
  return data;
};
const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");
// Classroom preset
const BASE = {
  producer: { demand: 40, coef: 0.8, cost: 40 },
  receiver: { demand: 30, coef: 0.9, cost: 60, sA: 0.6, sB: 0.6 },
};
const DIST = [
  [30, 50, 90, 40],
  [40, 30, 50, 90],
  [90, 40, 30, 50],
  [50, 90, 40, 30],
]; // rows WR, columns WP
const LABEL = {
  waste: "Waste type",
  demand: "Market demand (t)",
  coef: "Waste or input coefficient",
  cost: "Discharge or purchase cost (€/t)",
  sA: "Conversion factor A",
  sB: "Conversion factor B",
};

const PER = ["Mon 08–16", "Mon 16–24"];
["Tue", "Wed", "Thu", "Fri"].forEach((d) =>
  ["00–08", "08–16", "16–24"].forEach((h) => PER.push(d + " " + h)),
);
const req = (d) => Math.ceil(d.demand * d.coef - 1e-9),
  pc = (x) => (x * 100).toFixed(1) + "%";
const tbl = (head, rows) =>
  `<div class="scroll"><table><tr>${head.map((h) => "<th>" + h).join("")}</tr>${rows.join("") || "<tr><td>Nothing yet"}</table></div>`;
const fullName = (c) => c.replace(/^W([PR])(\d+)$/, (m, t, n) => `Waste ${t === "P" ? "Provider" : "Receiver"} ${n} (${m})`);
const payText = (k, me) => {
  if (!+k.pay) return "None";
  const from = k.pay > 0 ? k.receiver : k.producer, amount = "€" + Math.abs(k.pay);
  if (!me) return `${k.pay > 0 ? "Receiver pays provider" : "Provider pays receiver"} ${amount}`;
  return from === me ? `You pay ${amount}` : `${k.pay > 0 ? "Receiver" : "Provider"} pays you ${amount}`;
};
const money = (x) => "€" + Number(x).toFixed(2);
const order = (a, b) => a.localeCompare(b, undefined, { numeric: true });

// Results use the cumulative scores saved at each close. The fourth item
// contains the single-round figures and is private to the group and master.
function roundBreakdown(entries, i, code, capacity, expanded) {
  const a=entries[i][3], b=entries[i-1]?.[3], wp=code.startsWith("WP");
  if (!a) return "";
  const euro = v => "€"+Number(v).toLocaleString("en-IE",{maximumFractionDigits:2});
  const net = a.base-a.actual;
  const cents = v => Math.round(v*100)/100;
  const change = v => v===0 ? "stayed the same" : (v>0?"rose":"fell")+" by "+euro(Math.abs(v));
  let explanation = "";
  if (b) {
    const delta = +(a.used-b.used).toFixed(4);
    const volume = !delta ? "was unchanged" : (delta>0?"rose":"fell")+" by "+Math.abs(delta)+" t";
    const contractChange = cents((a.actual-a.remaining)-(b.actual-b.remaining));
    explanation = `<p>Compared with round ${i}, ${wp?'waste diverted':'input replaced'} ${volume}.
      ${wp?'Disposal':'Purchase'} costs ${change(cents(a.remaining-b.remaining))} and net contract costs ${change(contractChange)}.
      Savings ${change(cents(net-(b.base-b.actual)))}.</p>`;
  }
  const transfer = a.transfer ? (a.transfer>0?" + payment made ":" − payment received ")+euro(Math.abs(a.transfer)) : "";
  return `<section class="panel breakdown"><h2>Round ${i+1} only <small>· ${PER[i]} · ${esc(code)}</small></h2>
    <p><b>${a.used} t ${wp?'of waste diverted':'of input replaced'} · ${euro(Math.abs(net))} ${net<0?'extra cost':'saved'}</b></p>
    ${explanation}
    <details ${expanded?"open":""}><summary>How the scores are calculated</summary>
      ${capacity?`<p>Round ${i+1} environmental score = ${a.used} t ÷ ${capacity} t = ${pc(a.used/capacity)}.</p>`:""}
      <p>${wp?'Disposal':'Purchases'} ${euro(a.remaining)} + treatment ${euro(a.treatment)} + transport ${euro(a.freight)} + signing fees ${euro(a.fees)}${transfer} = ${euro(a.actual)}.</p>
      <p>Round ${i+1} economic score = (${euro(a.base)} − ${euro(a.actual)}) ÷ ${euro(a.base)} = ${pc(net/a.base)}.</p>
      <p>The chart uses total tonnes and costs from round 1 through round ${i+1}. Changes are in percentage points.</p>
    </details></section>`;
}

function revealScoreRound() {
  const root = $("scores");
  if (!root) return;
  for (const box of root.querySelectorAll(".chart-scroll, .report .scroll")) {
    const target = box.querySelector('th.activecol, [data-r][aria-pressed=true]');
    if (!target || !box.clientWidth) continue;
    const rect = target.getBoundingClientRect(), frame = box.getBoundingClientRect();
    const sticky = box.querySelector("th.metric")?.getBoundingClientRect().right ?? frame.left;
    if (rect.right > frame.right-10 || rect.left < sticky)
      box.scrollLeft += rect.right - frame.right + 10;
  }
}

// The chart and rankings always use the saved cumulative percentages.
// The master's optional per-round table uses each company's actual capacity.
function showResults(g, companies = []) {
  const root = $("scores"), hist = g.history || [], master = !g.code;
  const last = hist.length-1;
  if (!hist.length) {
    root.innerHTML = '<h2>Results</h2><section class="panel">Scores will appear when round 1 closes.</section>';
    return;
  }
  const groups = Object.keys(hist[last]).sort(order);
  const capacities = new Map(companies.map(c => [c.code, req(c.data)]));
  const colors = ["#0057df","#008260","#7433b3","#916300","#bd0064","#b64b00","#007585","#ac2c33"];
  const palette = new Map(groups.map(c => {
    const n = Number(c.slice(2))-1;
    const i = n + (c.startsWith("WR") ? 4 : 0);
    return [c, n<4 ? colors[i] : `hsl(${(137.508*n+(c.startsWith("WP")?0:70))%360} 68% 37%)`];
  }));
  let selected = Math.min(last, Number(root.dataset.round ?? last));
  let all = master || groupTab==="all";
  let cumulative = root.dataset.mode!=="single";
  let focus = root.dataset.focus || "";

  function team(c, legend=false) {
    const symbol = c.startsWith("WP") ? "●" : "■";
    return `<button data-team="${esc(c)}" aria-pressed="${focus===c}" title="Highlight ${esc(fullName(c))}">
      <span style="color:${palette.get(c)}">${symbol}</span> ${esc(c)}${legend && c===g.code?" (you)":""}</button>`;
  }

  function chart(j,codes) {
    const values = hist.flatMap(h => codes.map(c => h[c][j]*100));
    const min = Math.min(0,...values), max = Math.max(10,...values);
    const step = Math.ceil((max-min)/20)*5;
    const low = Math.floor(min/step)*step, high = Math.ceil(max/step)*step;
    const L = 49 + Math.max(0,String(low).length-3,String(high).length-3)*9;
    const W = Math.max(420,L+25+last*38), R=W-25, H=232;
    const x = i => last ? L+(R-L)*i/last : (L+R)/2;
    const y = v => H-12-(H-28)*(100*v-low)/(high-low);
    let lines="";
    for (let n=low; n<=high; n+=step) {
      const z=y(n/100);
      lines+=`<path d="M${L} ${z}H${R}" stroke="${n?'#d7e1dc':'#8ca098'}"/>
        <text x="${L-9}" y="${z+5}" font-size="14" text-anchor="end">${n}%</text>`;
    }
    lines+=`<path d="M${x(selected)} 7V${H-12}" stroke="#39504a" stroke-dasharray="4 4" stroke-width="1.5"/>`;
    for (const c of codes) {
      const color=all?palette.get(c):j?"#0057df":"#00764e";
      const points=hist.map((h,i)=>x(i)+","+y(h[c][j])).join(" ");
      lines+=`<g data-line="${esc(c)}" stroke="${color}" fill="${color}">
        <polyline fill="none" stroke-width="3.3" stroke-linejoin="round" points="${points}"/>`;
      hist.forEach((h,i)=>{
        const a=x(i), b=y(h[c][j]), r=i===selected?7:4.7;
        lines+=`<g stroke="white" stroke-width="1.4">${c.startsWith("WP")?
          `<circle cx="${a}" cy="${b}" r="${r}"/>`:
          `<rect x="${a-r}" y="${b-r}" width="${2*r}" height="${2*r}" rx="1"/>`}</g>`;
      });
      lines+="</g>";
    }
    const value=hist[selected][g.code]?.[j];
    const diff=selected&&!all?+((value-hist[selected-1][g.code][j])*100).toFixed(1):0;
    const change=!selected?"First round":!diff?"No change":(diff>0?"↑ +":"↓ −")+Math.abs(diff)+" points since round "+selected;
    const buttons=hist.map((h,i)=>{
      const label=codes.map(c=>esc(c)+" "+pc(h[c][j])).join(", ");
      return `<button data-r="${i}" aria-label="Round ${i+1}. ${label}" title="${label}" aria-pressed="${i===selected}"
        style="left:${100*x(i)/W}%;width:${Math.min(11,100*(R-L)/W/Math.max(1,last))}%"><span>${i+1}</span></button>`;
    }).join("");
    return `<div class="plot"><h3>${j?"Economic score":"Environmental score"}</h3>
      <div class="sub">${j?"Savings compared with costs without contracts":"Share of waste diverted or input replaced"}</div>
      ${all?"":`<div class="myvalue"><strong style="color:${j?'#0057df':'#00764e'}">${pc(value)}</strong> ${change}</div>`}
      <div class="chart-scroll"><div class="lines" style="min-width:${L+25+last*36}px">
      <svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${lines}</svg>${buttons}</div></div></div>`;
  }

  function tableScore(row,c,j) {
    if (cumulative) return pc(row[j]);
    const a=row[3], capacity=capacities.get(c);
    if (!a || (j ? !a.base : !capacity)) return "—";
    return pc(j ? 1-a.actual/a.base : a.used/capacity);
  }

  function report() {
    const columns=hist.map((_,i)=>`<th scope="col" class="${i===selected?'activecol':''}">Round ${i+1}</th>`).join("");
    const rows=groups.map(c=>[0,1].map(j=>`<tr>
      ${j?"":`<td class="code" rowspan="2" data-row="${esc(c)}">${team(c)}</td>`}
      <td class="metric">${j?"Economic":"Environmental"}</td>
      ${hist.map((snap,i)=>`<td class="${i===selected?'activecol':''}">${tableScore(snap[c],c,j)}</td>`).join("")}</tr>`).join("")).join("");
    return `<section class="panel report"><div class="reshead"><h2>Scores by round</h2>
      <div class="switch"><button data-mode="total" aria-pressed="${cumulative}">Cumulative</button>
      <button data-mode="single" aria-pressed="${!cumulative}">Round only</button></div></div>
      <small>${cumulative?"Each column shows the scores up to the end of that round.":"Each column shows that round alone. The charts and rankings stay cumulative."}</small>
      <div class="scroll" tabindex="0" role="region" aria-label="Scores by round"><table>
      <thead><tr><th class="code" scope="col">Group</th><th class="metric" scope="col">Score</th>${columns}</tr></thead>
      <tbody>${rows}</tbody></table></div></section>`;
  }

  function rankings() {
    const h=hist[selected], total=c=>h[c][0]+h[c][1];
    const tables=[["WP","Waste providers"],["WR","Waste receivers"]].map(([prefix,title])=>{
      const list=groups.filter(c=>c.startsWith(prefix)).sort((a,b)=>total(b)-total(a) || order(a,b));
      const rows=list.map((c,k)=>`<tr data-row="${esc(c)}"><td>${k+1}</td><td>${team(c)}</td>
        <td>${pc(h[c][0])}</td><td>${pc(h[c][1])}</td></tr>`);
      return `<div><h3>${title}</h3>${tbl(["Rank","Group","Environmental","Economic"],rows)}</div>`;
    });
    return `<section class="panel rankbox"><h2>Rankings after round ${selected+1}</h2>
      <small>Ranked by the sum of both scores.</small><div class="twoplots">${tables.join("")}</div></section>`;
  }

  function highlight() {
    root.querySelectorAll("[data-line]").forEach(line=>{
      line.style.opacity=!focus || line.dataset.line===focus?1:.22;
      if (line.dataset.line===focus) line.parentNode.append(line);
    });
    root.querySelectorAll("[data-team]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.team===focus)));
    root.querySelectorAll("[data-row]").forEach(row=>row.classList.toggle("picked",row.dataset.row===focus));
  }

  function render() {
    const codes=all?groups:[g.code], expanded=root.querySelector("details")?.open;
    const tabs=`<div class="switch"><button data-scope="mine" aria-pressed="${!all}">My scores</button>
      <button data-scope="all" aria-pressed="${all}">All groups</button></div>`;
    root.innerHTML=`<div class="reshead"><h2>Results</h2>${master?"":tabs}</div>
      <section class="panel compareplots"><div class="plothead"><div><b>Cumulative scores after round ${selected+1}</b>
      <div class="axisnote">Select a round on either chart${all?" · Tap a group name to highlight both lines":""}</div></div>
      ${all?`<div class="legend">${groups.map(c=>team(c,true)).join("")}</div>`:""}</div>
      <div class="twoplots">${chart(0,codes)}${chart(1,codes)}</div></section>
      ${master?report()+rankings():all?"":roundBreakdown(hist.map(h=>h[g.code]),selected,g.code,req(g.data),expanded)}`;
    highlight();
    revealScoreRound();
  }

  root.onclick=e=>{
    const b=e.target.closest("button");
    if (!b) return;
    if (b.dataset.mode) {
      root.dataset.mode=b.dataset.mode;
      cumulative=b.dataset.mode==="total";
      const left=root.querySelector(".report .scroll").scrollLeft;
      root.querySelector(".report").outerHTML=report();
      root.querySelector(".report .scroll").scrollLeft=left;
      root.querySelector("[data-mode][aria-pressed=true]").focus({preventScroll:true});
      highlight();
      return;
    }
    if (b.dataset.team) {
      root.dataset.focus=focus=focus===b.dataset.team?"":b.dataset.team;
      highlight();
      return;
    }
    const index=[...root.querySelectorAll(".plot")].indexOf(b.closest(".plot"));
    if (b.dataset.scope) {
      groupTab=b.dataset.scope;
      all=groupTab==="all";
      root.dataset.focus=focus="";
    } else if (b.dataset.r!==undefined) {
      selected=+b.dataset.r;
      if (selected===last) delete root.dataset.round;
      else root.dataset.round=selected;
    } else return;
    render();
    if (e.detail===0) {
      const target=b.dataset.scope?root.querySelector("[data-scope][aria-pressed=true]"):root.querySelectorAll("[data-r][aria-pressed=true]")[index];
      target?.focus({preventScroll:true});
    }
  };
  render();
}

// Shared contract table and details
function contractStatus(k) {
  if (k.status === "offered") return "Pending";
  return k.status === "agreed" ? "Agreed" : "Disagreed";
}
const timeRange = k => PER[k.first_rnd] + (k.first_rnd === k.last_rnd ? "" : " to " + PER[k.last_rnd]);
const badge = k => `<span class="state ${contractStatus(k).toLowerCase()}">${contractStatus(k)}</span>`;
const pageSize = 10;

function contractDetails(dialog, k, p, material, me, actions = "") {
    dialog.dataset.id = k.id;
    dialog.dataset.version = JSON.stringify(k);
    const km = p.dist[k.receiver][k.producer];
    const duration = k.last_rnd - k.first_rnd + 1;
    const prod = !me || me === k.producer;
    const sender = k.offered_by === me ? "you" : k.offered_by;
    const costRow = (title, cost, percent) => {
      const myShare = prod ? percent : +(100-percent).toFixed(2);
      const amount = pct => `${money(cost*pct/100)} <small>${pct}%</small>`;
      return `<tr><td>${title}</td><td>${amount(myShare)}</td><td>${amount(+(100-myShare).toFixed(2))}</td></tr>`;
    };
    dialog.innerHTML = `
      <div class="dialog-head"><h2 id="contractTitle">Contract details</h2><button class="ghost" id="dismiss" autofocus>Close</button></div>
      <div class="pair"><b>${esc(k.producer)} → ${esc(k.receiver)}</b> ${badge(k)}</div>
      <p>${timeRange(k)} · ${duration} period${duration===1?"":"s"} · ${km} km<br>
      Type ${esc(material)} · ${k.qty} t per period · ${+(duration*k.qty).toFixed(2)} t total</p>
      <div class="message"><b>Message from ${esc(sender)}</b><div>${esc(k.offer_message || "No message included.")}</div></div>
      <h3>Costs per period</h3>
      <div class="scroll"><table>
        <thead><tr><th>Cost</th><th>${me ? "You ("+esc(me)+")" : esc(k.producer)}</th><th>${esc(prod?k.receiver:k.producer)}</th></tr></thead>
        <tbody>${costRow("Treatment", k.qty*p.urc,k.treat)}${costRow("Transport", k.qty*km*p.utc,k.trans)}</tbody>
      </table></div>
      <p><b>Signing fee</b> · ${money(p.cc)} per team, once<br><b>One-off payment</b> · ${me ? payText(k,me) : !+k.pay ? "None" : esc(k.pay > 0 ? k.receiver : k.producer)+" pays "+esc(k.pay > 0 ? k.producer : k.receiver)+" "+money(Math.abs(k.pay))}</p>
      ${actions ? `<div class="responses">${actions}</div>` : ""}`;
    $("dismiss").onclick = () => dialog.close();
}

// Group dashboard, offers and responses
async function fetchCompany(token) {
  const g = must(await db.rpc("get_company", { p_token: token }));
  if (!g)
    return say(
      "This link is not valid. Ask your game master for a new one.",
    );
  return g;
}

// One refresh schedule for the current group or game master dashboard.
// Schedule after a read finishes so a slow connection cannot pile up polls.
let stopRefreshing = () => {};
function watchGame(read, active, finished, isOpen, busy = () => false) {
  stopRefreshing();
  let timer, stopped = false, running = false, version = 0;

  function stop() {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", visibilityChanged);
  }

  function schedule() {
    clearTimeout(timer);
    if (stopped || !active() || finished()) return stop();
    if (!document.hidden) timer = setTimeout(poll, isOpen() ? 5000 : 15000);
  }

  // Explicit actions always refresh immediately, superseding older reads.
  async function refreshNow() {
    if (stopped || !active()) return;
    clearTimeout(timer);
    const current = ++version;
    running = true;
    try {
      await read();
    } finally {
      if (current === version) {
        running = false;
        schedule();
      }
    }
  }

  function poll() {
    if (stopped || !active() || finished()) return stop();
    if (document.hidden || running) return;
    if (busy()) return schedule();
    return refreshNow();
  }

  function visibilityChanged() {
    clearTimeout(timer);
    if (!document.hidden) poll();
  }

  stopRefreshing = stop;
  document.addEventListener("visibilitychange", visibilityChanged);
  schedule();
  return refreshNow;
}

let groupDashTab = "overview", contractPage = 1, activeGroup;
async function group(token, snapshot, roundOpen) {
  if (activeGroup !== token) {
    activeGroup = token;
    contractPage = 1;
    groupDashTab = "overview";
    groupTab = "mine";
  }
  let g = snapshot ?? await fetchCompany(token);
  if (location.hash.slice(1) !== token) return;
  if (!g) {
    $("app").replaceChildren();
    return;
  }
  setTitle(g.game);
  const roundState = async () => {
    const result = await db.rpc("is_round_open", { p_token: token });
    if (["PGRST202", "42883"].includes(result.error?.code)) {
      say("Round controls are unavailable. Ask your game master to check the is_round_open function in Supabase.");
      return null;
    }
    return must(result);
  };
  const open = g.rnd >= PER.length ? false : snapshot ? roundOpen : await roundState();
  if (location.hash.slice(1) !== token) return;
  const start = g.rnd,
    prod = g.role === "producer",
    canOffer = open && start < PER.length,
    opts = PER.map((p, i) =>
      i < start ? "" : `<option value="${i}">${p}</option>`,
    ).join("");
  const num = (t, id, v) =>
    `<label>${t} <input id="${id}" type="number" required step=".01" min="0" value="${v}"></label> `;

  $("app").replaceChildren();
  const statusText = start >= PER.length ? "Game finished"
    : open === null ? "Round status unavailable"
    : open ? `Round ${start + 1} is open · ${PER[start]}`
    : start === 0 ? "Waiting for round 1 to open"
    : `Round ${start} is closed · Review your results while you wait`;

  $("app").insertAdjacentHTML(
    "afterbegin",
    `<div class="dash-status ${canOffer ? "open" : "closed"}">${statusText}</div>
     <div id="g-overview" class="dash-pane"></div>
     <dialog class="panel" id="contractDialog" aria-labelledby="contractTitle"></dialog>
     <div id="g-contracts" class="dash-pane"><div id="g-offer"></div><section id="live" class="panel"></section></div>
     <div id="g-results" class="dash-pane"><div id="scores"></div></div>`,
  );

  function renderOverview(){
    const d=g.data, p=g.params, capacity=req(d), usual=capacity*d.cost;
    if(start>=PER.length){
      $("g-overview").innerHTML=`<section class="panel">All periods are complete. <button id="finalResults">View results →</button></section>`;
      $("finalResults").onclick=()=>document.querySelector('[data-tab="results"]').click();
      return;
    }
    const period=canOffer?"this period":"for "+PER[start];
    const materialFactor=(g,code)=>prod?1:Number(d["s"+g.partners.find(o=>o.code===code).waste]);
    const committed=g.contracts.filter(k=>k.status==="agreed" && k.first_rnd<=start && start<=k.last_rnd);
    const incoming=g.contracts.filter(k=>k.status==="offered"&&k.offered_by!==g.code);
    const other=k=>prod?k.receiver:k.producer;
    const km=code=>prod?p.dist[code][g.code]:p.dist[g.code][code];
    const amount=n=>+n.toFixed(4);
    const cash=n=>"€"+n.toLocaleString("en-IE",{maximumFractionDigits:2});
    const split=v=>(prod?v:100-v)/100;
    let used=0,costs=0;
    for(const k of committed){
      used+=k.qty*materialFactor(g,k.producer);
      costs+=k.qty*(split(k.treat)*p.urc+split(k.trans)*p.utc*km(other(k)));
      if(k.first_rnd===start)costs+=Number(p.cc)+(prod?-k.pay:+k.pay);
    }
    const left=amount(capacity-used), savings=+(used*d.cost-costs).toFixed(8);
    const agreedCost=usual-savings;
    const minCost=Math.min(0,agreedCost), span=Math.max(usual,agreedCost)-minCost||1;
    const costRow=(label,value,color)=>`
      <div class="cost-row"><span>${label}</span>
        <div class="cost-track" aria-hidden="true"><div style="background:${color};margin-left:${(Math.min(0,value)-minCost)/span*100}%;width:${Math.abs(value)/span*100}%"></div></div>
        <b>${cash(value)}</b>
      </div>`;
    const pending=canOffer && incoming[0];
    const tonnes=amount(committed.reduce((total,k)=>total+Number(k.qty),0));
    const view=$("g-overview");
    const expanded=$("assumptions")?.open;
    view.innerHTML=`
    <section class="panel position">
      <div class="figures">
        <div>
          <div class="eyeline">${prod?"Waste to provide":"Waste to receive"} ${period}</div>
          <div class="big">${prod?`${left} t <span>of ${capacity} t left</span>`:`${tonnes} t <span>in agreed contracts</span>`}</div>
          <div class="meter" role="img" aria-label="${pc(used/capacity)} covered by agreements"><div style="width:${used/capacity*100}%"></div></div>
          <div class="caption"><i></i>${prod?`${tonnes} t in agreed contracts (${pc(used/capacity)})`:`${amount(used)} of ${capacity} t of input replaced (${pc(used/capacity)}) · ${left} t left`}</div>
        </div>
        <div>
          <div class="eyeline">Expected ${savings<0?"extra cost":"savings"} ${period}</div>
          <div class="big ${savings<0?"over":""}">${cash(Math.abs(savings))}</div>
          <div class="cost-chart">
            ${costRow("Without contracts",usual,"#aab5b1")}
            ${costRow("With agreed contracts",agreedCost,savings<0?"#db835d":"#74af8a")}
          </div>
        </div>
      </div>
      <details id="assumptions" ${expanded?"open":""}>
        <summary>Company figures and calculations</summary>
        <p>Demand ${esc(d.demand)} t × ${prod?"waste":"input"} coefficient ${esc(d.coef)}, rounded up to ${capacity} t per period. ${prod?"Disposing of":"Buying"} ${capacity} t at ${cash(d.cost)}/t costs ${cash(usual)}.</p>
        ${prod?"":`<p>Each tonne of type A replaces ${esc(d.sA)} t of input. Each tonne of type B replaces ${esc(d.sB)} t.</p>`}
        <p>You avoid ${cash(used*d.cost)} in ${prod?"disposal":"purchase"} costs. Your share of contract costs, including any fees and net payments, is ${cash(costs)}. Pending offers do not count.</p>
        <p>Transport costs ${cash(p.utc)} per tonne per km. Treatment costs ${cash(p.urc)} per tonne shipped. Each team pays ${cash(p.cc)} once when a contract starts.</p>
      </details>
      ${pending?`<div class="reply"><div><b>${esc(other(pending))} offers ${esc(pending.qty)} t per period</b><small>${timeRange(pending)} · Your turn to respond</small></div>
       <button id="review">Review offer →</button></div>`:""}
    </section>
    <section class="panel compare">
      <h2>Compare ${prod?"receivers":"providers"}</h2>
      <p>${prod?`Each tonne you send saves ${cash(d.cost)} in disposal. Negotiate your share of transport and treatment so you still save after the signing fee.`:
       `Each tonne of input you replace saves ${cash(d.cost)}. Compare how much each material replaces before agreeing on transport and treatment costs.`}</p>
      <div class="scroll"><table><thead><tr>
        <th>Partner</th><th>Distance</th>${prod?"":"<th>Input replaced / t</th>"}<th>Transport / t</th><th aria-label="Action"></th></tr></thead>
        <tbody>${[...g.partners].sort((a,b)=>km(a.code)-km(b.code)).map(o=>`<tr>
        <td><b>${esc(o.code)}</b>${prod?"":" · Type "+esc(o.waste)}</td><td>${esc(km(o.code))} km</td>
        ${prod?"":`<td>${materialFactor(g,o.code)} t</td>`}<td>${cash(km(o.code)*p.utc)}</td>
        <td><button class="ghost" ${canOffer?"":"disabled"} data-partner="${esc(o.code)}" aria-label="Make an offer to ${esc(o.code)}">Make offer →</button></td></tr>`).join("")}</tbody>
      </table></div>
      <small>Transport and treatment (${cash(p.urc)}/t) are split between teams. Signing fee: ${cash(p.cc)} per team, once.</small>
    </section>`;
    view.onclick=e=>{
      const partner=e.target.dataset.partner;
      if(!partner&&e.target.id!=="review")return;
      document.querySelector('[data-tab="contracts"]').click();
      if(partner){
        $("to").value=partner;
        $("to").onchange();
        $("q").focus({preventScroll:true});
        $("q").select();
        $("offer").scrollIntoView({block:"nearest"});
      }else{
        contractPage=1+Math.floor((g.contracts.length-1-g.contracts.findIndex(k=>k.id===pending.id))/pageSize);
        renderContracts();
        $("live").scrollIntoView({block:"nearest"});
        showContract(pending);
      }
    };
  }
  renderOverview();

  sidebar([["overview","Overview"],["contracts","Contracts"],["results","Results"]],groupDashTab,id=>{
    groupDashTab=id;
    if(id==="results") requestAnimationFrame(revealScoreRound);
    for(const page of ["overview","contracts","results"]) $("g-"+page).hidden = page!==id;
    say("");
  });
  const identity=document.createElement("strong");
  identity.id="groupName";
  identity.textContent=fullName(g.code)+(prod?" - Material "+g.data.waste:"");
  $("tabs").append(identity);
  // Step 2: Make an Offer pane
  const notesKey = (i) => "is-notes-" + token + "-" + i;
  if (!canOffer) {
    $("g-offer").innerHTML = `<section class="panel"><p><b>No active offer window.</b> ${start > 13 ? "The game has finished." : "Wait for the game master to open the next round."}</p></section>`;
  } else {
    const distance = (code) => prod ? g.params.dist[code][g.code] : g.params.dist[g.code][code];
    $("g-offer").innerHTML =
      `<section id="offer" class="panel">
        <div class="offer-head">
          <h2>Make an offer</h2>
          <p class="muted">Enter your share of each cost. Your partner pays the rest.</p>
        </div>
        <div class="form-grid">
          <label>Partner <select id="to">${(g.partners || []).map((o) =>
            `<option value="${esc(o.code)}">${esc(o.code)} · ${distance(o.code)} km${prod ? "" : " · Type " + esc(o.waste)}</option>`
          ).join("")}</select></label>
          <label>From <select id="f">${opts}</select></label>
          <label>Until <select id="l">${opts}</select></label>
          ${num("Waste per period (t)", "q", 10)}
          ${num("Your treatment share (%)", "g", 50)}
          ${num("Your transport share (%)", "a", 50)}
          <label>One-off payment <select id="dir"><option value="me">You pay the ${prod ? "receiver" : "provider"}</option><option value="them">The ${prod ? "receiver" : "provider"} pays you</option></select></label>
          ${num("Amount € (once)", "pay", 0)}
        </div>
        <label class="message-label">
          <span>Message to partner (optional)<small id="counter">0 / 120</small></span>
          <textarea id="comment" rows="2" maxlength="120" placeholder="Suggest a cost split or explain your offer…" aria-describedby="counter"></textarea>
        </label>
        <div class="offer-actions">
          <button id="send">Send offer</button>
          <span id="feedback" role="status"></span>
        </div>
        <details id="guide-wrap" class="guide-box">
          <summary>Try one period on paper (calculation guide)</summary>
          <div id="guide"></div>
          <label class="private-label">Private estimate for this period
            <input id="notes" type="text" maxlength="160" placeholder="Only you can see this estimate">
          </label>
        </details>
      </section>`;
    $("comment").oninput = () => {
      $("counter").textContent = $("comment").value.length + " / 120";
    };
    const notes = $("notes");
    notes.value = sessionStorage.getItem(notesKey(start)) || "";
    notes.oninput = () => sessionStorage.setItem(notesKey(start), notes.value);

    const guide = () => {
      const partner = $("to").value,
        p = g.params,
        d = g.data;
      const km = distance(partner);
      const factor = prod
        ? 1
        : d["s" + g.partners.find((o) => o.code === partner).waste];
      $("guide").innerHTML = `
        <p><b>${km} km · ${req(d)} t per period · ${money(d.cost)}/t ${prod ? "disposal" : "purchase"}</b></p>
        <ol><li>${prod ? "Waste diverted = tonnes sent." : "Input replaced = tonnes received × " + factor + "."} Multiply by ${money(d.cost)} for avoided cost.</li>
        <li>Subtract your shares of treatment (tonnes shipped × €${p.urc}) and transport (tonnes shipped × ${km} × €${p.utc}).</li>
        <li>In the first period of each deal only, subtract €${p.cc} and subtract a payment you make, or add a payment you receive.</li></ol>
        <p>Include other active deals. Divide total tonnes ${prod ? "diverted" : "replaced"} by ${req(d)} for your environmental score. Divide savings by the usual cost (${req(d)} × €${d.cost}) for your economic score. Multiply each by 100 for %.</p>
        <small>Ask your partner what cost split would let both teams save money.</small>`;
    };

    $("to").onchange = guide;
    guide();
    $("f").onchange = () => {
      if (+$("l").value < +$("f").value) $("l").value = $("f").value;
      for (const option of $("l").options) option.disabled = +option.value < +$("f").value;
    };
    $("q").min = ".01";
    $("g").max = $("a").max = "100";
    $("send").onclick = async (e) => {
      const btn = e.target;
      for (const id of ["q", "g", "a", "pay", "comment"])
        if (!$(id).reportValidity()) return;
      btn.disabled = true;
      try {
        const message = $("comment").value.trim();
        const result = await db.rpc(message ? "offer_contract_with_message" : "offer_contract", {
          p_token: token,
          p_partner: $("to").value,
          p_first: +$("f").value,
          p_last: +$("l").value,
          p_qty: +$("q").value,
          p_treat: asProvider("g"),
          p_trans: asProvider("a"),
          p_pay: +$("pay").value * (($("dir").value === "me") === prod ? -1 : 1),
          ...(message ? {p_message: message} : {}),
        });
        if (!dialog.isConnected) return;
        if (message && ["PGRST202","42883"].includes(result.error?.code)) {
          say("Offer not sent. Ask the game master to enable messages, or clear the message and retry.");
          return;
        }
        must(result);
        $("comment").value = "";
        $("comment").oninput();
        $("feedback").textContent = "Offer sent.";
        say("");
        contractPage = 1;
        await refresh();
        if (dialog.isConnected) $("live").scrollIntoView({block:"nearest"});
      } finally {
        btn.disabled = false;
      }
    };
  }

  // Show previous estimate in Results if it exists
  if (start > 0 && sessionStorage.getItem(notesKey(start - 1))) {
    const note = document.createElement("p");
    note.className = "panel";
    note.textContent =
      "Your previous estimate (period " +
      start +
      "): " +
      sessionStorage.getItem(notesKey(start - 1));
    $("scores").before(note);
  }

  const asProvider = (id) => prod ? +$(id).value : +(100 - $(id).value).toFixed(2);
  function actionHint(k) {
    if (!canOffer || k.status !== "offered") return "";
    return k.offered_by === g.code ? "<small>Awaiting partner</small>" : "<small>Your turn</small>";
  }
  function renderContracts() {
    const pages = Math.max(1, Math.ceil(g.contracts.length / pageSize));
    contractPage = Math.min(contractPage, pages);
    const end = g.contracts.length - (contractPage - 1) * pageSize;
    const rows = g.contracts.slice(Math.max(0, end - pageSize), end).reverse().map(k => `<tr>
      <td><b>${esc(k.producer)} → ${esc(k.receiver)}</b></td>
      <td>${timeRange(k)}</td><td>${badge(k)}${actionHint(k)}</td>
      <td><button class="ghost" data-contract="${esc(k.id)}" aria-haspopup="dialog">Details</button></td></tr>`).join("");
    $("live").innerHTML = `<div class="offer-head"><h2>All contracts</h2></div>
      <div class="scroll"><table aria-label="All contracts">
        <thead><tr><th>Partners</th><th>Periods</th><th>Status</th><th aria-label="Details"></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4">No contracts yet.</td></tr>'}</tbody>
      </table></div>
      ${pages > 1 ? `<nav class="pager" aria-label="Contract pages">
        <button class="ghost" data-page="-1" ${contractPage===1?"disabled":""}>Previous</button>
        <span aria-live="polite">Page ${contractPage} of ${pages}</span>
        <button class="ghost" data-page="1" ${contractPage===pages?"disabled":""}>Next</button>
      </nav>` : ""}`;
  }

  const dialog = $("contractDialog");
  function showContract(k) {
    const actions = k.status !== "offered" || !canOffer ? "" : k.offered_by === g.code ?
      '<button data-response="withdraw" class="danger">Withdraw offer</button>' :
      '<button data-response="accept">Accept</button><button data-response="reject" class="danger">Reject</button>';
    const material = prod ? g.data.waste : g.partners.find(o => o.code === k.producer)?.waste;
    contractDetails(dialog, k, g.params, material, g.code, actions);
    dialog.querySelectorAll("[data-response]").forEach(button => {
      button.onclick = async () => {
        const controls = dialog.querySelectorAll("[data-response]");
        controls.forEach(b => b.disabled = true);
        try {
          const result = await db.rpc("answer_contract", {
            p_token: token, p_id: k.id, p_accept: button.dataset.response === "accept",
          });
          if (!dialog.isConnected) return;
          if (dialog.dataset.id === k.id) dialog.close();
          say("");
          await refresh();
          must(result);
          if (dialog.isConnected) focusDetails(k);
        } finally {
          controls.forEach(b => b.disabled = false);
        }
      };
    });
    if (!dialog.open) dialog.showModal();
  }
  function focusDetails(k) {
    const button = [...$("live").querySelectorAll("[data-contract]")].find(b => b.dataset.contract === k.id);
    button?.focus({preventScroll:true});
  }
  $("live").onclick = event => {
    if (event.target.dataset.page) {
      contractPage += Number(event.target.dataset.page);
      renderContracts();
      $("live").scrollIntoView({block:"start"});
      $("live").querySelector("button[data-contract]")?.focus({preventScroll:true});
      return;
    }
    const k = g.contracts.find(item => item.id === event.target.dataset.contract);
    if (k) showContract(k);
  };

  let latest = 0;
  async function readGroup() {
    const request = ++latest;
    const next = must(await db.rpc("get_company", {p_token: token}));
    if (request !== latest || !dialog.isConnected) return;
    const nextOpen = next && next.rnd < PER.length ? await roundState() : false;
    if (request !== latest || !dialog.isConnected) return;
    if (!next || next.rnd !== start || open !== nextOpen ||
        JSON.stringify([next.params,next.data,next.partners]) !== JSON.stringify([g.params,g.data,g.partners])) {
      stopRefreshing();
      if (!next) return route();
      // Rebuild the round with the data we just read, without fetching it twice.
      say("");
      return group(token, next, nextOpen);
    }
    const changed = JSON.stringify(g.contracts) !== JSON.stringify(next.contracts);
    const historyChanged = JSON.stringify(g.history) !== JSON.stringify(next.history);
    g = next;
    if (changed) {
      renderOverview();
      renderContracts();
      if (dialog.open) {
        const current = g.contracts.find(k => k.id === dialog.dataset.id);
        if (!current) dialog.close();
        else if (dialog.dataset.version !== JSON.stringify(current)) showContract(current);
      }
    }
    if (historyChanged) showResults(g);
  }
  renderContracts();
  showResults(g);
  const refresh = watchGame(readGroup, () => dialog.isConnected,
    () => g.rnd >= PER.length, () => open);
};

// Game master dashboard and round controls
async function renderManageGame(game) {
  const companies = await renderCompanies(game);
  if ($("pick")?.value !== game.id) return;
  stopRefreshing();
  $("scores")?.remove();
  $("round")?.remove();
  $("list").insertAdjacentHTML(
    "afterend",
    '<div id="round"></div><div id="scores"></div>',
  );
  const id = game.id;
  const panel = $("round");
  panel.hidden = tab !== "round";
  $("scores").hidden = tab !== "scores";
  panel.innerHTML = `
    <div id="roundControls"></div>
    <section class="panel" id="live">
      <div class="topbar"><h2>All contracts</h2>
        <div class="controls">
          <button id="previous" class="ghost">← Previous</button>
          <select id="view" aria-label="View contracts for round">${PER.map((time,i) =>
            `<option value="${i}">Round ${i+1} · ${time}</option>`).join("")}</select>
          <button id="next" class="ghost">Next →</button>
        </div>
      </div>
      <p role="status" id="notice"></p>
      <div class="scroll"><table aria-label="Contracts for selected round">
        <thead><tr><th>Partners</th><th>Periods</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="contracts"></tbody>
      </table></div>
      <nav class="pager" id="pages" aria-label="Contract pages" hidden></nav>
    </section>
    <dialog class="panel" id="contractDialog" aria-labelledby="contractTitle"></dialog>`;
  const dialog = $("contractDialog");
  const active = () => panel.isConnected && $("pick")?.value === id;
  let g = game, ks = [], view = roundNumber(game)-1, page = 1;
  let seen = "", busy = false;
  const canEnd = k => k.status === "agreed" && k.last_rnd >= g.rnd;
  const pair = k => esc(k.producer) + " → " + esc(k.receiver);

  function display() {
    $("view").value = view;
    $("previous").disabled = view === 0;
    $("next").disabled = view === PER.length-1;
    const matches = ks.filter(k => k.first_rnd <= view && view <= k.last_rnd);
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    page = Math.min(page, pages);
    $("contracts").innerHTML = matches.slice((page-1)*pageSize, page*pageSize).map(k => {
      const waiting = k.offered_by === k.producer ? k.receiver : k.producer;
      return `<tr><td><b>${pair(k)}</b></td><td>${timeRange(k)}</td>
        <td>${badge(k)}${k.status === "offered" ? `<small>Awaiting ${esc(waiting)}</small>` : ""}</td>
        <td><div class="tools">
          <button class="ghost" data-details="${esc(k.id)}" aria-haspopup="dialog">Details</button>
          ${canEnd(k) ? `<button class="danger" data-end="${esc(k.id)}" aria-haspopup="dialog">End</button>` : ""}
        </div></td></tr>`;
    }).join("") || '<tr><td colspan="4" style="text-align:left">No contracts for this round.</td></tr>';
    $("pages").hidden = pages <= 1;
    $("pages").innerHTML = `<button class="ghost" data-step="-1" ${page===1?"disabled":""}>Previous</button>
      <span aria-live="polite">Page ${page} of ${pages}</span>
      <button class="ghost" data-step="1" ${page===pages?"disabled":""}>Next</button>`;
  }
  function selectRound(index) {
    view = index;
    page = 1;
    $("notice").textContent = "";
    display();
  }
  function askEnd(k) {
    if (!canEnd(k) || busy) return;
    const started = k.first_rnd < g.rnd;
    const from = g.rnd;
    dialog.dataset.id = k.id;
    dialog.dataset.mode = "end";
    dialog.innerHTML = `<h2 style="margin:0" id="contractTitle">End this contract?</h2>
      <p><b>${pair(k)}</b> · ${timeRange(k)}</p>
      <p>${started ? "Deliveries from round "+(from+1)+" onward will stop. Closed rounds keep their scores." : "This cancels all deliveries under this agreement."}</p>
      <div class="responses"><button id="cancel" class="ghost" autofocus>Cancel</button>
      <button id="confirm" class="danger">End contract</button></div>`;
    $("cancel").onclick = () => dialog.close();
    $("confirm").onclick = async () => {
      if (!active() || busy || from !== g.rnd || !canEnd(k)) return;
      dialog.close();
      await change(() => db.rpc("end_is_contract", {p_game:id, p_id:k.id, p_round:from}));
      if (!active()) return;
      const updated = ks.find(x => x.id === k.id);
      if (updated && !canEnd(updated)) {
        $("notice").textContent = k.producer+" → "+k.receiver+" · "+
          (started ? "Contract ended after round "+from+"." : "Contract cancelled before its first delivery.");
      }
    };
    dialog.showModal();
  }
  function details(k) {
    dialog.dataset.mode = "details";
    contractDetails(dialog, k, g.params, companies.find(c => c.code === k.producer)?.data.waste ?? "—");
    if (!dialog.open) dialog.showModal();
  }
  function roundImpact(opening) {
    if (opening) return "Groups will be able to send and respond to offers.";
    const count = ks.filter(k => k.status === "offered" && k.first_rnd <= g.rnd).length;
    const warning = count ? ` ${count} pending offer${count === 1 ? "" : "s"} will expire.` : "";
    return "Negotiations will stop and scores will be calculated." + warning +
      (g.rnd === PER.length - 1 ? " This will finish the game." : "");
  }

  function askRound(opening) {
    const round = g.rnd;
    if (round >= PER.length || g.is_open !== (opening ? false : true) || dialog.open) return;
    const action = (opening ? "Open" : "Close") + " round " + (round + 1);
    dialog.dataset.mode = "round";
    dialog.innerHTML = `<h2 style="margin:0" id="contractTitle">${action}?</h2>
      <p><b>${esc(g.name)} · ${PER[round]}</b></p>
      <p id="roundImpact">${roundImpact(opening)}</p>
      <div class="responses" style="justify-content:flex-end;flex-wrap:wrap;margin-top:20px">
        <button id="cancel" class="ghost" autofocus>Cancel</button>
        <button id="confirmRound">${action}</button>
      </div>`;
    $("cancel").onclick = () => dialog.close();
    $("confirmRound").onclick = async () => {
      if (!active() || busy || !dialog.open || round !== g.rnd || g.is_open !== (opening ? false : true)) return;
      dialog.close();
      if (opening) {
        await change(() => db.from("games").update({is_open:true}).eq("id",id)
          .eq("rnd",round).eq("is_open",false).select("id").single(), "New round opened.");
      } else {
        await change(() => db.rpc("close_is_period", {p_game:id,p_round:round}), "Round closed and scored.");
      }
    };
    dialog.showModal();
  }

  async function change(operation, message) {
    if (!active() || busy) return;
    busy = true;
    panel.inert = true;
    say("");
    try {
      must(await operation());
      if (active() && message) say(message);
    } finally {
      try { if (active()) await refreshMaster(); }
      finally { busy = false; panel.inert = false; }
    }
  }
  $("view").onchange = e => selectRound(+e.target.value);
  panel.onclick = e => {
    const t = e.target, d = t.dataset;
    if (busy || !active()) return;
    if (t.id === "previous") return selectRound(view-1);
    if (t.id === "next") return selectRound(view+1);
    if (d.step) {
      page += Number(d.step);
      display();
      $("live").scrollIntoView({block:"start"});
      return;
    }
    if (d.details || d.end) {
      const k = ks.find(x => x.id === (d.details || d.end));
      if (k) d.details ? details(k) : askEnd(k);
    } else if (t.id === "close" || t.id === "open") {
      askRound(t.id === "open");
    }
  };

  let generation = 0;
  async function paint() {
    const request = ++generation;
    const next = must(await db.from("games").select("*").eq("id", id).single());
    if (!active() || request !== generation) return;
    const contracts = must(await db.from("contracts").select("*").eq("game_id", id).order("created_at"));
    if (!active() || request !== generation) return;
    const snapshot = JSON.stringify([next.rnd, next.is_open, contracts]);
    if (snapshot === seen) return;
    const roundChanged = next.rnd !== g.rnd || next.is_open !== g.is_open;
    if (!seen || roundChanged) {
      page = 1;
      view = roundNumber(next)-1;
      $("notice").textContent = "";
    }
    seen = snapshot;
    g = next;
    ks = contracts;
    if (dialog.open && dialog.dataset.mode === "round") {
      if (roundChanged) {
        dialog.close();
        $("notice").textContent = "The round changed. Check its current status before continuing.";
      } else {
        $("roundImpact").textContent = roundImpact(!g.is_open);
      }
    } else if (dialog.open) {
      const current = ks.find(k => k.id === dialog.dataset.id);
      if (!current || (dialog.dataset.mode === "end" && (roundChanged || !canEnd(current)))) {
        dialog.close();
        $("notice").textContent = "The round or agreement changed. Review the latest terms.";
      } else if (dialog.dataset.mode === "details" && dialog.dataset.version !== JSON.stringify(current)) {
        details(current);
      }
    }
    const item = gameList.find(game => game.id === id);
    const selected = $("gameRows")?.querySelector("input:checked");
    if (item && selected?.value === id) {
      item.rnd = g.rnd;
      item.is_open = g.is_open;
      const row = selected.closest("tr");
      row.querySelector(".round-number").textContent = roundNumber(g);
      row.querySelector(".round-status").textContent = roundStatus(g);
    }
    document
      .querySelectorAll("#list input, #list select")
      .forEach((el) => (el.disabled = g.rnd > 0 || ks.length > 0));
    $("roundControls").innerHTML = g.is_open == null ?
      "<h2>Round status unavailable</h2><p>Check that the games table in Supabase has an is_open column.</p>" :
      `<h2>${g.rnd >= PER.length ? "Game finished" : g.is_open ? `Round ${roundNumber(g)} open: ${PER[g.rnd]}` : `Round ${roundNumber(g)} closed`}</h2><p><button id="close" aria-haspopup="dialog" ${g.is_open && g.rnd < 14 ? "" : "disabled"}>Close current round</button> <button id="open" aria-haspopup="dialog" ${!g.is_open && g.rnd < 14 ? "" : "disabled"}>Open new round</button></p>`;
    display();
    showResults(g, companies);
  }
  await paint();
  if (!active()) return;
  const refreshMaster = watchGame(paint, active, () => g.rnd >= PER.length,
    () => g.is_open, () => busy);
};

async function renderMasterPage() {
  const {
    data: { session },
  } = await db.auth.getSession();
  if (!session) {
    $("app").innerHTML =
      $("loginTemplate").innerHTML;
    $("in").onclick = async () => {
      must(
        await db.auth.signInWithPassword({
          email: $("em").value,
          password: $("pw").value,
        }),
      );
      say("");
      master();
    };
    return;
  }
  const games = must(
    await db
      .from("games")
      .select("*")
      .order("created_at", { ascending: false }),
  );
  gameList = games;
  $("app").innerHTML =
    `${$("createGameTemplate").innerHTML}
  ${games.length ? `<h2>Game selection</h2><select id="pick">${games.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select><div id="list"></div>` : ""}`;
  $("setup").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await create();
    } finally {
      if ($("new")) $("new").disabled = false;
    }
  };
  if (games.length) {
    const show = () => list(games.find((g) => g.id === $("pick").value));
    $("pick").onchange = show;
    show();
  }
}

async function saveNewGame() {
  $("new").disabled = true;
  const np = Math.max(1, +$("np").value),
    nr = Math.max(1, +$("nr").value),
    v = +$("var").value / 100;
  const vary = (x, dec) =>
    +(x * (1 + v * (2 * Math.random() - 1))).toFixed(dec);
  const rows = [],
    dist = {};
  for (const [role, n, pre] of [
    ["producer", np, "WP"],
    ["receiver", nr, "WR"],
  ])
    for (let i = 1; i <= n; i++) {
      const data = {};
      for (const [k, x] of Object.entries(BASE[role]))
        data[k] = Math.min(
          k === "coef" || k[0] === "s" ? 1 : Infinity,
          vary(x, k === "demand" || k === "cost" ? 0 : 2),
        );
      if (role === "producer") data.waste = i % 2 ? "A" : "B";
      rows.push({ code: pre + i, role, data });
    }
  for (let r = 0; r < nr; r++) {
    dist["WR" + (r + 1)] = {};
    for (let p = 0; p < np; p++)
      dist["WR" + (r + 1)]["WP" + (p + 1)] = DIST[r % 4][p % 4];
  }
  const g = must(
    await db
      .from("games")
      .insert({
        name: $("name").value,
        params: {
          utc: +$("utc").value,
          urc: +$("urc").value,
          cc: +$("cc").value,
          dist,
        },
      })
      .select()
      .single(),
  );
  must(
    await db
      .from("companies")
      .insert(rows.map((x) => ({ ...x, game_id: g.id }))),
  );
  say("Game created.");
  master();
}

async function renderCompanies(g) {
  const cs = must(
    await db
      .from("companies")
      .select("*")
      .eq("game_id", g.id)
      .order("code"),
  );
  const url = (c) => location.href.split("#")[0] + "#" + c.token;
  if ($("pick")?.value !== g.id) return;
  const dist = g.params.dist,
    cols = Object.keys(Object.values(dist)[0] || {});
  $("list").innerHTML =
    `<p>Transport €${g.params.utc}/t·km · Treatment €${g.params.urc}/t · Signing €${g.params.cc} per side. Settings lock at the first offer or close.</p>
  <details><summary>Route distances (km)</summary><div class="scroll"><table><tr><th>Route${cols.map((p) => "<th>" + p).join("")}</tr>
  ${Object.entries(dist)
    .map(
([r, ds]) =>
  `<tr><td>${r}${cols.map((p) => `<td><input type="number" min="0" step=".01" required data-r="${r}" data-p="${p}" value="${ds[p]}">`).join("")}</tr>`,
    )
    .join("")}</table></div></details>` +
    ["producer", "receiver"]
      .map((role) => {
        const some = cs.filter((c) => c.role === role),
          keys = Object.keys(BASE[role]);
        return `<h3>${role === "producer" ? "Providers" : "Receivers"}</h3><div class="scroll"><table><tr><th>Company${keys.map((k) => "<th>" + LABEL[k]).join("")}<th>Group link</tr>${some.map((c) => `<tr><td>${c.code}${c.data.waste ? " (" + c.data.waste + ")" : ""}${keys.map((k) => `<td><input type="number" step=".01" min=".01" required max="${k === "coef" || k.startsWith("s") ? 1 : 100000}" data-id="${c.id}" data-k="${k}" value="${esc(c.data[k])}">`).join("")}<td><button data-url="${url(c)}">Copy link</button></tr>`).join("")}</table></div>`;
      })
      .join("");
  $("list").onchange = async (e) => {
    const t = e.target,
      { r, p, id, k } = t.dataset,
      c = cs.find((x) => x.id === id);
    const obj = r ? dist[r] : c.data,
      key = r ? p : k,
      old = obj[key];
    if (!t.checkValidity()) {
      t.value = old;
      return;
    }
    obj[key] = +t.value;
    try {
      must(
        await (r
          ? db.from("games").update({ params: g.params }).eq("id", g.id)
          : db.from("companies").update({ data: c.data }).eq("id", id)),
      );
      say("Saved.");
    } catch (err) {
      obj[key] = old;
      t.value = old;
    }
  };
  $("list").onclick = async (e) => {
    const u = e.target.dataset.url;
    if (u) {
      await navigator.clipboard.writeText(u);
      say("Link copied.");
    }
  };
  return cs;
}

async function deleteGame(button) {
  if (tab !== "new" || !button.isConnected) return;
  const game = gameList.find(g => g.id === button.dataset.delete);
  if (!game) return;
  const dialog = $("deleteDialog");
  $("deleteText").textContent =
    `Deleting "${game.name}" (created ${createdLabel(game)}) removes all its contracts, scores and group links. This cannot be undone.`;
  dialog.returnValue = "cancel";
  const approved = new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "delete"), {once:true});
  });
  dialog.showModal();
  if (!(await approved) || tab !== "new" || !button.isConnected) return;
  button.disabled = true;
  try {
    must(await db.from("games").delete().eq("id", game.id));
    if (!button.isConnected) return;
    if ($("pick").value === game.id) {
      await master();
    } else {
      gameList = gameList.filter(g => g.id !== game.id);
      button.closest("tr").remove();
      Array.from($("pick").options).find(o => o.value === game.id)?.remove();
    }
    say("Game deleted.");
  } finally {
    button.disabled = false;
  }
}

// Navigation and game selection

function sidebar(items, current, onPick) {
  $("tabs")?.remove();
  document.querySelector("h1").insertAdjacentHTML("afterend",
    `<nav id="tabs" class="tabs">${items.map(([id, t]) => `<button type="button" data-tab="${id}">${t}</button>`).join("")}</nav>`);
  const press = (id) => $("tabs").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === id));
  $("tabs").onclick = (e) => {
    const id = e.target.dataset.tab;
    if (!id) return;
    press(id);
    onPick(id);
  };
  press(current);
  onPick(current);
}

function setTitle(name) {
  $("gametag")?.remove();
  if (name) document.querySelector("h1").insertAdjacentHTML("beforeend", `<span id="gametag">${esc(name)}</span>`);
}

let tab = "list", groupTab = "mine", gameList = [];
const TABS = [["new", "Create game"], ["list", "Setup game"], ["round", "Manage game"], ["scores", "Results"]];

function showTab() {
  if(tab==="scores") requestAnimationFrame(revealScoreRound);
  const form = $("setup");
  if (!form || !$("tabs")) return;
  form.previousElementSibling.hidden = form.hidden = tab !== "new";
  document.querySelectorAll(".game-collection .delete-column").forEach(cell => cell.hidden = tab !== "new");
  for (const id of ["list", "round", "scores"]) if ($(id)) $(id).hidden = tab !== id;
}

// Route distances, providers and receivers: same kind of block, open by default
function foldBlocks() {
  $("list")?.querySelectorAll(":scope > h3").forEach((h) => {
    const box = document.createElement("details"), title = document.createElement("summary");
    title.textContent = h.textContent;
    box.append(title, h.nextElementSibling);
    h.replaceWith(box);
  });
  $("list")?.querySelectorAll(":scope > details").forEach((d) => {
    d.className = "panel";
    d.open = true;
  });
}

LABEL.waste = "Material type";

// Parameters, distance and material type on the Setup game page
async function setupBlocks(game) {
  const box = $("list"), intro = box?.querySelector(":scope > p");
  if (!intro) return;
  const locked = !!box.querySelector("input")?.disabled, off = locked ? "disabled" : "";
  const p = game.params;
  const field = (key, label) => `<label>${label} <input type="number" min="0" step=".01" max="100000" required data-param="${key}" value="${p[key]}" ${off}></label> `;

  const heading = document.createElement("section");
  heading.className = "settings-heading";
  heading.innerHTML = `<h2>Settings</h2><p>Settings are adjustable only when a round is closed.</p>`;

  const params = document.createElement("details");
  params.innerHTML = `<summary>Parameters</summary><p>${field("utc", "Transport (€ per t·km)")}${field("urc", "Treatment (€ per t)")}${field("cc", "Signing (€ per side)")}</p>`;

  intro.replaceWith(heading, params);

  const distanceBlock = [...box.querySelectorAll(":scope > details")].find((d) => d !== params);
  if (distanceBlock?.querySelector("summary")) {
    distanceBlock.querySelector("summary").textContent = "Distances (km)";
  }

  params.querySelectorAll("input").forEach((input) => {
    input.onchange = async (e) => {
      e.stopPropagation();
      const key = input.dataset.param, old = p[key];
      if (input.value === "" || !input.checkValidity()) { input.value = old; return; }
      p[key] = +input.value;
      try {
        must(await db.from("games").update({ params: p }).eq("id", game.id));
        say("Saved.");
      } catch (err) {
        p[key] = old;
        input.value = old;
      }
    };
  });

  const companies = must(await db.from("companies").select("id,data").eq("game_id", game.id));
  if ($("pick")?.value !== game.id || !heading.isConnected) return;
  box.querySelectorAll(":scope > h3").forEach((h) => {
    const provider = h.textContent === "Providers", table = h.nextElementSibling;
    h.textContent = provider ? "Waste Providers (WP)" : "Waste Receivers (WR)";
    if (!provider) return;
    table.querySelectorAll("tr").forEach((tr, n) => {
      const first = tr.firstElementChild;
      if (!n) { first.insertAdjacentHTML("afterend", "<th>Material type"); return; }
      const id = tr.querySelector("input[data-id]").dataset.id, c = companies.find((x) => x.id === id);
      first.textContent = first.textContent.split(" ")[0];
      first.insertAdjacentHTML("afterend", `<td><select aria-label="Material type of ${first.textContent}" ${off}>${["A", "B"].map((m) => `<option ${c.data.waste === m ? "selected" : ""}>${m}</option>`).join("")}</select>`);
      const select = first.nextElementSibling.firstElementChild;
      select.onchange = async (e) => {
        e.stopPropagation();
        try {
          must(await db.from("companies").update({ data: { ...c.data, waste: select.value } }).eq("id", id));
          say("Saved.");
        } finally {
          await list(game); // reload so later edits keep the new type
        }
      };
    });
  });
}

async function list(game) {
  const done = renderManageGame(game);
  showTab();
  await done;
  if ($("pick")?.value !== game.id) return;
  await setupBlocks(game);
  if ($("pick")?.value !== game.id) return;
  foldBlocks();
  showTab();
};

// Keep the original selection control as the data binding for the game table.
// rnd counts completed rounds. While closed, show the round that just ended.
const roundNumber = game => Math.min(PER.length, Math.max(1, game.rnd + (game.is_open === false ? 0 : 1)));
const roundStatus = game => game.rnd >= PER.length ? "Finished"
  : game.is_open == null ? "Unknown" : game.is_open ? "Open" : "Closed";
const createdLabel = game => new Date(game.created_at).toLocaleString("en-GB", {
  dateStyle: "medium", timeStyle: "short"
});

function gameSelection(pick) {
  const title = pick.previousElementSibling;
  title.textContent = "Game selection";
  title.id = "gameHeading";
  pick.hidden = true;
  const collection = document.createElement("div");
  collection.className = "scroll game-collection";
  collection.innerHTML = `<table aria-labelledby="gameHeading">
    <thead><tr><th scope="col">Game</th><th scope="col">Round</th><th scope="col">Status</th>
      <th scope="col" class="created">Created</th><th scope="col" class="delete-column" hidden>Action</th></tr></thead>
    <tbody id="gameRows">${gameList.map(game => `<tr>
      <td><label><input type="radio" name="gameChoice" value="${esc(game.id)}"
        ${game.id === pick.value ? "checked" : ""}><span>${esc(game.name)}<small class="compact-date">${createdLabel(game)}</small></span></label></td>
      <td class="round-number">${roundNumber(game)}</td><td class="round-status">${roundStatus(game)}</td>
      <td class="created">${createdLabel(game)}</td>
      <td class="delete-column" hidden><button type="button" class="danger" data-delete="${esc(game.id)}" aria-label="Delete ${esc(game.name)}">Delete</button></td>
    </tr>`).join("")}</tbody></table>`;
  $("app").prepend(title, pick, collection);
  collection.onclick = event => {
    const button = event.target.closest("button[data-delete]");
    if (button) return deleteGame(button);
    if (event.target.closest("label, .delete-column")) return;
    event.target.closest("tbody tr")?.querySelector("input").click();
  };
  collection.onchange = event => {
    pick.value = event.target.value;
    stopRefreshing();
    $("list").replaceChildren();
    $("round")?.remove();
    $("scores")?.remove();
    pick.dispatchEvent(new Event("change"));
  };
}

async function master() {
  stopRefreshing();
  await renderMasterPage();
  const form = $("setup");
  if (!form) return;
  if (!form.isConnected) return;
  const pick = $("pick");
  if (pick) {
    gameSelection(pick);
  } else {
    tab = "new";
    $("app").insertAdjacentHTML("afterbegin", "<h2>Game selection</h2><p>No games yet.</p>");
  }
  $("name").value = "Class game " + (gameList.length + 1);
  sidebar(TABS.filter(([id]) => pick || id === "new"), tab, (id) => {
    tab = id;
    showTab();
  });
  const title = () => setTitle(gameList.find((x) => x.id === pick?.value)?.name);
  pick?.addEventListener("change", title);
  title();
};

async function create() {
  const running = gameList.filter((g) => g.rnd <= 13);
  if (running.length) {
    document.body.insertAdjacentHTML("beforeend",
      `<dialog class="panel" style="margin:auto;max-width:min(440px,90vw)"><h3>Create another game?</h3>
      <p>${running.length === 1 ? "One game is" : running.length + " games are"} already running: ${running.map((g) => esc(g.name)).join(", ")}. Existing games, scores and links stay as they are.</p>
      <form method="dialog"><button value="no" autofocus>Cancel</button> <button value="yes">Create game</button></form></dialog>`);
    const d = document.body.lastElementChild;
    const ok = await new Promise((resolve) => {
      d.addEventListener("close", () => resolve(d.returnValue === "yes"), { once: true });
      d.showModal();
    });
    d.remove();
    if (!ok) return;
  }
  tab = "list";
  await saveNewGame();
};

// Startup and routing
const route = () => {
  say("");
  $("app").innerHTML = '<p id="starting" role="status">Loading game…</p>';
  return location.hash.length > 1 ? group(location.hash.slice(1)) : master();
};

window.addEventListener("unhandledrejection", (e) =>
  say(e.reason?.message || "Connection failed. Please retry."),
);

const go = () => {
  stopRefreshing();
  $("tabs")?.remove();
  setTitle();
  if (!db) return;
  Promise.resolve(route()).catch(error => {
    const message = error?.message || "Connection failed. Please retry.";
    if ($("starting")) {
      say("");
      startupError("Could not load the game. " + message);
    } else say(message);
  });
};
onhashchange = go;
go();
