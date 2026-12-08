import assert from "node:assert/strict";
import { test } from "node:test";
import { executeScheduledOccurrence } from "../src/lib/server/scheduled-run-core.ts";

const schedule={id:"s1",instruction:"Test plan",cron:"0 9 * * *",enabled:true,nextRunAt:"2026-12-09T09:00:00.000Z",lastRunAt:null,lastRunStatus:null,lastError:null,createdAt:"2026-12-08",updatedAt:"2026-12-08"};

test("scheduled occurrence records successful plans and advances its next run",async()=>{
  const calls=[];
  const result=await executeScheduledOccurrence(schedule,{now:()=>new Date("2026-12-09T08:59:00Z"),claim:async(_s,run)=>calls.push(["claim",run.nextRunAt]),draft:async()=>({tasks:[{id:"t1",assignedAgent:"a1",description:"Review data"}]}),create:async(_instruction,tasks)=>{assert.equal(tasks[0].key,"t1");return {planId:"p1"};},finish:async(_id,status,planId)=>calls.push([status,planId]),markFailure:async()=>assert.fail("unexpected failure")});
  assert.deepEqual(result,{status:"succeeded",planId:"p1",error:null});
  assert.deepEqual(calls,[["claim","2026-12-09T09:00:00.000Z"],["succeeded","p1"]]);
});

test("scheduled occurrence records a failed run and the reason after planner failure",async()=>{
  const calls=[];
  const result=await executeScheduledOccurrence(schedule,{now:()=>new Date("2026-12-09T08:59:00Z"),claim:async()=>calls.push("claim"),draft:async()=>{throw new Error("planner unavailable");},create:async()=>assert.fail("create must not run"),finish:async(_id,status,_planId,error)=>calls.push([status,error]),markFailure:async()=>assert.fail("claimed run should finish")});
  assert.deepEqual(result,{status:"failed",planId:null,error:"planner unavailable"});
  assert.deepEqual(calls,["claim",["failed","planner unavailable"]]);
});
