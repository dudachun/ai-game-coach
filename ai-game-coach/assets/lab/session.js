// Each run is three one-minute stages. The caller supplies only active time.
(() => {
  'use strict';
  const STAGE=60000, LIFE=3*STAGE, GENERATION=10000;
  const levelAt=ms=>Math.min(3,1+Math.floor(ms/STAGE));
  const taskState=(g,r)=>r.target?g.challenge.create(r.target):g.create(r.seed);
  function bot(g,r,weights,disabled){
    return {s:taskState(g,r),weights,disabled};
  }
  function aiStep(g,b){
    if(b.s.done)return;
    b.action=Coach.act(b.weights,g.sense(b.s),b.disabled);
    g.step(b.s,...b.action);
  }

  // Play back real decisions from the same population the selector ranks.
  // Three practice runs and a head-to-head replay take 10 seconds in total.
  class Evolution {
    constructor(team,level,seed){
      const g=team.game;
      const tasks=Array.from({length:3},(_,i)=>Player.start(team.id,{level,seed:seed+i*73}));
      const shot=tasks[2];
      this.lesson=team.prepare(shot.target,tasks);
      this.lesson.field=shot.seed;
      this.team=team;this.tasks=tasks;this.part=-1;
      this.best=this.lesson.ranked[0];
      this.advance(0);
    }
    advance(ms){
      const part=Math.min(3,Math.floor(ms/2500));
      const {team,lesson,best}=this,g=team.game;
      if(part!==this.part){
        this.part=part;
        const task=this.tasks[Math.min(2,part)];
        const ranked=part===3?[best,{w:lesson.before.weights}]:lesson.ranked;
        this.runners=ranked.map(person=>bot(g,task,person.w,team.disabled));
        // Don't show a long frozen scene when all candidates fail early.
        this.length=Math.max(...ranked.map(person=>Coach.run(g,person.w,task.target||task.seed,team.disabled).tick));
        this.step=0;
      }
      const tick=Math.ceil(this.length*Math.min(1,(ms%2500)/2350));
      while(this.step<tick){
        for(const b of this.runners)aiStep(g,b);
        this.step++;
      }
    }
  }

  class Round {
    constructor(team,mode,{pair=false,seed=1,onSegment=()=>{},onGeneration=()=>{}}={}){
      this.team=team;this.mode=mode;this.pair=pair&&mode==='hand';
      this.elapsed=0;this.done=false;this.level=1;this.cooldown=0;this.carry=0;
      this.startGen=team.generation;this.startScore=team.best.score;
      this.results=[];this.onSegment=onSegment;this.onGeneration=onGeneration;
      this.rng=GameRng(seed);this.turn=null;this.last=null;this.ai=null;
      this.points=[0,0];this.success=0;this.moves=0;
      this.startStage();
    }
    nextSeed(){return 5000+Math.floor(this.rng()*93000)}
    startStage(){
      this.cooldown=0;this.last=null;this.carry=0;
      if(this.mode==='auto'){
        this.wave=new Evolution(this.team,this.level,this.nextSeed());
      }else if(!this.pair)this.launch();
    }
    launch(target=null){
      if(this.done||this.turn||this.mode==='auto'||(this.pair&&!target))return;
      this.turn=Player.start(this.team.id,{seed:this.nextSeed(),level:this.level,target});
      this.ai=this.mode==='duel'?bot(this.team.game,this.turn,this.team.best.w.slice(),this.team.disabled):null;
      this.last=null;this.carry=0;this.cooldown=0;
    }
    finishTurn(){
      const r=this.turn;
      if(!r)return;
      this.turn=null;
      if(!r.frames.length)return;
      const item=Player.finish(r);
      item.partial=!r.s.done;
      this.last={run:r,ai:this.ai,item};
      this.cooldown=this.pair?0:740;
      if(this.mode==='duel'){
        // Only compare completed tasks, so a timer cutoff never favors one side.
        if(!r.s.done||!this.ai.s.done)return;
        this.points[0]+=item.score;this.points[1]+=this.ai.s.score;
      }else{
        this.moves+=item.frames.length;
        this.success+=Number(item.success);
        this.onSegment(item);
      }
      this.results.push(item);
    }
    autoStep(dt){
      const pos=this.elapsed%GENERATION;
      if(pos+dt>=GENERATION){
        const lesson=this.wave.lesson;
        this.team.accept(lesson);
        this.onGeneration(lesson);
        if(this.elapsed+dt<LIFE&&(this.elapsed+dt)%STAGE!==0){
          this.wave=new Evolution(this.team,this.level,this.nextSeed());
        }
      }else this.wave.advance(pos+dt);
    }
    playStep(dt,keys){
      if(!this.turn){
        if(this.pair)return;
        const wait=Math.min(this.cooldown,dt);
        this.cooldown-=wait;dt-=wait;
        if(!dt)return;
        this.launch();
      }
      const g=this.team.game,r=this.turn;
      this.carry+=dt*Player.level(this.team.id,this.level).fps/1000;
      while(this.carry>=1){
        this.carry--;
        if(!r.s.done)Player.step(r,keys);
        if(this.ai)aiStep(g,this.ai);
        if(r.s.done&&(!this.ai||this.ai.s.done)){
          this.finishTurn();break;
        }
      }
    }
    advance(ms,keys){
      // Subdivide coarse animation frames so a slower computer still reaches all three stages.
      while(ms>0&&!this.done){
        const every=this.mode==='auto'?GENERATION:STAGE;
        const dt=Math.min(ms,every-this.elapsed%every,this.mode==='auto'?1000:50);
        if(this.mode==='auto')this.autoStep(dt);else this.playStep(dt,keys);
        this.elapsed+=dt;ms-=dt;
        if(this.elapsed>=LIFE){this.end();break}
        if(levelAt(this.elapsed)!==this.level){
          this.finishTurn();this.level++;this.startStage();
        }
      }
    }
    end(){
      if(this.done)return;
      this.finishTurn();this.done=true;
    }
  }
  globalThis.ClassRound={Round,LIFE,STAGE,bot,aiStep};
})();
