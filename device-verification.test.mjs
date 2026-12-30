import test from "node:test";
import assert from "node:assert/strict";
import { requestDeviceConfirmation, verificationHint } from "./device-verification.mjs";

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
