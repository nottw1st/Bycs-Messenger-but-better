import { installAccountSettings } from "./account-settings.js";
import { createMessageRecovery } from "./message-recovery.js";
import { createMessageActions } from "./message-actions.js";
import { createClient, ClientEvent, RoomEvent, RoomMemberEvent, MatrixEventEvent, SyncState } from "matrix-js-sdk";
import { VerificationPhase } from "matrix-js-sdk/lib/crypto-api/verification.js";

const server = "https://matrix.messenger.bycs.de";
const sasMethod = "m.sas.v1";
const scanMethod = "m.qr_code.scan.v1";
const $ = id => document.getElementById(id);
const status = message => {
  $("status").textContent = message;
  if (!$("login-prompt").hidden) $("login-note").textContent = message;
  if (!$("connection-prompt").hidden) $("connection-note").textContent = message;
};
function showConnection(title,message,verify = false) {
  $("connection-title").textContent = title;
  $("verify").hidden = !verify;
  $("retry-connection").hidden = true;
  $("connection-prompt").hidden = false;
  status(message);
}
const sessionKey = "custom-bycs.session";
const siteDirectory = new URL(".",location.href).pathname;
const rememberedSessionKey = sessionKey + siteDirectory;
const previousRememberedSessionKey = location.hostname === "nottw1st.github.io" &&
  siteDirectory === "/Bycs-Messenger-but-better/" ? sessionKey + "/Bycs-Messanger-but-better/" : null;
const rememberChoiceKey = "custom-bycs.remember";
let client;
let active;
let trusted = false;
const recovery = createMessageRecovery(() => trusted ? client : null,render);
$("recover-chat").onclick = recovery.open;
let sending = false;
let receiptInFlight = false;
const sentReceipts = new Map();
let typingRoom, typingTimer, lastTyping = 0;
let typingRequest = Promise.resolve();
let releaseDeviceLock;
const drafts = new Map();
const callback = new URL(location.pathname, location.origin);
const params = new URLSearchParams(location.search);
if (location.search) history.replaceState(null, "", callback.pathname);

