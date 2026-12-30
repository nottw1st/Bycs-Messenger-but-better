import { EventStatus } from "matrix-js-sdk";
import { createPasswordSession, generatePhrase, passwordEvent } from "./password-messages.mjs";
import { memberName } from "./message-content.js";
import { installSendKey } from "./send-key.mjs";

const $ = name => document.getElementById("password-"+name);
const batch = 20;

export function installPasswordChat({getClient,getRoom,writableRoom,refreshTimeline}) {
  const dialog = $("chat"), phrase = $("phrase"), draft = $("draft"), log = $("history");
  const lock = $("open"), normal = document.getElementById("draft"), arrow = document.getElementById("send");
  const readOnly = "In diesem Raum kannst du nur lesen.";
  let current;
  const writing = () => Boolean(current?.writing);
  function placeDraft() {
    const secure = writing(), field = normal.closest(".spoiler-field");
    field.hidden = secure;
    const inline = secure && !dialog.open;
    if (inline) field.before(draft);
    else $("send").before(draft);
    draft.rows = inline ? 1 : 2;
    lock.setAttribute("aria-label",current?.open ? "Mit Passwort schreiben" : "Passwortchat öffnen");
    if (current?.open) {
      lock.removeAttribute("aria-haspopup");
      lock.setAttribute("aria-pressed",String(secure));
    } else {
      lock.setAttribute("aria-haspopup","dialog");
      lock.removeAttribute("aria-pressed");
    }
    arrow.setAttribute("aria-label",secure ? "Mit Passwort senden" : "Nachricht senden");
    arrow.dataset.hint = secure ? "Sende den Text mit dem gemeinsamen Passwort." : "Sende deine Nachricht jetzt.";
    $("mode").textContent = secure ? "Mit Passwort schreiben" : "Normale Nachricht an alle";
    $("info-mode").textContent = secure ? "Schloss halten für den Passwortchat." : "Für geschützte Texte Schloss antippen.";
  }

  function availableRoom() {
    const room = getRoom();
    return room?.currentState.getStateEvents("m.room.encryption","")?.getContent().algorithm ===
      "m.megolm.v1.aes-sha2" ? room : null;
  }
  function active(s) {
    return current === s && (dialog.open || s.mixed) && s.client === getClient() && s.room === availableRoom();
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
    lock.disabled = false;
    if (current?.mixed) {
      $("banner").hidden = true;
      document.querySelectorAll("#thread .password-message").forEach(item => item.remove());
    }
    if (current) {
      current.session?.lock();
      current.session = null;
      current.messages = new WeakMap();
      current = null;
      placeDraft();
    }
    phrase.value = draft.value = "";
    mask(true);
    log.replaceChildren();
    $("room").textContent = $("status").textContent = "";
    if (dialog.open) dialog.close();
  }
  function isProtected(s,event) {
    if (event.isRedacted()) return s.open && Boolean(s.messages.get(event));
    return event.getType() === passwordEvent && event.isEncrypted() &&
      (!event.status || event.status === EventStatus.SENT);
  }
  function history(s) {
    return s.room.getLiveTimeline().getEvents().filter(event => isProtected(s,event));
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
    if (writing()) arrow.disabled = $("send").disabled;
  }
  function controls(s) {
    const supported = Boolean(globalThis.crypto?.subtle);
    const busy = s.loading || s.checking || !supported;
    const writable = maySend(s);
    $("gate").hidden = s.open;
    log.hidden = $("write").hidden = $("change").hidden = !s.open;
    $("change").disabled = s.sending;
    lock.disabled = s.sending;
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
  function bubble(s,event,inline) {
    const item = document.createElement("article");
    const own = event.getSender() === s.client.getUserId();
    item.className = own ? "bubble own" : "bubble";
    const from = document.createElement("div"), body = document.createElement("p"), time = document.createElement("div");
    from.className = "row";
    from.textContent = own ? "Du" : memberName(s.room,event.getSender());
    if (inline) {
      item.classList.add("password-message");
      item.dataset.eventId = event.getId();
      const badge = document.createElement("span");
      badge.className = "password-badge";
      badge.append($("open").querySelector("svg").cloneNode(true),"Geschützt");
      from.append(badge);
    }
    body.className = "body";
    body.textContent = s.messages.get(event);
    time.className = "meta";
    const date = new Date(event.getTs());
    time.textContent = inline ? date.toLocaleTimeString("de-DE",{timeStyle:"short"}) :
      date.toLocaleString("de-DE",{dateStyle:"short",timeStyle:"short"});
    if (event.isRedacted()) {
      item.classList.add("deleted-message");
      const label = document.createElement("span");
      label.className = "deleted-label";
      label.textContent = "Nachricht gelöscht";
      time.prepend(label);
    }
    item.append(from,body,time);
    return item;
  }
  function inlineBubble(event) {
    const s = current;
    if (!s?.mixed || !s.messages.get(event) || !isProtected(s,event) || !active(s)) return null;
    return bubble(s,event,true);
  }
  function draw(s) {
    const events = visibleEvents(s).filter(event => s.messages.get(event));
    if (s.shown?.length === events.length && events.every((event,i) =>
      event === s.shown[i].event && event.isRedacted() === s.shown[i].deleted)) return;
    const follow = log.scrollHeight-log.scrollTop-log.clientHeight < 10;
    const oldHeight = log.scrollHeight;
    s.shown = events.map(event => ({event,deleted:event.isRedacted()}));
    const list = document.createDocumentFragment();
    if (!events.length) {
      const empty = document.createElement("p");
      empty.textContent = "Noch keine passenden Nachrichten im geladenen Verlauf.";
      list.append(empty);
    }
    for (const event of events) list.append(bubble(s,event,false));
    log.replaceChildren(list);
    if (follow && !s.older) log.scrollTop = log.scrollHeight;
    else if (s.older) log.scrollTop += log.scrollHeight-oldHeight;
    s.older = false;
  }
  async function read(s,events) {
    let added = false;
    // Work sequentially so a batch of unknown salts cannot start parallel KDFs.
    for (const event of events) {
      if (!active(s) || !s.session) return;
      if (s.messages.has(event) || event.isRedacted()) continue;
      let text = null;
      try { text = await s.session.read(event.getSender(),event.getContent()); }
      catch { /* Different password, unsupported version or invalid content. */ }
      if (!active(s) || event.isRedacted()) continue;
      s.messages.set(event,text);
      if (text) added = true;
    }
    return added;
  }
  async function sync(s) {
    if (s.reading) { s.again = true; return; }
    s.reading = true;
    try {
      do {
        s.again = false;
        const events = visibleEvents(s);
        if (s.shown?.some(({event,deleted}) => event.isRedacted() !== deleted)) draw(s);
        const added = await read(s,events);
        if (!active(s)) return;
        if (dialog.open) draw(s);
        if (added && s.mixed) refreshTimeline();
      } while (s.again);
    } finally { s.reading = false; }
  }
  function refresh() {
    const room = availableRoom();
    $("open").hidden = !room;
    const s = current;
    if (!s) return;
    if (!active(s)) return close();
    $("banner").hidden = !s.mixed;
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
      if (active(s)) {
        s.sending = false;
        controls(s);
        if (dialog.open) draft.focus();
        else if (writing()) $("info-mode").textContent = $("status").textContent;
      }
    }
  }

  function openDialog() {
    const room = availableRoom();
    if (current?.mixed && active(current)) {
      dialog.showModal();
      placeDraft();
      draw(current);
      log.scrollTop = log.scrollHeight;
      draft.focus();
      return;
    }
    if (!room || current) return;
    const s = current = {room,client:getClient(),messages:new WeakMap(),limit:batch,open:false,sending:false};
    $("room").textContent = room.name;
    dialog.showModal();
    load(s,false).then(() => { if (active(s) && !s.open) phrase.focus(); });
  }
  let hold, held = false;
  function stopHold() { clearTimeout(hold); }
  lock.onpointerdown = event => {
    held = false;
    if (!current?.mixed || !event.isPrimary || event.button !== 0) return;
    const s = current;
    hold = setTimeout(() => {
      if (!active(s) || s.sending) return;
      held = true;
      openDialog();
    },550);
  };
  for (const type of ["pointerup","pointercancel","pointerleave"]) lock.addEventListener(type,stopHold);
  lock.oncontextmenu = event => {
    event.preventDefault();
    stopHold();
    if (!dialog.open) openDialog();
  };
  lock.onclick = event => {
    stopHold();
    if (dialog.open || held && event.detail) return;
    if (!current?.mixed || event.shiftKey) return openDialog();
    if (!active(current) || current.sending) return;
    current.writing = !current.writing;
    placeDraft();
    refreshTimeline();
    (writing() ? draft : normal).focus({preventScroll:true});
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
  function dismiss() {
    if (!current?.open || !active(current)) return close();
    current.mixed = true;
    dialog.close();
    current.shown = null;
    log.replaceChildren();
    placeDraft();
    refreshTimeline();
  }
  $("change").onclick = () => { close(); refreshTimeline(); openDialog(); };
  $("lock").onclick = () => { close(); refreshTimeline(); };
  $("older").onclick = () => load(current,true);
  $("send").onclick = send;
  installSendKey(draft,send);
  draft.oninput = () => {
    if ($("status").textContent === "Gesendet") $("status").textContent = "";
    if (writing()) $("info-mode").textContent = "Schloss halten für den Passwortchat.";
    updateSend(current);
  };
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    if (event.target === phrase) { event.preventDefault(); unlock(false); }
  };
  $("close").onclick = dismiss;
  dialog.oncancel = event => { event.preventDefault(); dismiss(); };
  dialog.onclose = () => { if (!dialog.open && !current?.mixed) close(); };
  window.addEventListener("pagehide",close);
  return {refresh,close,inlineBubble,writing,send};
}
