// Run with node tests/session.cjs. All times are active milliseconds.
const assert=require('node:assert/strict');
for (const f of ['coach','flight','explore','sports','player','session'])
  require('../ai-game-coach/assets/lab/'+f+'.js');
const {LIFE,STAGE,Round}=ClassRound;
assert.equal(LIFE,180000);
assert.equal(STAGE,60000);
const input=new Set(['ArrowUp','ArrowLeft']);
for (const id of Coach.names){
  const team=new Coach.Team(id);
  const start=team.model(), clips=[];
  const human=new Round(team,'hand',{onSegment:r=>clips.push(r)});
  for (let n=1;n<=3;n++){
    human.advance(STAGE-1,input);
    assert.equal(human.level,n);
    assert.equal(human.done,false);
    human.advance(1,input);
    assert(clips.filter(r=>r.level===n).length>1);
  }
  assert(human.done&&human.elapsed===LIFE);
  assert.equal(human.moves,clips.reduce((sum,r)=>sum+r.frames.length,0));
  assert.deepEqual(team.model(),start);
  Coach.imitate(team,clips.slice(0,2));
  const afterCopy=team.model();
  assert.notDeepEqual(afterCopy.weights,start.weights);
  const levels=[];
  const auto=new Round(team,'auto',{onGeneration:lesson=>{
    assert.equal(lesson.recordCount,3);
    levels.push(auto.level);
  }});
  assert.deepEqual(auto.wave.lesson.before,afterCopy);
  auto.advance(9999);
  assert.equal(team.generation,0);
  assert.equal(auto.wave.part,3);
  auto.advance(1);
  assert.equal(team.generation,1);
  for(let ms=10000;ms<LIFE;ms+=773)auto.advance(773);
  assert(auto.done&&auto.elapsed===LIFE);
  assert.deepEqual(levels,Array.from({length:18},(_,n)=>1+Math.floor(n/6)));
  assert.equal(team.generation,18);
  const trained=team.model();
  const interrupted=new Round(team,'auto');
  interrupted.advance(9800);interrupted.end();interrupted.advance(5000);
  assert.deepEqual(team.model(),trained);
  const stopped=new Round(team,'hand');
  stopped.advance(300,input);stopped.end();stopped.end();
  assert.equal(stopped.results.length,1);
  assert(stopped.results[0].partial);
  const duel=new Round(team,'duel');
  duel.advance(LIFE,input);
  assert(duel.results.length&&duel.results.every(r=>!r.partial));
  assert.deepEqual(team.model(),trained);
  console.log(id,clips.length,'clips, 3 stages, 18 generations, early stop and duel OK');
}
