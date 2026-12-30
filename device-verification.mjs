const setup = "Öffne den offiziellen ByCS-Messenger im Browser mit demselben Konto und schließe dort die Einrichtung ab. Versuche es danach hier erneut.";
const otherSession = "Öffne den offiziellen ByCS-Messenger mit demselben Konto in einer bereits verifizierten Sitzung. Lass sie geöffnet und versuche es hier erneut.";

class MissingKeys extends Error {}
class MissingDevice extends Error {}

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
  if (error instanceof MissingDevice) return "Keine weitere Sitzung für die Bestätigung gefunden. " + otherSession;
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
