const PER = ["Mon 08–16", "Mon 16–24"];
["Tue", "Wed", "Thu", "Fri"].forEach((d) =>
  ["00–08", "08–16", "16–24"].forEach((h) => PER.push(d + " " + h)),
);
const req = (d) => Math.ceil(d.demand * d.coef - 1e-9),
  pc = (x) => (x * 100).toFixed(1) + "%";
const tbl = (head, rows) =>
  `<div class="scroll"><table><tr>${head.map((h) => "<th>" + h).join("")}</tr>${rows.join("") || "<tr><td>Nothing yet"}</table></div>`;
const fullName = (c) => c.replace(/^W([PR])(\d+)$/, (m, t, n) => `Waste ${t === "P" ? "Provider" : "Receiver"} ${n} (${m})`);
const share = (p, me, k) => !me ? `Provider ${p}% · Receiver ${+(100 - p).toFixed(2)}%`
  : me === k.producer ? `You ${p}% · Receiver ${+(100 - p).toFixed(2)}%` : `You ${+(100 - p).toFixed(2)}% · Provider ${p}%`;
const payText = (k, me) => {
  if (!+k.pay) return "None";
  const from = k.pay > 0 ? k.receiver : k.producer, amount = "€" + Math.abs(k.pay);
  if (!me) return `${k.pay > 0 ? "Receiver pays provider" : "Provider pays receiver"} ${amount}`;
  return from === me ? `You pay ${amount}` : `${k.pay > 0 ? "Receiver" : "Provider"} pays you ${amount}`;
};
const row = (k, action, me) =>
  `<tr><td>${k.producer} → ${k.receiver}<td>${PER[k.first_rnd]}${k.last_rnd > k.first_rnd ? " to " + PER[k.last_rnd] : ""}<td>${k.qty}<td>${share(k.treat, me, k)}<td>${share(k.trans, me, k)}<td>${payText(k, me)}<td>${k.status}${k.status === "offered" ? " by " + (k.offered_by === me ? "you" : k.offered_by) : ""}<td>${action}</tr>`;
const HEAD = ["Provider → receiver", "Periods", "t / period", "Treatment paid by", "Transport paid by", "One-off payment", "Status", ""];
const money = (x) => "€" + Number(x).toFixed(2);
const COLORS = ["#0057ff", "#e6007a", "#00875a", "#e85d00", "#7b2ff7", "#008ea8", "#c4001a", "#8a6d00"];
const order = (a, b) => a.localeCompare(b, undefined, { numeric: true });

function chart(history, codes, all, i, title) {
  const n = history.length, end = PER.length;
  const series = codes.map((c) => {
    const past = history.map((h) => h[c]?.[i] || 0), now = past[n - 1];
    // Projection: the latest period's performance repeats until the final period
    let last = now * n - (n > 1 ? past[n - 2] * (n - 1) : 0);
    last = Math.min(1, i ? last : Math.max(0, last));
    const future = [];
    for (let t = n + 1; t <= end; t++) future.push((now * n + last * (t - n)) / t);
    return { c, past, future, color: COLORS[all.indexOf(c) % 8] };
  });
  const vals = series.flatMap((a) => a.past.concat(a.future));
  const lo = Math.floor(Math.min(0, ...vals) * 4) / 4, hi = Math.ceil(Math.max(1, ...vals) * 4) / 4;
  const X = (t) => 60 + ((t - 1) * 580) / (end - 1), Y = (v) => 260 - ((v - lo) * 240) / (hi - lo);
  let svg = `<svg viewBox="0 0 660 310" width="100%" font-size="12" role="img" aria-label="${title} score per period">`;
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4;
    svg += `<path d="M60 ${Y(v)}H640" stroke="#d6ded9"/><text x="52" y="${Y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text>`;
  }
  for (let t = 1; t <= end; t++) svg += `<text x="${X(t)}" y="278" text-anchor="middle">${t}</text>`;
  svg += `<path d="M60 20V260H640" fill="none" stroke="#293c38" stroke-width="2"/><text x="350" y="300" text-anchor="middle">Period</text>`;
  for (const { c, past, future, color } of series) {
    const pts = past.map((v, k) => X(k + 1) + "," + Y(v));
    svg += `<polyline fill="none" stroke="${color}" stroke-width="3" points="${pts.join(" ")}"/>`;
    if (future.length) svg += `<polyline fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="6 6" points="${[pts[n - 1], ...future.map((v, k) => X(n + 1 + k) + "," + Y(v))].join(" ")}"/>`;
    past.forEach((v, k) => {
      const tip = `<title>${fullName(c)}, period ${k + 1}: ${pc(v)}</title>`;
      svg += c.startsWith("WP")
        ? `<circle cx="${X(k + 1)}" cy="${Y(v)}" r="5" fill="${color}">${tip}</circle>`
        : `<rect x="${X(k + 1) - 5}" y="${Y(v) - 5}" width="10" height="10" fill="${color}">${tip}</rect>`;
    });
  }
  const key = series.map((a) => `<span class="key" style="color:${a.color}"><b>${a.c.startsWith("WP") ? "●" : "■"} ${fullName(a.c)}</b> ${pc(a.past[n - 1])}</span>`).join(" ");
  return `<section class="panel"><h3>${title} score</h3><p>${key}</p><div class="scroll">${svg}</svg></div></section>`;
}

