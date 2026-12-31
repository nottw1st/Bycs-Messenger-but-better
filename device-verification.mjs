import { deriveRecoveryKeyFromPassphrase } from "matrix-js-sdk/lib/crypto-api/key-passphrase.js";

const setup = "Öffne den offiziellen ByCS-Messenger im Browser mit demselben Konto und schließe dort die Einrichtung ab. Versuche es danach hier erneut.";
const otherSession = "Öffne den offiziellen ByCS-Messenger mit demselben Konto in einer bereits verifizierten Sitzung. Lass sie geöffnet und versuche es hier erneut.";

class MissingKeys extends Error {}
class MissingDevice extends Error {}
class WordVerificationError extends Error {}

const signingSecrets = ["m.cross_signing.master","m.cross_signing.self_signing","m.cross_signing.user_signing"];
const unavailable = "Für dieses Konto ist kein passender 4-Wort-Schlüssel verfügbar. Prüfe die Einrichtung im offiziellen Messenger oder verwende ein anderes Gerät.";

// Keep the unlock key separate from message recovery and only offer it for
// the three cross-signing secrets while the SDK imports the existing identity.
export function createWordVerification() {
  let activeKey, busy = false;
  function getKey(keys,name) {
    if (activeKey && !activeKey.signal.aborted && signingSecrets.includes(name) && Object.hasOwn(keys,activeKey.id)) {
      return [activeKey.id,activeKey.bytes];
    }
    return null;
  }
  async function verify(client,input,signal) {
    const words = input.trim().split(/\s+/);
    if (words.length !== 4) throw new WordVerificationError("Gib alle vier Wörter in der richtigen Reihenfolge mit Leerzeichen ein.");
    if (busy) throw new WordVerificationError("Der Schlüssel wird bereits geprüft.");
    busy = true;
    const crypto = client.getCrypto();
    const user = client.getUserId();
    const storage = client.secretStorage;
    try {
      if (!await crypto.userHasCrossSigningKeys(user,true)) throw new MissingKeys();
      signal.throwIfAborted();
      const options = await Promise.all(signingSecrets.map(name => storage.isStored(name)));
      const entry = Object.entries(options[0] || {}).find(([id,info]) =>
        options.every(keys => keys && Object.hasOwn(keys,id)) && info.passphrase?.algorithm === "m.pbkdf2");
      if (!entry) throw new WordVerificationError(unavailable);
      const [id,info] = entry;
      const {salt,iterations,bits = 256} = info.passphrase;
      if (typeof salt !== "string" || !salt || !Number.isSafeInteger(iterations) || iterations < 1 || bits !== 256)
        throw new WordVerificationError(unavailable);
      signal.throwIfAborted();
      const bytes = await deriveRecoveryKeyFromPassphrase(words.join(" "),salt,iterations,bits);
      try {
        signal.throwIfAborted();
        if (!await storage.checkKey(bytes,info)) throw new WordVerificationError("Der Schlüssel passt nicht. Prüfe Schreibweise und Reihenfolge der vier Wörter.");
        signal.throwIfAborted();
        const cached = await crypto.getCrossSigningKeyId();
        signal.throwIfAborted();
        activeKey = {id,bytes,signal};
        // Never allow bootstrap to replace the user's signing identity, even
        // if secrets disappear between the preflight and the SDK's own reads.
        await crypto.bootstrapCrossSigning({
          setupNewCrossSigning:false,
          authUploadDeviceSigningKeys:async () => { throw new WordVerificationError(unavailable); }
        });
        // After an interrupted upload the SDK already has the private keys.
        // In that case bootstrap skips signing, so retry only our own device.
        if (cached && !signal.aborted && cached === await crypto.getCrossSigningKeyId()) {
          signal.throwIfAborted();
          await crypto.crossSignDevice(client.getDeviceId());
        }
      } finally {
        activeKey = null;
        bytes.fill(0);
      }
      signal.throwIfAborted();
      // Refresh the server signature before the normal device trust check.
      await crypto.userHasCrossSigningKeys(user,true);
    } finally { busy = false; }
  }
  return {verify,getKey};
}

export function wordVerificationHint(error) {
  if (error instanceof WordVerificationError) return error.message;
  if (error instanceof MissingKeys || error?.httpStatus || error?.errcode || error?.name === "ConnectionError")
    return verificationHint(error);
  return "Gerät nicht bestätigt. Prüfe deinen 4-Wort-Schlüssel oder wähle eine andere Methode.";
}

export async function requestDeviceConfirmation(client) {
  const crypto = client.getCrypto();
  const user = client.getUserId();
  const device = client.getDeviceId();
  // Initial sync can complete before the SDK has loaded our own identity.
  // For our own account this SDK call refreshes keys from the homeserver.
  const hasKeys = await crypto.userHasCrossSigningKeys(user,true);
  const trust = await crypto.getDeviceVerificationStatus(user,device);
  if (trust?.crossSigningVerified === true) return null;
  if (!hasKeys) throw new MissingKeys();

  const devices = (await crypto.getUserDeviceInfo([user])).get(user);
  // An incomplete cache is inconclusive. A backup device cannot answer a QR/SAS request.
  if (devices?.has(device) && ![...devices.values()].some(d => d.deviceId !== device && !d.dehydrated)) {
    throw new MissingDevice();
  }
  return crypto.requestOwnUserVerification();
}

export function verificationHint(error,cancellation,started = false) {
  if (cancellation === "m.timeout") return "Die Anfrage ist abgelaufen. " + otherSession;
  if (cancellation === "m.mismatched_sas" || cancellation === "m.key_mismatch") {
    return "Die Angaben stimmen nicht überein. Bestätige nur, wenn beide Geräte dasselbe anzeigen.";
  }
  if (cancellation === "m.user") return "Verifizierung abgebrochen. Du kannst sie erneut starten.";
  if (error instanceof MissingKeys || error?.message?.includes("no existing cross-signing key")) {
    return "Die Schlüssel zur Gerätebestätigung fehlen. " + setup;
  }
  if (error instanceof MissingDevice) return "Keine weitere Sitzung gefunden. Nutze deinen 4-Wort-Schlüssel oder öffne eine verifizierte Sitzung im offiziellen Messenger.";
  if (error?.errcode === "M_LIMIT_EXCEEDED" || error?.httpStatus === 429) {
    return "Zu viele Anfragen. Warte kurz, bevor du die Verifizierung erneut startest.";
  }
  if (error?.errcode === "M_UNKNOWN_TOKEN" || error?.httpStatus === 401) {
    return "Die ByCS-Sitzung ist abgelaufen. Melde dich erneut an.";
  }
  if (error?.errcode === "M_FORBIDDEN" || error?.httpStatus === 403) {
    return "ByCS hat die Anfrage abgelehnt. Prüfe den Zugang im offiziellen Messenger.";
  }
  if (error?.name === "ConnectionError" || error?.name === "AbortError" || error?.httpStatus >= 500) {
    return "ByCS ist gerade nicht erreichbar. Prüfe deine Verbindung und versuche es erneut.";
  }
  // Server errors can include account details. Only display our own messages.
  return (started ? "Verifizierung nicht abgeschlossen. " : "Anfrage konnte nicht gestartet werden. ") + otherSession;
}
