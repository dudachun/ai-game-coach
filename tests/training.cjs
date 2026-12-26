// Offline regression tests. Run with: node tests/training.cjs
const assert = require('node:assert/strict');
for (const f of ['coach','flight','explore','sports']) require('../ai-game-coach/assets/lab/'+f+'.js');
assert.equal(Coach.names.length,6);
for(const id of Coach.names){
  const team=new Coach.Team(id), start=team.model(), game=Games[id];
  for(let seed=1;seed<=24;seed++){
    const state=game.create(seed), rand=GameRng(seed);
    for(let t=0;t<game.limit&&!state.done;t++){
      const info=game.sense(state);
      assert.equal(info.length,4);
      assert(info.every(x=>Number.isFinite(x)&&Math.abs(x)<=1.0001));
      game.step(state,rand()*2-1,rand()*2-1);
      assert(state.score>=0&&state.score<=100.0001&&Number.isFinite(state.fitness));
    }
    assert(state.done);
  }
  for(let i=0;i<10;i++)team.evolve();
  const model=team.model(), m=Coach.race(model,start,8);
  assert(m.avgA>m.avgB,id);
  assert(m.seeds.every(s=>!Coach.syllabus.includes(s)));
  const json=JSON.stringify(model),read=Coach.parse(json,id);
  assert.deepEqual(read,model);
  assert.deepEqual(Coach.race(read,start,8),m);
  assert.deepEqual(Coach.race(start,read,8).b,m.a);
  assert.equal(Coach.race(model,read,1).avgA,Coach.race(model,read,1).avgB);
  assert.throws(()=>Coach.race(read,start,0));
  assert.throws(()=>Coach.parse(json,id==='bird'?'car':'bird'));
  for(const bad of [{weights:[1]},{disabled:4},{format:'other'},{trainingSeed:0},{weights:Array(44).fill('1')}]){
    assert.throws(()=>Coach.parse(JSON.stringify({...model,...bad}),id));
  }
  const loaded=new Coach.Team(id,read);
  assert.equal(loaded.best.score,team.best.score);
  loaded.evolve();assert.equal(loaded.generation,11);
  console.log(game.name, m.avgB, '→', m.avgA);
}