function board(history, only) {
  if (!history.length) return `<section class="panel">Scores appear after the first period closes.</section>`;
  const all = Object.keys(history.at(-1)).sort(order), codes = only ? [only] : all;
  return `<p>Solid lines show cumulative scores. Dashed lines assume the latest period’s performance continues.</p>` +
    ["Environmental", "Economic"].map((t, i) => chart(history, codes, all, i, t)).join("");
}

function ranking(history) {
  if (!history.length) return "";
  const h = history.at(-1), score = (c) => h[c][0] + h[c][1];
  return [["WP", "Waste Providers"], ["WR", "Waste Receivers"]].map(([p, title]) =>
    `<h3>${title}: ranking</h3>` + tbl(["Rank", "Group", "Environmental", "Economic"],
      Object.keys(h).filter((c) => c.startsWith(p)).sort((a, b) => score(b) - score(a))
        .map((c, k) => `<tr><td>${k + 1}<td>${c}<td>${pc(h[c][0])}<td>${pc(h[c][1])}</tr>`))).join("");
}

function work(g, index) {
  const entry = g.history[index]?.[g.code], a = entry?.[3];
  if (!a) return "";
  const payment = a.transfer < 0 ? " − payment received " + money(-a.transfer)
    : a.transfer > 0 ? " + payment made " + money(a.transfer) : "";
  const savings = a.base - a.actual;
  return `<details class="panel"><summary>Check your work</summary>
 <label>Period<select id="period">${g.history.map((_, i) => `<option value="${i}" ${i === index ? "selected" : ""}>${i + 1} · ${PER[i]}</option>`).join("")}</select></label>
 <p>Period ${index + 1} only · ${esc(entry[2])} · Environmental ${pc(a.used / req(g.data))} · Economic ${pc(1 - a.actual / a.base)}</p>
 <p>${g.role === "producer" ? "Disposal" : "Purchases"} ${money(a.remaining)} + treatment ${money(a.treatment)} + transport ${money(a.freight)} + fees ${money(a.fees)}${payment} = ${money(a.actual)}.</p>
 <b>Usual cost ${money(a.base)} · ${savings < 0 ? "Extra cost" : "Savings"} ${money(Math.abs(savings))}</b></details>`;
}

function showResults(g) {
  if (!g.code) {
    $("scores").innerHTML = `<h2>Results: All groups</h2>` + board(g.history) + ranking(g.history);
    return;
  }
  const render = (i, open) => {
    const mine = groupTab === "mine";
    $("scores").innerHTML = `<h2>${mine ? "My scores" : "All groups"}</h2><p class="switch"><button type="button" data-view="mine" aria-pressed="${mine}">My scores</button> <button type="button" data-view="all" aria-pressed="${!mine}">All groups</button></p>` +
      (mine ? board(g.history, g.code) + work(g, i) : board(g.history) + ranking(g.history));
    if (open) $("scores").querySelector("details").open = true;
  };
  render(g.history.length - 1);
  $("scores").onchange = (e) => render(+e.target.value, true);
  $("scores").onclick = (e) => {
    if (!e.target.dataset.view) return;
    groupTab = e.target.dataset.view;
    render(g.history.length - 1);
  };
}

