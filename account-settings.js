import { avatar, avatarTypes, maxAvatarBytes } from "./avatars.js";

const officialApi = "https://api.messenger.bycs.de/api/messenger/";
const weekdays = {mon:"Montag",tue:"Dienstag",wed:"Mittwoch",thu:"Donnerstag",fri:"Freitag"};

function el(tag,text = "") {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}
function select(entries,value) {
  const field = el("select");
  for (const [id,label] of Object.entries(entries)) field.add(new Option(label,id));
  field.value = value;
  return field;
}
function row(parent,title,input) {
  const label = el("label",title);
  label.append(input);
  parent.append(label);
}
function input(value,type = "text") {
  const field = el("input");
  field.type = type;
  field.value = value;
  return field;
}
function save(parent,title,work) {
  const button = el("button",title);
  const message = el("span");
  message.setAttribute("role","status");
  button.onclick = async () => {
    button.disabled = true;
    message.textContent = "Wird gespeichert …";
    try { await work(); message.textContent = "Gespeichert"; }
    catch (e) { message.textContent = e instanceof RangeError ? e.message : "Speichern fehlgeschlagen. Berechtigung und Verbindung prüfen."; }
    finally {button.disabled = false;}
  };
  parent.append(button,message);
}
async function account(client,box) {
  const id = client.getUserId();
  const [profile,caps] = await Promise.all([client.getProfileInfo(id),client.getCapabilities()]);
  if (!box.isConnected) return;
  const initials = (profile.displayname || id.slice(1)).slice(0,2).toUpperCase();
  const preview = el("span",initials);
  preview.className = "avatar profile-preview";
  box.append(avatar(preview,client,profile.avatar_url));
  box.append(el("small",id));
  const name = input(profile.displayname || "");
  name.disabled = caps["m.set_displayname"]?.enabled === false;
  row(box,"Anzeigename",name);
  if (!name.disabled) save(box,"Namen speichern",() => client.setDisplayName(name.value.trim()));
  if (caps["m.set_avatar_url"]?.enabled !== false) {
    const photo = input("","file");
    photo.accept = avatarTypes.join(",");
    row(box,"Neues Profilbild",photo);
    const hint = el("small","PNG, JPEG, WebP oder GIF bis 10 MiB. Animationen hängen vom empfangenden Client ab.");
    const warning = el("small");
    warning.setAttribute("role","status");
    box.append(hint,warning);
    function fileError(file) {
      if (!file || !avatarTypes.includes(file.type)) return "Bitte wähle ein PNG-, JPEG-, GIF- oder WebP-Bild.";
      if (file.size > maxAvatarBytes) return "Das Profilbild darf höchstens 10 MiB groß sein.";
      return "";
    }
    photo.onchange = () => {
      const file = photo.files[0];
      avatar(preview,client,null);
      warning.textContent = file ? fileError(file) : "";
      if (!file || warning.textContent) {
        preview.textContent = initials;
        avatar(preview,client,profile.avatar_url);
        return;
      }
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.alt = "Vorschau des Profilbilds";
      image.onload = () => URL.revokeObjectURL(url);
      image.onerror = () => {
        URL.revokeObjectURL(url);
        if (image.parentElement !== preview) return;
        preview.textContent = initials;
        warning.textContent = "Das ausgewählte Bild lässt sich nicht öffnen.";
      };
      image.src = url;
      preview.replaceChildren(image);
    };
    save(box,"Profilbild übernehmen",async () => {
      const file = photo.files[0];
      const error = fileError(file);
      if (error) throw new RangeError(error);
      photo.disabled = true;
      try {
        try { await preview.querySelector("img").decode(); }
        catch { throw new RangeError("Das ausgewählte Bild lässt sich nicht öffnen."); }
        if (!box.isConnected) return;
        const upload = await client.uploadContent(file,{type:file.type,includeFilename:false});
        await client.setAvatarUrl(upload.content_uri);
        profile.avatar_url = upload.content_uri;
      } finally { photo.disabled = false; }
    });
  }
  const download = el("button","Datenschutzauskunft herunterladen");
  download.onclick = async () => {
    download.disabled = true;
    try {
      const headers = await serviceHeaders(client);
      const response = await checkResponse(await fetch(officialApi+"user/dsgvo",{headers,redirect:"error"}));
      const file = await response.blob();
      const a = el("a");
      a.href = URL.createObjectURL(file);
      a.download = "ByCS-Datenschutzauskunft" + (file.type.includes("pdf") ? ".pdf" : "");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href),60000);
    } catch {box.append(el("p","Die Auskunft konnte nicht heruntergeladen werden."));}
    finally {download.disabled = false;}
  };
  box.append(download);
}
async function devices(client,box) {
  const {devices} = await client.getDevices();
  for (const d of devices) {
    const current = d.device_id === client.getDeviceId();
    const card = el("section");
    card.append(el("strong",current ? "Dieses Gerät" : d.display_name || "Weitere Sitzung"),el("small",d.device_id));
    if (d.last_seen_ts) card.append(el("small","Zuletzt aktiv · "+new Date(d.last_seen_ts).toLocaleString("de-DE")));
    if (current) {
      const field = input(d.display_name || "");
      row(card,"Gerätename",field);
      save(card,"Gerätenamen speichern",() => client.setDeviceDetails(d.device_id,{display_name:field.value.trim()}));
    }
    box.append(card);
  }
}
async function security(client,box,openRecovery) {
  const crypto = client.getCrypto();
  const [device,backup] = await Promise.all([crypto.getDeviceVerificationStatus(client.getUserId(),client.getDeviceId()),crypto.getKeyBackupInfo()]);
  box.append(el("p",device?.crossSigningVerified ? "Dieses Gerät ist verifiziert." : "Die Verifizierung steht aus."),
    el("p",backup ? "Eine Schlüsselsicherung ist eingerichtet." : "Keine Schlüsselsicherung gefunden."),
    el("p","Mit deinem ByCS-4-Wort-Schlüssel kannst du ältere Nachrichten wiederherstellen."));
  const restore = el("button","Nachrichtenschlüssel wiederherstellen");
  restore.onclick = openRecovery;
  box.append(restore);
}
const ruleTitles = {
  ".m.rule.master":"Alle Benachrichtigungen stummschalten", ".m.rule.is_user_mention":"Persönliche Erwähnungen",
  ".m.rule.is_room_mention":"Raumerwähnungen", ".m.rule.invite_for_me":"Einladungen",
  ".m.rule.message":"Nachrichten in Gruppen", ".m.rule.encrypted":"Verschlüsselte Gruppennachrichten",
  ".m.rule.room_one_to_one":"Direktnachrichten", ".m.rule.encrypted_room_one_to_one":"Verschlüsselte Direktnachrichten",
  ".m.rule.call":"Anrufe"
};
async function notifications(client,box) {
  const {global} = await client.getPushRules();
  box.append(el("small","Regeln für dein ByCS-Konto"));
  for (const [kind,rules] of Object.entries(global)) {
    if (!Array.isArray(rules)) continue;
    for (const rule of rules) {
      const title = ruleTitles[rule.rule_id] || (kind === "content" && !rule.default && rule.pattern);
      if (!title) continue;
      const field = input("on","checkbox");
      field.checked = rule.enabled;
      row(box,title,field);
      if (rule.rule_id !== ".m.rule.master") {
        const sound = input("on","checkbox");
        sound.checked = rule.actions.some(a => a?.set_tweak === "sound");
        row(box,"Ton · "+title,sound);
        sound.disabled = !rule.actions.includes("notify");
        sound.onchange = async () => {
          sound.disabled = true;
          const actions = rule.actions.filter(a => a?.set_tweak !== "sound");
          if (sound.checked) actions.push({set_tweak:"sound",value:"default"});
          try { await client.setPushRuleActions("global",kind,rule.rule_id,actions); rule.actions = actions; }
          catch {sound.checked = !sound.checked; box.append(el("p","Der Ton konnte nicht gespeichert werden."));}
          finally {sound.disabled = false;}
        };
      }
      field.onchange = async () => {
        field.disabled = true;
        try { await client.setPushRuleEnabled("global",kind,rule.rule_id,field.checked); }
        catch { field.checked = !field.checked; box.append(el("p","Regel konnte nicht gespeichert werden.")); }
        finally {field.disabled = false;}
      };
    }
  }
  const word = input("");
  row(box,"Neues Schlüsselwort",word);
  save(box,"Schlüsselwort hinzufügen",async () => {
    const pattern = word.value.trim();
    if (!pattern) throw new RangeError("Bitte gib ein Schlüsselwort ein.");
    await client.addPushRule("global","content",crypto.randomUUID(),{pattern,actions:["notify",{set_tweak:"highlight"},{set_tweak:"sound",value:"default"}]});
    box.replaceChildren();
    await notifications(client,box);
  });
}
async function checkResponse(response) {
  if (!response.ok) throw new Error("ByCS-Anfrage fehlgeschlagen");
  return response;
}
async function serviceHeaders(client) {
  const auth = await checkResponse(await fetch(officialApi+"auth/sign-in",{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:client.getAccessToken()})}));
  const token = (await auth.json()).data?.access_token;
  if (!token) throw new Error("ByCS-Anmeldung fehlgeschlagen");
  return {Authorization:"Bearer "+token,"Content-Type":"application/json"};
}
async function availability(client,box) {
  const state = await client.getPresence(client.getUserId());
  const mode = select({automatic:"Automatisch",online:"Online",unavailable:"Abwesend",offline:"Offline"},state.status_msg || state.presence);
  row(box,"Online-Status",mode);
  save(box,"Status speichern",async () => {
    const presence = mode.value === "automatic" ? "online" : mode.value;
    await client.setPresence({presence,status_msg:mode.value});
    await client.setSyncPresence(presence);
  });
  const headers = await serviceHeaders(client);
  const response = await checkResponse(await fetch(officialApi+"user/profile",{headers,redirect:"error"}));
  const profile = await response.json();
  if (!profile.success || !profile.data) throw new Error("Profil nicht verfügbar");
  const schedule = profile.data.silent_notifications || {};
  box.append(el("h4","Verfügbarkeitszeiten"),el("p","In diesen Zeitfenstern erhältst du Mitteilungen. Leere Felder lassen den ganzen Tag frei."));
  const fields = {};
  for (const [key,label] of Object.entries(weekdays)) {
    const spans = schedule[key] || [];
    const start = spans.find(s => s.from === "00:00")?.to || "00:00";
    const end = spans.find(s => s.to === "23:59")?.from || "23:59";
    const from = input(spans.length ? start : "","time"), to = input(spans.length ? end : "","time");
    const day = el("fieldset");
    day.append(el("legend",label));
    row(day,"Von",from); row(day,"Bis",to); box.append(day);
    fields[key] = [from,to];
  }
  const weekend = input("on","checkbox");
  weekend.checked = schedule.allow_notifications_on_weekends ?? true;
  row(box,"Wochenendmitteilungen",weekend);
  save(box,"Verfügbarkeit speichern",async () => {
    const payload = {allow_notifications_on_weekends:weekend.checked};
    for (const [key,[from,to]] of Object.entries(fields)) {
      const start = from.value,end = to.value;
      if ((!start !== !end) || (start && start >= end)) throw new RangeError("Bitte prüfe Beginn und Ende am "+weekdays[key]+".");
      payload[key] = [];
      if (start && start !== "00:00") payload[key].push({from:"00:00",to:start});
      if (end && end !== "23:59") payload[key].push({from:end,to:"23:59"});
    }
    await checkResponse(await fetch(officialApi+"user/silent-notifications",{method:"PUT",redirect:"error",headers,body:JSON.stringify(payload)}));
  });
}
const pages = {Konto:account,Sitzungen:devices,Sicherheit:security,Mitteilungen:notifications,Verfügbarkeit:availability};
function archiveSettings(box,archive,changed) {
  const field = input("on","checkbox");
  field.disabled = true;
  field.id = "device-archive";
  row(box,"Verlauf auf diesem Gerät behalten",field);
  const note = el("p",archive ?
    "Speichert geladene Texte, Reaktionszahlen und Profilbilder verschlüsselt. Auch später gelöschte Texte bleiben sichtbar. Ausschalten oder Abmelden löscht diese Kopien. Passworttexte sind ausgenommen." :
    "Melde dich dafür auf deinem persönlichen Gerät mit „Angemeldet bleiben“ an.");
  note.id = "archive-note";
  field.setAttribute("aria-describedby",note.id);
  box.append(note);
  if (!archive) return;
  const state = el("small","");
  state.setAttribute("role","status");
  box.append(state);
  archive.ready.then(() => {
    field.checked = archive.enabled();
    field.disabled = !archive.available();
    if (field.disabled) state.textContent = "Dieser Browser stellt keinen verschlüsselten Gerätespeicher bereit.";
  });
  field.onchange = async () => {
    field.disabled = true;
    state.textContent = "Wird aktualisiert …";
    try {
      await archive.setEnabled(field.checked);
      changed();
      state.textContent = archive.enabled() ? "Gerätespeicher aktiv." : "Lokale Kopien gelöscht.";
    } catch { state.textContent = "Speicher konnte nicht aktualisiert werden. Prüfe die Browserdaten."; }
    finally { field.checked = archive.enabled(); field.disabled = !archive.available(); }
  };
}
export function installAccountSettings(getClient,openRecovery,typingAlerts,getArchive,archiveChanged) {
  window.addEventListener("bycs-settings-page",async ({detail:{category,section}}) => {
    const client = getClient();
    if (!client || !pages[category]) return;
    section.replaceChildren();
    if (category === "Sicherheit") archiveSettings(section,getArchive(),archiveChanged);
    if (category === "Mitteilungen") {
      typingAlerts.settings(section);
      const rules = el("div");
      section.append(rules);
      section = rules;
    }
    const loading = el("p","ByCS-Einstellungen werden geladen …");
    section.append(loading);
    try { await pages[category](client,section,openRecovery); }
    catch { section.append(el("p","ByCS konnte diesen Bereich nicht vollständig laden. Im offiziellen Messenger ist er ebenfalls erreichbar.")); }
    finally {loading.remove();}
  });
}
