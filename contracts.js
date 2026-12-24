
    
  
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
