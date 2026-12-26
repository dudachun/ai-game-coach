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

// One generation, a student's actual exercise, and a disjoint class contest.
for (const id of Coach.names) {
  const team=new Coach.Team(id), game=team.game;
  for (const [x,y] of [[0,0],[480,270],[714,194],[960,540]]) {
    const aim=game.challenge.aim(x,y);
    const prev=team.model(), prior=Coach.race(prev,prev,37);
    const lesson=team.prepare(aim);
    assert.deepEqual(team.model(),prev);
    assert.equal(lesson.entrants.length,16);
    const normal=team.prepare();
    for (const [idx,row] of lesson.entrants.entries()){
      assert.deepEqual(row.w,normal.entrants[idx].w);
      const s=Coach.run(game,row.w,aim,prev.disabled);
      assert(s.done && Number.isFinite(s.score) && s.score>=0 && s.score<=100);
      assert.equal(s.tick,row.ticks);
      assert.equal(row.extra,s.score);
      assert.equal(row.value,.75*normal.entrants[idx].value+.25*s.score);
      assert.deepEqual(row.w,JSON.parse(JSON.stringify(row.w)));
    }
    team.accept(lesson);
    assert.throws(()=>team.accept(lesson));
    assert.equal(team.generation,prev.generation+1);
    assert.equal(lesson.ranked[0].extra,Coach.run(game,team.model().weights,aim).score);
    assert.deepEqual(Coach.race(prev,prev,37),prior);
  }
}
const goalie=new Coach.Team('keeper',null,43), shot=goalie.game.challenge.aim(714,194);
assert.equal(Coach.run(goalie.game,goalie.best.w,shot).hits,0);
goalie.evolve(shot);
assert.equal(Coach.run(goalie.game,goalie.best.w,shot).hits,1);
console.log('All interactive exercises, selection, replay and one-kick example passed.');
