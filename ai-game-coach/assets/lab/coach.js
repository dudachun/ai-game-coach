// Local, deterministic neuroevolution. A student's model contains 44 numbers,
// never code, training scores, recorded controls, or names.
(() => {
  'use strict';
  globalThis.Games = Object.create(null);
  globalThis.GameRng = seed => {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const syllabus = [731, 2671, 4057];
  const names = ['bird','car','fish','keeper','rocket','pong'];
  const version = 'ai-game-coach/1';
  const clamp = x => Math.max(-5,Math.min(5,x));
  const createBrain = random => Array.from({length:44}, () => random()*2-1);
  const initial = (id,seed=id==='keeper'?45:id==='pong'?146:43) => createBrain(GameRng(seed+names.indexOf(id)*117));
  const avg = vals => vals.reduce((sum, v) => sum+v, 0) / vals.length;
  // 4 observations -> 6 hidden units -> 2 outputs. One-axis games use output 0.
  function act(w, obs, disabled=-1, trace=null) {
    const x0 = disabled===0?0:obs[0], x1 = disabled===1?0:obs[1];
    const x2 = disabled===2?0:obs[2], x3 = disabled===3?0:obs[3];
    let a=w[36], b=w[43];
    for (let i=0; i<6; i++) {
      const j=i*5, h=Math.tanh(x0*w[j]+x1*w[j+1]+x2*w[j+2]+x3*w[j+3]+w[j+4]);
      a+=w[30+i]*h; b+=w[37+i]*h;
      if (trace) trace[i]=h;
    }
    return [Math.tanh(a),Math.tanh(b)];
  }
  function run(game, w, seed, disabled=-1) {
    const s=typeof seed==="object"?game.challenge.create(seed):game.create(seed);
    for (let t=0; !s.done && t<game.limit; t++) {
      const out=act(w,game.sense(s),disabled);
      game.step(s,out[0],out[1]);
    }
    return s;
  }
  function rank(game, w, disabled, objective) {
    const runs=syllabus.map(seed=>run(game,w,seed,disabled));
    const scores=runs.map(s=>s.score), fitness=runs.map(s=>s.fitness);
    const mean=avg(fitness);
    return {w, score:avg(scores), value:objective==='steady' ? .35*mean+.65*Math.min(...fitness) : mean};
  }
  // Selection happens only on the three practice tracks. Test tracks never
  // affect parent selection. Keep the best two unchanged in the next generation.
  class Team {
    constructor(id, model, seed=43) {
      this.id=id;
      this.game=Games[id];
      this.seed=model?.trainingSeed??seed;
      this.generation=model?.generation??0;
      this.disabled=model?.disabled??-1;
      this.count=16;
      this.rate=0.25;
      this.objective='mean';
      this.origin=initial(id);
      this.resetPool(model?.weights??this.origin);
    }
    resetPool(weights) {
      this.best=rank(this.game,weights,this.disabled,this.objective);
      this.parents=[weights];
      this.history=[this.best.score];
      this.fresh=true;
    }
    // A lesson can pause between forming a population and keeping the winners.
    // No generation or parent changes until accept() is called.
    prepare(target=null) {
      const rng=GameRng(Math.imul(this.generation+1,2354157)+this.seed);
      const group=this.parents.slice(0,2).map(w=>({w,kind:'保留',diff:[]}));
      const beginners=Math.max(1,Math.floor(this.count*(this.fresh ? .25 : .08)));
      for(let i=0;i<beginners;i++)group.push({w:createBrain(rng),kind:'新手',diff:[]});
      while(group.length<this.count){
        const base=this.parents[Math.floor(rng()*this.parents.length)], scale=.13+.68*rng();
        const w=base.map(x=>rng()<this.rate?clamp(x+scale*(rng()*2-1)):x);
        const diff=w.flatMap((v,k)=>v===base[k]?[]:[k]);
        group.push({w,kind:'后代',diff,base});
      }
      const entrants=group.map(({w,kind,diff,base},i)=>{
        const result=rank(this.game,w,this.disabled,this.objective);
        const exercise=target?run(this.game,w,target,this.disabled):null;
        const extra=exercise?.score??null;
        if(target)result.value=.75*result.value+.25*extra;
        return {...result,kind,diff,base,id:i+1,extra,ticks:exercise?.tick??0};
      });
      const ranked=entrants.slice().sort((a,b)=>b.value-a.value || b.score-a.score);
      return {before:this.model(),entrants,ranked,target,keep:Math.max(3,Math.floor(this.count/6))};
    }
    accept(lesson) {
      if(lesson.before.generation!==this.generation||lesson.before.game!==this.id)throw Error('这代训练已结束');
      this.generation++;
      this.fresh=false;
      this.best=lesson.ranked[0];
      this.parents=lesson.ranked.slice(0,lesson.keep).map(p=>p.w);
      this.history.push(this.best.score);
      if(this.history.length>100)this.history.shift();
    }
    evolve(target=null) {
      const lesson=this.prepare(target);
      this.accept(lesson);
      return lesson;
    }
    model(){
      return {format:version,game:this.id,trainingSeed:this.seed,generation:this.generation,disabled:this.disabled,weights:this.best.w.slice()};
    }
  }
  function parse(raw, id){
    let m;
    try {m=JSON.parse(raw)} catch {throw Error('读不懂这个文件，请选训练营导出的 JSON。')}
    if(!m||m.format!==version||!names.includes(m.game))throw Error('请使用第八课训练营导出的模型文件。');
    if(m.game!==id)throw Error('这是'+Games[m.game].name+'的模型。请选择同一项目的模型。');
    if((m.trainingSeed!==undefined&&(!Number.isInteger(m.trainingSeed)||m.trainingSeed<1||m.trainingSeed>9999))||
      !Number.isSafeInteger(m.generation)||m.generation<0||m.generation>10000000||
      !Number.isInteger(m.disabled)||m.disabled< -1||m.disabled>3||
      !Array.isArray(m.weights)||m.weights.length!==44||
      !m.weights.every(x=>Number.isFinite(x)&&Math.abs(x)<=5))throw Error('模型数据不完整，请重新导出。');
    return {format:version,game:id,trainingSeed:m.trainingSeed??43,generation:m.generation,disabled:m.disabled,weights:m.weights};
  }
  function race(left,right,code){
    const game=Games[left.game];
    if(right.game!==left.game || !Number.isInteger(code) || code<1 || code>9999)throw Error('请选择同一个项目，赛题号为 1 到 9999。');
    // Disjoint blocks of five held-out seeds; same seed and physics for both.
    const seeds=Array.from({length:5},(_,i)=>100000+code*5+i);
    const judge=m=>seeds.map(seed=> Math.round(100*run(game,m.weights,seed,m.disabled).score)/100);
    const a=judge(left), b=judge(right);
    return {seeds,a,b,avgA:Math.round(avg(a)*100)/100,avgB:Math.round(avg(b)*100)/100};
  }
  globalThis.Coach={Team,act,run,race,initial,parse,names,syllabus,version};
})();
