// Run offline with: node tests/learning.cjs
const assert = require('node:assert/strict');
for (const f of ['coach','flight','explore','sports','player']) require('../ai-game-coach/assets/lab/'+f+'.js');

// Synthetic key presses in the real game physics. These controllers exist only here,
// not in the game or the learning algorithm.
const key=x=>Math.abs(x)<.1 ? 0 : Math.sign(x);
const example={
  bird: ([gate,y,v])=>[key(gate*.56-y-.04*v),0],
  car: ([x,curve,v])=>[key(x+.7*curve-.15*v),0],
  fish: ([x,y])=>[key(x),key(y)],
  keeper: ([d,v])=>[key(d+.45*v),0],
  pong: ([d,v])=>[key(d+.34*v),0],
  rocket: ([x,y,vx,vy])=>[key(x-.74*vx),key(y-.74*vy)]
};
function record(id,seed,target=null,controller=example[id]){
  const run=Player.start(id,{seed,target});
  while(!run.s.done && run.frames.length<run.g.limit) {
    const [a,b]=controller(run.g.sense(run.s)), vertical=id==='bird'||id==='pong';
    const keys=new Set();
    if(a) keys.add(vertical ? (a<0?'ArrowUp':'ArrowDown') : (a<0?'ArrowLeft':'ArrowRight'));
    if(b) keys.add(b<0?'ArrowUp':'ArrowDown');
    Player.step(run,keys);
  }
  assert(run.s.done);
  return Player.finish(run);
}
const mean=values=>values.reduce((s,n)=>s+n,0)/values.length;
const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-10,actual+' != '+expected);
function mse(model,records){
  const axes=['fish','rocket'].includes(model.game)?2:1;
  return mean(records.flatMap(r=>r.frames.map(({obs,action})=>{
    const result=Coach.act(model.weights,obs,model.disabled);
    return mean(action.slice(0,axes).map((a,i)=>(result[i]-a)**2));
  })));
}
for(const id of Coach.names){
  const game=Games[id], team=new Coach.Team(id), initial=team.model();
  const records=[1,2,3,4,5,6].map((seed,i)=>record(id,seed,
    ['keeper','pong'].includes(id) ? game.challenge.aim(180+110*i,118+50*i) : null));
  const original=JSON.stringify(records);
  const result=Coach.imitate(team,records), fitted=team.model();
  assert.equal(JSON.stringify(records),original);
  assert.equal(result.frames,records.reduce((s,r)=>s+r.frames.length,0));
  close(result.before,mse(initial,records));
  close(result.after,mse(fitted,records));
  assert(result.after<result.before);
  assert.equal(fitted.generation,initial.generation);
  assert.deepEqual(team.parents,[fitted.weights]);
  if(!['fish','rocket'].includes(id)) assert.deepEqual(fitted.weights.slice(37),initial.weights.slice(37));
  const replay=w=>records.map(r=>Coach.run(game,w,r.target??r.seed).score);
  assert(mean(replay(fitted.weights))>mean(replay(initial.weights)),id);
  const copy=new Coach.Team(id);
  Coach.imitate(copy,records);
  assert.deepEqual(copy.model(),fitted);

  // Both seed-based and aimed examples enter selection. Practice scores stay separate.
  const exercises=[{target:game.challenge.aim(634,227)}, {seed:933}, {seed:933}];
  const old=team.prepare();
  for(const mode of ['mean','steady']){
    team.objective=mode;
    const lesson=team.prepare(exercises[0].target,exercises);
    assert.equal(lesson.recordCount,3);
    for(const [i,entrant] of lesson.entrants.entries()){
      const scores=exercises.map(e=>Coach.run(game,entrant.w,e.target??e.seed).score);
      const expected=mode==='steady' ? .35*mean(scores)+.65*Math.min(...scores) : mean(scores);
      close(entrant.value,expected);
      assert.equal(entrant.score,old.entrants[i].score);
      assert.equal(entrant.extra,scores[0]);
    }
    assert.deepEqual(team.model(),fitted);
    // A different display target shouldn't affect selection.
    const preview=team.prepare(game.challenge.aim(205,179),exercises);
    assert.deepEqual(preview.ranked.map(x=>x.id),lesson.ranked.map(x=>x.id));
  }
  team.objective='mean';
  const lesson=team.evolve(null,records);
  assert.equal(team.generation,1);
  assert.deepEqual(lesson.before,fitted);
  assert(mean(replay(team.best.w))>=mean(replay(fitted.weights)));
  const next=team.model();
  assert.deepEqual(Coach.parse(JSON.stringify(next),id),next);
  const resumed=new Coach.Team(id,Coach.parse(JSON.stringify(next),id));
  const retrain=Coach.imitate(resumed,records);
  close(retrain.before,mse(next,records));
  assert.equal(resumed.generation,1);
  const legacy={...initial};
  delete legacy.trainingSeed;
  assert.deepEqual(Coach.parse(JSON.stringify(legacy),id),initial);
  const race=Coach.race(next,initial,38);
  assert.deepEqual(race.a,Coach.race(initial,next,38).b);
  assert.throws(()=>team.prepare(null,[{seed:race.seeds[0]}]));
  assert.throws(()=>Coach.imitate(team,[]));
  assert.throws(()=>Coach.imitate(team,[{frames:[{obs:[NaN,0,0,0],action:[0,0]}]}]));
  assert.deepEqual(team.model(),next);
  console.log(game.name, result.frames+' frames, MSE',result.before.toFixed(4),'→',result.after.toFixed(4));
}

// Classroom demo: aim near the right post (or bottom edge) and hold the right (down)
// key for the whole shot. Record a second sample holding the opposite key.
for(const id of ['keeper','pong']){
  const game=Games[id], target=game.challenge.aim(780,id==='keeper'?180:420);
  const good=record(id,1,target,()=>[1,0]), bad=record(id,1,target,()=>[-1,0]);
  assert(good.success && !bad.success);
  const a=new Coach.Team(id), b=new Coach.Team(id);
  const stale=a.prepare(target);
  Coach.imitate(a,[good]);
  Coach.imitate(b,[bad]);
  assert.throws(()=>a.accept(stale));
  assert.equal(Coach.run(game,a.best.w,target).hits,1);
  assert.equal(Coach.run(game,b.best.w,target).hits,0);
  assert(Coach.act(a.best.w,good.frames[0].obs)[0]>0);
  assert(Coach.act(b.best.w,good.frames[0].obs)[0]<0);
}

// A hidden input must have no influence on gradient updates or the reported error.
const a=new Coach.Team('bird'), b=new Coach.Team('bird');
a.disabled=b.disabled=0;
const original=record('bird',8);
const altered=JSON.parse(JSON.stringify(original));
for(const f of altered.frames) f.obs[0]=-f.obs[0];
assert.deepEqual(Coach.imitate(a,[original]),Coach.imitate(b,[altered]));
assert.deepEqual(a.model(),b.model());
for(let i=0;i<30;i+=5)assert.equal(a.best.w[i],a.origin[i]);
console.log('Imitation, selected exercises, masks, old models and contest isolation passed.');
