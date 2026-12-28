import test from "node:test";
import assert from "node:assert/strict";
import { createOutbox, sendPair } from "./outbox.mjs";

const first = {roomId:"!alpha:test",root:"$thread",text:"Hallo A"};
const second = {roomId:"!beta:test",root:null,text:"Hallo B"};

function setup(t,send) {
  t.mock.timers.enable({apis:["Date","setTimeout"],now:100});
  return createOutbox(send,() => {});
}

test("A planned message keeps its room and thread and is sent only once",async t => {
  const calls = [];
  const queue = setup(t,async message => calls.push(message));
  assert.equal(queue.plan(first,120100),true);
  t.mock.timers.tick(119999);
  assert.deepEqual(calls,[]);
  t.mock.timers.tick(1);
  await Promise.resolve();
  t.mock.timers.tick(600000);
  assert.deepEqual(calls,[first]);
  assert.deepEqual(queue.entries(),[]);
});

test("Reject past and invalid times, cancel individual jobs and clear the session",t => {
  const calls = [];
  const queue = setup(t,message => calls.push(message));
  for (const time of [99,100,NaN,Infinity]) assert.equal(queue.plan(first,time),false);
  queue.plan(first,500);
  queue.plan(second,200);
  const [earliest] = queue.entries();
  assert.equal(earliest.message,second);
  queue.cancel(earliest);
  t.mock.timers.tick(200);
  queue.clear();
  t.mock.timers.tick(1000);
  assert.deepEqual(calls,[]);
  assert.deepEqual(queue.entries(),[]);
});

test("Keep a failed message without automatically resending",async t => {
  let attempts = 0;
  const queue = setup(t,async () => { attempts++; throw new Error("offline"); });
  queue.plan(first,200);
  t.mock.timers.tick(100);
  await Promise.resolve();
  t.mock.timers.tick(600000);
  assert.equal(attempts,1);
  const [job] = queue.entries();
  assert.equal(job.state,"failed");
  assert.equal(job.message.text,first.text);
  queue.cancel(job);
  assert.deepEqual(queue.entries(),[]);
});

test("Start both sends before either completes and report partial failure",async () => {
  const calls = [];
  const gate = Promise.withResolvers();
  const results = sendPair(first,second,message => {
    calls.push(message);
    if (message === first) return gate.promise;
    throw new Error("Chat unavailable");
  });
  assert.deepEqual(calls,[first,second]);
  gate.resolve();
  assert.deepEqual((await results).map(result => result.status),["fulfilled","rejected"]);
  assert.equal(calls.length,2);
});

test("Reject duplicate targets and blank text before sending",async () => {
  const calls = [];
  for (const other of [first,{...second,text:"  "}]) {
    await assert.rejects(sendPair(first,other,message => calls.push(message)));
  }
  assert.deepEqual(calls,[]);
});
