import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchWalkingApproach} from './walkingService.js';
const start=[14,121],end=[14.001,121];
const response=()=>({ok:true,json:async()=>({code:'Ok',routes:[{distance:112,geometry:{coordinates:[[121,14],[121,14.001]]}}]})});
test('external approach uses the foot service and validates route endpoints',async()=>{
 const route=await fetchWalkingApproach(start,end,{rateLimit:false,fetcher:async(url)=>{assert.match(url,/routed-foot\/route\/v1\/foot/);assert.equal(new URL(url).searchParams.get('alternatives'),'true');return response();}});
 assert.equal(route.distance,112);
 await assert.rejects(fetchWalkingApproach(start,end,{rateLimit:false,fetcher:async()=>({ok:true,json:async()=>({code:'Ok',routes:[{distance:1,geometry:{coordinates:[[122,14],[122,14.001]]}}]})})}),/does not reach/);
});

test('a second valid walking road is returned without another service request',async()=>{
 let requests=0;
 const alternative={distance:330,geometry:{coordinates:[[121,14],[121.001,14],[121.001,14.001],[121,14.001]]}};
 const main=(await response().json()).routes[0];
 const route=await fetchWalkingApproach(start,end,{rateLimit:false,fetcher:async()=>{
   requests++;return {ok:true,json:async()=>({code:'Ok',routes:[main,alternative]})};
 }});
 assert.equal(requests,1);assert.equal(route.distance,112);assert.equal(route.alternative.distance,330);
 assert.deepEqual(route.alternative.points,[[14,121],[14,121.001],[14.001,121.001],[14.001,121]]);
});

test('duplicate, malformed and unreachable alternatives leave the valid main route usable',async()=>{
 const main=(await response().json()).routes[0];
 for(const candidate of [
   main,{distance:113,geometry:{coordinates:[[121,14],[121,14.0005],[121,14.001]]}},
   {distance:100,geometry:{coordinates:[null,[121,14.001]]}},
   {distance:100,geometry:{coordinates:[[121,14],[121,NaN],[121,14.001]]}},
   {distance:-1,geometry:{coordinates:[[121,14],[121.001,14],[121,14.001]]}},
   {distance:300,geometry:{coordinates:[[122,14],[121.001,14],[121,14.001]]}},
   {distance:300,geometry:{coordinates:[[121,14],[121.001,14],[122,14.001]]}},
 ]){
   const route=await fetchWalkingApproach(start,end,{rateLimit:false,fetcher:async()=>({ok:true,json:async()=>({code:'Ok',routes:[main,candidate]})})});
   assert.equal(route.distance,112);assert.equal(route.alternative,undefined);
 }
});

test('malformed main geometry fails instead of manufacturing a direct route',async()=>{
 for(const data of [null,{code:'Ok',routes:[{distance:100,geometry:{coordinates:[null,[121,14]]}}]},{code:'Ok',routes:{0:{distance:100}}}])
   await assert.rejects(fetchWalkingApproach(start,end,{rateLimit:false,fetcher:async()=>({ok:true,json:async()=>data})}),/No walking/);
});
test('HTTP errors, no route, malformed geometry and bad distance reject instead of drawing',async()=>{
 for(const data of [{code:'NoRoute'}, {code:'Ok',routes:[{distance:NaN,geometry:{coordinates:[[121,14],[121,14.001]]}}]}, {code:'Ok',routes:[{distance:10,geometry:{coordinates:[[121,NaN],[121,14.001]]}}]}]) {
  await assert.rejects(fetchWalkingApproach(start,end,{rateLimit:false,fetcher:async()=>({ok:true,json:async()=>data})}),/No walking/);
 }
 await assert.rejects(fetchWalkingApproach(start,end,{rateLimit:false,fetcher:async()=>({ok:false})}),/temporarily unavailable/);
});
test('deadline covers a stalled fetch and stalled response body',async()=>{
 for(const fetcher of [()=>new Promise(()=>{}),async()=>({ok:true,json:()=>new Promise(()=>{})})]) {
  await assert.rejects(fetchWalkingApproach(start,end,{fetcher,rateLimit:false,timeoutMs:10}),/too long/);
 }
});
test('Exit aborts an ongoing road request and rejects late results',async()=>{
 const controller=new AbortController();let requestSignal;
 const request=fetchWalkingApproach(start,end,{rateLimit:false,signal:controller.signal,fetcher:async(_,options)=>{requestSignal=options.signal;return new Promise(()=>{});}});
 controller.abort();await assert.rejects(request,{name:'AbortError'});assert.equal(requestSignal.aborted,true);
 await assert.rejects(fetchWalkingApproach(start,end,{rateLimit:false,signal:controller.signal,fetcher:async()=>assert.fail('Must not fetch')}),{name:'AbortError'});
});
