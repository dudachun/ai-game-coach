(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const ctx=id=>$(id).getContext('2d');
  const teams=new Map(), rivals=new Map();
  const fmt=x=>Number(x).toFixed(2);
  const rules={
    bird:'飞得远、穿门多、靠近洞口中心，分数就高。',
    car:'开得远，还要尽量贴近路中心。',
    fish:'吃得多、靠近下一颗食物就能得分。吃完后越快分越高。',
    keeper:'扑住球占 80 分，站得准占 20 分。',
    rocket:'要靠近星环并减速。停稳后，用时越短分越高。',
    pong:'接球占 80 分，球拍对得准占 20 分。'
  };
  const trainingSeed=()=>1+Math.floor(Math.random()*9999);
  let page='menu', team, remaining=0, fileMode;
  let play=null, duel=null, stopped=false, speed=1, last=0, carry=0, nextLoop=0, msgTimer;
  function notice(s){
    clearTimeout(msgTimer); $('notice').textContent=s; $('notice').hidden=false;
    msgTimer=setTimeout(()=>$('notice').hidden=true,4200);
  }
  function popup(title,body,ok='明白了',effect){
    $('dialogTitle').textContent=title;
    $('dialogBody').textContent=body;
    const confirm=document.createElement('button');
    confirm.className='primary';confirm.textContent=ok;
    confirm.onclick=()=>{$('dialog').close();effect?.()};
    $('dialogButtons').replaceChildren(confirm);
    $('dialog').showModal();
  }
  document.querySelector('.close').onclick=()=>$('dialog').close();
  $('guide').onclick=()=>popup('两种方式，都能教 AI',
    '手动训练　自己玩。每关一分钟，失误后接着玩。球类可以两人共用电脑，鼠标出球，方向键接球。结束后，在「我的示范」勾选片段，让 AI 学你的动作。\n\n自动训练　点一次开始，AI 每 10 秒选拔一代，全程 18 代。你可以暂停观察，或提前结束。\n\n两种方式共用这个游戏的 AI。「重新训练」能让它回到起点。离开前请保存模型，示范记录需单独导出。');
  let batch=[];
  const games={bird:'飞行小鸟',car:'赛车',fish:'小鱼',keeper:'守门员',rocket:'火箭',pong:'乒乓球'};
  const studio=Practice.mount({notice,paint,show,openLab,archiveReset:t=>archives.delete(t),archive:(t,c)=>archives.set(t,c),restart,popup});
  function restart(){
    const id=team.id;
    popup('重新训练'+games[id]+'？','这个游戏的 AI 将回到第 0 代，本局和成绩会清空。其他游戏和已经下载的文件不受影响。','确认重新训练',()=>{
      const keep=$('retain').checked;
      studio.clearBook(id,keep);
      rivals.delete(id);duel=null;
      teams.set(id,new Coach.Team(id,null,team.seed));
      choose(id);notice(keep?'已回到第 0 代，保留了示范。':'已回到第 0 代，可以重新开始。');
    });
    const label=document.createElement('label');
    label.innerHTML='<input type="checkbox" id="retain"> 保留已录好的示范';
    $('dialogBody').append(label);
    const cancel=document.createElement('button');cancel.textContent='取消';cancel.className='soft';
    cancel.onclick=()=>$('dialog').close();
    const save=document.createElement('button');save.textContent='先保存模型';save.className='link';
    save.onclick=()=>$('save').click();$('dialogButtons').prepend(save,cancel);cancel.focus();
  }
  function show(section){
    if(page==='studio')studio.stop();
    stopTraining();page=section;clearTimeout(msgTimer);$('notice').hidden=true;
    for (const id of ['menu','studio','lab','contest'])$(id).hidden=id!==page;
    window.scrollTo(0,0);
    last=0;carry=0;nextLoop=0;stopped=false;
  }
  function paint(canvas,g,s){
    const c=canvas.getContext('2d');
    c.save(); c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,960,540);g.draw(c,s);c.restore();
  }
  for (const [i,id] of Coach.names.entries()) {
    const g=Games[id],el=document.createElement('button');
    el.className='card';el.dataset.game=id;
    el.innerHTML='<canvas width="960" height="540" aria-hidden="true"></canvas><span class="num"></span><span class="copy"><strong></strong><small></small><i aria-hidden="true">↗</i></span>';
    el.querySelector('.num').textContent='0'+(i+1);
    el.querySelector('strong').textContent=games[id];
    const mode=document.createElement('span');mode.className='kind';
    mode.textContent=['keeper','pong'].includes(id)?'单人 / 同机双人':'单人';
    el.append(mode);
    el.querySelector('small').textContent=id==='keeper'?'左右移动，扑住同桌或电脑射来的球。':id==='pong'?'上下移动红拍，接住对方的发球。':id==='rocket'?'飞进星环，减速停稳。':id==='bird'?'穿过云端石门，试试连续升降。':id==='fish'?'追上星果，小心它会漂走。':g.goal;
    el.onclick=()=>choose(id);
    $('cards').append(el);
    const sample=g.create(Coach.syllabus[0]);
    paint(el.querySelector('canvas'),g,sample);
  }
  function choose(id){
    if(!teams.has(id))teams.set(id,new Coach.Team(id,null,trainingSeed()));
    team=teams.get(id);
    batch=[];
    studio.open(team,games[id]);
  }
  function openLab(records=[],start=false){
    show('lab');batch=records;
    manual=true;point=null;$('resultBox').hidden=true;
    const g=team.game;
    $('arena').setAttribute('aria-label',g.challenge.hint+'也可以用方向键瞄准，再按空格。');
    $('gameName').textContent=g.name;$('gameGoal').textContent=g.goal;
    $('idea').textContent='试一试：'+g.idea;
    $('senses').replaceChildren(...g.senses.map(name=>{const d=document.createElement('div');d.textContent=name;return d}));
    $('actions').textContent=g.actions;
    $('blind').replaceChildren(new Option('全部看见','-1'),...g.senses.map((s,i)=>new Option(s,i)));
    $('course').value='0';speed=1;$('speed').textContent='1×';
    sync();preview();
    if(start)begin();
  }
  $('home').onclick=$('allGames').onclick=()=>{
    if(page==='studio'&&studio.playing())popup('先结束这一局？','已完成的示范和代数会保留。','换游戏',()=>show('menu'));
    else show('menu');
  };
  $('back').onclick=()=>choose(team.id);
  $('challengeMe').onclick=()=>studio.open(team,games[team.id],true);
  $('toLab').onclick=()=>choose(team.id);
  function sync(){
    for (const field of ['count','rate','objective','blind']){
      $(field).value=String(team[field==='blind'?'disabled':field]);
      $(field).disabled=remaining>0;
    }
    $('curriculum').hidden=!batch.length||remaining>0;
    $('curriculum').textContent='用勾选的 '+batch.length+' 道题选拔。三场练习均分只供对照。';
    $('challengeMe').hidden=remaining>0;
    $('seed').textContent='训练编号 '+team.seed;
    $('gen').textContent=team.generation;
    $('points').textContent=fmt(team.best.score);
    $('train').textContent='训练 1 代';
    for(const id of ['load','race','reset','changeSeed'])$(id).disabled=remaining>0;
    const start=team.history[0],delta=team.best.score-start;
    $('report').textContent=team.history.length===1?'当前起点 '+fmt(start)+' 分。满分 100，练习分是三个场地的均分。':
      '相对图中起点 '+(delta>0?'+':'')+fmt(delta)+' 分。曲线记录最近 '+team.history.length+' 次测评。';
    $('callout').textContent=remaining?'观察选拔过程':team.disabled>=0?'少看一条信息，会怎样？':team.generation?'换到练习场 02 或 03，看看它还会吗？':'先观察一次，它最容易在哪儿失手？';
    $('tip').textContent=remaining?'每代选出领先的大脑。曲线显示练习分，训练结束后会播放新选手的表现。':
      team.disabled>=0?'已遮住「'+team.game.senses[team.disabled]+'」。切回「全部看见」可以恢复。':
      team.generation?'记下成绩，保存模型。可以改一条规则再练，也可以进入挑战赛试试陌生场地。':rules[team.id]+' 看完后点「训练 1 代」。';
    [...$('senses').children].forEach((el,i)=>el.style.textDecoration=team.disabled===i?'line-through':'none');
    trend();
  }
  function trend(){
    const c=ctx('trend'), v=team.history;
    c.clearRect(0,0,640,132);c.lineWidth=2;c.strokeStyle='#ddd4c9';
    for(const y of [10,66,122]){c.beginPath();c.moveTo(7,y);c.lineTo(633,y);c.stroke()}
    c.strokeStyle='#aa5843';c.fillStyle='#aa5843';c.lineWidth=4;c.beginPath();
    v.forEach((s,i)=>c.lineTo(10+620*i/Math.max(5,v.length-1),122-1.12*s));c.stroke();
    v.forEach((s,i)=>{c.beginPath();c.arc(10+620*i/Math.max(5,v.length-1),122-1.12*s,i===v.length-1?7:4,0,2*Math.PI);c.fill()});
  }
  function brain(obs,w,blind){
    const c=ctx('network'),h=[],u=Coach.act(w,obs,blind,h);
    const axes=['fish','rocket'].includes(team.id)?2:1;
    c.clearRect(0,0,470,264);
    function join(x,y,x2,y2,v){
      c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);
      c.strokeStyle=v>0?'#bd745977':'#436b765e';c.lineWidth=Math.min(4,.7+Math.abs(v));c.stroke();
    }
    function dot(x,y,v){
      c.beginPath();c.arc(x,y,9+Math.min(1,Math.abs(v))*5,0,2*Math.PI);
      c.fillStyle=v>=0?'#ac5843':'#337480';c.globalAlpha=.38+.62*Math.min(1,Math.abs(v));c.fill();c.globalAlpha=1;
    }
    for(let j=0;j<6;j++){
      for(let i=0;i<4;i++)if(i!==blind)join(20,33+i*66,230,22+j*44,w[j*5+i]);
      for(let k=0;k<axes;k++)join(230,22+j*44,446,axes===1?132:85+94*k,w[30+7*k+j]);
    }
    for(let i=0;i<4;i++)if(i!==blind)dot(20,33+i*66,obs[i]);
    h.forEach((v,i)=>dot(230,22+i*44,v));
    for(let k=0;k<axes;k++)dot(446,axes===1?132:85+94*k,u[k]);
  }
  function runner(m,seed,canvas){
    const g=Games[m.game];
    return {m,g,seed,canvas:$(canvas),s:g.create(seed),n:0};
  }
  function advance(r){
    if(r.s.done||r.n>=r.g.limit)return;
    const [a,b]=Coach.act(r.m.weights,r.g.sense(r.s),r.m.disabled);
    r.g.step(r.s,a,b);r.n++;
  }
  function render(r){
    paint(r.canvas,r.g,r.s);
    if(page==='lab'){
      $('live').textContent=r.s.detail;
      if(!r.s.done)brain(r.g.sense(r.s),r.m.weights,r.m.disabled);
    }
  }
  // In student mode the last point is a new exercise; competitions never use it.
  let manual=true, point=null, trial=null, movie=null, drag=null, replaying=false;
  const archives=new WeakMap();
  const ids=['组队','试练','选拔','复测'];
  const nowGame=()=>team.game;
  const newPoint=()=>nowGame().challenge.aim(team.id==='pong'?182:710,190);
  function finishView(){
    $('movieBar').hidden=true;$('lesson').hidden=true;$('record').hidden=false;
    $('race').hidden=false;document.querySelector('.filing').hidden=false;
    $('outcome').hidden=true;
    $('playfield').classList.toggle('manual',manual);
    $('replay').disabled=false;
    $('course').disabled=false;
    $('auto').disabled=$('manual').disabled=false;
    $('film').disabled=!archives.has(team);
    $('manual').setAttribute('aria-pressed',manual);
    $('auto').setAttribute('aria-pressed',!manual);
    $('site').hidden=manual;$('gesture').textContent=manual?team.game.challenge.hint:'AI 在三场练习中自动挑战';
    $('replay').textContent=manual?(point?'同题再试':team.game.challenge.label):'再看一次';
    $('train').disabled=false;
  }
  function drawAim(target){
    const g=team.game;const s=g.challenge.create(target);
    paint($('arena'),g,s);g.challenge.guide(ctx('arena'),target);
    brain(g.sense(s),team.best.w,team.disabled);
    $('watch').textContent='第 '+team.generation+' 代';
    $('live').textContent='松手'+(team.id==='keeper'?'射门':team.id==='pong'?'发球':'开始');
    $('outcome').hidden=true;
  }
  function preview(){
    stopped=false;nextLoop=0;last=0;carry=0;trial=null;drag=null;
    $('freeze').textContent='暂停';$('freeze').disabled=false;
    finishView();
    if(manual){
      drawAim(point||newPoint());$('freeze').disabled=true;
      $('live').textContent='等你出题';
      $('callout').textContent=team.disabled>=0?'少看一条信息，会怎样？':'第一步，给它出一道题。';
      $('tip').textContent=team.disabled>=0?'现在它看不到「'+team.game.senses[team.disabled]+'」。试完再恢复「全部看见」。':'先看它怎么应对，再训练一代。'+rules[team.id];
      return;
    }
    play=runner(team.model(),Coach.syllabus[+$('course').value],'arena');
    $('watch').textContent='第 '+play.m.generation+' 代 · 自动示范';
    render(play);
  }
  function makeRun(m,target,field){
    const g=Games[m.game];
    return {m,g,canvas:$('arena'),s:target?g.challenge.create(target):g.create(field),n:0};
  }
  function shoot(p){
    if(!manual||movie)return;
    point=p;drag=null;stopped=false;carry=last=0;
    $('freeze').disabled=false;$('freeze').textContent='暂停';$('outcome').hidden=true;
    $('resultBox').hidden=true;
    $('train').disabled=true;
    $('replay').textContent='同题再试';
    $('watch').textContent='第 '+team.generation+' 代 · 你的题目';
    trial=makeRun(team.model(),p);
    $('callout').textContent='看它往哪里动。';$('tip').textContent=rules[team.id];
    render(trial);
  }
  function trialStep(dt){
    if(!trial||trial.s.done)return;
    carry+=dt*.06*speed;
    while(carry>=1){advance(trial);carry--}
    render(trial);
    if(trial.s.done){
      const res=team.game.challenge.result(trial.s);
      $('outcome').hidden=false;$('outcome').textContent=res;
      $('live').textContent='本题 '+fmt(trial.s.score)+' 分';
      $('callout').textContent='训练一代，再试同一道题。';
      $('tip').textContent=batch.length?'这里只测试新题。选拔仍用你勾选的 '+batch.length+' 道题。':'你刚出的题占选拔成绩的 25%。也可以点画面换一道题，只有最后一次出题会加入训练。';
      $('freeze').disabled=true;$('train').disabled=false;
    }
  }
  function pointer(e){
    const rect=$('arena').getBoundingClientRect();
    return team.game.challenge.aim(960*(e.clientX-rect.left)/rect.width,540*(e.clientY-rect.top)/rect.height);
  }
  $('arena').onpointerdown=e=>{
    if(page!=='lab'||!manual||movie||e.button!==0||drag!==null)return;
    e.preventDefault();drag=e.pointerId;$('arena').setPointerCapture(drag);
    trial=null;drawAim(pointer(e));
  };
  $('arena').onpointermove=e=>{
    if(e.pointerId===drag&&manual&&!movie)drawAim(pointer(e));
  };
  $('arena').onpointercancel=()=>{if(drag!==null){drag=null;preview()}};
  $('arena').onpointerup=e=>{if(e.pointerId===drag)shoot(pointer(e))};
  $('arena').onkeydown=e=>{
    if(!manual||movie||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
    e.preventDefault();
    if([' ','Enter'].includes(e.key)){shoot(point||newPoint());return}
    const t=point||newPoint();
    point=team.game.challenge.aim(t.x+(e.key==='ArrowRight'?32:e.key==='ArrowLeft'?-32:0),t.y+(e.key==='ArrowUp'?-20:e.key==='ArrowDown'?20:0));
    trial=null;drawAim(point);$('train').disabled=false;
  };
  function setMode(on){manual=on;sync();preview()}
  $('auto').onclick=()=>setMode(false);
  $('manual').onclick=()=>setMode(true);
  $('course').onchange=preview;
  $('replay').onclick=()=>manual?shoot(point||newPoint()):preview();
  $('freeze').onclick=()=>{stopped=!stopped;$('freeze').textContent=stopped?'继续':'暂停';if(stopped)nextLoop=0};
  $('speed').onclick=()=>{speed=({1:2,2:4,4:.5,.5:1})[speed];$('speed').textContent=speed+'×'};
  function stopTraining(){
    if(!movie)return;
    movie=null;remaining=0;drag=null;
    sync();finishView();
  }
  function begin(repeat=false){
    if(movie)return;
    const example=batch[batch.length-1];
    if(!repeat&&example){
      point=example.target;manual=!!point;
    }
    if(!repeat&&manual&&!point)point=newPoint();
    const c=repeat?archives.get(team):team.prepare(manual?point:null,batch);
    if(!c)return;
    if(!repeat)c.field=example?.seed??Coach.syllabus[+$('course').value];
    else {
      manual=!!c.target;
      if(manual)point=c.target;
      $('course').value=String(Math.max(0,Coach.syllabus.indexOf(c.field)));
      finishView();
    }
    const rows=c.entrants.map(u=>makeRun({...c.before,weights:u.w},c.target,c.field));
    const best=c.ranked[0], champion=rows[best.id-1];
    const before=makeRun(c.before,c.target,c.field);
    const after=makeRun({...c.before,weights:best.w},c.target,c.field);
    // Match animation length to the actual exercise, even after a student changes a rule.
    const frames=c.target?Math.max(...c.entrants.map(x=>x.ticks)):team.game.limit;
    const times=[3000,Math.max(3100,Math.min(5700,frames*21)),3300,Math.max(1950,Math.min(4500,frames*17))];
    movie={c,rows,champion,before,after,frames,times,ms:0,chapter:-1};
    replaying=repeat;remaining=1;trial=null;stopped=false;carry=last=0;drag=null;
    sync();
    $('record').hidden=$('race').hidden=$('resultBox').hidden=$('outcome').hidden=true;
    $('movieBar').hidden=$('lesson').hidden=false;
    $('playfield').classList.remove('manual');
    document.querySelector('.filing').hidden=true;
    $('episode').textContent=(repeat?'重看':'训练')+'第 '+(c.before.generation+1)+' 代';
    $('stamp').textContent=c.automatic?'自动 · 第 '+c.level+' 关':c.recordCount?c.recordCount+' 道自选题':c.target?'我的题目':'自动示范';
    $('gesture').textContent='可以暂停，或点倍速慢慢看';
    $('freeze').disabled=false;$('freeze').textContent='暂停';
    for(let id of ['auto','manual','replay','film','course'])$(id).disabled=true;
    $('train').textContent=repeat?'结束重看':'暂停讲解';
    $('train').disabled=false;
    filmStep(0);
  }
  function stage(ch){
    const {c,rows}=movie, best=c.ranked[0], total=rows.length, box=$('board');
    box.replaceChildren();
    [...$('chapters').children].forEach((item,i)=>item.className=i<ch?'done':i===ch?'on':'');
    $('watch').textContent=(ch+1)+' / 4 · '+ids[ch];
    const label=(title,explain,action,hint)=>{
      $('stageName').textContent=title;$('explain').textContent=explain;
      $('callout').textContent=action;$('tip').textContent=hint;
    };
    const id=n=>String(n).padStart(2,'0')+' 号';
    if(ch===0){
      const kids=c.entrants.filter(row=>row.kind==='后代');
      const m=kids.find(k=>k.diff.length)||kids[0];
      const fresh=c.entrants.filter(row=>row.kind==='新手').length;
      const cells=document.createElement('div');cells.className='gene';
      m.w.forEach((_,i)=>{const cell=document.createElement('i');cell.dataset.index=i;cells.append(cell)});
      box.append(cells);movie.cells=cells;movie.changes=m.diff;
      $('live').textContent=total+' 名选手';
      label('复制一个大脑，改动一点点',id(m.id)+'是后代。每个方格代表一个参数，橙色是变过的。这次改了 '+m.diff.length+' 个。', '先猜猜，复制出来的选手会一样吗？','这一队有 '+(total-kids.length-fresh)+' 名原选手、'+kids.length+' 名后代和 '+fresh+' 名随机加入的新手。');
      paint($('arena'),team.game,rows[0].s);
      if(c.target)team.game.challenge.guide(ctx('arena'),c.target);
    } else if(ch===1){
      const cells=document.createElement('div');cells.className='botgrid';
      rows.forEach((r,i)=>{const tag=document.createElement('b');tag.textContent=String(i+1).padStart(2,'0');if(total>48)tag.className='large';cells.append(tag)});
      movie.cells=cells;box.append(cells);
      label('同一道题，各自做决定','每个编号代表一名选手。绿色还在尝试，灰色已经结束。','看看它们在哪里分开。','实色选手和半透明选手都在独立判断。位置重合时，看起来像一位。');
    } else if(ch===2){
      const top=c.ranked.slice(0,3);
      for(const item of top){
        const row=document.createElement('div');row.className='barline';
        row.innerHTML='<span></span><div><i></i></div><span></span>';
        row.firstChild.textContent=id(item.id);
        row.lastChild.textContent=fmt(item.value);
        row.querySelector('i').style.width=Math.max(1,100*item.value/(best.value||1))+'%';
        box.append(row);
      }
      $('live').textContent=id(best.id)+' 排第一';
      label('选出表现最好的大脑','这里是选拔前 3 名。排名前 '+c.keep+' 的选手能把参数传给下一代。','为什么选中 '+id(best.id)+'？',c.automatic?'根据本代三道训练题评分，画面展示最后一题。':c.recordCount?'依据你勾选的 '+c.recordCount+' 道题选拔。画面回放其中最后一题。':c.target?'三场练习表现占 75%，你出的题占 25%。'+(c.before.weights.every((w,i)=>w===best.w[i])?'原来的冠军守住了第一名。':'领先者换了！'):'用三场练习的综合表现来选，单场最快不一定排第一。');
    } else {
      const n=document.createElement('div');n.className='numbers';
      for(const [name,v] of [['练习原均分',c.entrants[0].score],['练习新均分',best.score]]){
        const cell=document.createElement('b'),legend=document.createElement('small');legend.textContent=name;
        cell.append(legend,fmt(v));n.append(cell);
      }
      box.append(n);$('live').textContent='同题复测';
      label('同一道题，再来一次','彩色是本代冠军，半透明灰色是上一代。重合说明它们做了相似的选择。','你看到了什么变化？','练习均分只算三个练习场。原地踏步或暂时退步都可能发生。');
    }
  }
  const inks=['#ffe18c','#65e8fe','#ef97ef','#8df2b0','#ffa786'];
  function shade(r,color,alpha){
    const c=ctx('arena');c.save();c.globalAlpha=alpha;r.g.ghost(c,r.s,color);c.restore();
  }
  function advanceTo(r,n){while(r.n<n&&!r.s.done&&r.n<r.g.limit)advance(r)}
  function filmStep(dt){
    const f=movie;
    f.ms+=dt*speed;
    let ch=0,t=f.ms;
    while(ch<4&&t>=f.times[ch]){t-=f.times[ch];ch++}
    if(ch===4){endFilm();return}
    const ratio=t/f.times[ch];
    if(f.chapter!==ch){f.chapter=ch;stage(ch)}
    $('progress').style.width=((ch+ratio)*25)+'%';
    if(ch===0){
      f.changes.forEach((i,k)=>f.cells.children[i].classList.toggle('changed',k/44<ratio*1.2));
    }else if(ch===1){
      const until=Math.ceil(f.frames*Math.min(1,ratio*1.05));
      let finished=0;
      f.rows.forEach((r,i)=>{
        advanceTo(r,until);
        if(r.s.done){finished++;f.cells.children[i].classList.add('final')}
      });
      const focus=f.champion.s.done?(f.rows.find(r=>!r.s.done)||f.champion):f.champion;
      paint($('arena'),focus.g,focus.s);
      if(!focus.s.done)brain(focus.g.sense(focus.s),focus.m.weights,focus.m.disabled);
      f.rows.forEach((r,i)=>{if(r!==focus&&(!r.s.done||['keeper','pong','fish','rocket'].includes(team.id)))shade(r,inks[i%5],r.s.done?.36:.54)});
      $('live').textContent=finished+' / '+f.rows.length+' 已完成';
    }else if(ch===2){
      advanceTo(f.champion,f.champion.g.limit);
      paint($('arena'),team.game,f.champion.s);
      for(const el of $('board').querySelectorAll('i'))el.style.transform='scaleX('+Math.min(1,ratio*3.5)+')';
    }else {
      const until=Math.ceil(f.frames*Math.min(1,ratio*1.12));
      advanceTo(f.before,until);advanceTo(f.after,until);
      paint($('arena'),team.game,f.after.s);
      if(!f.after.s.done)brain(team.game.sense(f.after.s),f.after.m.weights,f.after.m.disabled);
      if(!f.before.s.done||f.before.n===f.after.n||!['car','bird'].includes(team.id))shade(f.before,'#bac2ce',.56);
    }
  }
  function endFilm(){
    const f=movie;
    if(!replaying){team.accept(f.c);archives.set(team,f.c)}
    movie=null;remaining=0;stopped=false;
    sync();preview();
    const c=f.c, best=c.ranked[0], n=c.before.generation;
    const summary=$('resultBox'),title=document.createElement('b');
    summary.hidden=false;
    title.textContent=(replaying?'重看完成 · ':'')+'第 '+n+' 代 → 第 '+(n+1)+' 代';
    summary.replaceChildren(title);
    if(c.target){
      advanceTo(f.before,team.game.limit);advanceTo(f.after,team.game.limit);
      const old=team.game.challenge.result(f.before.s),newText=team.game.challenge.result(f.after.s);
      summary.append('原来：'+old,document.createElement('br'),'现在：'+newText);
      if(manual){
        point=c.target;trial=f.after;render(trial);
        $('watch').textContent='第 '+(n+1)+' 代 · 同题复测';
        $('live').textContent='本题 '+fmt(f.after.s.score)+' 分';
        $('outcome').hidden=false;$('outcome').textContent=newText;
        $('replay').textContent='同题再试';
      }
    }else if(c.recordCount){
      advanceTo(f.before,team.game.limit);advanceTo(f.after,team.game.limit);
      summary.append('回放题得分从 '+fmt(f.before.s.score)+' 变成 '+fmt(f.after.s.score)+'。');
      play=f.after;stopped=true;render(play);$('watch').textContent='示范关卡 · 同题复测';
      $('freeze').textContent='继续';$('live').textContent='本题 '+fmt(f.after.s.score)+' 分';
    }else summary.append('三场均分从 '+fmt(c.entrants[0].score)+' 变成 '+fmt(best.score)+'。');
    $('callout').textContent='换一道题，看看它还会吗？';
    $('tip').textContent=manual?team.game.challenge.hint+' 也可以重看这一代，找出它变了什么。':'切到另一个练习场，或选「我来出题」自己试。';
  }
  $('film').onclick=()=>begin(true);
  $('train').onclick=()=>{
    if(!movie){begin();return}
    if(replaying){stopTraining();preview();return}
    $('freeze').click();
  };
  $('freeze').addEventListener('click',()=>{if(movie&&!replaying)$('train').textContent=stopped?'继续讲解':'暂停讲解'});

  function tick(now){
    requestAnimationFrame(tick);
    if(page==='studio'){studio.tick(now);return}
    if(page==='menu'||stopped||document.hidden||$('dialog').open){last=0;return}
    if(page==='lab'&&(movie||manual)){
      const delta=last?Math.min(85,now-last):0;last=now;
      if(movie)filmStep(delta);else trialStep(delta);
      return;
    }
    let runs=page==='lab'?[play]:duel?.runs;
    if(!runs)return;
    if(nextLoop){
      if(now<nextLoop)return;
      nextLoop=0;last=0;carry=0;
      for(const r of runs){r.n=0;r.s=r.g.create(r.seed);render(r)}
    }
    const dt=last?Math.min(now-last,80):0;last=now;
    carry+=dt*.06*(page==='lab'?speed:1);
    const count=Math.floor(carry);carry-=count;
    if(!count)return;
    for(const r of runs){
      for(let k=0;k<count;k++)advance(r);
      render(r);
    }
    if(runs.every(r=>r.s.done||r.n>=r.g.limit))nextLoop=now+1200;
  }
  $('reset').onclick=restart;
  $('changeSeed').onclick=()=>{
    popup('从同一起点再试一次','每个人有自己的训练编号，它决定新手和后代的随机变化。和同学用相同编号从头训练，就能只比较一条规则。比赛用另一组场地。\n\n开始后当前项目将回到第 0 代，记得先保存模型。','从头训练',()=>{
      const n=input.valueAsNumber;
      if(!Number.isInteger(n)||n<1||n>9999){notice('编号应为 1 到 9999 的整数，原训练已保留。');return}
      teams.set(team.id,new Coach.Team(team.id,null,n));const chosen=batch;choose(team.id);openLab(chosen);
    });
    const input=document.createElement('input');input.type='number';input.min='1';input.max='9999';input.value=team.seed;
    const label=document.createElement('label');label.textContent='训练编号 ';label.append(input);$('dialogBody').append(document.createElement('br'),label);
  };
  $('count').onchange=()=>{team.count=+$('count').value;notice('下一代将有 '+team.count+' 个选手。')};
  $('rate').onchange=()=>{team.rate=+$('rate').value;notice('下一代开始采用新的变异率。')};
  function recheck(){
    const score=team.best.score;
    team.disabled=+$('blind').value;team.objective=$('objective').value;
    team.resetPool(team.best.w);archives.delete(team);$('resultBox').hidden=true;sync();preview();
    notice('用同一个大脑重测，'+fmt(score)+' 分 → '+fmt(team.best.score)+' 分。曲线从这里重新记录。');
  }
  $('blind').onchange=$('objective').onchange=recheck;
  $('save').onclick=()=>{
    const a=document.createElement('a'), blob=new Blob([JSON.stringify(team.model())],{type:'application/json'});
    a.href=URL.createObjectURL(blob);
    a.download=team.id+'-gen'+team.generation+'-'+Date.now()+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    notice('已请求下载选手模型。下次选同一项目，点「载入模型」即可导入。');
  };
  function pick(mode){fileMode=mode;$('file').value='';$('file').click()}
  $('load').onclick=$('bring').onclick=()=>pick('load');
  $('peer').onclick=()=>pick('rival');
  $('file').onchange=async()=>{
    const f=$('file').files[0], owner=team, dest=fileMode, from=page;
    if(!f)return;
    try {
      if(f.size>32768)throw Error('模型文件过大，请选训练营导出的 JSON。');
      const model=Coach.parse(await f.text(),owner.id);
      if(team!==owner||remaining||page!==from||studio.playing())return;
      if(dest==='load'){
        const apply=()=>{teams.set(owner.id,new Coach.Team(owner.id,model));choose(owner.id);if(from==='lab')openLab();notice('已载入第 '+model.generation+' 代选手，将从这个大脑重建训练队伍。')};
        if(owner.generation||owner.copied)popup('载入第 '+model.generation+' 代？','载入会替换当前项目的训练进度。需要保留时，先保存自己的模型。','载入模型',apply);
        else apply();
      }else{rivals.set(owner.id,model);setupDuel();notice('同学模型已就位，点击「开始比赛」。')}
    }catch(e){notice(e.message)}
  };
  $('race').onclick=$('peers').onclick=()=>{show('contest');setupDuel()};
  $('origin').onclick=()=>{rivals.delete(team.id);setupDuel()};
  $('code').oninput=setupDuel;
  function setupDuel(){
    const id=team.id, friend=rivals.get(id);
    duel={left:team.model(),right:friend||{...team.model(),weights:team.origin,disabled:-1,generation:0}};
    $('raceTitle').textContent=team.game.name+'挑战赛';
    $('opponent').textContent=friend?'本场对手是同学的模型。':'先和初始选手比一比，或选同学发给你的 JSON。';
    $('origin').hidden=!friend;
    const line=(name,m)=>name+' · 第 '+m.generation+' 代'+(m.disabled>=0?'（已遮挡）':'');
    $('aName').textContent=line('我',duel.left);
    $('bName').textContent=line(friend?'同学':'初始选手',duel.right);
    $('aScore').textContent=$('bScore').textContent='—';
    $('result').textContent='先约好赛题号。用同一版本、同一个项目来比赛，分数由这台电脑现场计算。';
    $('rounds').replaceChildren();$('replayHelp').textContent='';
    for(const id of ['sideA','sideB'])paint($(id),team.game,team.game.create(Coach.syllabus[0]));
  }
  function replayDuel(i){
    const seed=duel.match.seeds[i];last=0;carry=0;nextLoop=0;
    duel.runs=[runner(duel.left,seed,'sideA'),runner(duel.right,seed,'sideB')];
    duel.runs.forEach(render);
    [...$('rounds').children].forEach((el,j)=>el.classList.toggle('chosen',j===i));
    $('replayHelp').textContent='正在回放第 '+(i+1)+' 场。点任一场看双方表现，左边是你的分数。再挑战时换一个没练过的赛题号。';
  }
  $('battle').onclick=()=>{
    try{
      const code=$('code').valueAsNumber, m=Coach.race(duel.left,duel.right,code);
      duel.match=m;$('aScore').textContent=fmt(m.avgA)+' 分';$('bScore').textContent=fmt(m.avgB)+' 分';
      const gap=Math.abs(m.avgA-m.avgB);
      $('result').textContent='赛题 '+code+'　'+(gap===0?'双方平局！':(m.avgA>m.avgB?'你领先 ':'对手领先 ')+fmt(gap)+' 分。')+' 哪一场的分差最大？';
      $('rounds').replaceChildren(...m.seeds.map((_,i)=>{
        const el=document.createElement('button');
        el.textContent='第 '+(i+1)+' 场';
        const score=document.createElement('strong');score.textContent=fmt(m.a[i])+' / '+fmt(m.b[i]);
        el.append(score);el.onclick=()=>replayDuel(i);return el;
      }));
      replayDuel(0);
    }catch(e){notice(e.message)}
  };
  $('remix').onclick=()=>{
    popup('让 Codex 陪你改造','把下面的话和自己的想法一起发给 Codex。修改前，先在 Codex 打开解压后的作品文件夹。');
    const box=document.createElement('textarea');
    box.value='请用 GitHub 上杜大春的 dudachun/ai-game-coach 技能帮我改造'+team.game.name+'。没有装这个技能时，直接在当前网页项目里做。先复制一份作品，保留班级比赛原版。我的想法是：'+team.game.idea;
    $('dialogBody').append(box);box.focus();box.select();
    const btn=document.createElement('button');btn.className='soft';btn.textContent='复制提示词';
    btn.onclick=async()=>{box.focus();box.select();try{await navigator.clipboard.writeText(box.value);btn.textContent='已复制'}catch{btn.textContent='已选中，请手动复制'}};
    $('dialogButtons').prepend(btn);
  };
  const first=document.body.dataset.project||location.hash.slice(1);
  if(Coach.names.includes(first))choose(first);
  requestAnimationFrame(tick);
})();
