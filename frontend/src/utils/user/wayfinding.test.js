import test from 'node:test';
import assert from 'node:assert/strict';
import { combineWalkingRoutes, distinctRoute, routeCalloutPoint } from './wayfinding.js';

const start=[14,121], entrance=[14.001,121], pinEndpoint=[14.0012,121];
const cemetery={points:[entrance,pinEndpoint],distance:22,startGap:0,endGap:2};
const internal={main:cemetery,alternative:{...cemetery,points:[entrance,[14.001,121.0001],[14.0012,121.0001],pinEndpoint],distance:45}};
const road={points:[start,entrance],distance:112,alternative:{points:[start,[14,121.001],[14.001,121.001],entrance],distance:330}};

test('road alternatives get complete start-to-grave paths with independent total distances',()=>{
 const result=combineWalkingRoutes(internal,road);
 assert.equal(result.main.distance,134);assert.equal(result.alternative.distance,352);
 assert.equal(result.alternativeScope,'road');
 assert.deepEqual(result.main.segments,[road.points,cemetery.points]);
 assert.deepEqual(result.alternative.segments,[road.alternative.points,cemetery.points]);
 assert.deepEqual(result.main.points.at(-1),pinEndpoint);
 assert.deepEqual(result.alternative.points.at(-1),pinEndpoint);
 assert.equal(result.alternative.endGap,2);
 assert.deepEqual(result.alternative.labelPoints,road.alternative.points);
});

test('when no alternate road is returned, an existing cemetery alternative can still be shown',()=>{
 const result=combineWalkingRoutes(internal,{points:road.points,distance:112});
 assert.equal(result.alternativeScope,'cemetery');
 assert.equal(result.alternative.distance,157);
 assert.deepEqual(result.alternative.segments,[road.points,internal.alternative.points]);
 assert.deepEqual(result.alternative.labelPoints,internal.alternative.points);
});

test('inside-only navigation keeps the existing routes, and a single road stays a single option',()=>{
 const result=combineWalkingRoutes(internal);
 assert.equal(result.main.distance,22);assert.equal(result.main.external,false);
 assert.equal(result.alternative.distance,45);
 const single=combineWalkingRoutes({main:cemetery,alternative:null},{points:road.points,distance:112});
 assert.equal(single.alternative,null);assert.equal(single.alternativeScope,null);
});

test('callouts sit on distinct route segments and shared geometry is not an alternate road',()=>{
 assert.equal(distinctRoute(road.alternative.points,road.points),true);
 assert.equal(distinctRoute([start,[14.0005,121],entrance],road.points),false);
 const label=routeCalloutPoint(road.alternative.points,road.points);
 assert.equal(label[1],121.001);
 const midpoint=routeCalloutPoint(road.points);
 assert.ok(Math.abs(midpoint[0]-14.0005)<1e-10);assert.equal(midpoint[1],121);
 assert.equal(routeCalloutPoint([]),null);
});