let timer;
let groupDashTab = "overview", contractPage = 1, activeGroup;
const infoPage = group;
group = async function (token) {
  if (activeGroup !== token) {
    activeGroup = token;
    contractPage = 1;
    groupDashTab = "overview";
    groupTab = "mine";
  }
  let g = await infoPage(token);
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
  const open = await roundState();
  const start = g.rnd,
    prod = g.role === "producer",
    canOffer = open && start < PER.length,
    opts = PER.map((p, i) =>
      i < start ? "" : `<option value="${i}">${p}</option>`,
    ).join("");
  const num = (t, id, v) =>
    `<label>${t} <input id="${id}" type="number" required step=".01" min="0" value="${v}"></label> `;

  // Build dashboard wrapper and move infoPage's elements into Step 1 (Overview)
  const h2 = $("app").querySelector("h2");
  const cards = h2.nextElementSibling;
  const partnersTitle = cards.nextElementSibling;
  const partnersTable = partnersTitle.nextElementSibling;
  h2.innerHTML = `<span class="co ${g.role === "receiver" ? "r" : ""}">${fullName(g.code)}</span>`;

  const statusText = start >= PER.length ? "Game finished"
    : open === null ? "Round status unavailable"
    : open ? `Round ${start + 1} is open · ${PER[start]}`
    : start === 0 ? "Waiting for round 1 to open"
    : `Round ${start} is closed · Review your results while you wait`;

  $("app").insertAdjacentHTML(
    "afterbegin",
    `<div class="dash-status ${canOffer ? "open" : "closed"}">${esc(g.code)} · ${statusText}</div>
     <div id="g-overview" class="dash-pane"></div>
     <dialog class="panel" id="contractDialog" aria-labelledby="contractTitle"></dialog>
     <div id="g-contracts" class="dash-pane"><div id="g-offer"></div><section id="live" class="panel"></section></div>
     <div id="g-results" class="dash-pane"><div id="scores"></div></div>`,
  );

  $("g-overview").append(h2, cards, partnersTitle, partnersTable);

  sidebar([["overview","Overview"],["contracts","Contracts"],["results","Results"]],groupDashTab,id=>{
    groupDashTab=id;
    for(const page of ["overview","contracts","results"]) $("g-"+page).hidden = page!==id;
    say("");
  });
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
  function contractStatus(k) {
    if (k.status === "offered") return "Pending";
    return k.status === "agreed" ? "Agreed" : "Disagreed";
  }
  function actionHint(k) {
    if (!canOffer || k.status !== "offered") return "";
    return k.offered_by === g.code ? "<small>Awaiting partner</small>" : "<small>Your turn</small>";
  }
  const timeRange = k => PER[k.first_rnd] + (k.first_rnd === k.last_rnd ? "" : " to " + PER[k.last_rnd]);
  const badge = k => `<span class="state ${contractStatus(k).toLowerCase()}">${contractStatus(k)}</span>`;
  const pageSize = 10;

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
    dialog.dataset.id = k.id;
    dialog.dataset.version = JSON.stringify(k);
    const p = g.params, km = p.dist[k.receiver][k.producer];
    const duration = k.last_rnd - k.first_rnd + 1;
    const material = prod ? g.data.waste : g.partners.find(o => o.code === k.producer).waste;
    const sender = k.offered_by === g.code ? "you" : k.offered_by;
    const actions = k.status !== "offered" || !canOffer ? "" : k.offered_by === g.code ?
      '<button data-response="withdraw" class="danger">Withdraw offer</button>' :
      '<button data-response="accept">Accept</button><button data-response="reject" class="danger">Reject</button>';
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
        <thead><tr><th>Cost</th><th>You (${esc(g.code)})</th><th>${esc(prod?k.receiver:k.producer)}</th></tr></thead>
        <tbody>${costRow("Treatment", k.qty*p.urc,k.treat)}${costRow("Transport", k.qty*km*p.utc,k.trans)}</tbody>
      </table></div>
      <p><b>Signing fee</b> · ${money(p.cc)} per team, once<br><b>One-off payment</b> · ${payText(k,g.code)}</p>
      ${actions ? `<div class="responses">${actions}</div>` : ""}`;
    $("dismiss").onclick = () => dialog.close();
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
  async function refresh() {
    const request = ++latest;
    const next = must(await db.rpc("get_company", {p_token: token}));
    if (request !== latest || !dialog.isConnected) return;
    const nextOpen = next && await roundState();
    if (request !== latest || !dialog.isConnected) return;
    if (!next || next.rnd !== start || open !== nextOpen ||
        JSON.stringify([next.params,next.data,next.partners]) !== JSON.stringify([g.params,g.data,g.partners])) {
      clearInterval(timer);
      return route();
    }
    const changed = JSON.stringify(g.contracts) !== JSON.stringify(next.contracts);
    const historyChanged = JSON.stringify(g.history) !== JSON.stringify(next.history);
    g = next;
    if (changed) {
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
  timer = setInterval(refresh, 5000);
};

const companyList = list;
list = async function (game) {
  await companyList(game);
  if ($("pick")?.value !== game.id) return;
  clearInterval(timer);
  $("scores")?.remove();
  $("round")?.remove();
  $("list").insertAdjacentHTML(
    "afterend",
    '<div id="round"></div><div id="scores"></div>',
  );
  const id = game.id;
  let seen = "";
  const paint = async () => {
    const g = must(await db.from("games").select("*").eq("id", id).single()),
      ks = must(
        await db
          .from("contracts")
          .select("*")
          .eq("game_id", id)
          .order("created_at"),
      );
    const s = JSON.stringify([g.rnd, g.is_open, ks]);
    if (s === seen || $("pick")?.value !== id) return;
    seen = s;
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
    if (g.is_open == null) {
      $("round").innerHTML = "<h2>Round status unavailable</h2><p>Check that the games table in Supabase has an is_open column.</p>";
      showResults(g);
      return;
    }
    $("round").innerHTML =
      `<h2>${g.rnd >= PER.length ? "Game finished" : g.is_open ? `Round ${roundNumber(g)} open: ${PER[g.rnd]}` : `Round ${roundNumber(g)} closed`}</h2><p><button id="close" ${g.is_open && g.rnd < 14 ? "" : "disabled"}>Close current round</button> <button id="open" ${!g.is_open && g.rnd < 14 ? "" : "disabled"}>Open new round</button></p><h3>All contracts</h3>` +
      tbl(
        HEAD,
        ks.map((k) =>
          row(
            k,
            k.status === "agreed" && k.last_rnd >= g.rnd
              ? `<button data-id="${k.id}">End</button>`
              : "",
          ),
        ),
      );
    showResults(g);
    $("round").onclick = async (e) => {
      const t = e.target;
      if (t.id === "close") {
        t.disabled = true;
        try {
          must(await db.rpc("close_is_period", { p_game: id, p_round: g.rnd }));
          say("Round closed and scored.");
        } finally {
          t.disabled = false;
        }
      } else if (t.id === "open") {
        t.disabled = true;
        must(await db.from("games").update({ is_open: true }).eq("id", id));
        say("New round opened.");
      } else if (t.dataset.id) {
        const k = ks.find((x) => x.id === t.dataset.id);
        must(
          await db.rpc("end_is_contract", {
            p_game: id,
            p_id: k.id,
            p_round: g.rnd,
          }),
        );
      } else return;
      paint();
    };
  };
  await paint();
  if ($("pick")?.value === id) timer = setInterval(paint, 5000);
};

const baseMaster = master;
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

// Sidebar, dashboard styles, game name in the title and readable group names
document.head.insertAdjacentHTML("beforeend", `<style>[hidden]{display:none!important}
h1{flex-wrap:wrap}#gametag{background:#e6007a;color:#fff;padding:2px 14px;border-radius:6px}
.tabs{display:flex;flex-wrap:wrap;gap:8px;background:#1d2b28;padding:10px;border-radius:8px;margin:0 0 24px}
.tabs button,.switch button{background:#fff}.tabs button[aria-pressed=true],.switch button[aria-pressed=true]{background:#ffd400}
.tabs button:disabled{opacity:.5;cursor:not-allowed}
.co{font-weight:700;color:#0057ff}.co.r{color:#c4006a}#round h3{margin:44px 0 16px}
.key{display:inline-block;margin:0 14px 4px 0}.scroll svg{min-width:520px}
.dash-status{display:inline-block;font-weight:700;font-size:14px;padding:6px 14px;border:2px solid var(--k);border-radius:999px;margin:0 0 18px;box-shadow:2px 2px 0 var(--k)}
.dash-status.open{background:#c5d9ca}
.dash-status.closed{background:#ede8d9}
.dash-pane>h2:first-child{margin-top:8px}
.offer-head h2{margin:0 0 4px}
.offer-head .muted{margin:0 0 18px;font-size:14px;opacity:.85}
.form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px 14px;margin:0 0 14px}
.form-grid label{margin:0}
.form-grid input,.form-grid select{width:100%;margin:4px 0 0}
.offer-notes{margin:12px 0 16px}
.offer-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:8px 0 14px}
button.ghost{background:#fff}
.guide-box{margin:16px 0 0;padding:12px 14px;background:#f6f3ea;border:2px solid var(--k);border-radius:8px}
.guide-box summary{font-size:15px}
#live h2{margin-bottom:16px}
#live td:last-child{text-align:right}
#live button,.dialog-head button{margin:0 3px 3px 0;padding:4px 12px;font-size:14px}
.message-label,.private-label{display:flex;margin:0}
.message-label span,.dialog-head,.pair,.responses{display:flex;align-items:center;justify-content:space-between;gap:8px}
.message-label small{font-size:13px;font-variant-numeric:tabular-nums}
textarea{display:block;box-sizing:border-box;font:inherit;width:100%;margin:4px 0 0;padding:7px 10px;border:2px solid var(--k);border-radius:4px;box-shadow:1px 2px 0 var(--k);resize:vertical;color:inherit;line-height:1.45}
.private-label input{width:100%;margin:4px 0 0}
#send{margin:0}
.offer-actions{justify-content:space-between}
.state{display:inline-block;font-size:14px;font-weight:700;padding:2px 9px;border-radius:6px;background:#ede8d9}
.pending{background:#ffea8b}.agreed{background:#c5d9ca}.disagreed{background:#e2e3e3}
#live small{display:block;font-weight:500;font-size:12px;margin-top:2px;line-height:1.3}
#live button:enabled:hover,#live button:focus-visible{background:#ffd400;transform:translate(1px,1px);box-shadow:2px 2px 0 var(--k)}
#live button:active{transform:translate(3px,3px);box-shadow:none}
#contractDialog{width:min(535px,92vw);max-height:90dvh;overflow:auto;margin:auto;color:var(--k)}
#contractDialog::backdrop{background:rgba(22,39,35,.54)}
.dialog-head h2{margin:0}.pair{margin-top:16px;font-size:20px;justify-content:flex-start;gap:14px}
#contractDialog p{margin:10px 0 14px}
#contractDialog h3{margin:20px 0 10px}
#contractDialog td small{display:inline;font-size:13px;margin-left:4px}
.message{background:#f6f3ea;padding:12px 14px;border:2px solid var(--k);border-radius:8px;overflow-wrap:anywhere;white-space:pre-wrap}
.responses{justify-content:flex-start}.responses button{margin-left:0}
#feedback{font-size:14px;font-weight:700}
@media(max-width:620px){
 body:has(#g-contracts) .tabs{gap:4px;padding:8px;justify-content:space-around}
 body:has(#g-contracts) .tabs button{font-size:14px;padding:6px 7px;margin:2px}
 #g-contracts .panel{padding:13px}
 #live table,#contractDialog table{font-size:13px}
 #live :is(td,th),#contractDialog :is(td,th){padding:6px 4px}
 #live th,#contractDialog th{font-size:10px;letter-spacing:0}
 #live button,.state{font-size:12px;padding:4px 5px}
 #contractDialog td small{display:block;margin-left:0}
 .dialog-head h2{font-size:22px}
 #contractDialog p{font-size:14px}
 .message-label span{font-size:13px}
}
#live .pager{display:flex;align-items:center;justify-content:center;gap:12px;font-size:14px;margin-top:12px}
</style>`);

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
  const form = $("setup");
  if (!form || !$("tabs")) return;
  form.previousElementSibling.hidden = form.hidden = tab !== "new";
  document.querySelectorAll(".game-collection .delete-column").forEach(cell => cell.hidden = tab !== "new");
  for (const id of ["list", "round", "scores"]) if ($(id)) $(id).hidden = tab !== id;
}

document.head.insertAdjacentHTML("beforeend", `<style>
#pick{display:none}
.game-collection{max-height:285px}
.game-collection th{position:sticky;top:0;z-index:1}
.game-collection tbody tr,.game-collection label{cursor:pointer}
.game-collection tbody tr:hover{background:#f6f3ea}
.game-collection tbody tr:has(:checked){background:#c5d9ca}
.game-collection label{display:flex;flex-direction:row;align-items:center;gap:10px;margin:0;overflow-wrap:anywhere;font:inherit;font-weight:700}
.game-collection input{width:17px;height:17px;flex:none;margin:0;padding:0;accent-color:var(--k);box-shadow:none}
.game-collection td:first-child{width:38%}
.game-collection .round-number,.game-collection th:nth-child(2){text-align:center}
.game-collection .delete-column{text-align:center;width:1%;white-space:nowrap}
.game-collection .danger{font-size:14px;padding:3px 9px;margin:0 3px 3px 0}
.game-collection .compact-date{display:none}
@media(max-width:600px){
  .game-collection td,.game-collection th{padding:7px 5px;font-size:13px}
  .game-collection th{font-size:10px}
  .game-collection td:first-child{width:auto}
  .game-collection .created{display:none}
  .game-collection .compact-date{display:block;font-size:11px}
  .game-collection .danger{font-size:12px;padding:4px 6px}
  .game-collection label{gap:5px}
}
#list>*{margin:0 0 24px}
#list>.settings-heading{margin:32px 0 16px}
#list>.settings-heading h2{margin:0 0 8px}
#list>.settings-heading p{margin:0}
#list details.panel>summary{font-size:18px;font-weight:700}#list details.panel[open]>summary{margin-bottom:12px}</style>`);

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

const roundList = list;
list = async function (game) {
  const done = roundList(game);
  showTab();
  await done;
  if ($("pick")?.value !== game.id) return;
  await setupBlocks(game);
  if ($("pick")?.value !== game.id) return;
  foldBlocks();
  showTab();
};

// Keep the original selection control as the data binding for index.html.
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
    clearInterval(timer);
    $("list").replaceChildren();
    $("round")?.remove();
    $("scores")?.remove();
    pick.dispatchEvent(new Event("change"));
  };
}

master = async function () {
  clearInterval(timer);
  await baseMaster();
  const form = $("setup");
  if (!form) return;
  // The initial games query in index.html already includes round state.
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

const baseCreate = create;
create = async function () {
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
  await baseCreate();
};

window.addEventListener("unhandledrejection", (e) =>
  say(e.reason?.message || "Connection failed. Please retry."),
);

const baseRoute = route;
const go = () => {
  clearInterval(timer);
  $("tabs")?.remove();
  setTitle();
  if (!db) return;
  Promise.resolve(baseRoute()).catch(error => {
    const message = error?.message || "Connection failed. Please retry.";
    if ($("starting")) {
      say("");
      startupError("Could not load the game. " + message);
    } else say(message);
  });
};
onhashchange = go;
go();
