import test from "node:test";
import assert from "node:assert/strict";
import { acceptsTyping, alertText } from "./typing-alerts.mjs";

test("Only a selected, joined person currently typing qualifies",() => {
  const person = "@alex:test";
  const member = {userId:person,typing:true,membership:"join"};
  assert.equal(acceptsTyping(member,person,"@me:test"),true);
  for (const other of [null,{...member,userId:"@other:test"},{...member,typing:false},{...member,membership:"leave"}]) {
    assert.equal(acceptsTyping(other,person,"@me:test"),false);
  }
  assert.equal(acceptsTyping(member,person,person),false);
  assert.equal(acceptsTyping(member,"","@me:test"),false);
});

test("Replace only template placeholders and fall back for empty text",() => {
  assert.equal(alertText(" {Name} · {Chat} · {Name} ","Sam {Chat}","Kurs"),"Sam {Chat} · Kurs · Sam {Chat}");
  assert.equal(alertText("   ","Sam","Kurs"),"Sam schreibt …");
});
