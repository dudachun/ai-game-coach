// Both lanes see the same course and advance on the same physics tick.
// A match never calls training, saves demonstrations, or starts a new life.
(() => {
  'use strict';
  const survival=['bird','car','keeper','pong'];
  const instructions={
    bird:'穿过石门，先撞上石门或飞出边界的一方输。',
    car:'沿着公路开，先冲出赛道的一方输。',
    keeper:'同时扑向同一记射门。谁先漏球，谁就输。',
    pong:'用红拍接球。谁先漏接，谁就输。',
    fish:'先吃完 6 颗星果就赢。超时比数量，再比谁更接近下一颗。',
    rocket:'先在环内停稳就赢。超时比停稳时长，再比谁曾更接近环心。'
  };
  const events={car:'冲出了赛道',keeper:'漏了一球',pong:'没接住球'};
  class Match {
    constructor(id,model=null,seed=1){
      this.id=id;this.game=Games[id];this.model=model;
      this.rng=GameRng(seed);this.number=0;this.result=null;
      this.next();
    }
    next(){
      this.number++;
      this.level=Math.min(3,this.number);
      const options={seed:100000+Math.floor(this.rng()*1000000),level:this.level};
      this.left=Player.start(this.id,options);
      this.right=Player.start(this.id,options);
      this.fps=Player.level(this.id,this.level).fps*Math.min(1.32,1+.04*Math.max(0,this.number-3));
      this.carry=0;this.gap=0;
    }
    outcome(){
      const a=this.left,b=this.right,id=this.id;
      if(!a.s.done&&!b.s.done)return;
      const winA=a.s.done&&Player.finish(a).success,winB=b.s.done&&Player.finish(b).success;
      if(survival.includes(id)){
        if(winA&&winB){this.gap=850;return}
        const lostA=a.s.done&&!winA,lostB=b.s.done&&!winB;
        const loser=lostA?a.s:b.s;
        const why=id==='bird'?(loser.y<24||loser.y>516?'飞出了边界':'撞上了石门'):events[id];
        if(lostA&&lostB)this.result={winner:0,reason:'双方同时失误'};
        else if(lostA||lostB)this.result={winner:lostA?2:1,reason:why,explainLoser:true};
        return;
      }
      const fish=id==='fish';
      if(winA||winB){
        this.result=winA&&winB?{winner:0,reason:'双方同时完成目标'}:
          {winner:winA?1:2,reason:fish?'先吃完了 6 颗星果':'先在星环里停稳了'};
        return;
      }
      // At timeout compare visible progress, not the model's fitness.
      const progress=fish?a.s.eaten-b.s.eaten:a.s.record-b.s.record;
      const distance=Math.round(b.s.closest)-Math.round(a.s.closest);
      const delta=progress||distance;
      const reason=progress?(fish?'吃到了更多星果':'在环内停得更稳'):
        (fish?'离下一颗星果更近':'离星环中心更近');
      this.result=delta?{winner:delta>0?1:2,reason,timeout:true}:{winner:0,reason:'时间到，双方进度相同'};
    }
    step(keysA,keysB){
      if(this.result||this.gap)return;
      const {game:g,left:a,right:b,model}=this;
      // Read both controls before advancing either side. No player has priority.
      const first=Player.controls(this.id,keysA,this.level);
      const second=model?Coach.act(model.weights,g.sense(b.s),model.disabled):Player.controls(this.id,keysB,this.level);
      g.step(a.s,...first);
      g.step(b.s,...second);
      this.outcome();
    }
    advance(ms,keysA,keysB){
      if(this.result)return;
      if(this.gap){
        if(ms<this.gap){this.gap-=ms;return}
        ms-=this.gap;this.next();
      }
      this.carry+=ms*this.fps/1000;
      while(this.carry>=1&&!this.result&&!this.gap){
        this.carry--;this.step(keysA,keysB);
      }
      if(this.gap){
        const rest=this.carry*1000/this.fps;
        this.carry=0;
        if(rest>0)this.advance(rest,keysA,keysB);
      }
    }
    progress(s){
      const fault=this.result?.explainLoser && (this.result.winner===1?this.right:this.left).s===s;
      const out=fault||this.result?.reason==='双方同时失误';
      switch(this.id){
        case 'bird':return ((this.number-1)*10+s.passed)+' 道门'+(out?(s.y<24||s.y>516?' · 出界':' · 撞门'):'');
        case 'car':return ((this.number-1)*this.game.limit+s.tick-(out?1:0))+' 米'+(out?' · 出界':'');
        case 'keeper':case 'pong':return '接住 '+(this.number-1+s.hits)+' 球'+(out?' · 漏接':'');
        case 'fish':return s.eaten+' / 6 颗';
        case 'rocket':return '停稳 '+Math.floor(100*s.record/24)+'%';
      }
    }
  }

  // Two independent input sets. Releasing a touch or a second key never
  // cancels an unrelated held key, even when they map to the same direction.
  const aliases={KeyA:'ArrowLeft',KeyD:'ArrowRight',KeyW:'ArrowUp',KeyS:'ArrowDown'};
  const arrows={ArrowLeft:'←',ArrowUp:'↑',ArrowDown:'↓',ArrowRight:'→'};
  const letters={ArrowLeft:'A',ArrowUp:'W',ArrowDown:'S',ArrowRight:'D'};
  const axes=id=>['bird','pong'].includes(id)?['ArrowUp','ArrowDown']:
    ['car','keeper'].includes(id)?['ArrowLeft','ArrowRight']:Object.keys(arrows);
  function mount(paint){
    const $=id=>document.getElementById(id), panel=$('contest');
    const inputs=new Map(),keys=[new Set(),new Set()];
    const pads=[$('keysA'),$('keysB')],screens=[$('sideA'),$('sideB')];
    const scores=[$('aScore'),$('bScore')],flags=[$('matchResult'),$('otherResult')];
    let game,model,match,allowed,active=false,paused=false,clock=null,delay=0,started=false;
    const playing=()=>active&&started&&!match.result;
    function reflect(){
      for(const [i,set] of keys.entries()){
        set.clear();
        for(const item of inputs.values())if(item.player===i)set.add(item.direction);
        for(const b of pads[i].querySelectorAll('button'))b.classList.toggle('down',set.has(b.dataset.key));
      }
    }
    function release(){inputs.clear();reflect()}
    function bindPads(){
      pads.forEach((pad,player)=>{
        pad.replaceChildren();
        if(player&&model){
          const note=document.createElement('span');
          note.className='modelNote';note.textContent='AI 使用当前模型';
          pad.append(note);return;
        }
        for(const direction of allowed){
          const b=document.createElement('button'),symbol=arrows[direction],letter=letters[direction];
          b.setAttribute('aria-label',(player?'玩家 2':'玩家 1')+' '+symbol);
          b.dataset.key=direction;
          b.textContent=player?symbol:letter+' '+symbol;
          b.onpointerdown=e=>{
            if(e.button!==0||paused||!playing())return;
            e.preventDefault();b.setPointerCapture(e.pointerId);
            inputs.set(e.pointerId,{player,direction});reflect();
          };
          b.onlostpointercapture=b.onpointerup=b.onpointercancel=e=>{
            if(inputs.delete(e.pointerId))reflect();
          };
          pad.append(b);
        }
      });
    }
    function press(e){
      if(!playing()||paused||$('dialog').open||e.metaKey||e.altKey||e.ctrlKey)return;
      const code=e.code||e.key;
      const letter=aliases[code],direction=letter||e.key;
      if(!allowed.includes(direction))return;
      e.preventDefault();
      if(e.repeat)return;
      inputs.set(code,{player:letter||model?0:1,direction});reflect();
    }
    window.addEventListener('keydown',press);
    window.addEventListener('keyup',e=>{if(inputs.delete(e.code||e.key))reflect()});
    function message(node,body){
      if(node.textContent!==body)node.textContent=body;
    }
    function render(){
      for(const [index,run] of [match.left,match.right].entries()){
        const c=screens[index];paint(c,match.game,run.s);
        c.dataset.tick=run.s.tick;
        message(scores[index],match.progress(run.s));
      }
      const level=Player.level(game,match.level);
      const seconds=Math.ceil((match.game.limit-match.left.s.tick)/match.fps);
      const time=survival.includes(game)?'':' · 剩 '+seconds+' 秒';
      message($('raceStage'),'第 '+match.number+(['keeper','pong'].includes(game)?' 球':' 关')+' · '+level.name+time);
    }
    function resultText(){
      const a=model?'你':'玩家 1 ',b=model?'AI ':'玩家 2 ';
      const {winner,reason,explainLoser,timeout}=match.result;
      if(!winner)return reason+'，平局。';
      const victor=winner===1?a:b,loser=winner===1?b:a;
      return explainLoser?loser+reason+'，'+victor+'获胜！':(timeout?'时间到，':'')+victor+reason+'，获胜！';
    }
    function status(){
      const result=match.result;
      const state=result?'finished':paused?'paused':!started?'ready':delay?'countdown':match.gap?'break':'running';
      panel.dataset.state=state;
      $('battle').hidden=playing();$('matchPause').hidden=!playing();
      message($('battle'),result?'再比一局':'开始比赛');
      message($('matchPause'),paused?'继续':'暂停');
      const brief=state==='paused'?'已暂停':state==='countdown'?String(Math.ceil(delay/1000)):
        state==='break'?(['keeper','pong'].includes(game)?'都接住了！':'一起过关！'):'';
      for(const [i,flag] of flags.entries()){
        flag.hidden=!result;
        const sign=$('cue'+(i?'B':'A'));
        sign.hidden=!brief;message(sign,brief);
        if(!result){message(flag,'');continue}
        const won=result.winner===i+1,draw=result.winner===0;
        flag.dataset.result=draw?'draw':won?'win':'lose';
        message(flag,model&&i?(draw?'平局':won?'AI 获胜':'AI 落败'):(draw?'Draw':won?'You win':'You lose'));
      }
      const hint=model?'你可以用方向键或 WASD 控制左边。':'玩家 1 用 WASD，玩家 2 用方向键。';
      message($('matchNote'),result?resultText():paused?'按「继续」回到比赛。':hint);
    }
    function reset(){
      match=new Match(game,model,Math.floor(Math.random()*2**32));
      paused=false;clock=null;started=false;delay=0;
      release();render();status();
    }
    function open(team,title,vsAI){
      active=true;game=team.id;model=vsAI?team.model():null;
      allowed=axes(game);
      panel.dataset.mode=model?'ai':'peers';
      $('raceTitle').textContent=title+' · '+(model?'人机挑战':'同学赛');
      $('raceRule').textContent=instructions[game];
      $('aName').textContent=model?'你':'玩家 1';
      $('bName').textContent=model?'AI · 第 '+model.generation+' 代':'玩家 2';
      screens[0].setAttribute('aria-label',model?'你的比赛画面':'玩家 1 的比赛画面');
      screens[1].setAttribute('aria-label',model?'AI 的比赛画面':'玩家 2 的比赛画面');
      bindPads();reset();
    }
    function close(){active=false;clock=null;release()}
    $('battle').onclick=()=>{
      if(!active||playing())return;
      if(match.result)reset();
      delay=3000;clock=performance.now();started=true;status();
      panel.focus({preventScroll:true});
    };
    function pause(){
      if(!playing()||paused)return;
      paused=true;clock=null;release();status();
    }
    $('matchPause').onclick=()=>{
      if(!paused){pause();return}
      paused=false;clock=performance.now();status();panel.focus({preventScroll:true});
    };
    window.addEventListener('blur',pause);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
    function tick(now){
      if(!playing()||paused||document.hidden||$('dialog').open){clock=null;return}
      let ms=clock===null?0:Math.max(0,Math.min(now-clock,1000));clock=now;
      if(delay){
        const used=Math.min(ms,delay);ms-=used;delay-=used;
        if(delay){status();return}
      }
      const frame=match.left.s.tick,number=match.number;
      match.advance(ms,keys[0],keys[1]);
      if(match.left.s.tick!==frame||match.number!==number)render();
      if(match.result)release();
      if(match.result||match.gap||panel.dataset.state!=='running')status();
    }
    return {open,close,pause,tick};
  }
  globalThis.GameMatch={Match,mount};
})();
