import { deriveRecoveryKeyFromPassphrase } from "matrix-js-sdk/lib/crypto-api/key-passphrase.js";
import { decodeRecoveryKey } from "matrix-js-sdk/lib/crypto-api/recovery-key.js";

export function createMessageRecovery(getClient,refresh,getVerificationKey) {
  const dialog = document.getElementById("message-recovery");
  const field = document.getElementById("recovery-key");
  const status = document.getElementById("recovery-status");
  const submit = document.getElementById("restore-messages");
  const temporaryKeys = new Map();
  const cryptoCallbacks = {
    async getSecretStorageKey({keys},name) {
      const verificationKey = getVerificationKey(keys,name);
      if (verificationKey) return verificationKey;
      for (const id of Object.keys(keys)) {
        if (temporaryKeys.has(id)) return [id,temporaryKeys.get(id)];
      }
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
    const [backupInfo,backupOptions,deviceOptions] = await Promise.allSettled([
      crypto.getKeyBackupInfo(),
      client.secretStorage.isStored("m.megolm_backup.v1"),
      client.secretStorage.isStored("org.matrix.msc3814")
    ]);
    const version = backupInfo.value;
    const storedBackup = backupOptions.value;
    const storedDevice = deviceOptions.value;
    let restored = false;
    let partial = [backupInfo,backupOptions,deviceOptions].some(result => result.status === "rejected");
    try {
      if (passphrase.trim()) {
        const words = passphrase.trim().split(/\s+/).join(" ");
        for (const [id,info] of Object.entries({...storedDevice,...storedBackup})) {
          let key;
          try {
            key = info.passphrase
              ? await deriveRecoveryKeyFromPassphrase(words,info.passphrase.salt,info.passphrase.iterations,info.passphrase.bits)
              : decodeRecoveryKey(words);
            if (await client.secretStorage.checkKey(key,info)) temporaryKeys.set(id,key);
          } catch {
            // A different stored key can still open the other backup.
          } finally {
            if (!temporaryKeys.has(id)) key?.fill(0);
          }
        }
      }
      if (version) {
        try {
          if (storedBackup && Object.keys(storedBackup).some(id => temporaryKeys.has(id))) {
            await crypto.loadSessionBackupPrivateKeyFromSecretStorage();
          }
          if (passphrase && !storedBackup && version.auth_data?.private_key_salt) {
            await crypto.restoreKeyBackupWithPassphrase(passphrase.trim());
          } else {
            await crypto.restoreKeyBackup();
          }
          restored = true;
        } catch { partial = true; }
      }
      // Rust SDK read-only recovery of the existing ByCS backup device.
      // startDehydration would also replace the server-side device.
      const manager = crypto.dehydratedDeviceManager;
      if (manager?.rehydrateDeviceIfAvailable) {
        try {
          const recoveredDevice = await manager.rehydrateDeviceIfAvailable();
          partial ||= Boolean(storedDevice && !recoveredDevice);
          restored ||= recoveredDevice;
        }
        catch { partial = true; }
      }
      if (!restored) throw new Error(version || storedDevice || partial ? "NO_KEY" : "NO_BACKUP");
      await crypto.checkKeyBackupAndEnable().catch(() => {});
      return partial;
    } finally {
      for (const key of temporaryKeys.values()) key.fill(0);
      temporaryKeys.clear();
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
