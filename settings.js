(() => {
  const key = "bycs.settings.v1";
  const categories = ["Darstellung","Bedienung","Vorteile","Seitenleiste","Persönliche VIPs","Konto","Verfügbarkeit","Mitteilungen","Sitzungen","Sicherheit","Anrufe","Hilfe"];
  const options = {
    theme:["Farbschema", {system:"Wie das Gerät",light:"Tageslicht",dark:"Mitternacht",ocean:"Ozean",rose:"Rosé"}],
    chatcolor:["Nachrichtenfarben", {blue:"Blau",teal:"Türkis",violet:"Violett",rose:"Rosé",amber:"Bernstein",neutral:"Neutral"}],
    size:["Schriftgröße", {normal:"Standard",large:"Groß",xl:"Sehr groß"}],
    layout:["Nachrichtenlayout", {bubbles:"Sprechblasen",list:"Listenansicht"}],
    chats:["Chattypen anzeigen", {all:"Alle Chats",direct:"Direktnachrichten",groups:"Gruppen"}],
    density:["Chatabstände", {normal:"Standard",compact:"Kompakt"}],
    wallpaper:["Chathintergrund", {pattern:"Muster",plain:"Einfarbig"}],
    glass:["Glaslinse", {on:"Mit Federphysik",off:"Ruhig"}],
    preview:["Textvorschau in der Chatliste", {on:"Anzeigen",off:"Ausblenden"}],
    enter:["Eingabetaste", {keyboard:"Externe Tastatur sendet",send:"Immer senden",linebreak:"Zeilenumbruch"}],
    receipt:["Lesebestätigungen senden", {public:"Für andere sichtbar",private:"Privater Lesestatus",off:"Aus"}],
    typing:["Eigene Tippanzeige", {on:"An",off:"Aus"}],
    badge:["Zähler am App-Symbol", {on:"Anzeigen",off:"Ausblenden"}]
  };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const prefs = {};
  for (const [id,[,choices]] of Object.entries(options)) {
    prefs[id] = Object.hasOwn(choices,saved[id]) ? saved[id] : Object.keys(choices)[0];
  }
  const dark = matchMedia("(prefers-color-scheme: dark)");
  function apply() {
    Object.assign(document.documentElement.dataset,prefs);
    document.documentElement.dataset.palette = prefs.theme === "system" ? dark.matches ? "dark" : "light" : prefs.theme;
    window.dispatchEvent(new Event("bycs-preferences"));
  }
  dark.addEventListener("change",apply);
  apply();
  const dialog = document.createElement("dialog");
  dialog.id = "settings";
  dialog.setAttribute("aria-labelledby","settings-title");
  dialog.innerHTML = `
    <header>
      <h2 id="settings-title">Einstellungen</h2>
      <button type="button" aria-label="Schließen" data-hint="Schließe die Einstellungen und kehre zum Messenger zurück." autofocus>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M6 6l12 12M18 6 6 18"/>
        </svg>
      </button>
    </header>
    <div class="settings-layout">
      <nav aria-label="Einstellungsbereiche"></nav>
      <section id="settings-pane" aria-live="polite"></section>
    </div>`;
  document.body.append(dialog);
  const pane = dialog.querySelector("section");
  const nav = dialog.querySelector("nav");
  let category = categories[0];
  function element(tag,text) {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  }
  function link(label,url) {
    const a = element("a",label);
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
    return a;
  }
  const receiptButton = document.getElementById("receipt-open");
  const receiptMenu = document.getElementById("receipt-options");
  const [receiptLabel,receiptChoices] = options.receipt;
  document.getElementById("receipt-title").textContent = receiptLabel;
  function showReceipts(open) {
    receiptMenu.hidden = !open;
    receiptButton.setAttribute("aria-expanded",String(open));
    if (open) receiptMenu.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  }
  function updateReceipts() {
    const current = receiptChoices[prefs.receipt];
    receiptButton.dataset.hint = "Lesebestätigungen für alle Chats ändern. Aktuell „"+current+"“.";
    receiptButton.setAttribute("aria-label",receiptLabel+" · "+current);
    for (const button of receiptMenu.querySelectorAll("button")) {
      button.setAttribute("aria-pressed",String(button.value === prefs.receipt));
    }
  }
  function savePreference(id,value) {
    prefs[id] = value;
    if (id === "receipt") updateReceipts();
    apply();
    try { localStorage.setItem(key,JSON.stringify(prefs)); }
    catch {
      const message = "Diese Einstellung gilt nur für die aktuelle Sitzung.";
      if (dialog.open) pane.append(element("p",message));
      else document.getElementById("status").textContent = message;
    }
  }
  for (const [value,name] of Object.entries(receiptChoices)) {
    const button = element("button",name);
    button.type = "button";
    button.value = value;
    button.onclick = () => {
      showReceipts(false);
      savePreference("receipt",value);
      receiptButton.focus({preventScroll:true});
    };
    receiptMenu.append(button);
  }
  updateReceipts();
  receiptButton.onclick = () => showReceipts(receiptMenu.hidden);
  document.addEventListener("pointerdown",event => {
    if (!receiptMenu.hidden && !receiptMenu.contains(event.target) && !receiptButton.contains(event.target)) showReceipts(false);
  },true);
  receiptMenu.onkeydown = event => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      showReceipts(false);
      receiptButton.focus({preventScroll:true});
    } else if (["ArrowUp","ArrowDown"].includes(event.key)) {
      event.preventDefault();
      const buttons = [...receiptMenu.querySelectorAll("button")];
      const next = buttons.indexOf(event.target) + (event.key === "ArrowUp" ? -1 : 1);
      buttons[(next+buttons.length)%buttons.length].focus();
    }
  };
  function preference(id) {
    const [label,choices] = options[id];
    const row = element("label",label);
    const select = document.createElement("select");
    for (const [value,name] of Object.entries(choices)) select.add(new Option(name,value));
    select.value = prefs[id];
    select.onchange = () => savePreference(id,select.value);
    if (id === "chatcolor") {
      const preview = element("span","");
      preview.className = "chat-color-preview";
      preview.setAttribute("aria-hidden","true");
      row.append(preview);
    }
    row.append(select);
    return row;
  }
  const accountActions = document.querySelector("aside footer");
  accountActions.className = "account-actions";
  dialog.append(accountActions);
  function show() {
    for (const b of nav.children) b.setAttribute("aria-current",String(b.textContent === category));
    pane.replaceChildren(element("h3",category));
    const section = element("div","");
    pane.append(section);
    if (category === "Darstellung" || category === "Bedienung" || category === "Seitenleiste") {
      section.append(element("small","Auf diesem Gerät"));
      const ids = category === "Darstellung" ? ["theme","chatcolor","size","layout","density","wallpaper","glass"] : category === "Seitenleiste" ? ["preview","chats"] : ["enter","receipt","typing","badge"];
      section.append(...ids.map(preference));
      if (category === "Bedienung") section.append(element("p","Privat synchronisiert den Lesestand nur für dich. Bei „Aus“ sendet dieser Client keinen Lesestand. Zähler können dann ungelesen bleiben."));
      if (category === "Bedienung") section.append(element("p","Enter sendet mit der externen Tastatur. Shift + Enter fügt eine neue Zeile ein. Strg/⌘ + Enter sendet auch bei der Einstellung „Zeilenumbruch“. Strg/⌘ + K öffnet die Chatsuche."));
    } else if (category === "Vorteile") {
      const list = element("ul","");
      list.className = "client-benefits";
      for (const benefit of [
        "Eigene Tippanzeige ausschalten",
        "Lesebestätigungen im Chat ändern oder ausschalten",
        "Mit 180 Extra-Emojis reagieren (für Nutzer des offiziellen Clients sichtbar, aber nicht selbst nutzbar)",
        "Geheime Nachrichten in beliebige Chats schreiben (nur für Personen mit demselben Schlüssel und diesem Client lesbar)",
        "Gelöschte Nachrichten weiterhin sehen (nur wenn du das Original angesehen hast)",
        "Eigene Themes",
        "Eigene Namensschilder und Farben für beliebige Personen (nur für dich sichtbar)",
        "Text- und Uploadlimits umgehen",
        "Individuelle Push-Mitteilungen bei beliebigen Ereignissen (z. B. wenn Max Mustermann schreibt)",
        "Keine nervigen PIN- oder Biometriesperren",
        "Geplante Nachrichten verschicken",
        "100 % Open Source"
      ]) list.append(element("li",benefit));
      section.append(list);
    } else if (category === "Anrufe") {
      section.append(element("p","Anrufe laufen im offiziellen Messenger. Dort lassen sich Mikrofon, Kamera und Audiogeräte für Anrufe verwalten."));
    } else if (category === "Hilfe") {
      const updates = element("button","Was ist neu?");
      updates.setAttribute("aria-haspopup","dialog");
      updates.onclick = () => window.dispatchEvent(new Event("bycs-show-updates"));
      section.append(updates,link("Alle Release Notes","https://github.com/nottw1st/Bycs-Messenger-but-better/blob/main/CHANGELOG.md"));
      section.append(link("Anleitungen zum Messenger","https://www.bycs.de/themenkomplex/messenger/einstellungen/index.html"),
        link("Häufige Fragen","https://www.bycs.de/hilfe-und-tutorials/messenger/faq-zum-messenger/index.html"),
        link("Datenschutz","https://www.bycs.de/rechtliche-dokumente/messenger/datenschutz/index.html"),
        link("Impressum","https://www.bycs.de/impressum/index.html"),
        link("Flaggen-Emoji-Lizenz","https://github.com/talkjs/country-flag-emoji-polyfill/blob/master/LICENSE.md"));
    } else {
      section.append(element("p","Für Kontoeinstellungen ist eine verifizierte Live-Sitzung erforderlich."));
      window.dispatchEvent(new CustomEvent("bycs-settings-page",{detail:{category,section}}));
    }
    pane.append(link("Alle Einstellungen im offiziellen ByCS-Messenger ↗","https://messenger.bycs.de/#/settings"));
  }
  for (const name of categories) {
    const b = element("button",name);
    b.onclick = () => { category = name; show(); };
    nav.append(b);
  }
  document.getElementById("open-settings").onclick = () => { show(); dialog.showModal(); };
  dialog.querySelector("header button").onclick = () => dialog.close();
  document.addEventListener("keydown",event => {
    if (!document.getElementById("connection-prompt").hidden && !dialog.open) return;
    if (document.getElementById("delivery").open || document.getElementById("leave-chat-dialog").open) return;
    if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (dialog.open) dialog.close();
      document.body.classList.remove("open");
      document.getElementById("search").focus();
    }
  });
  dialog.onclose = () => { pane.replaceChildren(); window.dispatchEvent(new Event("bycs-preferences")); };
})();

