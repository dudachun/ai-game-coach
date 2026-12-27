// One model per game. The manual and automatic sessions share it deliberately.
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {Round,LIFE,STAGE,bot,aiStep}=ClassRound;
  const keys=new Set(), books=new Map();
  const fmt=x=>Number(x.toFixed(1));
  const directions={bird:'↑ ↓',car:'← →',fish:'← ↑ ↓ →',rocket:'← ↑ ↓ →',keeper:'← →',pong:'↑ ↓'};
  const arrows={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'};
  const keyboard={KeyW:'ArrowUp',KeyS:'ArrowDown',KeyA:'ArrowLeft',KeyD:'ArrowRight'};
  const selected=book=>book.rows.filter(r=>r.checked);
  const clock=ms=>{
    const n=Math.ceil(Math.max(0,LIFE-ms)/1000);
    return '0'+Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  };
  function mount({notice,paint,show,openLab,archiveReset,archive,restart}){
    const canvas=$('field'),ctx=canvas.getContext('2d');
    let team,id,g,book,round=null,done=null,replayState=null,latest=null;
    let paused=false,drag=null,last=null,pair=false,auto=false,level=1;
    const dirs=[...$('direction').children];
    const current=()=>!$('studio').hidden;
    const playing=()=>!!(round||replayState);
    const ball=()=>['keeper','pong'].includes(id);
    function caption(head,body){
      $('headHint').textContent=head;$('subHint').textContent=body;
    }
    function banner(label){
      $('actionLabel').hidden=!label;
      if($('actionLabel').textContent!==(label||''))$('actionLabel').textContent=label||'';
    }
    function key(code,down){
      if(down)keys.add(code);else keys.delete(code);
      for(const b of dirs)b.classList.toggle('down',keys.has(b.dataset.key));
    }
    function clear(){keys.clear();for(const b of dirs)b.classList.remove('down')}
    function stop(){
      round=null;replayState=null;last=null;paused=false;drag=null;clear();
      $('hold').textContent='暂停';$('trail').hidden=true;
      $('humanScreen').classList.remove('aim');
    }
    function clearBook(game,retain){
      if(!books.has(game))return;
      const b=books.get(game);
      b.lastRound=null;
      if(!retain){b.rows=[];b.counter=0;b.session=0}
    }
    function controls(){
      const live=playing(),review=!!replayState,match=(round||done)?.mode==='duel';
      const human=!auto&&!match;
      $('players').hidden=!human||!ball()||live;
      $('modeTabs').hidden=match;
      for(const name of ['autoMode','handMode','two','solo','versus','peers','freeLab','bring'])$(name).disabled=live;
      $('autoMode').setAttribute('aria-pressed',auto);
      $('handMode').setAttribute('aria-pressed',!auto);
      $('two').setAttribute('aria-pressed',pair);
      $('solo').setAttribute('aria-pressed',!pair);
      $('humanScreen').classList.toggle('aim',human&&pair&&!review&&!paused&&!round?.turn);
      $('go').hidden=live;
      $('go').textContent=match?'再比一局':auto?'开始自动训练':book.rows.length?'再玩一局':'开始游戏';
      $('hold').hidden=$('finishRun').hidden=!live;
      $('finishRun').textContent=review?'结束回放':'结束本局';
      $('hold').textContent=paused?'继续':'暂停';
      $('direction').hidden=review||auto&&!match;
      for(const b of dirs)b.hidden=!directions[id].includes(arrows[b.dataset.key]);
      $('again').hidden=!latest||live||!human;
      $('again').textContent=latest?.compare?'再看对比':'再看回放';
      $('trail').hidden=!review;
      $('instruction').textContent=match?'实色是你，蓝色影子是 AI。':auto?
        'AI 自己试，每 10 秒选出一代优胜者。':'你来玩，AI 学你的动作。';
      $('route').hidden=match||review||(human&&!live&&book.rows.length>0);
      $('autoReport').hidden=!auto||match;
      $('handReport').hidden=!human||!round;
      $('samples').hidden=!human||!!round||!book.rows.length;
      $('matchPanel').hidden=!match;
      $('exitDuel').hidden=live;
      $('tools').hidden=live||match;
      $('learn').disabled=live||!selected(book).length;
      $('autoMode').disabled=$('handMode').disabled=live;
      for(const node of $('samples').querySelectorAll('input,button:not(#learn)'))node.disabled=live;
      $('genCount').textContent=team.generation;
    }
    function levelInfo(n){
      level=n;
      const info=Player.level(id,n);
      $('levelName').textContent='第 '+n+' 关 · '+info.name;
      [...$('stages').children].forEach((el,i)=>{
        el.className=i+1===n?'now':i+1<n?'past':'';
        el.querySelector('b').textContent=i+1<n?'✓':'0'+(i+1);
      });
      if(round)caption(info.hint,round.mode==='auto'?'半透明的是其他 AI。最后用同一题比较新旧模型。':
        round.mode==='duel'?'小关结束后比较两边的均分。比赛不会改变训练记录。':
        pair?'一人用鼠标连续出球，另一人用方向键接。随时可以换手。':Player.hint(id));
    }
    function updateClock(ms){
      const s=clock(ms);
      if($('timer').textContent!==s)$('timer').textContent=s;
      $('elapsed').style.width=Math.min(100,ms/LIFE*100)+'%';
      const bars=$('stages').children;
      for(let i=0;i<3;i++)bars[i].style.setProperty('--progress',Math.min(1,Math.max(0,ms/STAGE-i)));
    }
    function ready(){
      stop();done=null;latest=null;
      $('loss').hidden=true;banner();levelInfo(1);updateClock(0);
      const r=Player.start(id,{seed:731,level:1});
      paint(canvas,g,r.s);
      $('humanScore').textContent=auto?'当前第 '+team.generation+' 代':pair?'同机双人':directions[id]+' 方向键';
      if(auto){
        caption('按一次，AI 就会自己练完三关。','每关 6 代。可以随时暂停，也可以提前结束，保留已经练好的代数。');
        autoReport('从当前模型继续练。均分来自相同的三场测试。');
      }else if(pair){
        caption('一人出球，一人接球。',id==='keeper'?'鼠标瞄准球门，松手射门。另一人按 ← → 扑球。':'鼠标瞄准左侧落点，松手发球。另一人按 ↑ ↓ 移动红拍。');
      }else caption(Player.hint(id),'失误了可以接着玩。结束后挑选想教给 AI 的示范。');
      data();controls();
    }
    function open(t,name,challenge=false){
      show('studio');team=t;id=t.id;g=t.game;
      if(!books.has(id))books.set(id,{rows:[],counter:0,session:0,auto:false,pair:false});
      book=books.get(id);auto=book.auto;pair=book.pair;
      $('titleGame').textContent=name;
      canvas.setAttribute('aria-label',name+'，'+Player.hint(id));
      $('stages').replaceChildren(...[1,2,3].map(n=>{
        const item=document.createElement('li'),info=Player.level(id,n);
        item.innerHTML='<b></b><div><strong></strong><p></p></div>';
        item.querySelector('strong').textContent=info.name;item.querySelector('p').textContent=info.hint;return item;
      }));
      ready();
      if(challenge)begin('duel');
    }
    $('solo').onclick=()=>{book.pair=pair=false;ready()};
    $('two').onclick=()=>{book.pair=pair=true;ready()};
    $('handMode').onclick=()=>{if(auto){book.auto=auto=false;ready()}};
    $('autoMode').onclick=()=>{if(!auto){book.auto=auto=true;ready()}};
    $('restart').onclick=restart;
    function describe(r){
      if(r.partial)return '未完成的片段';
      if(id==='keeper')return (r.target.x<380?'左路':r.target.x>580?'右路':'中路')+(r.success?' · 扑住':' · 失球');
      if(id==='pong')return (r.target.y<200?'上方':r.target.y>316?'下方':'中间')+(r.success?' · 接住':' · 漏接');
      return r.detail;
    }
    function scatter(rows){
      $('scatter').hidden=!['keeper','pong'].includes(id)||!rows.length;
      if($('scatter').hidden)return;
      const c=$('dots').getContext('2d'),k=id==='keeper',counts=[0,0,0];
      c.fillStyle=k?'#245e54':'#234960';c.fillRect(0,0,600,120);
      c.strokeStyle='#ffffff55';c.lineWidth=2;
      for(let i=0;i<3;i++)c.strokeRect(5+i*197,7,196,106);
      for(const [j,r] of rows.entries()){
        const pos=k?(r.target.x-145)/670:(r.target.y-80)/356;
        const bin=k?(r.target.x<380?0:r.target.x>580?2:1):(r.target.y<200?0:r.target.y>316?2:1);
        const y=k?17+86*(r.target.y-152)/144:28+(j%3)*32;
        counts[bin]++;
        c.beginPath();c.arc(17+566*pos,y,10,0,Math.PI*2);
        c.strokeStyle='#212624';c.fillStyle=r.success?'#fffefa':'#ffc55a';c.fill();c.stroke();
      }
      $('whichSide').textContent=(k?['左','中','右']:['上','中','下']).map((v,i)=>v+' '+counts[i]).join('　')+'　·　白点接住，黄点漏接';
    }
    function data(){
      const n=book.rows.length, chosen=selected(book);

      $('exportLog').disabled=!n;$('learn').disabled=!chosen.length;
      $('summary').innerHTML='<b>'+n+'</b> 段　<b>'+book.rows.reduce((a,r)=>a+r.frames.length,0)+'</b> 条动作';
      $('allRows').textContent=n&&chosen.length===n?'取消全选':'全选';
      $('chosen').textContent='已选 '+chosen.length+' / '+n+' 段';
      scatter(chosen);
      const list=$('roundList');
      const pos=list.scrollTop;
      list.replaceChildren(...book.rows.slice().reverse().map(r=>{
        const row=document.createElement('div');row.className='entry';
        const check=document.createElement('input');check.type='checkbox';check.checked=r.checked;
        check.onchange=()=>{r.checked=check.checked;data();};
        const label=document.createElement('label'),text=document.createElement('span'),sub=document.createElement('small');
        text.textContent='第 '+r.level+' 关 · '+describe(r);
        sub.textContent='示范 '+r.number+'　'+fmt(r.score)+' 分　'+r.frames.length+' 条动作';
        text.append(sub);label.append(check,text);
        const view=document.createElement('button');view.textContent='回放';view.className='link';
        view.onclick=()=>replay(r,false);
        row.append(label,view);return row;
      }));
      list.scrollTop=pos;
    }
    $('allRows').onclick=()=>{
      const yes=selected(book).length!==book.rows.length;
      book.rows.forEach(r=>r.checked=yes);data();
    };
    $('goodRows').onclick=()=>{
      if(!book.rows.some(r=>r.success)){notice('还没有完整过关。可以自己勾选有用的一局。');return}
      book.rows.forEach(r=>r.checked=r.success);data();
    };

    function autoReport(note){
      $('genCount').textContent=team.generation;
      $('autoAvg').textContent=fmt(team.best.score);
      $('autoStatus').textContent=note;
      const c=$('curve').getContext('2d'),v=team.history.slice(-30);
      c.clearRect(0,0,640,105);
      for(const y of [8,52,97]){
        c.beginPath();c.moveTo(8,y);c.lineTo(632,y);c.strokeStyle='#ded5ca';c.lineWidth=2;c.stroke();
      }
      c.strokeStyle='#aa553f';c.fillStyle='#aa553f';c.lineWidth=4;c.beginPath();
      v.forEach((s,i)=>c.lineTo(10+620*i/Math.max(5,v.length-1),96-.88*s));c.stroke();
      v.forEach((s,i)=>{c.beginPath();c.arc(10+620*i/Math.max(5,v.length-1),96-.88*s,5,0,Math.PI*2);c.fill()});
    }
    function begin(mode,point=null){
      if(playing())return;
      done=null;latest=null;banner();$('loss').hidden=true;
      if(mode==='hand')book.session++;
      const seed=mode==='auto'?team.seed+team.generation*137:Math.floor(100000000*Math.random());
      round=new Round(team,mode,{
        seed,pair,
        onSegment:r=>{
          r.session=book.session;r.source=pair?'同机双人':'单人';
          r.number=++book.counter;r.checked=true;book.rows.push(r);
        },
        onGeneration:lesson=>{
          lesson.automatic=true;lesson.level=round.level;
          archive(team,lesson);
          autoReport('本局已练 '+(team.generation-round.startGen)+' / 18 代。均分来自相同的三场测试。');
        }
      });
      if(point)round.launch(point);
      if(mode==='auto')autoReport('本局已练 0 / 18 代。每一代都从同样的三场测试检查进步。');
      paused=false;last=performance.now();controls();levelInfo(1);updateClock(0);
      drawRound();canvas.focus({preventScroll:true});
    }
    function shadow(s,color='#66efff',opacity=.68){
      ctx.save();ctx.globalAlpha=opacity;g.ghost(ctx,s,color);ctx.restore();
    }
    function drawAuto(){
      const wave=round.wave,bots=wave.runners,real=bots.find(b=>!b.s.done)||bots[0];
      paint(canvas,g,real.s);
      for(const [i,b] of bots.entries()){
        if(b===real)continue;
        if(!b.s.done||ball()||real.s.done)shadow(b.s,['#ffe28b','#76edff','#f0aeeb','#99f2ac'][i%4],b.s.done?.28:.55);
      }
      $('humanScore').textContent='第 '+(team.generation+1)+' 代 · '+(wave.part===3?'同题复测':'试练 '+(wave.part+1)+' / 3');
      banner(wave.part===3?'选出 '+wave.best.id+' 号，与上一代比一比':'');
    }
    function averages(){
      const count=round.results.length;
      return round.points.map(sum=>count?fmt(sum/count):'—');
    }
    function drawRound(){
      if(round.level!==level){drag=null;levelInfo(round.level)}
      updateClock(round.elapsed);
      if(round.mode==='auto'){drawAuto();return}
      const r=round.turn||round.last?.run,b=round.ai,match=round.mode==='duel';
      const waiting=pair&&!match&&!round.turn;
      $('humanScreen').classList.toggle('aim',waiting&&!paused);
      if(match){
        [$('matchPlayer').textContent,$('matchAI').textContent]=averages();
        $('duelScore').textContent='双方已完成 '+round.results.length+' 次挑战。';
      }else{
        $('segments').textContent='已录下 '+round.results.length+' 段示范';
        $('moves').textContent=(round.moves+(round.turn?.frames.length||0))+' 条动作 · '+(ball()?'接住 '+round.success+' 球':'完成 '+round.success+' 次挑战');
      }
      if(drag!==null)return;
      if(!r){
        paint(canvas,g,Player.start(id,{seed:731,level}).s);
        $('humanScore').textContent='等待出球';banner('请同桌用鼠标出球');return;
      }
      const aiOnly=b&&r.s.done&&!b.s.done;
      paint(canvas,g,aiOnly?b.s:r.s);
      if(b&&!aiOnly&&!b.s.done)shadow(b.s);
      $('humanScore').textContent=aiOnly?'AI 继续挑战':match?'我 '+fmt(r.s.score)+' · AI '+fmt(b.s.score):
        ball()?'接住 '+round.success+' 球':r.s.detail;
      if(waiting)banner(describe(round.last.item)+'　·　点击再发球');
      else if(!round.turn)banner(match?'下一题':ball()?describe(round.last.item):round.last.item.success?'完成！继续挑战':'再试一次');
      else banner('');
    }
    function end(){
      const result=round;result.end();done=result;
      const {mode,results,elapsed}=result;
      stop();updateClock(elapsed);data();controls();
      const full=elapsed>=LIFE;
      $('humanScore').textContent=full?'三关结束':'本局结束';
      if(mode==='auto'){
        const n=team.generation-result.startGen;
        autoReport('本局已练 '+n+' 代。均分来自相同的三场测试。');
        banner('本局练了 '+n+' 代');
        caption('练习均分从 '+fmt(result.startScore)+' 变为 '+fmt(team.best.score)+' 分。','换一道新题，看看你的 AI 能不能应对。');
      }else if(mode==='duel'){
        const n=results.length;
        const [me,ai]=result.points.map(v=>n?fmt(v/n):0);
        banner(n?'我 '+me+' 分　AI '+ai+' 分':'没有完整的对局');
        caption(!n?'再挑战一次吧。':me===ai?'这次打平！':me>ai?'你赢了！':'AI 领先！','只比较双方都完成的挑战，比赛不会加入训练。');
        $('matchPlayer').textContent=n?me:'—';$('matchAI').textContent=n?ai:'—';
        $('duelScore').textContent='双方共完成 '+n+' 次挑战。';
      }else{
        if(results.length){
          // A complete segment is easier to interpret than the last second before the bell.
          const pick=results.findLast(r=>!r.partial)||results.at(-1);
          latest={row:pick,compare:false};$('again').hidden=false;
          $('roundList').scrollTop=0;
          banner('录下 '+results.length+' 段示范');
          caption('哪一段最值得教给 AI？','先回放你的动作，勾选示范，再点「让 AI 学我的动作」。');
        }else{
          banner('还没有示范');caption('再玩一次吧。',pair?'一人用鼠标出球，另一人按方向键接。':Player.hint(id));
        }
      }
    }
    function showAction(a){
      const vert=id==='bird'||id==='pong',x=vert?0:a[0],y=vert?a[0]:(id==='fish'||id==='rocket'?a[1]:0);
      return (x<-.08?'←':x>.08?'→':'')+(y<-.08?'↑':y>.08?'↓':'')||'松开';
    }
    function moment(){
      const r=replayState.r, frame=r.frames.at(-1)||replayState.tape[0], [a,b]=frame.obs;
      const hor=x=>x<-.04?'左边':x>.04?'右边':'中间';
      const vert=x=>x<-.04?'上方':x>.04?'下方':'同高';
      const look={
        bird:Math.abs(a*140-b*250)<8?'洞口与我同高':'洞口在'+vert((a*140-b*250)/140),
        car:'路中心在'+hor(a),
        keeper:Math.abs(a)<.04?'球在我正前方':'球在我'+hor(a),
        pong:Math.abs(a)<.04?'球与球拍同高':'球在球拍'+vert(a),
        fish:'食物在'+hor(a)+' / '+vert(b),
        rocket:'星环在'+hor(a)+' / '+vert(b)
      };
      $('frameInfo').textContent=look[id]+'　·　我 '+showAction(frame.action);
      $('framePos').textContent='第 '+Math.max(1,r.frames.length)+' / '+replayState.tape.length+' 条';
      $('seek').value=String(Math.max(1,r.frames.length));
    }
    // Rebuild the observation at any instant from the original start and actions.
    $('seek').oninput=()=>{
      if(!replayState?.tape)return;
      if(!paused)toggle();
      const r=Player.start(id,latest.row);r.number=latest.row.number;
      const bot=replayState.ai?ClassRound.bot(g,r,team.best.w,team.disabled):null;
      for(const f of replayState.tape.slice(0,Number($('seek').value))){
        r.frames.push(f);g.step(r.s,...f.action);
        if(bot)aiStep(g,bot);
      }
      replayState.r=r;replayState.ai=bot;replayState.carry=0;paint(canvas,g,r.s);
      if(bot){ctx.save();ctx.globalAlpha=.68;g.ghost(ctx,bot.s,'#00eeff');ctx.restore()}
      banner('我 '+showAction(r.frames.at(-1).action)+(bot?.action?'　·　AI '+showAction(bot.action):''));
      $('humanScore').textContent=r.frames.length+' 条动作';
      $('elapsed').style.width=(100*r.frames.length/replayState.tape.length)+'%';
      moment();
    };

    function replay(row,compare){
      const r=Player.start(id,row);r.number=row.number;
      latest={row,compare};
      replayState={r,ai:compare?bot(g,r,team.best.w,team.disabled):null,tape:row.frames,carry:0};
      last=performance.now();paused=false;banner();controls();
      $('seek').max=row.frames.length;moment();
      $('levelName').textContent='第 '+row.level+' 关 · 示范 '+row.number;
      $('humanScore').textContent=compare?'同题对比':'回放';
      paint(canvas,g,r.s);
      caption(compare?'实色是你，蓝色影子是 AI。':'回看你的每一个动作。', '拖动动作条可暂停在任意一步。回放不会新增记录。');
    }
    function endReplay(){
      const {r,ai,tape}=replayState;
      stop();controls();levelInfo(done?.level||1);updateClock(done?.elapsed||0);
      $('humanScore').textContent=ai?'对比结束':'回放结束';
      if(r.frames.length===tape.length){
        banner(ai?'我 '+fmt(r.s.score)+' 分　AI '+fmt(ai.s.score)+' 分':describe(latest.row));
      }else banner('已停止回放');
      if(ai)caption('它学到了什么？','动作误差越小，表示越像你的示范。试试换个关卡，或者切换到自动训练。');
      else caption('回到我的示范。','勾选你想保留的片段，教 AI 做出相似的动作。');
    }
    function tickReplay(dt){
      const a=replayState,{r,ai,tape}=a;
      a.carry+=dt*(r.target?24:52)/1000;
      if(a.carry<1)return;
      while(a.carry>=1){
        a.carry--;
        if(r.frames.length<tape.length){
          const f=tape[r.frames.length];r.frames.push(f);g.step(r.s,...f.action);
        }
        if(ai)aiStep(g,ai);
        if(r.frames.length===tape.length&&(!ai||ai.s.done||latest.row.partial))break;
      }
      const aiOnly=ai&&!ai.s.done&&r.s.done;
      paint(canvas,g,aiOnly?ai.s:r.s);
      if(ai&&!aiOnly&&!ai.s.done)shadow(ai.s);
      moment();
      banner((aiOnly?'我已结束':'我 '+showAction(r.frames.at(-1).action))+(ai?.action?'　·　AI '+(ai.s.done?'已结束':showAction(ai.action)):''));
      $('elapsed').style.width=(100*r.frames.length/tape.length)+'%';
      if(r.frames.length===tape.length&&(!ai||ai.s.done||latest.row.partial))endReplay();
    }
    function tick(now){
      if(!playing()||paused||document.hidden||$('dialog').open){last=null;return}
      const dt=last===null?0:Math.max(0,Math.min(now-last,1000));last=now;
      if(replayState){tickReplay(dt);return}
      round.advance(dt,keys);
      if(round.done){end();return}
      drawRound();
    }
    function toggle(){
      if(!playing())return;
      paused=!paused;last=null;drag=null;clear();controls();
      if(paused)banner('已暂停');else banner('');
    }
    $('hold').onclick=toggle;
    $('go').onclick=()=>begin(done?.mode==='duel'?'duel':auto?'auto':'hand');
    $('finishRun').onclick=()=>replayState?endReplay():end();
    $('again').onclick=()=>{if(latest)replay(latest.row,latest.compare)};
    $('learn').onclick=()=>{
      const rows=selected(book);
      if(!rows.length||playing())return;
      const result=Coach.imitate(team,rows);
      team.copied=true;archiveReset(team);
      team.lastImitation={...result,rounds:rows.map(r=>r.number),metric:'示范帧上每个有效动作维度的均方误差'};
      $('preLoss').textContent=result.before.toFixed(4);$('postLoss').textContent=result.after.toFixed(4);
      $('loss').hidden=false;
      replay(rows.findLast(r=>!r.partial)||rows.at(-1),true);
    };
    $('versus').onclick=()=>begin('duel');
    $('exitDuel').onclick=ready;
    $('freeLab').onclick=()=>openLab();
    $('keep').onclick=()=>$('save').click();
    function input(code,down){
      if(!down){key(code,false);return}
      if(paused||replayState||round?.mode==='auto'||(!round&&auto))return;
      key(code,true);
      if(!round&&!pair&&!done)begin('hand');
    }
    window.addEventListener('keydown',e=>{
      if(!current()||$('dialog').open||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
      if(e.code==='Space'&&playing()&&e.target===canvas){e.preventDefault();if(!e.repeat)toggle();return}
      const code=keyboard[e.code]||e.key;
      if(!arrows[code]||!directions[id].includes(arrows[code]))return;
      e.preventDefault();if(!e.repeat)input(code,true);
    });
    window.addEventListener('keyup',e=>input(keyboard[e.code]||e.key,false));
    function lost(){clear();if(playing()&&!paused)toggle()}
    window.addEventListener('blur',lost);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)lost()});
    for(const b of dirs){
      b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);input(b.dataset.key,true)};
      b.onlostpointercapture=b.onpointerup=b.onpointercancel=()=>input(b.dataset.key,false);
    }
    function aim(e){
      const rect=canvas.getBoundingClientRect();
      return {...g.challenge.aim((e.clientX-rect.left)*960/rect.width,(e.clientY-rect.top)*540/rect.height),level:round?.level||1};
    }
    function aimAt(e){
      const p=aim(e);paint(canvas,g,g.challenge.create(p));g.challenge.guide(ctx,p);banner('松手出球');
    }
    canvas.onpointerdown=e=>{
      if(e.button!==0||!pair||auto||replayState||paused||round?.turn||round?.mode==='duel'||done?.mode==='duel'||drag!==null)return;
      e.preventDefault();drag=e.pointerId;canvas.setPointerCapture(drag);aimAt(e);
    };
    canvas.onpointermove=e=>{if(drag===e.pointerId)aimAt(e)};
    canvas.onpointercancel=()=>{drag=null;banner('')};
    canvas.onpointerup=e=>{
      if(drag!==e.pointerId)return;
      drag=null;
      if(!round)begin('hand',aim(e));else round.launch(aim(e));
    };
    $('exportLog').onclick=()=>{
      const data={format:'ai-game-coach/demonstrations-1',game:id,observations:g.senses,controls:g.actions,
        description:'一帧是一条动作示范。obs 按 observations 排列，action 为方向力度，负数向左或上，正数向右或下。双轴先水平后垂直。checked 表示导出时勾选。',
        generation:team.generation,settings:{count:team.count,rate:team.rate,objective:team.objective,disabled:team.disabled},lastImitation:team.lastImitation??null,records:book.rows};
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
      link.download=id+'-training-'+Date.now()+'.json';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      notice('记录已导出。把文件交给 Codex 分析。想继续训练还要单独保存模型。');
    };

    return {open,stop,tick,playing,clearBook};
  }
  globalThis.Practice={mount};
})();
