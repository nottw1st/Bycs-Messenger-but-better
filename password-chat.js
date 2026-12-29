import { EventStatus } from "matrix-js-sdk";
import { createPasswordSession, generatePhrase, passwordEvent } from "./password-messages.mjs";
import { memberName } from "./message-content.js";

const $ = name => document.getElementById("password-"+name);
const batch = 20;

export function installPasswordChat({getClient,getRoom,writableRoom}) {
  const dialog = $("chat"), phrase = $("phrase"), draft = $("draft"), log = $("history");
  const readOnly = "In diesem Raum kannst du nur lesen.";
  let current;

  function availableRoom() {
    const room = getRoom();
    return room?.currentState.getStateEvents("m.room.encryption","")?.getContent().algorithm ===
      "m.megolm.v1.aes-sha2" ? room : null;
  }
  function active(s) {
    return current === s && dialog.open && s.client === getClient() && s.room === availableRoom();
  }
  function maySend(s) {
    return active(s) && writableRoom(s.room) &&
      s.room.currentState.maySendEvent(passwordEvent,s.client.getUserId());
  }
  function mask(hidden) {
    phrase.type = hidden ? "password" : "text";
    $("show").textContent = hidden ? "Anzeigen" : "Verbergen";
  }
  function close() {
    if (current) {
      current.session?.lock();
      current.session = null;
      current.messages = new WeakMap();
      current = null;
    }
    phrase.value = draft.value = "";
    mask(true);
    log.replaceChildren();
    $("room").textContent = $("status").textContent = "";
    if (dialog.open) dialog.close();
  }
  function history(s) {
    return s.room.getLiveTimeline().getEvents().filter(event =>
      event.getType() === passwordEvent && event.isEncrypted() && !event.isRedacted() &&
      (!event.status || event.status === EventStatus.SENT));
  }
  // Keep the start of the displayed conversation stable as new events arrive.
  function visibleEvents(s) {
    const events = history(s);
    const first = s.first ? events.indexOf(s.first) : -1;
    if (first >= 0) s.limit = Math.max(s.limit,events.length-first);
    const visible = events.slice(-s.limit);
    s.first = visible[0];
    return visible;
  }
  function updateSend(s) {
    $("send").disabled = !s?.open || s.sending || !draft.value.trim() || !maySend(s);
  }
  function controls(s) {
    const supported = Boolean(globalThis.crypto?.subtle);
    const busy = s.loading || s.checking || !supported;
    const writable = maySend(s);
    $("gate").hidden = s.open;
    log.hidden = $("write").hidden = !s.open;
    $("start").hidden = !s.mismatch || !writable;
    phrase.disabled = $("generate").disabled = $("show").disabled = $("unlock").disabled = $("start").disabled = busy;
    $("unlock").textContent = s.checking ? "Prüfe Passwort …" : "Öffnen";
    $("older").hidden = history(s).length <= s.limit && !s.room.getLiveTimeline().getPaginationToken("b");
    $("older").disabled = busy || s.sending;
    draft.disabled = !writable;
    draft.readOnly = s.sending;
    updateSend(s);
    if (!supported) $("status").textContent = "Dieser Browser unterstützt die Verschlüsselung hier nicht.";
    else if (s.open && !writable) $("status").textContent = readOnly;
    else if ($("status").textContent === readOnly) $("status").textContent = "";
  }
  function draw(s) {
    const events = visibleEvents(s).filter(event => s.messages.get(event));
    if (s.shown && s.shown.length === events.length && events.every((event,i) => event === s.shown[i])) return;
    const follow = log.scrollHeight-log.scrollTop-log.clientHeight < 10;
    const oldHeight = log.scrollHeight;
    s.shown = events;
    const list = document.createDocumentFragment();
    if (!events.length) {
      const empty = document.createElement("p");
      empty.textContent = "Noch keine passenden Nachrichten im geladenen Verlauf.";
      list.append(empty);
    }
    for (const event of events) {
      const item = document.createElement("article");
      const own = event.getSender() === s.client.getUserId();
      item.className = own ? "bubble own" : "bubble";
      const from = document.createElement("div"), body = document.createElement("p"), time = document.createElement("div");
      from.className = "row";
      from.textContent = own ? "Du" : memberName(s.room,event.getSender());
      body.className = "body";
      body.textContent = s.messages.get(event);
      time.className = "meta";
      time.textContent = new Date(event.getTs()).toLocaleString("de-DE",{dateStyle:"short",timeStyle:"short"});
      item.append(from,body,time);
      list.append(item);
    }
    log.replaceChildren(list);
    if (follow && !s.older) log.scrollTop = log.scrollHeight;
    else if (s.older) log.scrollTop += log.scrollHeight-oldHeight;
    s.older = false;
  }
  async function read(s,events) {
    // Work sequentially so a batch of unknown salts cannot start parallel KDFs.
    for (const event of events) {
      if (!active(s) || !s.session) return;
      if (s.messages.has(event) || event.isRedacted()) continue;
      let text = null;
      try { text = await s.session.read(event.getSender(),event.getContent()); }
      catch { /* Different password, unsupported version or invalid content. */ }
      if (!active(s) || event.isRedacted()) continue;
      s.messages.set(event,text);
    }
  }
  async function sync(s) {
    if (s.reading) { s.again = true; return; }
    s.reading = true;
    try {
      do {
        s.again = false;
        const events = visibleEvents(s);
        if (s.shown?.some(event => event.isRedacted())) draw(s);
        await read(s,events);
        if (!active(s)) return;
        draw(s);
      } while (s.again);
    } finally { s.reading = false; }
  }
  function refresh() {
    const room = availableRoom();
    $("open").hidden = !room;
    const s = current;
    if (!s) return;
    if (!active(s)) return close();
    if (s.open) sync(s);
    controls(s);
  }
  async function load(s,older) {
    s.loading = true;
    controls(s);
    try {
      const timeline = s.room.getLiveTimeline();
      if (older && history(s).length <= s.limit && timeline.getPaginationToken("b")) {
        await s.client.paginateEventTimeline(timeline,{backwards:true,limit:40});
      }
      if (!active(s)) return;
      await s.room.decryptAllEvents();
      if (!active(s)) return;
      if (older) { s.limit += batch; s.older = s.open; }
      if (s.open) await sync(s);
    } catch {
      if (active(s)) $("status").textContent = "Der Verlauf konnte nicht vollständig geladen werden.";
    } finally {
      if (active(s)) { s.loading = false; controls(s); }
    }
  }
  async function unlock(startNew) {
    const s = current;
    if (!s || !active(s) || s.open || s.checking || s.loading) return;
    if (startNew && (!s.mismatch || !maySend(s))) return;
    s.checking = true;
    $("status").textContent = "";
    controls(s);
    try {
      const session = await createPasswordSession(s.room.roomId,phrase.value);
      if (!active(s)) { session.lock(); return; }
      s.session = session;
      const events = visibleEvents(s);
      await read(s,events);
      if (!active(s)) return;
      if (!startNew && events.length && !events.some(event => s.messages.get(event))) {
        s.mismatch = true;
        session.lock();
        s.session = null;
        s.messages = new WeakMap();
        $("status").textContent = "Keine passende Nachricht gefunden. Prüfe das Passwort oder lade ältere Nachrichten.";
        return;
      }
      phrase.value = "";
      mask(true);
      s.open = true;
      controls(s);
      draw(s);
      draft.focus();
      sync(s);
    } catch (error) {
      if (active(s)) $("status").textContent = error instanceof RangeError ? error.message : "Öffnen fehlgeschlagen.";
    } finally {
      if (active(s)) { s.checking = false; controls(s); }
    }
  }
  async function send() {
    const s = current;
    if (!s?.open || s.sending || !maySend(s) || !draft.value.trim()) return;
    s.sending = true;
    controls(s);
    $("status").textContent = "Wird verschlüsselt …";
    try {
      const content = await s.session.seal(s.client.getUserId(),draft.value);
      if (!maySend(s) || s.client.getRoom(s.room.roomId) !== s.room) throw new Error("Chat unavailable");
      $("status").textContent = "Wird gesendet …";
      await s.client.sendEvent(s.room.roomId,null,passwordEvent,content);
      if (!active(s)) return;
      draft.value = "";
      $("status").textContent = "Gesendet";
      sync(s);
    } catch (error) {
      if (error?.event?.status === EventStatus.NOT_SENT) s.client.cancelPendingEvent(error.event);
      if (active(s)) $("status").textContent = "Versand fehlgeschlagen. Prüfe den Verlauf vor einem neuen Versuch.";
    } finally {
      if (active(s)) { s.sending = false; controls(s); draft.focus(); }
    }
  }

  $("open").onclick = () => {
    const room = availableRoom();
    if (!room || current) return;
    const s = current = {room,client:getClient(),messages:new WeakMap(),limit:batch,open:false,sending:false};
    $("room").textContent = room.name;
    dialog.showModal();
    load(s,false).then(() => { if (active(s) && !s.open) phrase.focus(); });
  };
  $("show").onclick = () => mask(phrase.type === "text");
  phrase.oninput = () => {
    current.mismatch = false;
    $("start").hidden = true;
    $("status").textContent = "";
  };
  $("generate").onclick = () => {
    phrase.value = generatePhrase();
    phrase.oninput();
    mask(false);
    phrase.select();
  };
  $("unlock").onclick = () => unlock(false);
  $("start").onclick = () => unlock(true);
  $("older").onclick = () => load(current,true);
  $("send").onclick = send;
  draft.oninput = () => {
    if ($("status").textContent === "Gesendet") $("status").textContent = "";
    updateSend(current);
  };
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    if (event.target === phrase) { event.preventDefault(); unlock(false); }
    if (event.target === draft && (event.ctrlKey || event.metaKey)) { event.preventDefault(); send(); }
  };
  $("close").onclick = close;
  dialog.oncancel = event => { event.preventDefault(); close(); };
  dialog.onclose = () => { if (!dialog.open) close(); };
  window.addEventListener("pagehide",close);
  return {refresh,close};
}
