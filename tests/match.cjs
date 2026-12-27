// Offline, deterministic end-of-match checks for both keyboard lanes and AI.
const assert=require('node:assert/strict');
for(const f of ['coach','flight','explore','sports','player','match'])
  require('../ai-game-coach/assets/lab/'+f+'.js');
const {Match}=GameMatch, steer=require('./steer.cjs'), idle=new Set();
function end(m,winner){
  assert.equal(m.result?.winner,winner,m.id+' '+JSON.stringify(m.result));
  assert.equal(m.left.s.tick,m.right.s.tick);
  const snapshot=JSON.stringify([m.left.s,m.right.s,m.result,m.number]);
  m.advance(180000,new Set(['ArrowRight']),new Set(['ArrowUp']));
  assert.equal(JSON.stringify([m.left.s,m.right.s,m.result,m.number]),snapshot);
}
for(const id of Coach.names){
  const timed=id==='fish'||id==='rocket';
  for(let seed=100;seed<116;seed++){
    for(const side of [0,1,2]){
      const m=new Match(id,null,seed);
      assert.deepEqual(m.left.s,m.right.s);
      assert.notStrictEqual(m.left.s,m.right.s);
      for(let frame=1;frame<=m.game.limit&&!m.result;frame++){
        m.step(side===1?steer(m.left):idle,side===2?steer(m.right):idle);
        // As soon as either side succeeds in a sprint, or fails a survival
        // challenge, both screens must stop on that exact frame.
        const done=m.left.s.done||m.right.s.done;
        assert.equal(Boolean(m.result),done);
      }
      end(m,side);
      if(timed&&side)assert(m.left.s.tick<m.game.limit);
    }
    if(!timed){
      const m=new Match(id,null,seed);
      for(let n=1;n<=3;n++){
        assert.equal(m.level,n);
        assert.deepEqual(m.left.s,m.right.s);
        for(let k=0;k<m.game.limit&&!m.gap&&!m.result;k++)m.step(steer(m.left),steer(m.right));
        assert(!m.result&&m.gap>0);
        m.advance(m.gap,idle,idle);
        assert.equal(m.number,n+1);
      }
      for(let k=0;k<m.game.limit&&!m.result;k++)m.step(steer(m.left),idle);
      end(m,1);
    }
    const t=new Coach.Team(id), saved=t.model(), m=new Match(id,saved,seed);
    // A forced constant action makes the AI leave the track or miss the goal.
    const stationary={...saved,weights:Array(44).fill(0)};
    const easy=new Match(id,stationary,seed);
    for(let k=0;k<easy.game.limit&&!easy.result;k++)easy.step(steer(easy.left),idle);
    end(easy,1);
    m.advance(20000,idle,idle);
    assert(m.result);
    assert.deepEqual(t.model(),saved);
    assert.equal(m.left.frames.length+m.right.frames.length,0);
  }
  console.log(id,'16 seeds, both winners, draws, human vs AI, instant stop and isolation OK');
}
