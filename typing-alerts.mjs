const colors = {blue:"Blau",green:"Grün",purple:"Violett",pink:"Pink",dark:"Graphit"};
const defaults = {person:"",color:"blue",position:"top",duration:"5",text:"{Name} schreibt …",desktop:false};

export function alertText(pattern,name,chat) {
  return (pattern.trim() || defaults.text).replace(/\{Name\}|\{Chat\}/g,token => token === "{Name}" ? name : chat);
}

export function acceptsTyping(member,person,self) {
  return Boolean(person && person !== self && member?.userId === person && member.typing && member.membership === "join");
}

export function createTypingAlerts(getClient,visibleRoom) {
  const toast = document.createElement("button");
  toast.id = "typing-alert";
  toast.className = "typing-toast";
  toast.hidden = true;
  toast.title = "Hinweis schließen";
  toast.setAttribute("aria-live","polite");
  document.body.append(toast);
  let scope, prefs, active, timer, notification, nextAlert = 0;
  const key = () => "bycs.typing-alerts."+scope;
  function dismiss() {
    clearTimeout(timer);
    active = null;
    toast.hidden = true;
    toast.textContent = "";
    notification?.close();
    notification = null;
  }
  toast.onclick = dismiss;
  function clear() {
    dismiss();
    scope = prefs = undefined;
    nextAlert = 0;
  }
  function load(client) {
    if (scope === client.getUserId()) return;
    clear();
    scope = client.getUserId();
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key())); } catch {}
    prefs = {...defaults};
    if (typeof saved?.person === "string") prefs.person = saved.person;
    if (typeof saved?.text === "string") prefs.text = saved.text.slice(0,100);
    if (Object.hasOwn(colors,saved?.color)) prefs.color = saved.color;
    if (saved?.position === "bottom") prefs.position = "bottom";
    if (["3","5","10"].includes(saved?.duration)) prefs.duration = saved.duration;
    prefs.desktop = saved?.desktop === true;
  }
  function allowed(client,room) {
    return visibleRoom(room) && !window.getHiddenChats(client.getUserId()).has(room.roomId);
  }
  function validate() {
    const client = getClient();
    if (!client) return clear();
    if (!active) return;
    const room = client.getRoom(active);
    if (scope !== client.getUserId() || !allowed(client,room) ||
        !acceptsTyping(room.getMember(prefs.person),prefs.person,scope)) dismiss();
  }
  function update(member) {
    const client = getClient();
    if (!client) return;
    load(client);
    if (member.userId !== prefs.person) return;
    if (!member.typing && active === member.roomId) dismiss();
    if (!acceptsTyping(member,prefs.person,scope) || Date.now() < nextAlert) return;
    const room = client.getRoom(member.roomId);
    if (!allowed(client,room) || !client.isInitialSyncComplete()) return;
    dismiss();
    active = member.roomId;
    nextAlert = Date.now()+15000;
    const message = alertText(prefs.text,member.name || member.userId,room.name);
    toast.dataset.color = prefs.color;
    toast.dataset.position = prefs.position;
    toast.textContent = message;
    toast.hidden = false;
    timer = setTimeout(dismiss,Number(prefs.duration)*1000);
    if (document.hidden && prefs.desktop && window.Notification?.permission === "granted") {
      try {
        notification = new Notification("ByCS Messenger",{body:message,tag:"bycs-typing",silent:true});
        notification.onclick = () => { window.focus(); dismiss(); };
      } catch { /* Some mobile browsers only support service worker notifications. */ }
    }
  }

  function settings(section) {
    const client = getClient();
    if (!client) return;
    load(client);
    const box = document.createElement("fieldset");
    box.className = "typing-settings";
    box.innerHTML = `
      <legend>Benachrichtigung beim Tippen</legend>
      <label>Person<select name="person"><option value="">Aus</option></select></label>
      <div class="typing-toast" aria-label="Vorschau"></div>
      <label>Text<input name="text" type="text" maxlength="100" autocomplete="off"></label>
      <small>{Name} und {Chat} werden automatisch ersetzt.</small>
      <label>Farbe<select name="color"></select></label>
      <label>Position<select name="position"><option value="top">Oben</option><option value="bottom">Unten</option></select></label>
      <label>Anzeigedauer<select name="duration"><option value="3">3 Sekunden</option><option value="5">5 Sekunden</option><option value="10">10 Sekunden</option></select></label>
      <label>Bei inaktivem Tab auch als Systemmeldung<input type="checkbox" name="desktop"></label>
      <small>Nur bei geöffnetem Client und sichtbarer Tippanzeige. Systemmeldungen können auf dem Sperrbildschirm erscheinen.</small>
      <p role="status"></p>`;
    section.append(box);
    const fields = Object.fromEntries([...box.querySelectorAll("[name]")].map(field => [field.name,field]));
    const preview = box.querySelector(".typing-toast");
    const status = box.querySelector("p");
    const people = new Map();
    const hidden = window.getHiddenChats(scope);
    for (const room of client.getRooms()) {
      if (!visibleRoom(room) || hidden.has(room.roomId)) continue;
      for (const member of room.getJoinedMembers()) {
        if (member.userId !== scope) people.set(member.userId,member.name || member.userId);
      }
    }
    for (const [id,name] of [...people].sort((a,b) => a[1].localeCompare(b[1],"de"))) {
      fields.person.add(new Option(name === id ? id : name+" · "+id,id));
    }
    if (prefs.person && !people.has(prefs.person)) fields.person.add(new Option("Person derzeit nicht verfügbar",prefs.person));
    for (const [id,name] of Object.entries(colors)) fields.color.add(new Option(name,id));
    for (const field of ["person","color","text","position","duration"]) fields[field].value = prefs[field];
    fields.desktop.disabled = !window.Notification?.requestPermission;
    fields.desktop.checked = prefs.desktop && window.Notification?.permission === "granted";
    function paint() {
      preview.dataset.color = fields.color.value;
      preview.textContent = alertText(fields.text.value,people.get(fields.person.value) || "Alex","Informatik");
    }
    function store() {
      if (client !== getClient() || scope !== client.getUserId()) return;
      dismiss();
      nextAlert = 0;
      prefs = Object.fromEntries(Object.entries(fields).map(([name,field]) => [name,field.type === "checkbox" ? field.checked : field.value]));
      try { localStorage.setItem(key(),JSON.stringify(prefs)); status.textContent = ""; }
      catch { status.textContent = "Nur für diese Sitzung gespeichert."; }
      paint();
    }
    box.oninput = event => {
      if (event.target !== fields.desktop) store();
    };
    fields.desktop.onchange = async () => {
      if (fields.desktop.checked) {
        fields.desktop.disabled = true;
        try { fields.desktop.checked = await Notification.requestPermission() === "granted"; }
        catch { fields.desktop.checked = false; }
        fields.desktop.disabled = false;
        if (!fields.desktop.checked) {
          store();
          status.textContent = "Systemmeldungen nicht erlaubt. Die Blase im Client bleibt verfügbar.";
          return;
        }
      }
      if (box.isConnected) store();
    };
    if (fields.desktop.disabled) fields.desktop.parentElement.hidden = true;
    paint();
  }
  return {settings,update,validate,clear};
}
