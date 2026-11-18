import test from 'node:test';
import assert from 'node:assert/strict';
import {activePublicPaths,buildWalkingGraph,walkingPath,walkingRouteOptions,insideCemetery,assessRoutePosition,distanceMeters} from './pedestrianRouting.js';
const line=(coordinates,properties={},id)=>({type:'Feature',id,properties,geometry:{type:'LineString',coordinates}});
const horizontal=line([[121,14],[121.002,14]]);
const vertical=line([[121.001,13.999],[121.001,14.001]]);

test('a position inside a cemetery is not sent back to its gate based on distance',()=>{
 const graph=buildWalkingGraph([horizontal,vertical]);
 const polygon={type:'Polygon',coordinates:[[[121,13.999],[121.002,13.999],[121.002,14.001],[121,14.001],[121,13.999]]]};
 assert.equal(insideCemetery([14.0006,121.0015],[polygon],graph),true);
 assert.equal(insideCemetery([14.01,121.01],[polygon],graph),false);
 assert.equal(insideCemetery([14,121.001],[],graph),true);
});
test('closed boundary lines and polygon holes are respected',()=>{
 const outer=[[121,14],[121.01,14],[121.01,14.01],[121,14.01],[121,14]];
 const inner=[[121.004,14.004],[121.006,14.004],[121.006,14.006],[121.004,14.006],[121.004,14.004]];
 const graph=buildWalkingGraph([]);
 assert.equal(insideCemetery([14.005,121.005],[{type:'LineString',coordinates:outer}],graph),true);
 assert.equal(insideCemetery([14.005,121.005],[{type:'Polygon',coordinates:[outer,inner]}],graph),false);
});
test('routing follows real crossings and ends on the walkway, without a grave shortcut',()=>{
 const graph=buildWalkingGraph([horizontal,vertical]);
 const route=walkingPath(graph,[14,121],[14.0005,121.00104]);
 assert.ok(route.points.some(p=>distanceMeters(p,[14,121.001])<1));
 assert.ok(route.distance>150&&route.distance<180);
 assert.ok(route.endGap>3&&route.endGap<5);
 assert.equal(route.points.at(-1)[1],121.001);
 assert.deepEqual(walkingPath(graph,[14,121.0002],[14,121.0004]).points,[[14,121.0002],[14,121.0004]]);
});
test('empty, disconnected or distant paths never produce straight-line directions',()=>{
 assert.throws(()=>walkingPath(buildWalkingGraph([]),[14,121],[14,121.001]),/No mapped/);
 const graph=buildWalkingGraph([horizontal,line([[121,14.00003],[121.002,14.00003]])]);
 assert.throws(()=>walkingPath(graph,[14,121],[14.00003,121.002]),/not connected/);
 assert.throws(()=>walkingPath(graph,[15,121],[14,121.002]),/position is too far/);
 assert.throws(()=>walkingPath(graph,[14,121],[15,121]),/grave is not close/);
});
test('sub-metre survey gaps connect but multi-metre gaps do not',()=>{
 const a=line([[121,14],[121.001,14]]), b=line([[121.001005,14],[121.002,14]]);
 assert.doesNotThrow(()=>walkingPath(buildWalkingGraph([a,b]),[14,121],[14,121.002]));
 const c=line([[121.00103,14],[121.002,14]]);
 assert.throws(()=>walkingPath(buildWalkingGraph([a,c]),[14,121],[14,121.002]),/not connected/);
});

test('a grave near a junction uses the shorter adjacent approach instead of a left detour',()=>{
 const main=line([[121,14],[121.001,14]]);
 const left=line([[121.001,14],[121.001,14.00015]]);
 const graph=buildWalkingGraph([main,left]);
 const pin=[14.00004,121.000975];
 const route=walkingPath(graph,[14,121.0002],pin);
 assert.ok(route.points.every(point=>Math.abs(point[0]-14)<1e-10));
 assert.ok(distanceMeters(route.points.at(-1),[14,121.000975])<.01);
 assert.ok(route.endGap>4&&route.endGap<5);
 const detour=distanceMeters([14,121.0002],[14,121.001])+distanceMeters([14,121.001],[pin[0],121.001])+distanceMeters([pin[0],121.001],pin);
 assert.ok(route.distance+route.endGap<detour-3);
});

test('a destination already on a branch still follows that branch to its exact point',()=>{
 const graph=buildWalkingGraph([horizontal,vertical]);
 const pin=[14.0005,121.001];
 const route=walkingPath(graph,[14,121.0002],pin);
 assert.ok(distanceMeters(route.points.at(-1),pin)<.01);
 assert.ok(route.endGap<.01);
 assert.ok(route.points.some(point=>distanceMeters(point,[14,121.001])<.01));
});

test('a short final approach cannot bridge disconnected parallel walkways',()=>{
 const graph=buildWalkingGraph([horizontal,line([[121,14.00002],[121.002,14.00002]])]);
 assert.throws(()=>walkingPath(graph,[14,121.0002],[14.000015,121.001]),/not connected/);
});

test('neighboring approach selection respects the caller final-gap limit',()=>{
 const graph=buildWalkingGraph([line([[121,14],[121.001,14]]),line([[121.001,14],[121.001,14.00015]])]);
 const pin=[14.00004,121.000975];
 const route=walkingPath(graph,[14,121.0002],pin,25,3);
 assert.ok(route.endGap<=3);
 assert.ok(route.points.at(-1)[0]>14);
});

