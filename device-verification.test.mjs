import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "matrix-js-sdk";
import { deriveRecoveryKeyFromPassphrase } from "matrix-js-sdk/lib/crypto-api/key-passphrase.js";
import { createWordVerification, requestDeviceConfirmation, verificationHint, wordVerificationHint } from "./device-verification.mjs";

function fixture(overrides = {}) {
  const calls = [];
  const user = "@test:example.com";
  const devices = new Map([["current",{deviceId:"current"}],["other",{deviceId:"other"}]]);
  const crypto = {
    async userHasCrossSigningKeys(id,download) {
      assert.equal(id,user);
      assert.equal(download,true);
      calls.push("refresh");
      return true;
    },
    async getDeviceVerificationStatus(id,device) {
      assert.equal(id,user);
      assert.equal(device,"current");
      calls.push("trust");
      return {crossSigningVerified:false};
    },
    async getUserDeviceInfo(ids) {
      assert.deepEqual(ids,[user]);
      return new Map([[user,devices]]);
    },
    async requestOwnUserVerification() {
      calls.push("request");
      return {pending:true};
    },
    ...overrides
  };
  const client = {getCrypto:()=>crypto,getUserId:()=>user,getDeviceId:()=>"current"};
  return {client,calls,devices};
}

test("Refresh own identity before requesting verification once",async () => {
  const {client,calls} = fixture();
  assert.deepEqual(await requestDeviceConfirmation(client),{pending:true});
  assert.deepEqual(calls,["refresh","trust","request"]);
});

test("An already cross-signed device needs no new comparison",async () => {
  const {client,calls} = fixture({getDeviceVerificationStatus:async()=>({crossSigningVerified:true})});
  assert.equal(await requestDeviceConfirmation(client),null);
  assert.deepEqual(calls,["refresh"]);
});

test("Local trust alone never replaces cross-signing when keys are absent",async () => {
  const {client,calls} = fixture({userHasCrossSigningKeys:async()=>false,
    getDeviceVerificationStatus:async()=>({localVerified:true,crossSigningVerified:false})});
  await assert.rejects(requestDeviceConfirmation(client),e=>verificationHint(e).includes("Schlüssel"));
  assert.ok(!calls.includes("request"));
});

test("A backup device cannot take the place of another session",async () => {
  const {client,calls,devices} = fixture();
  devices.get("other").dehydrated = true;
  await assert.rejects(requestDeviceConfirmation(client),e=>verificationHint(e).includes("Keine weitere Sitzung"));
  assert.ok(!calls.includes("request"));
});

test("An incomplete device cache does not block the SDK request",async () => {
  const {client} = fixture({getUserDeviceInfo:async()=>new Map()});
  assert.ok((await requestDeviceConfirmation(client)).pending);
});

test("Verification hints distinguish failures and never display raw server details",() => {
  assert.match(verificationHint(new Error("no existing cross-signing key")),/Schlüssel/);
  assert.match(verificationHint({errcode:"M_LIMIT_EXCEEDED"}),/Warte/);
  assert.match(verificationHint({name:"ConnectionError"}),/Verbindung/);
  assert.match(verificationHint(null,"m.timeout"),/abgelaufen/);
  assert.match(verificationHint(null,"m.user"),/abgebrochen/);
  assert.match(verificationHint(null,"m.mismatched_sas"),/stimmen nicht/);
  assert.doesNotMatch(verificationHint(new Error("secret")),/secret|Error/);
});

test("Four words unlock only existing Matrix signing secrets for the duration of import",async t => {
  const words = createWordVerification();
  const passphrase = {algorithm:"m.pbkdf2",salt:"offline fixture",iterations:50};
  const key = await deriveRecoveryKeyFromPassphrase("Baum See Haus Weg",passphrase.salt,passphrase.iterations);
  const data = new Map();
  let preparing = true, used, imports = 0, cached = null, signed;
  const client = createClient({baseUrl:"https://example.invalid",userId:"@me:test",deviceId:"DEV",
    fetchFn:async () => { throw new Error("Offline test"); },
    cryptoCallbacks:{getSecretStorageKey:async ({keys},name) => {
      if (preparing) return ["fixture",key];
      const result = words.getKey(keys,name);
      if (result) used = result[1];
      return result;
    }}});
  t.after(() => client.stopClient());
  client.setAccountData = async (name,value) => data.set(name,value);
  client.getAccountDataFromServer = async name => data.get(name);
  const storage = client.secretStorage;
  const names = ["m.cross_signing.master","m.cross_signing.user_signing","m.cross_signing.self_signing"];
  await storage.addKey("m.secret_storage.v1.aes-hmac-sha2",{key,passphrase},"fixture");
  for (const name of names) await storage.store(name,"test "+name,["fixture"]);
  preparing = false;
  const api = {
    userHasCrossSigningKeys:async () => true,
    getCrossSigningKeyId:async () => cached,
    crossSignDevice:async id => { signed = id; },
    bootstrapCrossSigning:async opts => {
      imports++;
      assert.equal(opts.setupNewCrossSigning,false);
      await assert.rejects(opts.authUploadDeviceSigningKeys(async () => assert.fail("Unexpected reset")));
      assert.equal(words.getKey({fixture:{}},"m.megolm_backup.v1"),null);
      for (const name of names) assert.equal(await storage.get(name),"test "+name);
    }
  };
  client.getCrypto = () => api;
  const verify = (text,signal = new AbortController().signal) => words.verify(client,text,signal);
  await assert.rejects(verify("drei falsche Wörter"),e => wordVerificationHint(e).includes("vier Wörter"));
  await assert.rejects(verify("Baum See Haus Test"),e => wordVerificationHint(e).includes("passt nicht"));
  await assert.rejects(verify("Baum See Haus Weg",AbortSignal.abort()),{name:"AbortError"});
  assert.equal(imports,0);
  await verify("  Baum   See\nHaus Weg  ");
  assert.equal(imports,1);
  assert.ok(used.every(n => n === 0));
  assert.equal(words.getKey({fixture:{}},names[0]),null);
  assert.equal(signed,undefined);
  cached = "already imported";
  await verify("Baum See Haus Weg");
  assert.equal(signed,"DEV");
  data.delete(names[1]);
  await assert.rejects(verify("Baum See Haus Weg"),e => wordVerificationHint(e).includes("kein passender"));
  assert.equal(imports,2);
});
