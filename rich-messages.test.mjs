import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "matrix-js-sdk";
import { messageContent, mentionCandidates, mentionQuery, mentionsUser, spoilerKey, spoilerPreview } from "./rich-messages.mjs";

const self = "@me:messenger.bycs.de";
const anna = "@anna.a:messenger.bycs.de";
const other = "@anna.b:messenger.bycs.de";
const members = [
  {userId:self,name:"Ich",membership:"join"},
  {userId:anna,name:"Anna <A> & Co",membership:"join"},
  {userId:other,name:"Anna B",membership:"join"},
  {userId:"@gone:test",name:"Anna C",membership:"leave"}
];
const room = {getMember:id => members.find(m => m.userId === id),getJoinedMembers:() => members};

test("Autocomplete detects a token at the caret and ignores email and completed IDs",() => {
  assert.deepEqual(mentionQuery("Hi @",4),{start:3,end:4,query:""});
  assert.deepEqual(mentionQuery("Hey @AnNa!",7),{start:4,end:9,query:"an"});
  for (const value of ["test@uni","abc@","@@","https://matrix.to/#/@anna",anna]) {
    assert.equal(mentionQuery(value,value.length),null);
  }
  assert.deepEqual(mentionCandidates(room,self,"anna").map(m => m.userId).sort(),[anna,other]);
  assert.deepEqual(mentionCandidates(room,self,"anna.b").map(m => m.userId),[other]);
});

test("Intentional mentions use Matrix links and unique, current, non-self IDs only",() => {
  const content = messageContent("Hi "+anna+", "+other+"!\n"+anna+" "+self+" @gone:test @unknown:test",room,self);
  assert.deepEqual(content["m.mentions"].user_ids,[anna,other]);
  assert.equal(content.format,"org.matrix.custom.html");
  assert.ok(content.formatted_body.includes('<a href="https://matrix.to/#/@anna.a:messenger.bycs.de">Anna &lt;A&gt; &amp; Co</a>'));
  assert.ok(content.body.startsWith("Hi Anna <A> & Co, Anna B!"));
  assert.equal(mentionsUser({getContent:()=>content},anna),true);
  assert.equal(mentionsUser({getContent:()=>content},self),false);
});

test("Plain text, URLs, email and unknown IDs do not trigger mentions",() => {
  const text = "abc"+anna+" https://matrix.to/#/"+anna+" @room @gone:test";
  assert.deepEqual(messageContent(text,room,self),{msgtype:"m.text",body:text,"m.mentions":{}});
});

test("A reply pings its sender once, never IDs inside the quoted text",() => {
  const reply = {id:"$abc",sender:anna,quote:other+" <img src=x>"};
  const content = messageContent("Gut "+anna,room,self,reply);
  assert.deepEqual(content["m.mentions"].user_ids,[anna]);
  assert.equal(content["m.relates_to"]["m.in_reply_to"].event_id,"$abc");
  assert.ok(content.formatted_body.startsWith("<mx-reply>"));
  assert.ok(!content.formatted_body.includes("<img"));
  assert.deepEqual(messageContent("Hi "+other,room,self,reply)["m.mentions"].user_ids,[other,anna]);
});

test("Only the custom spoiler field contains the original, including line breaks and markup",() => {
  const content = messageContent("A ||Lösung\n<test>|| B ||Geheim||",room,self);
  assert.equal(content.body,"A [Spoiler] B [Spoiler]");
  assert.equal(content.formatted_body,'A <span data-mx-spoiler="Glitch">[Spoiler]</span> B <span data-mx-spoiler="Glitch">[Spoiler]</span>');
  assert.deepEqual(content[spoilerKey],["Lösung\n<test>","Geheim"]);
  assert.equal(spoilerPreview("A ||Lösung\n<test>|| B ||Geheim||"),content.body);
  assert.equal(messageContent("A || offen",room,self).body,"A || offen");
});

test("Spoiler IDs stay out of pings and links, including on replies",() => {
  const content = messageContent("||"+anna+"|| "+other,room,self,{id:"$ref",sender:self,quote:"Frage"});
  assert.deepEqual(content[spoilerKey],[anna]);
  assert.deepEqual(content["m.mentions"].user_ids,[other]);
  assert.ok(!content.formatted_body.includes(anna) && !content.body.includes(anna));
});

test("A user who left after scheduling is no longer pinged",() => {
  const changed = {getMember:id => ({...room.getMember(id),membership:"leave"})};
  const content = messageContent(anna+" Hallo!",changed,self);
  assert.deepEqual(content["m.mentions"],{});
  assert.equal(content.formatted_body,undefined);
});

test("Matrix SDK adds thread metadata and preserves the reply target and explicit pings",async t => {
  const client = createClient({baseUrl:"https://matrix.example.invalid",userId:self,
    fetchFn:async () => { throw new Error("Offline test"); }});
  t.after(() => client.stopClient());
  // Intercept the SDK at the boundary before it enqueues or uploads the event.
  client.sendCompleteEvent = async payload => payload;
  const reply = {id:"$answer",sender:other,quote:"Wann?"};
  const content = messageContent(anna+" ||Morgen||",room,self,reply);
  const result = await client.sendEvent("!room:test","$root","m.room.message",content);
  const sent = result.eventObject.content;
  assert.deepEqual(sent["m.mentions"].user_ids,[anna,other]);
  assert.equal(sent["m.relates_to"].event_id,"$root");
  assert.equal(sent["m.relates_to"]["m.in_reply_to"].event_id,reply.id);
  assert.equal(sent["m.relates_to"].is_falling_back,false);
  assert.ok(sent.formatted_body.includes("data-mx-spoiler"));
  assert.deepEqual(sent[spoilerKey],["Morgen"]);
  assert.ok(!sent.formatted_body.includes("Morgen"));
});