function node(tag, cls, text) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}
function action(button, handler) {
  button.onclick = async () => {
    button.disabled = true;
    try { await handler(); }
    catch (err) { status("Vorgang fehlgeschlagen: " + (err.errcode || err.name || "Verbindung prüfen")); }
    finally { button.disabled = false; }
  };
}
function readSession(value) {
  try {
    const auth = JSON.parse(value);
    if (auth?.userId && auth.deviceId && auth.accessToken) return auth;
  } catch {}
  return null;
}
function readRememberedSession() {
  try {
    const saved = readSession(localStorage.getItem(rememberedSessionKey));
    if (saved || !previousRememberedSessionKey) return saved;
    return readSession(localStorage.getItem(previousRememberedSessionKey));
  }
  catch { return null; }
}
function saveSession(auth,remember) {
  sessionStorage.setItem(sessionKey,JSON.stringify(auth));
  sessionStorage.setItem(rememberChoiceKey,String(remember));
  try {
    if (remember) localStorage.setItem(rememberedSessionKey,JSON.stringify(auth));
    else localStorage.removeItem(rememberedSessionKey);
    if (previousRememberedSessionKey) localStorage.removeItem(previousRememberedSessionKey);
    return true;
  } catch { return !remember; }
}
function forgetSession() {
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(rememberChoiceKey);
  try {
    localStorage.removeItem(rememberedSessionKey);
    if (previousRememberedSessionKey) localStorage.removeItem(previousRememberedSessionKey);
  } catch {}
}
function lockDevice(deviceId,wait = false) {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((resolve,reject) => {
    navigator.locks.request("custom-bycs-device:"+deviceId,wait ? {} : {ifAvailable:true},lock => {
      if (!lock) return resolve(false);
      return new Promise(release => {releaseDeviceLock = release; resolve(true);});
    }).catch(reject);
  });
}
function stopSession() {
  stopTyping();
  try { client?.stopClient(); }
  finally {
    releaseDeviceLock?.();
    releaseDeviceLock = undefined;
  }
}
window.addEventListener("pagehide",event => {
  if (event.persisted) stopSession();
});
window.addEventListener("pageshow",event => {
  if (event.persisted) location.reload();
});
action($("login"), async () => {
  const guest = createClient({baseUrl:server});
  const {flows} = await guest.loginFlows();
  if (!flows.some(f => f.type === "m.login.sso")) throw new Error("SSO");
  const nonce = crypto.randomUUID();
  sessionStorage.setItem("custom-bycs.login", nonce);
  sessionStorage.setItem(rememberChoiceKey,String($("remember-login").checked));
  callback.searchParams.set("state", nonce);
  location.assign(guest.getSsoLoginUrl(callback.href));
});
action($("logout"), async () => {
  await client.logout(true);
  forgetSession();
  try { await client.clearStores(); } finally { location.replace(callback.href); }
});
function visibleRoom(room) {
  return room && room.getMyMembership() === "join" && !room.isSpaceRoom() &&
    !room.currentState.getStateEvents("m.room.hashed_pin","")?.getContent().pin;
}
function canWrite() {
  return trusted && visibleRoom(active) &&
    active.currentState.getStateEvents("m.room.encryption","")?.getContent().algorithm === "m.megolm.v1.aes-sha2" &&
    active.currentState.maySendEvent("m.room.encrypted",client.getUserId());
}
function sendTyping(room, typing) {
  const session = client;
  typingRequest = typingRequest.then(() => session.sendTyping(room.roomId,typing,15000)).catch(() => {});
}
function stopTyping() {
  clearTimeout(typingTimer);
  if (typingRoom) sendTyping(typingRoom,false);
  typingRoom = null;
  lastTyping = 0;
}
function renderTyping() {
  const indicator = $("typing");
  const names = active?.getJoinedMembers()
    .filter(member => member.typing && member.userId !== client.getUserId())
    .map(member => member.name || member.userId) || [];
  const text = names.length > 3
    ? `${names.slice(0,2).join(", ")} und ${names.length - 2} weitere schreiben …`
    : names.length ? `${new Intl.ListFormat("de").format(names)} ${names.length === 1 ? "schreibt" : "schreiben"} …` : "";
  if (indicator.textContent === text) return;
  const pane = $("thread");
  const follow = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 5;
  indicator.hidden = !text;
  indicator.textContent = text;
  if (follow) pane.scrollTop = pane.scrollHeight;
}
$("draft").addEventListener("input",() => {
  if (!canWrite() || !$("draft").value.trim()) { stopTyping(); return; }
  const now = performance.now();
  if (typingRoom !== active || now - lastTyping >= 4000) {
    typingRoom = active;
    lastTyping = now;
    sendTyping(active,true);
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping,5000);
});
$("draft").addEventListener("blur",stopTyping);
document.addEventListener("visibilitychange",() => { if (document.hidden) stopTyping(); });
function initials(name) {
  return name.trim().split(/\s+/).slice(0,2).map(word => [...word][0]).join("").toUpperCase();
}
document.querySelector(".chat-filters").onchange = render;
$("search").oninput = render;
const decorateVip = window.createVipPreferences(
  () => trusted ? client.getUserId() : null,
  () => client.getRooms().filter(visibleRoom).flatMap(room => room.getJoinedMembers()
    .filter(member => member.userId !== client.getUserId()).map(member => [member.userId,member.name || member.userId])),
  render);