// Keep gestures on the list because sync replaces individual room buttons.
(() => {
  const list = document.getElementById("rooms");
  const entries = new WeakMap();
  const menu = document.createElement("div");
  menu.className = "chat-menu";
  menu.hidden = true;
  menu.setAttribute("role","menu");
  menu.setAttribute("aria-label","Chataktionen");
  const action = document.createElement("button");
  action.setAttribute("role","menuitem");
  const visibility = document.createElement("button");
  visibility.setAttribute("role","menuitem");
  const reset = document.createElement("button");
  reset.setAttribute("role","menuitem");
  reset.textContent = "Nach letzter Aktivität sortieren";
  const leave = document.createElement("button");
  leave.setAttribute("role","menuitem");
  leave.setAttribute("aria-haspopup","dialog");
  leave.className = "leave-action";
  leave.textContent = "Chat verlassen";
  leave.dataset.hint = "Beende deine Mitgliedschaft in diesem Chat. Du wirst vorher gefragt.";
  menu.append(action,visibility,reset,leave);
  document.body.append(menu);
  let current;

  function loadChatIds(key) {
    try {
      const ids = JSON.parse(localStorage.getItem(key));
      return Array.isArray(ids) ? ids : [];
    } catch { return []; }
  }
  window.getHiddenChats = scope => new Set(loadChatIds("bycs.hidden-chats."+scope));
  window.getPinnedChats = scope => new Set(loadChatIds("bycs.pins."+scope));
  function close(restore = false) {
    const entry = current;
    current = null;
    menu.hidden = true;
    if (restore && entry) {
      [...list.querySelectorAll(".room")].find(b => entries.get(b)?.id === entry.id)?.focus();
    }
  }
  function open(entry,x,y) {
    current = entry;
    reset.hidden = !loadChatIds(entry.orderKey).length;
    action.textContent = loadChatIds(entry.key).includes(entry.id) ? "Anheftung lösen" : "Chat anheften";
    visibility.textContent = loadChatIds(entry.hiddenKey).includes(entry.id) ? "Chat einblenden" : "Chat ausblenden";
    menu.hidden = false;
    menu.style.left = Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-6))+"px";
    menu.style.top = Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-6))+"px";
    action.focus({preventScroll:true});
  }
  function toggleList(button,key) {
    if (!current) return;
    const {id,refresh} = current;
    const ids = loadChatIds(key);
    try { localStorage.setItem(key,JSON.stringify(ids.includes(id) ? ids.filter(item => item !== id) : [...ids,id])); }
    catch { button.textContent = "Speichern fehlgeschlagen"; return; }
    refresh();
    close(true);
  }
  action.onclick = () => toggleList(action,current?.key);
  visibility.onclick = () => toggleList(visibility,current?.hiddenKey);
  leave.onclick = () => {
    if (!current) return;
    const {id,requestLeave} = current;
    close(true);
    requestLeave(id);
  };
  reset.onclick = () => {
    if (!current) return;
    try { localStorage.removeItem(current.orderKey); }
    catch { reset.textContent = "Speichern fehlgeschlagen"; return; }
    current.refresh();
    close(true);
  };
  window.openChatMenu = (button,x,y) => open(entries.get(button),x,y);
  list.addEventListener("contextmenu",event => {
    const button = event.target.closest(".room");
    if (!button) return;
    event.preventDefault();
    if (event.pointerType === "touch" || list.hasAttribute("data-holding")) return;
    const box = button.getBoundingClientRect();
    open(entries.get(button),event.clientX || box.left+12,event.clientY || box.bottom);
  });
  list.addEventListener("keydown",event => {
    const button = event.target.closest(".room");
    if (button && (event.key === "ContextMenu" || event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      const box = button.getBoundingClientRect();
      open(entries.get(button),box.left+12,box.bottom);
    }
  });
  list.addEventListener("scroll",() => close());
  document.addEventListener("pointerdown",e => { if (!menu.contains(e.target)) close(); },true);
  document.addEventListener("keydown",e => {
    if (current && e.key === "Escape") {e.preventDefault(); close(true);}
    else if (current && ["ArrowUp","ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const buttons = [...menu.children].filter(button => !button.hidden);
      const delta = e.key === "ArrowUp" ? -1 : 1;
      buttons[(buttons.indexOf(document.activeElement)+delta+buttons.length)%buttons.length].focus();
    }
  });
  window.addEventListener("blur",() => close());
  window.createChatRow = function(button,scope,id,refresh,requestLeave,pinned) {
    const key = "bycs.pins."+scope;
    entries.set(button,{id,key,hiddenKey:"bycs.hidden-chats."+scope,orderKey:"bycs.order."+scope,refresh,requestLeave});
    button.setAttribute("aria-haspopup","menu");
    button.dataset.hint = "Halte den Chat gedrückt und ziehe ihn zum Verschieben. Lass ohne Ziehen los, um das Menü zu öffnen.";
    button.setAttribute("aria-keyshortcuts","Alt+ArrowUp Alt+ArrowDown");
    if (pinned) {
      const mark = document.createElement("small");
      mark.className = "pinned-label";
      mark.textContent = "Angeheftet";
      button.append(mark);
    }
    const row = document.createElement("div");
    row.className = "chat-item";
    row.dataset.roomId = id;
    row.dataset.pinned = String(pinned);
    row.append(button);
    return row;
  };
})();
// VIP assignments stay in this browser, scoped to the current account.
window.createVipPreferences = function(getScope,getPeople,refresh) {
  const colors = {
    violet:"Violett", blue:"Blau", pink:"Pink", amber:"Bernstein", teal:"Türkis",
    red:"Rot", coral:"Koralle", orange:"Orange", gold:"Gold", lime:"Limette",
    green:"Grün", mint:"Minze", cyan:"Hellblau", indigo:"Indigo", plum:"Pflaume",
    brown:"Braun", gray:"Grau"
  };
  const roleKey = ({tag,color}) => JSON.stringify([tag.toLocaleLowerCase("de"),color]);
  let scope, entries = new Map(), roles = new Map();
  function load() {
    const next = getScope();
    if (scope === next) return;
    scope = next;
    try {
      const saved = scope && JSON.parse(localStorage.getItem("bycs.vips."+scope));
      entries = new Map(Array.isArray(saved) ? saved : saved?.entries);
      roles = new Map(saved?.roles);
      for (const {tag,color} of entries.values()) {
        if (tag && Object.hasOwn(colors,color)) {
          const role = {tag,color};
          if (!roles.has(roleKey(role))) roles.set(roleKey(role),role);
        }
      }
    } catch { entries = new Map(); roles = new Map(); }
  }
  window.addEventListener("bycs-settings-page",({detail:{category,section}}) => {
    if (category !== "Persönliche VIPs" || !getScope()) return;
    load();
    section.replaceChildren();
    const hint = document.createElement("p");
    hint.textContent = "Diese Markierungen siehst nur du auf diesem Gerät.";
    section.append(hint);
    function field(name,tag) {
      const row = document.createElement("label");
      row.textContent = name;
      const control = document.createElement(tag);
      row.append(control); section.append(row);
      return control;
    }
    const people = new Map(getPeople());
    for (const [id,vip] of entries) if (!people.has(id)) people.set(id,vip.name || id);
    if (!people.size) {hint.textContent = "Noch keine Personen in deinen Chats."; return;}
    const person = field("Person","select");
    for (const [id,name] of [...people].sort((a,b)=>a[1].localeCompare(b[1],"de"))) {
      person.add(new Option(name === id ? name : name+" · "+id,id));
    }
    const preset = field("Gespeicherte Rolle","select");
    const color = field("Namensfarbe","select");
    for (const [value,name] of Object.entries(colors)) color.add(new Option(name,value));
    const tag = field("Nametag (optional)","input");
    tag.maxLength = 32; tag.placeholder = "z. B. Freunde";
    const save = document.createElement("button"), remove = document.createElement("button"), status = document.createElement("p");
    save.textContent = "VIP speichern"; remove.textContent = "VIP entfernen"; status.setAttribute("role","status");
    section.append(save,remove,status);
    function showRoles() {
      preset.replaceChildren(new Option("Eigene Markierung",""));
      for (const [id,role] of [...roles].sort((a,b) => a[1].tag.localeCompare(b[1].tag,"de"))) {
        preset.add(new Option(role.tag+" · "+colors[role.color],id));
      }
    }
    function syncPreset() {
      const current = roleKey({tag:tag.value.trim(),color:color.value});
      preset.value = roles.has(current) ? current : "";
    }
    preset.onchange = () => {
      const role = roles.get(preset.value);
      if (role) { tag.value = role.tag; color.value = role.color; }
      else { tag.value = ""; color.value = "violet"; }
      status.textContent = "";
    };
    tag.oninput = color.onchange = syncPreset;
    function select() {
      const vip = entries.get(person.value);
      color.value = vip?.color || "violet"; tag.value = vip?.tag || "";
      syncPreset();
      remove.disabled = !vip; status.textContent = "";
    }
    function update(value) {
      const next = new Map(entries);
      const nextRoles = new Map(roles);
      if (value) next.set(person.value,value); else next.delete(person.value);
      if (value?.tag) {
        const role = {tag:value.tag,color:value.color};
        nextRoles.set(roleKey(role),role);
      }
      try {localStorage.setItem("bycs.vips."+scope,JSON.stringify({entries:[...next],roles:[...nextRoles]}));}
      catch {status.textContent = "Speichern auf diesem Gerät fehlgeschlagen."; return;}
      entries = next; roles = nextRoles; refresh(); showRoles(); select();
      status.textContent = value ? "VIP gespeichert." : "VIP entfernt.";
    }
    save.onclick = () => update({name:people.get(person.value),color:color.value,tag:tag.value.trim()});
    remove.onclick = () => update(null);
    person.onchange = select; showRoles(); select();
  });
  return function decorate(row,id) {
    load();
    const vip = entries.get(id);
    if (!vip || !Object.hasOwn(colors,vip.color)) return false;
    row.dataset.vip = vip.color;
    if (vip.tag) {
      const tag = document.createElement("span");
      tag.className = "vip-tag"; tag.textContent = vip.tag; row.append(tag);
    }
    return true;
  };
};
