import test from "node:test";
import assert from "node:assert/strict";
import { installSendKey } from "./send-key.mjs";

function editor(t,enter="keyboard") {
  const field = new EventTarget();
  field.ownerDocument = {documentElement:{dataset:{enter}}};
  field.value = "Hallo";
  const send = t.mock.fn();
  installSendKey(field,send);
  const fire = (type,properties) => field.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),properties));
  return {field,fire,count:()=>send.mock.callCount()};
}

test("Enter and Return send once, while Shift, repeat and composition never send",t => {
  const {field,fire,count} = editor(t);
  for (const key of [{key:"Enter"},{key:"Return"},{code:"NumpadEnter"},{code:"Enter"},{keyCode:13}]) {
    assert.equal(fire("keydown",key),false);
    fire("keyup",key);
  }
  assert.equal(fire("keydown",{key:"Enter",shiftKey:true}),true);
  fire("keydown",{key:"Enter",repeat:true});
  fire("keydown",{key:"Enter",isComposing:true});
  fire("compositionstart");
  fire("keydown",{key:"Enter"});
  fire("compositionend");
  field.value = "  ";
  fire("keydown",{key:"Enter"});
  assert.equal(count(),5);
});

test("Line breaks and software keyboard fallback respect the selected mode",t => {
  const {field,fire,count} = editor(t,"linebreak");
  assert.equal(fire("keydown",{key:"Enter"}),true);
  fire("keydown",{key:"Enter",metaKey:true});
  assert.equal(count(),1);
  field.ownerDocument.documentElement.dataset.enter = "send";
  fire("keydown",{key:"Enter",shiftKey:true});
  fire("beforeinput",{inputType:"insertLineBreak"});
  fire("keyup",{key:"Enter"});
  assert.equal(count(),1);
  fire("beforeinput",{inputType:"insertParagraph"});
  assert.equal(count(),2);
});