const messageActions = createMessageActions(node,() => trusted ? client : null,() => active,render,status);
function render() {
  const rooms = trusted ? client.getRooms().filter(visibleRoom) : [];
  $("rooms").replaceChildren();
  let total = 0;
  const filter = document.querySelector(".chat-filters").dataset.filter;
  const query = $("search").value.trim().toLocaleLowerCase();
  const direct = new Set(Object.values(client?.getAccountData("m.direct")?.getContent() || {}).flat());
  const hiddenChats = trusted ? window.getHiddenChats(client.getUserId()) : new Set();
  rooms.sort((a,b) => b.getLastActiveTimestamp() - a.getLastActiveTimestamp());
  for (const room of rooms) {

    const count = room.getUnreadNotificationCount();
    const hidden = hiddenChats.has(room.roomId);
    if (!hidden) total += count;
    if (hidden !== (filter === "hidden")) continue;
    const types = document.documentElement.dataset.chats;
    if (filter !== "hidden" && (types === "direct" && !direct.has(room.roomId) || types === "groups" && direct.has(room.roomId))) continue;
    if (!room.name.toLocaleLowerCase().includes(query) || filter === "unread" && !count || filter === "group" && direct.has(room.roomId)) continue;
    const btn = node("button","room","");
    const info = node("div","summary","");
    const event = room.getLiveTimeline().getEvents().findLast(e => !e.isRedacted() && ["m.room.encrypted","m.room.message"].includes(e.getType()));
    info.append(node("strong","",room.name),node("small","",event?.getContent().body || (direct.has(room.roomId) ? "Direktnachricht" : "Gruppenchat")));
    btn.append(node("span","avatar",initials(room.name)),info);
    if (count) btn.append(node("span","count",count));
    btn.setAttribute("aria-current",String(room === active));
    btn.onclick = () => {
      stopTyping();
      if (active) drafts.set(active.roomId,$("draft").value);
      active = room;
      $("draft").value = drafts.get(room.roomId) || "";
      document.body.classList.add("open");
      render();
      $("thread").scrollTop = $("thread").scrollHeight;
      markRead();
    };
    window.appendChatRow($("rooms"),btn,client.getUserId(),room.roomId,room.name,render);
  }
  if (trusted && !$("rooms").childElementCount) $("rooms").append(node("small","","Keine passenden Chats"));
  document.title = (total ? "(" + total + ") " : "") + "BycS Messenger";
  if (total && document.documentElement.dataset.badge !== "off") navigator.setAppBadge?.(total).catch(() => {});
  else navigator.clearAppBadge?.().catch(() => {});
  if (active && hiddenChats.has(active.roomId) !== (filter === "hidden")) {
    drafts.set(active.roomId,$("draft").value);
    $("draft").value = "";
    active = null;
    document.body.classList.remove("open");
  }
  if (!rooms.includes(active)) active = null;
  if (typingRoom && (typingRoom !== active || !canWrite())) stopTyping();
  $("name").textContent = active?.name || "Chat auswählen";
  $("icon").hidden = !active;
  $("icon").textContent = active ? initials(active.name) : "";
  $("draft").disabled = !canWrite();
  $("send").disabled = !canWrite() || sending;
  const pane = $("thread");
  renderTyping();
  const timeline = active?.getLiveTimeline().getEvents() || [];
  $("recover-chat").hidden = !timeline.some(event => event.isDecryptionFailure());
  const follow = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 5;
  const top = pane.scrollTop;
  pane.replaceChildren();
  const members = active?.getJoinedMembers() || [];
  const receipts = members.map(member => active.getEventReadUpTo(member.userId,true));
  messageActions.updateReaders(active,members,receipts);
  if (!active) return;
  for (const event of timeline) {
    if (!["m.room.message","m.room.encrypted"].includes(event.getType()) || event.isRedacted()) continue;
    const id = event.getSender();
    const own = id === client.getUserId();
    const member = active.getMember(id);
    const bubble = node("article",own ? "bubble own" : "bubble","");
    bubble.dataset.eventId = event.getId();
    const row = node("div","row",own ? "Du" : member?.name || id);
    if (member?.powerLevel >= 100) row.append(node("span","role","Chat-Admin"));
    if (!own) decorateVip(row,id);
    const body = event.isDecryptionFailure()
      ? "Der Schlüssel für diese Nachricht fehlt auf diesem Gerät."
      : event.getContent().body || "Verschlüsselte Nachricht";
    const meta = node("div","meta",new Date(event.getTs()).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}));
    bubble.append(row,node("p","body",body),meta);
    messageActions.append(active,event,members,receipts,bubble,meta);
    pane.append(bubble);
  }
  pane.scrollTop = follow ? pane.scrollHeight : top;
  markRead();
}
async function markRead() {
  const pane = $("thread");
  if (!active || !trusted || receiptInFlight || document.getElementById("settings")?.open || document.hidden || !pane.clientHeight ||
      pane.scrollHeight - pane.scrollTop - pane.clientHeight > 3) return;
  const room = active;
  const userId = client.getUserId();
  const event = [...pane.children].findLast(bubble => {
    const message = room.findEventById(bubble.dataset.eventId);
    return message && !message.status && message.getSender() !== userId;
  });
  if (!event) return;
  const eventId = event.dataset.eventId;
  const type = document.documentElement.dataset.receipt === "private" ? "m.read.private" : "m.read";
  const key = room.roomId + "|" + type;
  const markers = [room.getReadReceiptForUserId(userId,true,type)?.eventId,sentReceipts.get(key)];
  if (markers.some(id => id && (room.compareEventOrdering(id,eventId) ?? -1) >= 0)) return;
  receiptInFlight = true;
  try {
    await client.sendReadReceipt(room.findEventById(eventId),type);
    sentReceipts.set(key,eventId);
    requestAnimationFrame(markRead);
  }
  catch { status("Lesestatus konnte noch nicht synchronisiert werden."); }
  finally { receiptInFlight = false; }
}
$("thread").onscroll = markRead;
document.addEventListener("visibilitychange",markRead);
$("back").onclick = () => {
  stopTyping();
  document.body.classList.remove("open");
};
$("composer").onsubmit = async e => {
  e.preventDefault();
  const room = active;
  const text = $("draft").value;
  if (!canWrite() || sending || !text.trim()) return;
  stopTyping();
  sending = true;
  render();
  try {
    await client.sendTextMessage(room.roomId,text.trim());
    if (room === active && $("draft").value === text) $("draft").value = "";
    if (drafts.get(room.roomId) === text) drafts.delete(room.roomId);
  } catch { status("Senden fehlgeschlagen. Dein Entwurf bleibt erhalten."); }
  finally { sending = false; render(); }
};
async function checkDevice() {
  const trust = await client.getCrypto().getDeviceVerificationStatus(client.getUserId(),client.getDeviceId());
  trusted = trust?.crossSigningVerified === true;
  if (trusted) {
    $("connection-prompt").hidden = true;
    status("Verbunden");
  } else {
    showConnection("Zugriff bestätigen","Bestätige dieses Gerät mit einer verifizierten ByCS-Sitzung.",true);
  }
  render();
}
action($("verify"), async () => {
  const request = await client.getCrypto().requestOwnUserVerification();
  const dialog = $("compare");
  const qr = $("verification-qr");
  const note = $("verification-note");
  const fallback = $("verify-with-emoji");
  const yes = $("yes");
  const no = $("no");
  const symbols = $("symbols");
  note.textContent = "Öffne die Verifizierungsanfrage auf deinem bereits verifizierten Gerät.";
  qr.hidden = fallback.hidden = yes.hidden = symbols.hidden = true;
  no.textContent = "Abbrechen";
  dialog.showModal();
  let changed;
  await new Promise((resolve,reject) => {
    let prepared = false;
    let verifying = false;
    function cancel(event) {
      event?.preventDefault();
      request.cancel().then(() => reject(new Error("Abgebrochen")),reject);
    }
    no.onclick = cancel;
    dialog.oncancel = cancel;

    async function verify(verifier) {
      if (verifying) return;
      verifying = true;
      qr.hidden = fallback.hidden = true;
      note.textContent = "Verifizierung läuft …";
      function confirm(label,message,callback) {
        note.textContent = message;
        yes.textContent = label;
        yes.hidden = false;
        yes.onclick = () => {
          yes.hidden = true;
          note.textContent = "Verifizierung läuft …";
          Promise.resolve().then(callback).catch(reject);
        };
      }
      function compareEmoji(sas) {
        symbols.textContent = sas.sas.emoji?.map(pair => pair[0]).join(" ") || sas.sas.decimal.join(" · ");
        symbols.hidden = false;
        no.textContent = "Stimmt nicht überein";
        no.onclick = () => sas.mismatch();
        confirm("Stimmt überein","Vergleiche die Reihenfolge auf beiden Geräten.",() => sas.confirm());
      }
      function confirmScan(callbacks) {
        confirm("Scan bestätigen","Bestätige, dass du den Code mit deinem anderen Gerät gescannt hast.",() => callbacks.confirm());
      }
      verifier.on("show_sas",compareEmoji);
      verifier.on("show_reciprocate_qr",confirmScan);
      const sas = verifier.getShowSasCallbacks();
      const scan = verifier.getReciprocateQrCodeCallbacks();
      if (sas) compareEmoji(sas);
      else if (scan) confirmScan(scan);
      try { await verifier.verify(); resolve(); }
      finally {
        verifier.off("show_sas",compareEmoji);
        verifier.off("show_reciprocate_qr",confirmScan);
      }
    }

    fallback.onclick = async () => {
      fallback.disabled = true;
      try { await verify(await request.startVerification(sasMethod)); }
      catch (error) { reject(error); }
      finally { fallback.disabled = false; }
    };
    changed = async () => {
      if (request.phase === VerificationPhase.Cancelled) { reject(new Error("Abgebrochen")); return; }
      if (request.phase === VerificationPhase.Done) { resolve(); return; }
      try {
        if (request.phase === VerificationPhase.Started && request.verifier) {
          await verify(request.verifier);
          return;
        }
        if (request.phase !== VerificationPhase.Ready || prepared) return;
        prepared = true;
        // The Rust SDK advertises peer capabilities through this method.
        // Its VerificationRequest.methods getter throws at runtime.
        const supportsSas = request.otherPartySupportsMethod(sasMethod);
        if (request.otherPartySupportsMethod(scanMethod)) {
          const bytes = await request.generateQRCode().catch(() => undefined);
          if (bytes && request.phase === VerificationPhase.Ready) {
            const {default:encoder} = await import("qrcode");
            await encoder.toCanvas(qr,[{data:Uint8Array.from(bytes),mode:"byte"}],{
              width:240, margin:4, errorCorrectionLevel:"M"
            });
            if (request.phase !== VerificationPhase.Ready) return;
            qr.hidden = false;
            fallback.hidden = !supportsSas;
            note.textContent = "Scanne diesen QR-Code mit dem bereits verifizierten ByCS-Gerät.";
            return;
          }
        }
        if (request.phase !== VerificationPhase.Ready) return;
        if (supportsSas) {
          fallback.hidden = false;
          note.textContent = "Für diese Sitzung ist kein QR-Code verfügbar. Vergleiche stattdessen Emojis.";
        } else {
          note.textContent = "Mit diesem Gerät ist hier keine gemeinsame Verifizierungsmethode verfügbar.";
        }
      } catch (e) { reject(e); }
    };
    request.on("change",changed);
    changed();
  }).finally(() => {
    request.off("change",changed);
    dialog.close();
    qr.getContext("2d")?.clearRect(0,0,qr.width,qr.height);
    if (request.pending) request.cancel().catch(() => {});
  });
  await checkDevice();
});
async function start() {
  let auth = readSession(sessionStorage.getItem(sessionKey)) || readRememberedSession();
  const remember = sessionStorage.getItem(rememberChoiceKey) !== "false";
  if (params.has("loginToken")) {
    showConnection("Chats werden geladen","Die ByCS-Anmeldung wird abgeschlossen …");
    const nonce = sessionStorage.getItem("custom-bycs.login");
    sessionStorage.removeItem("custom-bycs.login");
    if (!nonce || params.get("state") !== nonce) throw new Error("Anmeldung erneut starten.");
    const reply = await createClient({baseUrl:server}).loginWithToken(params.get("loginToken"));
    auth = {userId:reply.user_id,deviceId:reply.device_id,accessToken:reply.access_token};
  }
  if (!auth) {
    $("login-prompt").hidden = false;
    status("Melde dich mit deinem Schulkonto an, um deine Chats zu öffnen.");
    return;
  }
  const saved = saveSession(auth,remember);
  if (!await lockDevice(auth.deviceId)) {
    showConnection("Sitzung in einem anderen Tab geöffnet","Schließe den anderen Tab. Dieser Tab verbindet sich anschließend automatisch.");
    await lockDevice(auth.deviceId,true);
  }
  client = createClient({baseUrl:server,...auth,cryptoCallbacks:recovery.cryptoCallbacks,
    verificationMethods:[sasMethod,"m.qr_code.show.v1","m.reciprocate.v1"]});
  $("logout").hidden = false;
  showConnection("Chats werden geladen","Die verschlüsselte ByCS-Sitzung wird geöffnet …");
  await client.initRustCrypto({cryptoDatabasePrefix:"custom-bycs-" + auth.deviceId});
  $("retry-connection").onclick = () => {
    if (client.retryImmediately()) showConnection("Verbindung wird aufgebaut","Die gespeicherte ByCS-Sitzung wird erneut verbunden …");
    else location.reload();
  };
  let scheduled = false;
  function refresh() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; render(); });
  }
  client.on(ClientEvent.Sync,(state,previous,data) => {
    if (state === SyncState.Error && data?.error?.errcode === "M_UNKNOWN_TOKEN") {
      stopSession();
      trusted = false;
      forgetSession();
      $("logout").hidden = true;
      $("connection-prompt").hidden = true;
      $("login-prompt").hidden = false;
      status("ByCS hat diese Sitzung beendet. Melde dich erneut an.");
      render();
      return;
    }
    if (state === SyncState.Prepared ||
        state === SyncState.Syncing && [SyncState.Error,SyncState.Reconnecting,SyncState.Catchup].includes(previous)) {
      checkDevice().then(() => {
        if (!saved) status("Diese Sitzung bleibt nur in diesem Tab erhalten. Der Browser hat das Speichern abgelehnt.");
      }).catch(() => status("Geräteprüfung fehlgeschlagen."));
    }
    if (state === SyncState.Error) {
      showConnection("Verbindung unterbrochen","Du kannst dieselbe ByCS-Sitzung erneut verbinden.");
      $("retry-connection").hidden = false;
    }
    refresh();
  });
  function trustChanged() {
    checkDevice().catch(() => { trusted = false; render(); });
  }
  client.on("crypto.devicesUpdated",users => { if (users.includes(auth.userId)) trustChanged(); });
  client.on("userTrustStatusChanged",id => { if (id === auth.userId) trustChanged(); });
  client.on(RoomEvent.Timeline,refresh);
  client.on(RoomEvent.Receipt,refresh);
  client.on(RoomEvent.Redaction,refresh);
  client.on(RoomEvent.LocalEchoUpdated,refresh);
  client.on(RoomMemberEvent.Typing,(_event,member) => {
    if (member.roomId === active?.roomId) renderTyping();
  });
  client.on(MatrixEventEvent.Decrypted,refresh);
  await client.startClient({initialSyncLimit:40});
}
window.addEventListener("bycs-preferences",() => { if (trusted) render(); });
start().catch(() => {
  stopSession();
  $("connection-prompt").hidden = true;
  $("login-prompt").hidden = false;
  status("Verbindung fehlgeschlagen. Prüfe den Webzugang und lade die Seite erneut.");
});

installAccountSettings(() => trusted ? client : null,recovery.open);