test('nearby parallel walkways keep their mapped connection instead of taking a cross-row shortcut',()=>{
 const graph=buildWalkingGraph([
  line([[121,14],[121.001,14]]),
  line([[121.001,14],[121.001,14.00002]]),
  line([[121.001,14.00002],[121,14.00002]]),
 ]);
 const route=walkingPath(graph,[14,121.0002],[14.000015,121.0002]);
 assert.ok(route.points.some(point=>Math.abs(point[1]-121.001)<1e-10));
 assert.ok(route.endGap<1);
 assert.ok(route.distance>160);
});
test('path replacements and inactive aliases suppress legacy paths for both cemeteries',()=>{
 const saved=[line([[121,14],[121.003,14]],{description:'[legacy-path:old-0]',cemetery_code:'old',is_active:false}),line([[121,14],[121.002,14]],{description:'[legacy-path:new-path1]',cemetery_code:'new',is_active:true})];
 assert.deepEqual(activePublicPaths([horizontal],saved,'old'),[]);
 const modern=line([[121,14],[121.001,14]],{name:'path'},'path1');
 assert.deepEqual(activePublicPaths([modern],saved,'new'),[saved[1]]);
 assert.deepEqual(activePublicPaths([line([[121,14],[121.001,14]],{name:'boundary'})],[],'new'),[]);
});
test('GPS fixes require valid fresh coordinates; coarse accuracy permits preview but not following',()=>{
 const position={coords:{latitude:14,longitude:121,accuracy:10},timestamp:100000};
 assert.equal(assessRoutePosition(position,105000).ok,true);
 assert.equal(assessRoutePosition(position,105000).precise,true);
 const approximate=assessRoutePosition({...position,coords:{...position.coords,accuracy:209}},105000);
 assert.equal(approximate.ok,true);
 assert.equal(approximate.precise,false);
 assert.deepEqual(approximate.coords,[14,121]);
 assert.equal(assessRoutePosition({...position,coords:{...position.coords,accuracy:NaN}},105000).ok,false);
 assert.equal(assessRoutePosition({...position,coords:{...position.coords,latitude:NaN}},105000).ok,false);
 assert.equal(assessRoutePosition({...position,timestamp:1},105000).ok,false);
 assert.equal(assessRoutePosition({...position,timestamp:200000},105000).ok,false);
 assert.equal(assessRoutePosition(position,130000).ok,true);
 assert.equal(assessRoutePosition(position,160001).ok,false);
});

const loop = () => buildWalkingGraph([
 line([[121,14],[121.001,14]]), line([[121.001,14],[121.001,14.001]]),
 line([[121.001,14.001],[121,14.001]]), line([[121,14.001],[121,14]]),
]);

test('a mapped loop offers two distinct routes with the same projected start and destination',()=>{
 const graph=loop(), snapshot=JSON.stringify(graph);
 const options=walkingRouteOptions(graph,[14,121.0002],[14.001,121.0007]);
 assert.ok(options.alternative);
 assert.deepEqual(options.main,walkingPath(graph,[14,121.0002],[14.001,121.0007]));
 assert.ok(options.alternative.distance>=options.main.distance-.01);
 assert.deepEqual(options.alternative.points[0],options.main.points[0]);
 assert.deepEqual(options.alternative.points.at(-1),options.main.points.at(-1));
 assert.equal(new Set(options.alternative.points.map(p=>p.join(','))).size,options.alternative.points.length);
 assert.ok(options.alternative.points.some(p=>Math.abs(p[1]-121.001)<1e-9));
 assert.ok(options.main.points.some(p=>Math.abs(p[1]-121)<1e-9));
 for(const route of [options.main,options.alternative])for(let i=1;i<route.points.length;i++){
   const [a,b]=[route.points[i-1],route.points[i]];
   assert.ok(Math.abs(a[0]-b[0])<1e-9||Math.abs(a[1]-b[1])<1e-9,'Route must follow a side of the mapped square');
 }
 assert.equal(JSON.stringify(graph),snapshot);
});

test('a single path and a zero-distance route never manufacture an optional loop',()=>{
 assert.equal(walkingRouteOptions(buildWalkingGraph([horizontal]),[14,121.0002],[14,121.0018]).alternative,null);
 assert.equal(walkingRouteOptions(loop(),[14,121],[14,121]).alternative,null);
});

test('the optional route keeps the off-path grave approach separate and uses the chosen endpoint',()=>{
 const options=walkingRouteOptions(loop(),[14,121.0002],[14.00102,121.0007]);
 assert.ok(options.alternative);
 assert.deepEqual(options.alternative.points.at(-1),options.main.points.at(-1));
 assert.equal(options.alternative.endGap,options.main.endGap);
 assert.ok(options.alternative.endGap>2);
 assert.ok(options.alternative.points.every(p=>p[0]<=14.001));
});

test('closed walkway replacements remove the optional route instead of drawing through them',()=>{
 const features=[horizontal,line([[121.002,14],[121.002,14.001]]),line([[121.002,14.001],[121,14.001]]),line([[121,14.001],[121,14]])];
 const saved=[line([[121,14.001],[121,14]],{description:'[legacy-path:old-3]',cemetery_code:'old',is_active:false})];
 const graph=buildWalkingGraph(activePublicPaths(features,saved,'old'));
 assert.equal(walkingRouteOptions(graph,[14,121.0002],[14.001,121.0018]).alternative,null);
});

test('virtual endpoints on one edge do not create a fake second path through that same edge',()=>{
 const options=walkingRouteOptions(loop(),[14,121.0002],[14,121.0003]);
 // The only other route circles the entire cemetery for a ten-metre trip.
 assert.equal(options.alternative,null);
 assert.deepEqual(options.main.points,[[14,121.0002],[14,121.0003]]);
});
