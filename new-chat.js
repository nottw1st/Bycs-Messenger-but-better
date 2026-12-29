import { contacts, directChats, existingDirectChat, matchingPeople, roomOptions } from "./chat-creation.mjs";

export function installNewChat({getClient,visibleRoom,openRoom,node,initials}) {
  const $ = id => document.getElementById(id);
  const launch = $("new-chat"), dialog = $("new-chat-dialog"), start = $("new-chat-start");
  const search = $("people-search"), info = $("people-info"), results = $("chat-candidates");
  const selection = $("chat-selection"), name = $("group-name"), note = $("new-chat-status");
  const created = new Map();
  const notice = node("div","new-chat-notice","");
  notice.setAttribute("role","status");
  document.body.append(notice);
  let view, timer, noticeTimer;

  function notify(message) {
    clearTimeout(noticeTimer);
    notice.textContent = message;
    noticeTimer = setTimeout(() => notice.textContent = "",6500);
  }

  function current(state) {
    return state === view && dialog.open && getClient() === state.client;
  }
  function existing(state) {
    if (state.selected.size !== 1) return;
    const [peer] = state.selected.keys();
    return existingDirectChat(state.client,directChats(state.client,created)[peer],peer,visibleRoom);
  }
  function updateSelection(state) {
    selection.replaceChildren();
    for (const [id,label] of state.selected) selection.append(person(state,id,label,true));
    selection.hidden = !state.selected.size;
    const group = state.selected.size > 1;
    $("group-label").hidden = !group;
    state.existing = existing(state);
    const [peer] = state.selected.keys();
    state.pending = !group && [...created].find(([id,user]) => user === peer && !state.client.getRoom(id))?.[0];
    start.textContent = state.existing ? "Chat öffnen" : group ? "Gruppe erstellen" : "Chat starten";
    start.disabled = !state.selected.size || Boolean(state.pending) || group && !name.value.trim();
    note.textContent = state.pending ? "Dein Direktchat wird noch synchronisiert." :
      state.existing ? "Ihr habt bereits einen Direktchat. Es wird keine Einladung verschickt." :
      state.selected.size ? "Beim Erstellen lädt ByCS die ausgewählten Personen ein." : "";
  }
  function person(state,id,label,selected) {
    const button = node("button","chat-person","");
    button.type = "button";
    button.setAttribute("aria-label",label+" · "+id+(selected ? " entfernen" : " hinzufügen"));
    const summary = node("span","summary","");
    summary.append(node("strong","",label));
    if (label !== id) summary.append(node("small","",id));
    const sign = node("span","person-action",selected ? "×" : "+");
    sign.setAttribute("aria-hidden","true");
    button.append(node("span","avatar",initials(label)),summary,sign);
    button.onclick = () => {
      if (!current(state) || state.busy) return;
      if (selected) state.selected.delete(id);
      else state.selected.set(id,label);
      updateSelection(state);
      search.value = "";
      find(state);
      search.focus();
    };
    return button;
  }
  function find(state) {
    clearTimeout(timer);
    const term = search.value.trim();
    const request = ++state.request;
    const remote = term.length >= 2;
    function show(matches,description) {
      const people = matchingPeople(state.known,matches,state.client.getUserId(),term,state.selected);
      results.replaceChildren(...people.slice(0,20).map(([id,label]) => person(state,id,label,false)));
      info.textContent = description || (people.length ? (remote ? "Suchergebnisse" : "Personen aus deinen Chats") :
        term ? "Keine passenden Personen gefunden." : "Suche mit mindestens zwei Zeichen im ByCS-Verzeichnis.");
    }
    show([],remote ? "ByCS-Verzeichnis wird durchsucht …" : "");
    if (!remote) return;
    timer = setTimeout(async () => {
      const active = () => current(state) && !state.busy && state.request === request;
      if (!active()) return;
      try {
        const reply = await state.client.searchUserDirectory({term,limit:20});
        if (active()) show(reply.results,reply.limited ? "Weitere Treffer möglich. Verfeinere die Suche." : "");
      } catch {
        if (active()) show([],"ByCS-Verzeichnis nicht verfügbar. Die Suche zeigt nur bekannte Personen.");
      }
    },300);
  }
  function busy(state,value) {
    state.busy = search.disabled = name.disabled = start.disabled = value;
    selection.inert = results.inert = value;
    if (value) clearTimeout(timer);
  }
  function open(state,room) {
    if (!current(state) || !visibleRoom(room)) return;
    dialog.close();
    openRoom(room);
  }
  async function markDirect(client,id,peer) {
    created.set(id,peer);
    try {
      await client.setAccountData("m.direct",directChats(client,created));
    } catch {
      if (client === getClient()) notify("Chat erstellt. ByCS konnte die Markierung als Direktchat nicht speichern.");
    }
  }
  function refresh() {
    const client = getClient();
    launch.hidden = !client;
    if (!client) {
      created.clear();
      notice.textContent = "";
      if (dialog.open) dialog.close();
      return;
    }
    // Keep the local entry until both syncs arrive, in either order.
    for (const [id,peer] of created) {
      if (client.getRoom(id) && client.getAccountData("m.direct")?.getContent()[peer]?.includes(id)) created.delete(id);
    }
    const state = view;
    if (!state || !current(state)) return;
    if (state.pending && client.getRoom(state.pending) && !state.busy) updateSelection(state);
    if (!state.waiting) return;
    const room = client.getRoom(state.waiting);
    if (room && visibleRoom(room)) {
      state.waiting = null;
      queueMicrotask(() => open(state,room));
    }
  }
  launch.onclick = () => {
    const client = getClient();
    if (!client || launch.disabled) return;
    view = {client,selected:new Map(),request:0,
      known:contacts(client,visibleRoom,window.getHiddenChats(client.getUserId()))};
    search.value = name.value = "";
    busy(view,false);
    updateSelection(view);
    find(view);
    dialog.showModal();
  };
  search.oninput = () => find(view);
  name.oninput = () => { start.disabled = !name.value.trim(); };
  $("new-chat-close").onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    clearTimeout(timer);
    view = null;
    results.replaceChildren();
    selection.replaceChildren();
    search.value = name.value = note.textContent = "";
  };
  start.onclick = async () => {
    const state = view;
    if (!state || !current(state) || state.busy || start.disabled) return;
    const {client,selected} = state;
    const room = existing(state);
    if (room) return open(state,room);
    if (state.existing) return updateSelection(state);
    busy(state,true);
    launch.disabled = true;
    note.textContent = "Chat wird erstellt …";
    let response;
    try {
      response = await client.createRoom(roomOptions(client.getUserId(),selected.keys(),name.value));
    } catch (error) {
      const message = error.errcode === "M_FORBIDDEN" || error.httpStatus === 403 ?
        "ByCS hat die Erstellung oder Einladung abgelehnt. Prüfe die Freigabe mit deiner Schule." :
        error.errcode === "M_LIMIT_EXCEEDED" ? "Zu viele Anfragen. Versuche es später erneut." :
        "Erstellung nicht bestätigt. Prüfe zuerst deine Chatliste und die Verbindung.";
      if (!current(state)) {
        if (getClient() === client) notify(message);
        return;
      }
      busy(state,false);
      updateSelection(state);
      note.textContent = message;
      return;
    } finally { launch.disabled = false; }
    if (client !== getClient()) return;
    // The room already exists. Never repeat createRoom if only the DM label fails.
    const id = response.room_id;
    if (selected.size === 1) {
      const [peer] = selected.keys();
      void markDirect(client,id,peer);
    }
    if (!current(state)) return;
    state.waiting = id;
    note.textContent = "Chat erstellt. Warte auf die Synchronisierung mit ByCS. Du kannst dieses Fenster schließen.";
    refresh();
  };
  return {refresh,created};
}
