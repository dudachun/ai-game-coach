// Classroom play comes first. Replays reuse recorded actions, never a scripted path.
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const keys=new Set(), books=new Map();
  const fmt=x=>Number(x.toFixed(1));
  const directions={bird:'↑ ↓',car:'← →',fish:'← ↑ ↓ →',rocket:'← ↑ ↓ →',keeper:'← →',pong:'↑ ↓'};
  const arrows={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'};
  const keyboard={KeyW:'ArrowUp',KeyS:'ArrowDown',KeyA:'ArrowLeft',KeyD:'ArrowRight'};
  const selected=book=>book.rows.filter(r=>r.checked);
  function mount({notice,paint,show,openLab,archiveReset}){
    const canvas=$('field'), ctx=canvas.getContext('2d');
    let team,id,g,book,training=false,pair=false,active=null,paused=false,drag=null,t0=0,carry=0;
    let latest=null,learned=false,duelOnly=false;
    const controlButtons=[...$('direction').children];
    const previewSeed=()=>5000+Math.floor(Math.random()*94000);
    const current=()=>!$('studio').hidden;
    function caption(head,body){
      $('headHint').textContent=head;$('subHint').textContent=body;
    }
    function stepLabel(n){
      for(let i=1;i<=3;i++)$('s'+i).classList.toggle('current',i===n);
    }
    function banner(label){
      $('actionLabel').hidden=!label;$('actionLabel').textContent=label||'';
    }
    function key(key,down){
      if(down)keys.add(key);else keys.delete(key);
      for(const b of controlButtons)b.classList.toggle('down',keys.has(b.dataset.key));
    }
    function clear(){keys.clear();for(const b of controlButtons)b.classList.remove('down')}
    function stop(){
      active=null;t0=0;carry=0;paused=false;drag=null;clear();
      $('hold').disabled=true;$('hold').textContent='暂停';
      $('humanScreen').classList.remove('aim');$('trail').hidden=true;
    }
    function controls(){
      const live=!!active;
      const collection=!training&&!duelOnly;
      $('players').hidden=!collection||!['keeper','pong'].includes(id);
      $('two').setAttribute('aria-pressed',pair);
      $('solo').setAttribute('aria-pressed',!pair);
      $('humanScreen').classList.toggle('aim',collection&&pair&&!live);
      $('matchPanel').hidden=!duelOnly;
      $('samples').hidden=training||duelOnly;
      $('settings').hidden=!training||duelOnly;
      $('go').hidden=training&&!duelOnly&&!live;
      $('go').textContent=live?(active.tape?'结束回放':'结束本局'):duelOnly?'再比一局':pair?'等待同桌发球':book.rows.length?'再玩一局':'开始游戏';
      $('go').disabled=!live&&pair&&collection;
      $('again').hidden=!latest||live;
      $('hold').disabled=!live;
      $('direction').hidden=active?['replay','compare'].includes(active.mode):!collection&&!duelOnly;
      for(const el of controlButtons)el.hidden=!directions[id].includes(arrows[el.dataset.key]);
      $('instruction').textContent=duelOnly?'同一关，实色是你，蓝色影子是 AI。':
        training?'回看你的示范，和 AI 的动作比一比。':
        pair?(id==='keeper'?'鼠标点球门射球，另一人按 ← → 扑球。':'鼠标在左侧选落点，另一人按 ↑ ↓ 接球。'):Player.hint(id);
      for(const k of ['two','solo','toTrain','goodRows','allRows','chooseData','method','amount','versus','learn','freeLab','peers']){
        $(k).disabled=live;
      }
      $('toTrain').disabled=live||!selected(book).length;
      for(const el of $('roundList').querySelectorAll('button,input'))el.disabled=live;
      $('again').textContent=latest?.compare?'再看对比':'再看一次';
      if(duelOnly){
        $('again').hidden=live;$('again').textContent='回到我的示范';
      }
      $('humanScore').hidden=false;
      $('trail').hidden=!active?.tape;
      stepLabel(duelOnly?3:training?2:1);
    }
    function reset(){
      stop();banner();$('elapsed').style.width='0%';
      paint(canvas,g,g.create(Coach.syllabus[0]));
      $('humanState').textContent=pair?'同机双人':'轮到你玩';
      $('humanScore').textContent=pair?'等射手出球':directions[id]+' 方向键';
      caption(pair?'一人出球，一人接球。':'先自己玩一局，再看 AI 怎么学。',
        pair?'鼠标按住瞄准，松手出球。另一位同学用方向键接球。打完一球可以交换角色。':'点「开始游戏」或直接按方向键。可以用下方箭头操作，松开就停止按键。');
      controls();
    }
    function open(t,name,match=false){
      show('studio');team=t;id=t.id;g=t.game;
      if(!books.has(id))books.set(id,{rows:[],pair:false,method:'both',counter:0});
      book=books.get(id);pair=book.pair;duelOnly=false;training=false;learned=false;latest=null;
      $('titleGame').textContent=name;
      $('miniGoal').textContent=id==='keeper'?'看准落点，左右移动扑住球。':id==='pong'?'用左边的红拍接球。':g.goal;
      $('field').setAttribute('aria-label',name+'，'+Player.hint(id));
      $('controlTip').textContent=pair?'鼠标出球，方向键接球。每球结束后可以换手。':Player.hint(id);
      $('method').value=book.method;$('amount').value=String(t.count);
      data();reset();
      if(match)race();
    }
    function setPair(value){
      book.pair=pair=value;latest=null;
      $('controlTip').textContent=value?'一人用鼠标发球，另一人用方向键接。交换角色再来一次。':Player.hint(id);
      reset();
    }
    $('solo').onclick=()=>setPair(false);
    $('two').onclick=()=>setPair(true);
    function describe(r){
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
      $('dataArea').hidden=!n;$('sampleIntro').hidden=!!n;
      $('exportLog').disabled=!n;$('toTrain').disabled=!chosen.length;
      $('summary').innerHTML='<b>'+n+'</b> 局　<b>'+book.rows.reduce((a,r)=>a+r.frames.length,0)+'</b> 条动作';
      $('allRows').textContent=n&&chosen.length===n?'取消全选':'全选';
      $('chosen').textContent='已选 '+chosen.length+' / '+n+' 局';
      scatter(chosen);
      const list=$('roundList');
      const pos=list.scrollTop;
      list.replaceChildren(...book.rows.slice().reverse().map(r=>{
        const row=document.createElement('div');row.className='entry';
        const check=document.createElement('input');check.type='checkbox';check.checked=r.checked;
        check.onchange=()=>{r.checked=check.checked;data();};
        const label=document.createElement('label'),text=document.createElement('span'),sub=document.createElement('small');
        text.textContent='第 '+r.number+' 局 · '+describe(r);
        sub.textContent=fmt(r.score)+' 分　'+r.frames.length+' 条动作';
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
    function aiFor(r){
      const state=r.target?g.challenge.create(r.target):g.create(r.seed);
      return {s:state,w:team.best.w.slice(),blind:team.disabled};
    }
    function start(mode,r,ai=null){
      active={mode,r,ai};paused=false;t0=0;carry=0;drag=null;
      $('elapsed').style.width='0%';$('hold').textContent='暂停';banner();
      controls();$('humanState').textContent=({human:pair?'双人 · 录制中':'单人 · 录制中',duel:'你和 AI',replay:'第 '+r.number+' 局 · 回放',compare:'我的示范 × AI'})[mode];
      paint(canvas,g,r.s);
      $('humanScore').textContent=mode==='duel'?'新题 · 不加入训练':'0 条动作';
      canvas.focus({preventScroll:true});
    }
    function human(target=null){
      if(active||training||duelOnly||pair&&!target)return;
      const run=Player.start(id,{seed:previewSeed(),target});
      start('human',run);
      caption('现在轮到你。',Player.hint(id));
    }
    function moment(){
      const r=active.r, frame=r.frames.at(-1)||active.tape[0], [a,b]=frame.obs;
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
      $('framePos').textContent='第 '+Math.max(1,r.frames.length)+' / '+active.tape.length+' 条';
      $('seek').value=String(Math.max(1,r.frames.length));
    }
    // Rebuild the observation at any instant from the original start and actions.
    $('seek').oninput=()=>{
      if(!active?.tape)return;
      if(!paused)toggle();
      const r=Player.start(id,latest.row);r.number=latest.row.number;
      const bot=active.ai?aiFor(r):null;
      for(const f of active.tape.slice(0,Number($('seek').value))){
        r.frames.push(f);g.step(r.s,...f.action);
        if(bot&&!bot.s.done){
          bot.action=Coach.act(bot.w,g.sense(bot.s),bot.blind);
          g.step(bot.s,...bot.action);
        }
      }
      active.r=r;active.ai=bot;carry=0;paint(canvas,g,r.s);
      if(bot){ctx.save();ctx.globalAlpha=.68;g.ghost(ctx,bot.s,'#00eeff');ctx.restore()}
      banner('我 '+showAction(r.frames.at(-1).action)+(bot?.action?'　·　AI '+showAction(bot.action):''));
      $('humanScore').textContent=r.frames.length+' 条动作';
      $('elapsed').style.width=(100*r.frames.length/active.tape.length)+'%';
      moment();
    };
    function replay(row,compare){
      const r=Player.start(id,row);r.number=row.number;
      latest={row,compare};
      start(compare?'compare':'replay',r,compare?aiFor(row):null);
      active.tape=row.frames;$('trail').hidden=false;$('seek').max=row.frames.length;moment();
      caption(compare?'实色是刚才的你，蓝色影子是 AI。':'看动作回放，哪一步最关键？',
        compare?'两边从同一个位置出发。动作越像，影子就越靠近你。':'拖动动作条就能停在任意一步。回放不会新增记录。');
    }
    function race(){
      stop();duelOnly=true;
      $('matchPlayer').textContent=$('matchAI').textContent='—';
      const r=Player.start(id,{seed:previewSeed()});
      start('duel',r,aiFor(r));
      caption('和你的 AI 比一局。','你和 AI 挑战同一道新题。按方向键操作实色角色，这局成绩不参与训练。');
    }
    function showAction(a){
      const vert=id==='bird'||id==='pong',x=vert?0:a[0],y=vert?a[0]:a[1];
      return (x<-.08?'←':x>.08?'→':'')+(y<-.08?'↑':y>.08?'↓':'')||'松开';
    }
    function finish(){
      const {r,ai,mode}=active;
      const saved=Player.finish(r),me=fmt(saved.score),bot=ai?fmt(ai.s.score):0;
      stop();
      if(mode==='human'){
        saved.number=++book.counter;saved.checked=true;saved.source=pair?'同机双人':'单人';
        book.rows.push(saved);latest={row:saved,compare:false};data();
        $('roundList').scrollTop=0;
        $('humanState').textContent='第 '+saved.number+' 局 · 已记录';
        $('humanScore').textContent=me+' 分';
        banner(describe(saved));
        caption(book.rows.length===1?'先停在「我的示范」，等大家一起看。':'这局要教给 AI 吗？',
          '记下了 '+saved.frames.length+' 条动作。点「回放」看刚才的操作，勾选想教的局，再点「去训练」。');
      }else if(mode==='duel'){
        $('matchPlayer').textContent=me;$('matchAI').textContent=bot;
        $('humanState').textContent='人机挑战 · 结束';$('humanScore').textContent='不加入训练';
        banner('我 '+me+' 分　AI '+bot+' 分');
        caption(me===bot?'这局平手！':me>bot?'这一局你赢了！':'这一局 AI 领先！','想一想，你们从哪一步开始不一样？可以再比一次，也可以回去补充示范。');
      }else{
        $('humanState').textContent='第 '+r.number+' 局 · '+(ai?'同题对比':'回放结束');
        $('humanScore').textContent=r.frames.length+' 条动作';
        banner(ai?'我 '+me+' 分　AI '+bot+' 分':describe(saved));
        if(ai)caption('它学会了你的动作吗？','误差衡量它在示范里的动作有多像你。真正上场时，一次小偏差也会影响下一步。');
        else caption('哪些动作值得保留？','勾选要教给 AI 的记录。失败的示范也可以用来做实验。');
      }
      controls();$('elapsed').style.width='100%';
    }
    function tick(now){
      if(!active||paused||document.hidden||$('dialog').open){t0=0;return}
      const {r,ai,tape}=active;
      const fps=tape?(r.target?23:50):r.target?30:36;
      carry+=(t0?Math.min(now-t0,80):0)*fps/1000;t0=now;
      if(carry<1)return;
      while(carry>=1){
        carry--;
        if(!r.s.done){
          if(tape){
            const f=tape[r.frames.length];r.frames.push(f);g.step(r.s,...f.action);
          }else Player.step(r,keys);
        }
        if(ai&&!ai.s.done){
          ai.action=Coach.act(ai.w,g.sense(ai.s),ai.blind);g.step(ai.s,...ai.action);
        }
        if(r.s.done&&(!ai||ai.s.done))break;
      }
      const aiOnly=r.s.done&&ai&&!ai.s.done;
      paint(canvas,g,aiOnly?ai.s:r.s);
      if(ai&&!aiOnly&&!ai.s.done){
        ctx.save();ctx.globalAlpha=.68;g.ghost(ctx,ai.s,'#00eeff');ctx.restore();
      }
      $('humanScore').textContent=aiOnly?'AI 继续挑战':r.frames.length+' 条动作';
      $('elapsed').style.width=Math.min(100,100*r.frames.length/(tape?.length||({keeper:56,pong:36}[id]||g.limit)))+'%';
      if(tape)moment();
      const a=r.frames.at(-1)?.action;
      if(a)banner((aiOnly?'我已结束':'我 '+showAction(a))+(ai&&ai.action?'　·　AI '+(ai.s.done?'已结束':showAction(ai.action)):''));
      if(r.s.done&&(!ai||ai.s.done))finish();
    }
    function toggle(){
      if(!active)return;
      paused=!paused;t0=0;clear();$('hold').textContent=paused?'继续':'暂停';
    }
    $('hold').onclick=toggle;
    $('go').onclick=()=>{
      if(active){
        const was=active.mode;stop();banner('本局已停止');
        if(was==='human')reset();else controls();
      }else if(duelOnly)race();else human();
    };
    $('again').onclick=()=>{if(duelOnly)open(team,$('titleGame').textContent);else if(latest)replay(latest.row,latest.compare)};
    $('versus').onclick=race;
    $('saveDuel').onclick=()=>$('save').click();
    $('exitDuel').onclick=()=>open(team,$('titleGame').textContent);
    window.addEventListener('keydown',e=>{
      if(!current()||$('dialog').open||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
      if(e.code==='Space'&&active&&e.target===canvas){e.preventDefault();if(!e.repeat)toggle();return}
      const code=keyboard[e.code]||e.key;
      if(!arrows[code]||!directions[id].includes(arrows[code]))return;
      if((training&&!duelOnly)||active?.tape||paused)return;
      e.preventDefault();if(e.repeat)return;
      key(code,true);if(!active&&!duelOnly)human();
    });
    window.addEventListener('keyup',e=>key(keyboard[e.code]||e.key,false));
    function lost(){clear();if(active&&!paused)toggle()}
    window.addEventListener('blur',lost);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)lost()});
    for(const b of controlButtons){
      b.onpointerdown=e=>{
        e.preventDefault();b.setPointerCapture(e.pointerId);key(b.dataset.key,true);
        if(!active&&!duelOnly)human();
      };
      b.onlostpointercapture=b.onpointerup=b.onpointercancel=()=>key(b.dataset.key,false);
    }
    function aim(e){
      const rect=canvas.getBoundingClientRect();
      return g.challenge.aim((e.clientX-rect.left)*960/rect.width,(e.clientY-rect.top)*540/rect.height);
    }
    function aimAt(e){
      const p=aim(e);paint(canvas,g,g.challenge.create(p));g.challenge.guide(ctx,p);banner('松手出球');
    }
    canvas.onpointerdown=e=>{
      if(e.button!==0||!pair||training||duelOnly||active||drag!==null)return;
      e.preventDefault();drag=e.pointerId;canvas.setPointerCapture(drag);aimAt(e);
    };
    canvas.onpointermove=e=>{if(drag===e.pointerId)aimAt(e)};
    canvas.onpointercancel=()=>{drag=null;reset()};
    canvas.onpointerup=e=>{if(drag===e.pointerId){drag=null;human(aim(e))}};
    $('toTrain').onclick=()=>{
      if(!selected(book).length)return;
      training=true;latest=null;change();controls();
    };
    $('chooseData').onclick=()=>open(team,$('titleGame').textContent);
    $('freeLab').onclick=()=>openLab();
    $('keep').onclick=()=>$('save').click();
    $('peers').onclick=()=>{openLab();$('race').click()};
    function change(){
      book.method=$('method').value;learned=false;latest=null;
      const rows=selected(book);
      $('scope').textContent='勾选 '+rows.length+' 局，共 '+rows.reduce((n,r)=>n+r.frames.length,0)+' 条动作。';
      $('methodNote').textContent=({both:'先学习你的动作，再用选中的关卡练习，看看谁的分数更高。',copy:'读每一刻的情况，试着做出和你一样的动作。',evolve:'让一队 AI 挑战勾选的关卡。只看得分，不学你的按键。'})[book.method];
      $('teamSize').hidden=book.method==='copy';$('loss').hidden=true;
      $('learn').textContent=book.method==='evolve'?'训练 1 代':'学我的动作';
      caption('猜一猜，AI 会怎么做？','选好方法后再开始。只想比较两种方法时，把训练编号和勾选的局保持一致。');
      controls();
    }
    $('method').onchange=change;
    $('amount').onchange=()=>team.count=+$('amount').value;
    $('learn').onclick=()=>{
      const rows=selected(book);
      if(!rows.length||active)return;
      team.count=+$('amount').value;
      if(book.method==='evolve'||(book.method==='both'&&learned)){openLab(rows,true);return}
      const result=Coach.imitate(team,rows);
      learned=true;team.copied=true;archiveReset(team);
      team.lastImitation={...result,rounds:rows.map(r=>r.number),metric:'示范帧上每个有效动作维度的均方误差'};
      $('preLoss').textContent=result.before.toFixed(4);$('postLoss').textContent=result.after.toFixed(4);
      $('loss').hidden=false;
      $('learn').textContent=book.method==='both'?'训练 1 代':'再学一次';
      replay(rows.at(-1),true);
    };
    $('exportLog').onclick=$('getData').onclick=()=>{
      const data={format:'ai-game-coach/demonstrations-1',game:id,observations:g.senses,controls:g.actions,
        description:'一帧是一条动作示范。obs 按 observations 排列，action 为方向力度，负数向左或上，正数向右或下。双轴先水平后垂直。checked 表示导出时勾选。',
        generation:team.generation,settings:{count:team.count,rate:team.rate,objective:team.objective,disabled:team.disabled},lastImitation:team.lastImitation??null,records:book.rows};
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
      link.download=id+'-training-'+Date.now()+'.json';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      notice('记录已导出。把文件交给 Codex 分析。想继续训练还要单独保存模型。');
    };
    return {open,stop,tick};
  }
  globalThis.Practice={mount};
})();
