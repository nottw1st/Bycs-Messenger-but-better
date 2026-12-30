import { createOutbox, sendPair } from "./outbox.mjs";
import { attachComposer } from "./mention-picker.js";
import { spoilerPreview } from "./rich-messages.mjs";

const $ = id => document.getElementById(id);
const formatTime = time => new Date(time).toLocaleString("de-DE",{dateStyle:"medium",timeStyle:"short"});
function localTime(time) {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function installDelivery({getClient,writableRoom,sendMessage,getMessage,clearDraft,refreshComposer}) {
  const dialog = $("delivery");
  const status = $("delivery-status");
  const submit = $("delivery-submit");
  const second = $("second-chat");
  const text = $("second-message");
  const time = $("send-time");
  const secondSpoiler = $("second-spoiler");
  const closeMentions = attachComposer(text,() => second.value ? getClient()?.getRoom(second.value) : null,
    () => getClient()?.getUserId(),secondSpoiler);
  let first, pair, pending;
  const queue = createOutbox(async message => {
    if (!navigator.onLine || !getClient()?.isInitialSyncComplete()) throw new Error("Versand nicht möglich");
    await sendMessage(message);
  },refresh);

  function warn(event) {
    event.preventDefault();
    event.returnValue = true;
  }
  function refresh(sent) {
    const jobs = queue.entries();
    const failed = jobs.filter(job => job.state === "failed").length;
    $("outbox").hidden = !jobs.length && !pending;
    $("outbox").textContent = pending ? (pending.done ? "Versandbericht öffnen" : "Zwei Chats · Versand läuft …") :
      "Postausgang (" + jobs.length + ")" + (failed ? " · " + failed + " fehlgeschlagen" : "");
    if (jobs.length || pending && !pending.done) window.addEventListener("beforeunload",warn);
    else window.removeEventListener("beforeunload",warn);
    const list = $("delivery-list");
    list.replaceChildren();
    if (!dialog.open) return;
    if (sent && !first) status.textContent = "Gesendet an " + sent.message.name + ".";
    if (jobs.length && first) {
      const heading = document.createElement("h3");
      heading.textContent = "Postausgang";
      list.append(heading);
    }
    for (const job of jobs) {
      const row = document.createElement("article");
      const title = document.createElement("strong");
      const info = document.createElement("small");
      const preview = document.createElement("p");
      const cancel = document.createElement("button");
      title.textContent = job.message.name + (job.message.root ? " · Thread" : "");
      info.textContent = formatTime(job.time) + " · " + {waiting:"Geplant",sending:"Sendet …",failed:"Fehlgeschlagen – vor erneutem Senden Chat prüfen"}[job.state];
      preview.textContent = spoilerPreview(job.message.text);
      cancel.textContent = job.state === "failed" ? "Entfernen" : "Planung abbrechen";
      cancel.disabled = job.state === "sending";
      cancel.onclick = () => {
        queue.cancel(job);
        if (!pending) status.textContent = job.state === "failed" ? "Eintrag entfernt." : "Planung abgebrochen.";
      };
      row.append(title,info,preview,cancel);
      list.append(row);
    }
    if (!first && !jobs.length && !status.textContent) status.textContent = "Postausgang leer.";
  }
  function mode(two) {
    if (!two) closeMentions();
    pair = two;
    $("later").setAttribute("aria-pressed",String(!pair));
    $("pair").setAttribute("aria-pressed",String(pair));
    $("schedule-fields").hidden = pair;
    $("pair-fields").hidden = !pair;
    $("spoiler").hidden = pair;
    submit.textContent = pair ? "Beide jetzt senden" : "Versand planen";
    submit.disabled = !first?.text.trim() || (pair && (!second.value || !text.value.trim()));
    status.textContent = !first?.text.trim() ? "Schreibe zuerst eine Nachricht im Chat." :
      pair && second.options.length === 1 ? "Kein weiterer beschreibbarer, verschlüsselter Chat verfügbar." : "";
  }
  function open(message) {
    if (pending) {
      dialog.showModal();
      refresh();
      return;
    }
    first = message;
    $("delivery-title").textContent = first ? "Versandoptionen" : "Postausgang";
    $("delivery-compose").hidden = !first;
    status.textContent = "";
    if (first) {
      $("first-chat").textContent = first.name + (first.root ? " · Thread" : "") + (first.reply ? " · Antwort" : "");
      $("first-message").textContent = spoilerPreview(first.text);
      const client = getClient();
      const hidden = window.getHiddenChats(client.getUserId());
      const rooms = client.getRooms().filter(room => room.roomId !== first.roomId && writableRoom(room) && !hidden.has(room.roomId));
      rooms.sort((a,b) => a.name.localeCompare(b.name,"de"));
      second.replaceChildren(new Option("Chat auswählen …",""));
      const names = new Map([[first.name,1]]);
      for (const room of rooms) names.set(room.name,(names.get(room.name) || 0)+1);
      for (const room of rooms) {
        const duplicate = names.get(room.name) > 1;
        second.add(new Option(duplicate ? room.name + " · " + room.roomId : room.name,room.roomId));
      }
      text.value = "";
      time.min = localTime(Date.now()+60000);
      time.value = localTime(Date.now()+600000);
      mode(false);
    }
    dialog.showModal();
    refresh();
  }
  $("later").onclick = () => mode(false);
  $("pair").onclick = () => mode(true);
  second.onchange = () => { closeMentions(); mode(true); };
  text.oninput = () => mode(true);
  $("delivery-options").onclick = () => open(getMessage());
  $("outbox").onclick = () => open(null);
  function close() {
    closeMentions();
    dialog.close();
    if (pending && !pending.done) return;
    pending = null;
    submit.disabled = second.disabled = text.readOnly = secondSpoiler.disabled = $("later").disabled = $("pair").disabled = false;
    first = null;
    text.value = "";
    second.replaceChildren();
    $("first-message").textContent = $("first-chat").textContent = status.textContent = "";
    $("delivery-list").replaceChildren();
    refresh();
  }
  $("delivery-close").onclick = close;
  // Return focus to the composer before the spoiler handler edits its selection.
  $("spoiler").addEventListener("click",event => {
    if (pending || !first || first.key !== getMessage()?.key) {
      event.stopImmediatePropagation();
      return;
    }
    close();
  },true);
  dialog.oncancel = event => {
    event.preventDefault();
    close();
  };
  submit.onclick = async () => {
    const client = getClient();
    const current = getMessage();
    if (pending) return;
    if (!first || !client || current?.key !== first.key || current.text !== first.text || current.reply !== first.reply || first.reply?.isRedacted()) {
      status.textContent = "Der Chat hat sich geändert. Öffne die Versandoptionen erneut.";
      return;
    }
    if (!pair) {
      const when = new Date(time.value).getTime();
      if (!time.validity.valid || !Number.isFinite(when) || localTime(when) !== time.value || !queue.plan(first,when)) {
        status.textContent = "Wähle eine gültige Uhrzeit in der Zukunft.";
        return;
      }
      clearDraft(first);
      first = null;
      $("delivery-title").textContent = "Postausgang";
      $("delivery-compose").hidden = true;
      refresh();
      status.textContent = "Versand geplant für " + formatTime(when) + ".";
      $("delivery-close").focus();
      return;
    }
    const room = client.getRoom(second.value);
    if (!writableRoom(room) || room.roomId === first.roomId || !text.value.trim() || window.getHiddenChats(client.getUserId()).has(room.roomId)) {
      status.textContent = "Bitte prüfe den zweiten Chat und den Text.";
      return;
    }
    const other = {roomId:room.roomId,name:room.name,root:null,text:text.value};
    const original = first;
    const token = pending = {key:original.key,done:false};
    refreshComposer();
    closeMentions();
    submit.disabled = second.disabled = text.readOnly = secondSpoiler.disabled = $("later").disabled = $("pair").disabled = true;
    status.textContent = "Beide Nachrichten werden gesendet …";
    refresh();
    const [a,b] = await sendPair(original,other,sendMessage);
    if (token !== pending) return;
    pending.done = true;
    if (a.status === "fulfilled") clearDraft(original);
    refreshComposer();
    const result = item => item.status === "fulfilled" ? "gesendet" : "Versand nicht bestätigt";
    status.textContent = "1. " + original.name + " – " + result(a) + "\n2. " + other.name + " – " + result(b);
    if (b.status === "rejected") status.textContent += "\nKopiere den zweiten Text vor dem Schließen.";
    refresh();
    if (dialog.open) $("delivery-close").focus();
  };
  return {
    sending:key => pending?.key === key && !pending.done,
    hasScheduled:roomId => queue.entries().some(job => job.message.roomId === roomId && job.state === "waiting"),
    pauseRoom:queue.pauseRoom,
    clear() {
      pending = null;
      if (dialog.open || first) close();
      queue.clear();
    },
    confirmLogout:() => (!pending && !queue.entries().length) || confirm("Beim Abmelden wird der Postausgang geleert. Fortfahren?")
  };
}
