// Run from the repository root with node tests/player.cjs. No browser or packages needed.
const assert=require('node:assert/strict');
for(const name of ['coach','flight','explore','sports','player']){
  require('../ai-game-coach/assets/lab/'+name+'.js');
}
const idle = new Set();
function arrows(x,y) {
  const pressed=new Set();
  if(x)pressed.add(x<0?'ArrowLeft':'ArrowRight');
  if(y)pressed.add(y<0?'ArrowUp':'ArrowDown');
  return pressed;
}
// Simulated keyboard only. Never pass a hidden aim point to the defender.
function drive({id,s}) {
  const nudge=(v,d)=>Math.abs(v)>d?Math.sign(v):0;
  switch(id){
    case 'bird':return arrows(0,nudge(s.gates[s.passed]-s.y-1.3*s.v,5));
    case 'car':return arrows(nudge(s.road[s.tick+22]-s.x-3*s.v,6),0);
    case 'fish':return arrows(nudge(s.goal.x-s.x,10),nudge(s.goal.y-s.y,10));
    case 'rocket':return arrows(nudge(s.goal.x-s.x-12*s.vx,19),nudge(s.goal.y-s.y-12*s.vy,19));
    case 'keeper':return arrows(nudge(s.ball-s.player-s.speed,.02),0);
    case 'pong':return arrows(0,nudge(s.ball-s.player,.036));
  }
}

function play(id,seed,move,target=null) {
  const run=Player.start(id,{seed,target});
  while(!run.s.done && run.frames.length<run.g.limit){
    const obs=run.g.sense(run.s), n=run.frames.length;
    Player.step(run,move(run));
    assert.equal(run.frames.length,n+1);
    assert.deepEqual(run.frames[n].obs,obs,'Each frame sees only the pre-step state');
  }
  assert(run.s.done);
  const count=run.frames.length;
  Player.step(run,idle);
  assert.equal(run.frames.length,count,'No extra frames after the end');
  const raw=Player.finish(run), record=JSON.parse(JSON.stringify(raw));
  assert.deepEqual(raw,record);
  assert.equal(typeof record.success,'boolean');
  assert(record.detail.length && record.frames.length && record.score>=0 && record.score<=100);
  assert.equal(record.seed,seed);
  // Independent replay using only the exported target / seed and recorded actions.
  const game=Games[id];
  const replay=record.target?game.challenge.create(record.target):game.create(seed);
  for(const {obs,action} of record.frames){
    assert.equal(obs.length,4);
    assert.equal(action.length,2);
    assert([...obs,...action].every(n=>Number.isFinite(n)&&Math.abs(n)<=1));
    assert.deepEqual(obs,game.sense(replay));
    game.step(replay,...action);
  }
  assert.deepEqual(run.s,replay);
  assert.equal(record.score,replay.score);
  return record;
}

for(const id of Coach.names){
  assert(Player.hint(id).length);
  const keys=[new Set(['ArrowRight','ArrowUp']),new Set(['KeyD','KeyW']),new Set(['d','w'])];
  const moves=keys.map(input=>{
    const r=Player.start(id);
    Player.step(r,input);
    return r.frames[0].action;
  });
  assert(moves[0].some(n=>n!==0));
  assert.deepEqual(moves[0],moves[1]);
  assert.deepEqual(moves[0],moves[2]);
  const neutral=Player.start(id);
  Player.step(neutral,new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']));
  assert.deepEqual(neutral.frames[0].action,[0,0]);
  const ball=id==='keeper'||id==='pong';
  const samples=new Set();
  const recordings=[];
  for(let seed=8050;seed<8074;seed++){
    const attempt=play(id,seed,drive);
    if(recordings.length<4)recordings.push(attempt);
    const still=play(id,seed,()=>idle);
    assert.equal(attempt.success,true,id+' failed at seed '+seed);
    assert.equal(still.success,false,id+' idle at '+seed);
    assert(attempt.score>still.score);
    assert.deepEqual(attempt.target,still.target);
    if(ball){
      assert.equal(attempt.frames.length,id==='keeper'?56:36);
      samples.add(JSON.stringify(attempt.target));
    }else assert.equal(attempt.target,null);
  }
  // Training consumes the recorded observations/actions only. Re-test on the
  // same seed or target with the resulting model and the original game rules.
  const team=new Coach.Team(id), snapshot=JSON.stringify(recordings);
  const learning=Coach.imitate(team,recordings);
  assert.equal(JSON.stringify(recordings),snapshot);
  assert(learning.after<learning.before);
  assert.equal(team.generation,0);
  assert.equal(learning.frames,recordings.reduce((n,r)=>n+r.frames.length,0));
  for(const record of recordings){
    const replay=Coach.run(team.game,team.best.w,record.target??record.seed);
    assert(replay.done&&Number.isFinite(replay.score));
    if(ball)assert.deepEqual(replay.target,record.target);
  }
  if(ball){
    assert(samples.size>=12);
    for(const target of [{x:0,y:0},{x:960,y:540},{x:161,y:146},{x:675,y:357}]){
      const trial=play(id,7725,drive,target);
      const expected=Games[id].challenge.aim(target.x,target.y);
      assert.deepEqual(trial.target,expected);
      assert(trial.success);
      assert.equal(play(id,7725,()=>idle,target).success,false);
      assert.deepEqual(trial.frames,play(id,9255,drive,expected).frames);
    }
  }
  console.log(id+': 24 unique seeds, idle and controlled runs, exact replay'+(ball?', same-device two-player shots':''));
}
assert.throws(()=>Player.start('unknown'));
assert.throws(()=>Player.start('keeper',{target:{x:NaN,y:540}}));
console.log('All six keyboard recording and replay checks passed.');
