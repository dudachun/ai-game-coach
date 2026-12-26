// Local behaviour cloning and deterministic neuroevolution. A model contains 44 weights,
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
  // 只把示范里的「当时看见了什么 → 按了什么」送进网络。
  // 不看最终成绩、落点或未来的动作。学生自己选哪些示范值得学。
  function imitate(team, records) {
    const axes = team.id==='fish' || team.id==='rocket' ? 2 : 1;
    const samples = records.flatMap(r=>r.frames);
    if (!samples.length) throw Error('先玩一局，再勾选要模仿的示范。');
    for (const f of samples) {
      if (!Array.isArray(f?.obs) || f.obs.length!==4 || !f.obs.every(Number.isFinite) ||
          !Array.isArray(f.action) || f.action.length<axes ||
          !f.action.slice(0,axes).every(x=>Number.isFinite(x) && Math.abs(x)<=1))
        throw Error('这段示范缺少观察或动作，请重新玩一局。');
    }
    const w=team.best.w.slice(), disabled=team.disabled;
    // 对学生展示全部已选帧的动作均方误差，不把没用到的输出算进去。
    function error() {
      let sum=0;
      for (const {obs,action} of samples) {
        const guess=act(w,obs,disabled);
        for (let i=0;i<axes;i++) sum+=(guess[i]-action[i])**2;
      }
      return sum/(axes*samples.length);
    }
    const before=error();
    let best=w.slice(), after=before;
    const grad=new Float64Array(44), m=new Float64Array(44), v=new Float64Array(44);
    const hidden=new Float64Array(6);
    // 映射到 [0,1] 后用交叉熵，关于 tanh 前输入的导数正好是预测值减示范值。
    // 这样即使旧模型很自信地选错了方向，梯度也不会因为输出饱和而消失。
    function backward({obs,action}) {
      const guess=act(w,obs,disabled,hidden);
      const da=guess[0]-action[0], db=axes===2 ? guess[1]-action[1] : 0;
      grad[36]+=da; grad[43]+=db;
      for(let i=0;i<6;i++) {
        const h=hidden[i], d=(da*w[30+i]+db*w[37+i])*(1-h*h);
        grad[30+i]+=da*h; grad[37+i]+=db*h;
        for(let j=0;j<4;j++) if(j!==disabled) grad[i*5+j]+=d*obs[j];
        grad[i*5+4]+=d;
      }
    }
    // 小批次 Adam。固定打乱顺序，便于同一模型和同一份示范重复实验。
    const random=GameRng(team.seed), batch=Math.min(64,samples.length);
    let cursor=0;
    for(let step=1;step<=320 && after>1e-6;step++) {
      grad.fill(0);
      for(let k=0;k<batch;k++) {
        if(cursor===0 && samples.length>batch) {
          for(let j=samples.length-1;j>0;j--) {
            const r=Math.floor(random()*(j+1));
            [samples[j],samples[r]]=[samples[r],samples[j]];
          }
        }
        backward(samples[cursor]);
        cursor=(cursor+1)%samples.length;
      }
      const alpha=.045*(1-.85*step/320)*Math.sqrt(1-.999**step)/(1-.9**step);
      for(let j=0;j<w.length;j++) {
        const g=grad[j]/batch;
        m[j]=.9*m[j]+.1*g;
        v[j]=.999*v[j]+.001*g*g;
        w[j]=clamp(w[j]-alpha*m[j]/(Math.sqrt(v[j])+1e-8));
      }
      if(step%16===0) {
        const mse=error();
        if(mse<after) {best=w.slice();after=mse}
      }
    }
    // 从学到的模型继续进化。模仿本身不增加代数，也不保留旧的候选模型。
    team.resetPool(best);
    return {before,after,frames:samples.length};
  }
  function run(game, w, seed, disabled=-1) {
    const s=typeof seed==="object"?game.challenge.create(seed):game.create(seed);
    for (let t=0; !s.done && t<game.limit; t++) {
      const out=act(w,game.sense(s),disabled);
      game.step(s,out[0],out[1]);
    }
    return s;
  }
  function aggregate(values,objective) {
    const mean=avg(values);
    return objective==='steady' ? .35*mean+.65*Math.min(...values) : mean;
  }
  function rank(game, w, disabled, objective) {
    const runs=syllabus.map(seed=>run(game,w,seed,disabled));
    const scores=runs.map(s=>s.score), fitness=runs.map(s=>s.fitness);
    return {w, score:avg(scores), value:aggregate(fitness,objective)};
  }
  // 手动出题按落点复现，自由游戏按场地编号复现。挑战赛的场地不参加选拔。
  function exerciseOf({target,seed}) {
    if(target && Number.isFinite(target.x) && Number.isFinite(target.y)) return target;
    if(Number.isSafeInteger(seed) && (seed<100005 || seed>=150000)) return seed;
    throw Error('请选有落点或练习场编号的训练记录，比赛题不参加训练。');
  }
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
    prepare(target=null,records=[]) {
      const exercises=records.map(exerciseOf);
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
        // 孩子选了记录时，每一条算一道题（重复即加练）。只用这些题的得分选拔。
        // target 仍可单独指定给动画回放，不重复计分。三场均分只供观察。
        if(exercises.length) {
          const scores=exercises.map(task=>task===target ? extra : run(this.game,w,task,this.disabled).score);
          result.value=aggregate(scores,this.objective);
        } else if(target) result.value=.75*result.value+.25*extra;
        return {...result,kind,diff,base,id:i+1,extra,ticks:exercise?.tick??0};
      });
      const ranked=entrants.slice().sort((a,b)=>b.value-a.value || (exercises.length ? a.id-b.id : b.score-a.score));
      return {before:this.model(),entrants,ranked,target,recordCount:exercises.length,keep:Math.max(3,Math.floor(this.count/6))};
    }
    accept(lesson) {
      // 模仿不会推进代数，因此还要检查原模型，避免旧的选拔结果覆盖新学到的动作。
      if(lesson.before.generation!==this.generation || lesson.before.game!==this.id ||
         lesson.before.disabled!==this.disabled || lesson.before.weights.some((w,i)=>w!==this.best.w[i]))
        throw Error('这代训练已结束');
      this.generation++;
      this.fresh=false;
      this.best=lesson.ranked[0];
      this.parents=lesson.ranked.slice(0,lesson.keep).map(p=>p.w);
      this.history.push(this.best.score);
      if(this.history.length>100)this.history.shift();
    }
    evolve(target=null,records=[]) {
      const lesson=this.prepare(target,records);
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
  globalThis.Coach={Team,act,imitate,run,race,initial,parse,names,syllabus,version};
})();
