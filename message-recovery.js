import { deriveRecoveryKeyFromPassphrase } from "matrix-js-sdk/lib/crypto-api/key-passphrase.js";
import { decodeRecoveryKey } from "matrix-js-sdk/lib/crypto-api/recovery-key.js";

export function createMessageRecovery(getClient,refresh) {
  const dialog = document.getElementById("message-recovery");
  const field = document.getElementById("recovery-key");
  const status = document.getElementById("recovery-status");
  const submit = document.getElementById("restore-messages");
  let temporaryKey;
  const cryptoCallbacks = {
    async getSecretStorageKey({keys}) {
      if (temporaryKey && Object.hasOwn(keys,temporaryKey[0])) return temporaryKey;
      return null;
    }
  };
  function open() {
    if (!getClient()) return;
    status.textContent = "";
    field.value = "";
    dialog.showModal();
  }
  async function restore(client,passphrase) {
    const crypto = client.getCrypto();
    const version = await crypto.getKeyBackupInfo();
    const storedBackup = version && await client.secretStorage.isStored("m.megolm_backup.v1");
    const storedDevice = await client.secretStorage.isStored("org.matrix.msc3814");
    let restored = false;
    let partial = false;
    if (passphrase && (storedBackup || storedDevice)) {
      const keyOptions = {...storedDevice,...storedBackup};
      const defaultKey = await client.secretStorage.getDefaultKeyId();
      const keyId = Object.hasOwn(keyOptions,defaultKey) ? defaultKey : Object.keys(keyOptions)[0];
      const info = keyOptions[keyId];
      const words = passphrase.trim().split(/\s+/).join(" ");
      const key = info.passphrase
        ? await deriveRecoveryKeyFromPassphrase(words,info.passphrase.salt,info.passphrase.iterations,info.passphrase.bits)
        : decodeRecoveryKey(words);
      if (!await client.secretStorage.checkKey(key,info)) throw new Error("WRONG_KEY");
      temporaryKey = [keyId,key];
    }
    try {
      if (version) {
        try {
          if (temporaryKey && storedBackup) await crypto.loadSessionBackupPrivateKeyFromSecretStorage();
          if (passphrase && !storedBackup && version.auth_data?.private_key_salt) {
            await crypto.restoreKeyBackupWithPassphrase(passphrase);
          } else {
            await crypto.restoreKeyBackup();
          }
          restored = true;
        } catch { partial = true; }
      }
      // Rust SDK read-only recovery of the existing ByCS backup device.
      // startDehydration would also replace the server-side device.
      const manager = crypto.dehydratedDeviceManager;
      if (temporaryKey && storedDevice && manager?.rehydrateDeviceIfAvailable) {
        try { restored = await manager.rehydrateDeviceIfAvailable() || restored; }
        catch { partial = true; }
      }
      if (!restored) throw new Error(version || storedDevice ? "NO_KEY" : "NO_BACKUP");
      await crypto.checkKeyBackupAndEnable().catch(() => {});
      return partial;
    } finally {
      temporaryKey?.[1].fill(0);
      temporaryKey = undefined;
    }
  }
  dialog.querySelector("form").onsubmit = async event => {
    event.preventDefault();
    const client = getClient();
    if (!client || submit.disabled) return;
    submit.disabled = true;
    const passphrase = field.value;
    field.value = "";
    status.textContent = "Nachrichtenschlüssel werden wiederhergestellt …";
    try {
      const partial = await restore(client,passphrase);
      status.textContent = partial
        ? "Schlüssel wurden importiert. Eine weitere Sicherung war nicht verfügbar."
        : "Schlüssel wurden importiert. Nachrichten werden neu geprüft.";
      refresh();
    } catch (error) {
      status.textContent = error.message === "NO_BACKUP"
        ? "Für dieses Konto wurde keine Schlüsselsicherung gefunden."
        : "Wiederherstellung fehlgeschlagen. Prüfe deinen 4-Wort-Schlüssel und ob die Sicherung in ByCS verfügbar ist.";
    } finally { submit.disabled = false; }
  };
  dialog.querySelector(".close-recovery").onclick = () => dialog.close();
  dialog.addEventListener("close",() => { field.value = ""; });
  return {open,cryptoCallbacks};
}
