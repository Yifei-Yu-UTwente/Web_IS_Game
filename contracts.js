const PER = ["Mon 08–16", "Mon 16–24"];
["Tue", "Wed", "Thu", "Fri"].forEach((d) =>
  ["00–08", "08–16", "16–24"].forEach((h) => PER.push(d + " " + h)),
);
const req = (d) => Math.ceil(d.demand * d.coef - 1e-9),
  pc = (x) => (x * 100).toFixed(1) + "%";
const tbl = (head, rows) =>
  `<div class="scroll"><table><tr>${head.map((h) => "<th>" + h).join("")}</tr>${rows.join("") || "<tr><td>Nothing yet"}</table></div>`;
const row = (k, action) =>
  `<tr><td>${k.producer} → ${k.receiver}<td>${PER[k.first_rnd]}${k.last_rnd > k.first_rnd ? " to " + PER[k.last_rnd] : ""}<td>${k.qty}<td>${k.treat}% / ${k.trans}%<td>€${k.pay}<td>${k.status}${k.status === "offered" ? " by " + k.offered_by : ""}<td>${action}</tr>`;
const HEAD = [
  "Provider → receiver",
  "Periods",
  "t / period",
  "Provider pays treatment / transport",
  "Receiver pays provider (once)",
  "Status",
  "",
];
const money = (x) => "€" + Number(x).toFixed(2);
function board(history, index = history.length - 1) {
  if (!history.length)
    return "<p>Scores appear after the first period closes.</p>";
  const h = history[index];
  function plot(prefix, title, color) {
    const codes = Object.keys(h)
      .filter((c) => c.startsWith(prefix))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const valid = (c) =>
      Number.isFinite(h[c]?.[0]) && Number.isFinite(h[c]?.[1]);
    const pts = codes.filter(valid),
      ys = pts.map((c) => h[c][1]);
    const low = Math.floor(Math.min(0, ...ys) * 4) / 4,
      high = Math.ceil(Math.max(1, ...ys) * 4) / 4;
    const X = (x) => 80 + 300 * x,
      Y = (y) => 224 - (196 * (y - low)) / (high - low);
    const clusters = [];
    for (const c of pts) {
      const [x, y] = h[c],
        cx = X(x),
        cy = Y(y);
      const same = clusters.find((a) => Math.hypot(cx - a.cx, cy - a.cy) < 16);
      if (same) same.names.push(c);
      else clusters.push({ cx, cy, names: [c] });
    }
    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const x = X(i / 4),
        y = Y(low + ((high - low) * i) / 4);
      grid += `<path d="M${x} 28V224M80 ${y}H380" stroke="#d6ded9"/><text x="${x}" y="247" text-anchor="middle">${i * 25}%</text><text x="65" y="${y + 4}" text-anchor="end">${+(100 * (low + ((high - low) * i) / 4)).toFixed(1)}%</text>`;
    }
    const marks = clusters
      .map(
        ({ cx, cy, names }, i) =>
          `<g><title>${names.join(", ")}</title><circle cx="${cx}" cy="${cy}" r="9" fill="${color}"/><text x="${cx}" y="${cy + 4}" fill="white" text-anchor="middle">${i + 1}</text></g>`,
      )
      .join("");
    const score = (c) =>
      valid(c) ? Math.round((h[c][0] + h[c][1]) * 5e9) : -Infinity;
    codes.sort((a, b) => score(b) - score(a));
    return (
      `<section class="panel"><h3>${title}</h3><svg viewBox="0 0 406 280" width="100%" font-size="12" role="img" aria-label="${title}, environmental versus economic scores"><text x="8" y="13">Economic ↑</text>${grid}<path d="M80 28V224M80 ${Y(0)}H380" fill="none" stroke="#293c38" stroke-width="1.6"/>${marks}<text x="230" y="270" text-anchor="middle">Environmental →</text></svg>` +
      tbl(
        ["Rank", "Team", "Dot", "Env.", "Econ."],
        codes.map((c) =>
          valid(c)
            ? `<tr><td>${codes.findIndex((a) => score(a) === score(c)) + 1}<td>${esc(c)}<td>${clusters.findIndex((a) => a.names.includes(c)) + 1}<td>${pc(h[c][0])}<td>${pc(h[c][1])}</tr>`
            : `<tr><td>—<td>${esc(c)}<td colspan="3">Missing score</tr>`,
        ),
      ) +
      "</section>"
    );
  }
  return `<h2>Performance by role</h2><label>Through period<select id="period">${history.map((_, i) => `<option value="${i}" ${i === index ? "selected" : ""}>${i + 1} · ${PER[i]}</option>`).join("")}</select></label>
 <p>Right means more waste diverted or input replaced. Up means more money saved. Ranks use the equal-weight average of both cumulative scores within each role. Nearby points share a dot.</p>
 <div class="plots">${plot("WP", "Providers", "#366358")}${plot("WR", "Receivers", "#865439")}</div>`;
}
function results(g, index = g.history.length - 1) {
  const entry = g.history[index]?.[g.code],
    a = entry?.[3];
  return (
    board(g.history, index) +
    (a
      ? `<details class="panel" open><summary>${g.code} · Check your work for ${PER[index]}</summary>
 <p>${esc(entry[2])} · Environmental ${pc(a.used / req(g.data))} · Economic ${pc(1 - a.actual / a.base)} this period</p>
 <p>Usual cost ${money(a.base)}. Remaining purchases or disposal ${money(a.remaining)} + treatment ${money(a.treatment)} + transport ${money(a.freight)} + fees ${money(a.fees)} + net payment (${money(a.transfer)}) = ${money(a.actual)}.</p>
 <b>Savings ${money(a.base - a.actual)}</b> · Rounded for display only.</details>`
      : "")
  );
}
function showResults(g) {
  const div = $("scores");
  const render = (i) => {
    div.innerHTML = results(g, i);
  };
  render();
  div.onchange = (e) => render(+e.target.value);
}
let timer;
const infoPage = group;
group = async function (token) {
  $("app").replaceChildren();
  let g = await infoPage(token);
  if (!g) return;
  const start = g.rnd,
    prod = g.role === "producer",
    opts = PER.map((p, i) =>
      i < start ? "" : `<option value="${i}">${p}</option>`,
    ).join("");
  const num = (t, id, v) =>
    `<label>${t} <input id="${id}" type="number" required step=".01" min="0" value="${v}"></label> `;
  $("app").insertAdjacentHTML(
    "beforeend",
    `<section id="offer"><h2>Make an offer</h2><p><label>Partner <select id="to">${(g.partners || []).map((o) => `<option>${o.code}</option>`).join("")}</select></label> <label>From <select id="f">${opts}</select></label> <label>Until <select id="l">${opts}</select></label></p><p>${num("Tonnes per period", "q", 10)}${num("Provider pays treatment %", "g", 50)}${num("Provider pays transport %", "a", 50)}${num("Receiver pays provider € (once)", "pay", 0)}</p><div id="guide" class="panel"></div><button id="send">Send offer</button></section><div id="live"></div><div id="scores"></div>`,
  );
  const guide = () => {
    const partner = $("to").value,
      p = g.params,
      d = g.data;
    const km = prod ? p.dist[partner][g.code] : p.dist[g.code][partner];
    const factor = prod
      ? 1
      : d["s" + g.partners.find((o) => o.code === partner).waste];
    $("guide").innerHTML = `<h3>Try one period on paper</h3>
   <b>${km} km · ${req(d)} t per period · ${money(d.cost)}/t ${prod ? "disposal" : "purchase"}</b>
   <ol><li>${prod ? "Waste diverted = tonnes sent." : "Input replaced = tonnes received × " + factor + "."} Multiply by ${money(d.cost)} for avoided cost.</li>
   <li>Subtract your shares of treatment (tonnes × €${p.urc}) and freight (tonnes × ${km} × €${p.utc}). ${prod ? "Use the percentages you enter." : "Your shares are 100% minus the provider shares."}</li>
   <li>In the first period of each deal only, subtract €${p.cc} and ${prod ? "add" : "subtract"} the agreed payment.</li></ol>
   <p>Include other active deals. Divide total tonnes ${prod ? "diverted" : "replaced"} by ${req(d)} for your environmental score. Divide savings by the usual cost (${req(d)} × €${d.cost}) for your economic score. Multiply each by 100 for %.</p>
   <small>Use the tonnes shipped for both shared costs. Can both sides save money? Compare your notes after the game master closes the period.</small>`;
  };
  const notesKey = (i) => "is-notes-" + token + "-" + i;
  if (start > 0 && sessionStorage.getItem(notesKey(start - 1))) {
    const note = document.createElement("p");
    note.textContent =
      "Your previous estimate (period " +
      start +
      "): " +
      sessionStorage.getItem(notesKey(start - 1));
    $("scores").before(note);
  }
  if (start >= PER.length) $("offer").remove();
  else {
    $("guide").insertAdjacentHTML(
      "afterend",
      '<label>Optional estimate for this period <input id="notes" type="text" maxlength="160" style="width:28em" placeholder="Tonnes, savings or scores · private to this tab"></label>',
    );
    const notes = $("notes");
    notes.value = sessionStorage.getItem(notesKey(start)) || "";
    notes.oninput = () => sessionStorage.setItem(notesKey(start), notes.value);

    $("to").onchange = guide;
    guide();
    $("f").onchange = () => {
      if (+$("l").value < +$("f").value) $("l").value = $("f").value;
    };
    $("q").min = ".01";
    $("g").max = $("a").max = "100";
    $("send").onclick = async (e) => {
      const btn = e.target;
      for (const id of ["q", "g", "a", "pay"])
        if (!$(id).reportValidity()) return;
      btn.disabled = true;
      try {
        must(
          await db.rpc("offer_contract", {
            p_token: token,
            p_partner: $("to").value,
            p_first: +$("f").value,
            p_last: +$("l").value,
            p_qty: +$("q").value,
            p_treat: +$("g").value,
            p_trans: +$("a").value,
            p_pay: +$("pay").value,
          }),
        );
        say("Offer sent.");
        await refresh();
      } finally {
        btn.disabled = false;
      }
    };
  }
  let seen = "";
  const paint = () => {
    const s = JSON.stringify([g.contracts, g.history]);
    if (s === seen) return;
    seen = s;
    $("live").innerHTML =
      `<h2>Your contracts</h2>` +
      tbl(
        HEAD,
        g.contracts.map((k) =>
          row(
            k,
            k.status === "offered"
              ? k.offered_by === g.code
                ? `<button data-id="${k.id}">Withdraw</button>`
                : `<button data-id="${k.id}" data-yes="1">Accept</button> <button data-id="${k.id}">Reject</button>`
              : "",
          ),
        ),
      );
    showResults(g);
  };
  const refresh = async () => {
    const before = JSON.stringify([g.params, g.data]);
    g = must(await db.rpc("get_company", { p_token: token }));
    if (location.hash.slice(1) !== token) return;
    if (
      !g ||
      g.rnd !== start ||
      before !== JSON.stringify([g.params, g.data])
    ) {
      clearInterval(timer);
      return route();
    }
    paint();
  };
  $("app")
    .querySelector("h2")
    .insertAdjacentHTML(
      "beforebegin",
      `<p><b>${start > 13 ? "Game finished" : "Current period: " + PER[start]}</b></p>`,
    );
  $("live").onclick = async (e) => {
    const id = e.target.dataset.id;
    if (!id) return;
    say("");
    must(
      await db.rpc("answer_contract", {
        p_token: token,
        p_id: id,
        p_accept: !!e.target.dataset.yes,
      }),
    );
    refresh();
  };
  paint();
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
    const s = JSON.stringify([g.rnd, ks]);
    if (s === seen || $("pick")?.value !== id) return;
    seen = s;
    document
      .querySelectorAll("#list input")
      .forEach((el) => (el.disabled = g.rnd > 0 || ks.length > 0));
    $("round").innerHTML =
      `<h2>${g.rnd > 13 ? "Game finished" : "Current period: " + PER[g.rnd]}</h2>${g.rnd > 13 ? "" : '<button id="close">Close period and score</button>'}<h3>All contracts</h3>` +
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
          say("Period closed.");
        } finally {
          t.disabled = false;
        }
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
  timer = setInterval(paint, 5000);
};
const baseMaster = master;
master = async function () {
  clearInterval(timer);
  await baseMaster();
  const p = $("pick");
  if (!p) return;
  p.insertAdjacentHTML(
    "afterend",
    ' <button id="del" class="danger">Delete this game</button>',
  );
  $("del").onclick = async () => {
    const dialog = $("deleteDialog");
    const id = p.value;
    $("deleteText").textContent =
      `Deleting "${p.selectedOptions[0].text}" removes all its contracts, scores and group links. This cannot be undone.`;
    dialog.returnValue = "cancel";
    const approved = new Promise(resolve => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "delete"), {once:true});
    });
    dialog.showModal();
    if (!(await approved) || !p.isConnected || p.value !== id) return;
    clearInterval(timer);
    must(await db.from("games").delete().eq("id", id));
    await master();
    say("Game deleted.");
  };
};
// Game master view: tabs, parallel games and a warning before adding one
document.head.insertAdjacentHTML("beforeend", `<style>[hidden]{display:none!important}
.tabs{position:sticky;top:0;z-index:3;display:flex;flex-wrap:wrap;gap:4px;background:#f6f3ea;padding:8px 0}
.tabs button{background:#fff}.tabs button[aria-pressed=true]{background:var(--k);color:#fff}</style>`);
let tab = "list", gameList = [];
const TABS = [["new", "New game"], ["list", "Companies & links"], ["round", "Period & contracts"], ["scores", "Results"]];
function showTab() {
  const form = $("setup"), nav = $("tabs");
  if (!form || !nav) return;
  form.previousElementSibling.hidden = form.hidden = tab !== "new";
  for (const id of ["list", "round", "scores"]) if ($(id)) $(id).hidden = tab !== id;
  nav.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === tab));
}
const roundList = list;
list = async function (game) {
  const done = roundList(game);
  showTab();
  await done;
  showTab();
};
const deleteMaster = master;
master = async function () {
  await deleteMaster();
  const form = $("setup");
  if (!form) return;
  gameList = must(await db.from("games").select("id,name,rnd,created_at").order("created_at", { ascending: false }));
  if (!form.isConnected || $("tabs")) return;
  const pick = $("pick");
  if (pick) {
    for (const o of pick.options) {
      const g = gameList.find((x) => x.id === o.value);
      if (g) o.text = `${g.name} · ${g.rnd > 13 ? "finished" : "period " + (g.rnd + 1)} · created ${new Date(g.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`;
    }
    pick.previousElementSibling.textContent = `Your games (${gameList.length})`;
    $("app").prepend(pick.previousElementSibling, pick, $("del"));
  } else tab = "new";
  $("name").value = "Class game " + (gameList.length + 1);
  form.previousElementSibling.insertAdjacentHTML("beforebegin",
    `<nav id="tabs" class="tabs">${TABS.filter(([id]) => pick || id === "new").map(([id, t]) => `<button type="button" data-tab="${id}">${t}</button>`).join("")}</nav>`);
  $("tabs").onclick = (e) => {
    if (!e.target.dataset.tab) return;
    tab = e.target.dataset.tab;
    showTab();
  };
  showTab();
};
const baseCreate = create;
create = async function () {
  const running = gameList.filter((g) => g.rnd <= 13);
  if (running.length) {
    document.body.insertAdjacentHTML("beforeend",
      `<dialog class="panel" style="margin:auto;max-width:min(440px,90vw)"><h3>Create another game?</h3>
      <p>${running.length === 1 ? "One game is" : running.length + " games are"} already running: ${running.map((g) => esc(g.name)).join(", ")}. Existing games, scores and links stay as they are.</p>
      <form method="dialog"><button value="no" autofocus>Cancel</button> <button value="yes">Create new game</button></form></dialog>`);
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
  baseRoute();
};
onhashchange = go;
go();
