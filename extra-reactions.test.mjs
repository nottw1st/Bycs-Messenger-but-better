import test from "node:test";
import assert from "node:assert/strict";
import { extraReactions, isExtraReaction } from "./extra-reactions.mjs";

test("Extra picker entries are marked and have a German label",() => {
  const entries = Object.entries(extraReactions);
  assert.equal(entries.length,180);
  for (const [emoji,label] of entries) {
    assert.ok(isExtraReaction(emoji),emoji);
    assert.ok(label.trim());
  }
});

test("Mark new sequences without marking older component emojis",() => {
  for (const emoji of ["🫡","🫶","🥹","🫠","🩷","❤️‍🔥","❤‍🔥","🙂‍↔️","🫶🏿","🤝🏼","🫱🏽‍🫲🏿","🇨🇶"]) {
    assert.equal(isExtraReaction(emoji),true,emoji);
  }
  for (const emoji of ["❤️","❤","🔥","🙂","👍🏽","🤝","🤍","👩‍⚕️","🇩🇪","🫶🫶","Text",null]) {
    assert.equal(isExtraReaction(emoji),false,emoji);
  }
});
