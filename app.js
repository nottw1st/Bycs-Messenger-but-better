"use strict";
const $ = id => document.getElementById(id);
const roomInfo = [
  {name:"Klassenchat 9b", icon:"9b", kind:"Klassengruppe", color:"", admins:["Frau Weber"]},
  {name:"Projektgruppe Bio", icon:"Bio", kind:"Arbeitsgruppe", color:"peach", admins:["Sam"]},
  {name:"Mila", icon:"M", kind:"Direktnachricht", color:"blue", admins:[]}
];
const key = "schulfunk.demo.v1";
function sample(author, body, hour, minute, receipt = "") {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return {author, body, time:date.getTime(), receipt};
}
function initialState() {
  return [
    {seen:4, messages:[
      sample("Frau Weber","Guten Morgen! Denkt bitte morgen an eure Skizzenbücher für den Kunstunterricht.",8,15),
      sample("Du","Alles klar! Brauchen wir auch die Wasserfarben?",8,18,"read"),
      sample("Frau Weber","Die Farben stehen im Kunstraum bereit. 🎨",8,20),
      sample("Du","Danke, bis morgen!",8,21,"sent")]},
    {seen:0, messages:[sample("Sam","Unsere Plakate sind fertig 🌱 Wer kann sie morgen mitbringen?",8,5)]},
    {seen:1, messages:[sample("Mila","Ich bringe dir das Heft morgen mit.",7,58)]}
  ];
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved) && saved.length === roomInfo.length && saved.every(r =>
      Number.isInteger(r.seen) && Array.isArray(r.messages) && r.messages.length &&
      r.seen >= 0 && r.seen <= r.messages.length && r.messages.every(m =>
        m && typeof m.body === "string" && typeof m.author === "string" && Number.isFinite(m.time)))) return saved;
  } catch {}
  return initialState();
}
let state = load();
let active = 0;
const drafts = new Map();
function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
}
function element(tag, cls, value) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = value;
  return el;
}
function unread(room) {
  return room.messages.slice(room.seen).filter(m => m.author !== "Du").length;
}
function list() {
  const total = state.reduce((sum,r) => sum + unread(r), 0);
  document.title = (total ? "(" + total + ") " : "") + "custom bycs messanger client · Chats";
  if (document.documentElement.dataset.badge !== "off" && total && navigator.setAppBadge) navigator.setAppBadge(total).catch(() => {});
  if ((!total || document.documentElement.dataset.badge === "off") && navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
  $("rooms").replaceChildren();
  roomInfo.forEach((info,i) => {
    if (!info.name.toLowerCase().includes($("search").value.trim().toLowerCase())) return;
    const types = document.documentElement.dataset.chats;
    if (types === "direct" && info.kind !== "Direktnachricht" || types === "groups" && info.kind === "Direktnachricht") return;
    const room = state[i];
    const filter = document.querySelector(".chat-filters").dataset.filter;
    if (filter === "unread" && !unread(room) || filter === "group" && info.kind === "Direktnachricht") return;
    const btn = element("button","room","");
    btn.setAttribute("aria-current",String(active === i));
    const summary = element("div","summary","");
    summary.append(element("strong","",info.name),element("small","",room.messages.at(-1).body));
    btn.append(element("span","avatar " + info.color,info.icon),summary);
    if (unread(room)) {
      const count = element("span","count",String(unread(room)));
      count.setAttribute("aria-label",unread(room) + " ungelesen");
      btn.append(count);
    }
    btn.onclick = () => {
      drafts.set(active,$("draft").value);
      active = i;
      $("draft").value = drafts.get(i) || "";
      document.body.classList.add("open");
      render();
    };
    window.appendChatRow($("rooms"),btn,"demo",info.name,info.name,list);
  });
  if (!$("rooms").childElementCount) $("rooms").append(element("small","","Keine passenden Chats"));
}
function markVisible() {
  const pane = $("thread");
  if (document.getElementById("settings")?.open || document.hidden || !pane.clientHeight) return;
  const bottom = pane.getBoundingClientRect().bottom + 1;
  const room = state[active];
  let seen = room.seen;
  for (const bubble of pane.querySelectorAll(".bubble")) {
    if (bubble.getBoundingClientRect().bottom > bottom) break;
    seen = Math.max(seen,Number(bubble.dataset.index) + 1);
  }
  if (seen > room.seen) { room.seen = seen; save(); list(); }
}
const decorateVip = window.createVipPreferences(() => "demo",() =>
  state.flatMap(room => room.messages.filter(m => m.author !== "Du").map(m => [m.author,m.author])),render);
function render() {
  const info = roomInfo[active];
  $("name").textContent = info.name;
  $("kind").textContent = info.kind;
  $("icon").className = "avatar " + info.color;
  $("icon").textContent = info.icon;
  const pane = $("thread");
  pane.replaceChildren();
  let lastDay;
  const room = state[active];
  room.messages.forEach((m,i) => {
    const date = new Date(m.time);
    const day = date.toLocaleDateString("de-DE",{day:"numeric",month:"long",year:"numeric"});
    if (day !== lastDay) pane.append(element("div","date",day));
    lastDay = day;
    const mine = m.author === "Du";
    const bubble = element("article","bubble" + (mine ? " own" : ""),"");
    bubble.dataset.index = i;
    if (!mine) {
      const row = element("div","row",m.author);
      if (info.admins.includes(m.author)) row.append(element("span","role","Chat-Admin"));
      const vip = decorateVip(row,m.author);
      if (vip || info.kind !== "Direktnachricht") bubble.append(row);
    }
    const meta = element("div","meta",date.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}));
    if (mine) {
      const read = m.receipt === "read";
      const ticks = element("span",read ? "ticks read" : "ticks",read ? "✓✓" : "✓");
      ticks.title = read ? "Von allen gelesen (Beispiel)" : "Lokal gesendet";
      ticks.setAttribute("role","img");
      ticks.setAttribute("aria-label",ticks.title);
      meta.append(ticks);
    }
    bubble.append(element("p","body",m.body),meta);
    pane.append(bubble);
  });
  const firstUnread = pane.querySelector('[data-index="' + room.seen + '"]');
  if (firstUnread) firstUnread.scrollIntoView({block:"nearest"});
  else pane.scrollTop = pane.scrollHeight;
  list();
  markVisible();
}
document.querySelector(".chat-filters").onchange = list;
$("search").oninput = list;
$("back").onclick = () => document.body.classList.remove("open");
$("thread").onscroll = markVisible;
document.addEventListener("visibilitychange",markVisible);
window.addEventListener("resize",markVisible);
document.querySelector("form").onsubmit = event => {
  event.preventDefault();
  const body = $("draft").value.trim();
  if (!body) return;
  state[active].messages.push({author:"Du",body,time:Date.now(),receipt:"sent"});
  $("draft").value = "";
  save();
  render();
  $("thread").scrollTop = $("thread").scrollHeight;
};
window.addEventListener("storage",event => {
  if (event.key === key || event.key === null) { state = load(); render(); }
});
render();

window.addEventListener("bycs-preferences",list);
