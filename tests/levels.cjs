// Run offline with node tests/levels.cjs. The animated clock belongs to session.js.
// Here a finished "turn" is one route, search, docking, shot or serve within a stage.
const assert=require('node:assert/strict');
for (const f of ['coach','flight','explore','sports','player'])
  require('../ai-game-coach/assets/lab/'+f+'.js');

const levels=[1,2,3];
const idle=new Set();
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b);
const bounded=n=>Number.isFinite(n)&&n>=-1&&n<=1;
const at=(id,level,seed=9621,target=null)=>Player.start(id,{level,seed,target});
// Check playability with only four normal direction keys, never perfect actions.
function steer(run){
  const {s,id}=run;
  const axis=(value,margin)=>Math.abs(value)>margin?Math.sign(value):0;
  let x=0,y=0;
  if(id==='bird')y=axis(s.gates[s.passed]-s.y-1.3*s.v,5);
  if(id==='car')x=axis(s.road[s.tick+22]-s.x-3*s.v,6);
  if(id==='keeper')x=axis(s.ball-s.player-s.speed,.02);
  if(id==='pong')y=axis(s.ball-s.player,.036);
  if(id==='fish'||id==='rocket'){
    const brake=id==='rocket'?12:0;
    x=axis(s.goal.x-s.x-brake*s.vx,14);
    y=axis(s.goal.y-s.y-brake*s.vy,14);
  }
  const keys=new Set();
  if(x)keys.add(x<0?'ArrowLeft':'ArrowRight');
  if(y)keys.add(y<0?'ArrowUp':'ArrowDown');
  return keys;
}
function runTurn(run,controller=steer){
  while(!run.s.done && run.frames.length<run.g.limit)Player.step(run,controller(run));
  assert(run.s.done);
  const row=Player.finish(run);
  assert.equal(row.level,run.level);
  assert(row.score>=0&&row.score<=100);
  for(const f of row.frames){
    assert(f.obs.every(bounded)&&f.action.every(bounded),'Training observations and actions must stay normalized');
  }
  return row;
}
for(const id of Coach.names){
  const ball=id==='keeper'||id==='pong';
  const meta=levels.map(n=>Player.level(id,n));
  assert.equal(new Set(meta.map(l=>l.name)).size,3);
  assert(meta.every(t=>t.hint.length&&t.fps>0));
  assert(meta[0].fps<meta[1].fps && meta[1].fps<meta[2].fps);
  for(const level of levels){
    const rows=[];
    for(let seed=9621;seed<9637;seed++){
      const run=at(id,level,seed), row=runTurn(run);
      if(ball)assert.equal(row.target.level,level);
      else {
        assert(row.seed>=200000 && Number.isSafeInteger(row.seed));
        assert.equal(row.target,null);
      }
      const replay=Player.start(id,JSON.parse(JSON.stringify(row)));
      assert.equal(replay.seed,row.seed,'Replaying cannot double-encode a level');
      assert.deepEqual(replay.target,row.target);
      for(const frame of row.frames){
        assert.deepEqual(run.g.sense(replay.s),frame.obs);
        run.g.step(replay.s,...frame.action);
      }
      assert.deepEqual(replay.s,run.s);
      assert(row.success,id+' level '+level+', seed '+seed);
      const still=runTurn(at(id,level,seed),()=>idle);
      assert(!still.success&&still.score<row.score,'An idle player should not win a whole task');
      rows.push(row);
    }
    // Reconstruct the exact level and score from the abbreviated exercise used for selection.
    const team=new Coach.Team(id);
    team.count=8;
    const lesson=team.prepare(rows.at(-1).target,rows);
    for(const e of lesson.entrants){
      const scores=rows.map(row=>Coach.run(team.game,e.w,row.target??row.seed).score);
      near(e.value,scores.reduce((a,b)=>a+b,0)/scores.length);
    }
    team.accept(lesson);
    const result=Coach.imitate(team,rows.slice(0,3));
    assert(result.after<result.before);
    assert.equal(team.generation,1);
    const model=team.model(), restored=Coach.parse(JSON.stringify(model),id);
    assert.deepEqual(Coach.race(model,restored,212).a,Coach.race(model,restored,212).b);
  }
  console.log(id+': 3 levels × 16 seeds, controls, exact replay, selection, imitation, model interchange');
}

// Difficulty changes the game physics and drawing geometry, not only the clock.
for(const [id,key] of [['bird','gap'],['car','halfRoad'],['fish','bite'],['rocket','radius'],['rocket','safeSpeed']]){
  const values=levels.map(n=>at(id,n).s[key]);
  assert(values[0]>values[1]&&values[1]>values[2],id+' '+key);
}
for(const n of levels){
  const fish=at('fish',n);
  const initial={...fish.s.goal};
  for(let t=0;t<18;t++)Player.step(fish,idle);
  assert.equal(initial.x!==fish.s.goal.x,n===3);
  for(const id of ['keeper','pong']){
    for(const target of [{x:170,y:110},{x:450,y:240},{x:780,y:398}]){
      const run=at(id,n,8670,target), point=Games[id].challenge.aim(target.x,target.y);
      assert.deepEqual(run.target,{...point,level:n});
      const keeper=id==='keeper';
      const end=keeper?(point.x-480)/311:(point.y-258)/178;
      const halfway=keeper?28:18;
      for(let i=0;i<halfway;i++)Player.step(run,idle);
      if(n===3)assert(Math.abs(run.s.ball-end/2)>.1,'Last stage adds a real bend or bounce');
      else near(run.s.ball,end/2);
      runTurn(run,()=>idle);
      near(run.s.ball,end);
    }
  }
}
assert.throws(()=>at('bird',-1));
assert.throws(()=>at('fish',4));
assert.throws(()=>Player.level('car',5));
console.log('All 18 stages kept difficulty, aimed endpoints and replay data.');
