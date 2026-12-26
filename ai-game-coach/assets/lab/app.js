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
  let page='menu', team, remaining=0, timer, fileMode;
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
  $('guide').onclick=()=>popup('第一次训练，跟着做一次',
    '1　先选自己最想玩的项目。看一遍初始选手怎样失手。\n\n2　点「训练 5 代」。每代都有一群不同的选手，电脑挑出表现好的大脑，复制后随机改一点。观察哪一场进步最多。\n\n3　先保存模型，再试着只改一条训练规则。关闭页面前请保存，网页不会上传你的模型。\n\n4　进入挑战赛，和初始选手比，或导入同学同项目的模型。双方使用同一版本、同一赛题号。\n\n5　想改造游戏？点训练页下方的「获取创作提示词」，交给 Codex。');
  function show(section){
    stopTraining();page=section;clearTimeout(msgTimer);$('notice').hidden=true;
    for (const id of ['menu','lab','contest'])$(id).hidden=id!==page;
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
    el.querySelector('strong').textContent=g.name;
    el.querySelector('small').textContent=g.goal;
    el.onclick=()=>choose(id);
    $('cards').append(el);
    const sample=g.create(Coach.syllabus[0]);
    paint(el.querySelector('canvas'),g,sample);
  }
  function choose(id){
    show('lab');
    if(!teams.has(id))teams.set(id,new Coach.Team(id,null,trainingSeed()));
    team=teams.get(id);
    const g=team.game;
    $('gameName').textContent=g.name;$('gameGoal').textContent=g.goal;
    $('idea').textContent='试一试：'+g.idea;
    $('senses').replaceChildren(...g.senses.map(name=>{const d=document.createElement('div');d.textContent=name;return d}));
    $('actions').textContent=g.actions;
    $('blind').replaceChildren(new Option('全部看见','-1'),...g.senses.map((s,i)=>new Option(s,i)));
    $('course').value='0';speed=1;$('speed').textContent='1×';
    sync();preview();
  }
  $('home').onclick=$('back').onclick=()=>show('menu');
  $('toLab').onclick=()=>{show('lab');sync();preview()};
  function sync(){
    for (const field of ['count','rate','objective','blind']){
      $(field).value=String(team[field==='blind'?'disabled':field]);
      $(field).disabled=remaining>0;
    }
    $('seed').textContent='训练编号 '+team.seed;
    $('gen').textContent=team.generation;
    $('points').textContent=fmt(team.best.score);
    $('train').textContent=remaining?'暂停训练 · 余 '+remaining+' 代':(team.generation?'再练 5 代':'训练 5 代');
    for(const id of ['single','load','race','reset','changeSeed'])$(id).disabled=remaining>0;
    const start=team.history[0],delta=team.best.score-start;
    $('report').textContent=team.history.length===1?'当前起点 '+fmt(start)+' 分。满分 100，练习分是三个场地的均分。':
      '相对图中起点 '+(delta>0?'+':'')+fmt(delta)+' 分。曲线记录最近 '+team.history.length+' 次测评。';
    $('callout').textContent=remaining?'观察选拔过程':team.disabled>=0?'少看一条信息，会怎样？':team.generation?'换到练习场 02 或 03，看看它还会吗？':'先观察一次，它最容易在哪儿失手？';
    $('tip').textContent=remaining?'每代选出领先的大脑。曲线显示练习分，训练结束后会播放新选手的表现。':
      team.disabled>=0?'已遮住「'+team.game.senses[team.disabled]+'」。切回「全部看见」可以恢复。':
      team.generation?'记下成绩，保存模型。可以改一条规则再练，也可以进入挑战赛试试陌生场地。':rules[team.id]+' 看完后点「训练 5 代」。';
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
  function preview(){
    stopped=false;nextLoop=0;last=0;carry=0;
    $('freeze').textContent='暂停回放';
    play=runner(team.model(),Coach.syllabus[+$('course').value],'arena');
    $('watch').textContent='第 '+play.m.generation+' 代 · 练习回放';
    render(play);
  }
  function tick(now){
    requestAnimationFrame(tick);
    if(page==='menu'||stopped||document.hidden||$('dialog').open){last=0;return}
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
  $('course').onchange=$('replay').onclick=preview;
  $('freeze').onclick=()=>{stopped=!stopped;$('freeze').textContent=stopped?'继续回放':'暂停回放';if(stopped)nextLoop=0};
  $('speed').onclick=()=>{speed=speed===4?1:speed*2;$('speed').textContent=speed+'×'};
  function stopTraining(){
    clearTimeout(timer);
    if(remaining){remaining=0;sync();preview()}
  }
  function training(n){
    if(remaining){stopTraining();return}
    remaining=n;
    const next=()=>{
      if(!remaining)return;
      team.evolve();remaining--;sync();
      if(remaining)timer=setTimeout(next,340);
      else preview();
    };
    next();
  }
  $('single').onclick=()=>training(1);
  $('train').onclick=()=>training(5);
  $('reset').onclick=()=>popup('回到第 0 代？','会清空这个项目当前的训练进度和参数。想保留成果，请先关闭窗口，点「保存模型」。','确认重置',()=>{
    teams.set(team.id,new Coach.Team(team.id,null,team.seed));choose(team.id);
  });
  $('changeSeed').onclick=()=>{
    popup('从同一起点再试一次','每个人有自己的训练编号，它决定新手和后代的随机变化。和同学用相同编号从头训练，就能只比较一条规则。比赛用另一组场地。\n\n开始后当前项目将回到第 0 代，记得先保存模型。','从头训练',()=>{
      const n=input.valueAsNumber;
      if(!Number.isInteger(n)||n<1||n>9999){notice('编号应为 1 到 9999 的整数，原训练已保留。');return}
      teams.set(team.id,new Coach.Team(team.id,null,n));choose(team.id);
    });
    const input=document.createElement('input');input.type='number';input.min='1';input.max='9999';input.value=team.seed;
    const label=document.createElement('label');label.textContent='训练编号 ';label.append(input);$('dialogBody').append(document.createElement('br'),label);
  };
  $('count').onchange=()=>{team.count=+$('count').value;notice('下一代将有 '+team.count+' 个选手。')};
  $('rate').onchange=()=>{team.rate=+$('rate').value;notice('下一代开始采用新的变异率。')};
  function recheck(){
    const score=team.best.score;
    team.disabled=+$('blind').value;team.objective=$('objective').value;
    team.resetPool(team.best.w);sync();preview();
    notice('用同一个大脑重测，'+fmt(score)+' 分 → '+fmt(team.best.score)+' 分。曲线从这里重新记录。');
  }
  $('blind').onchange=$('objective').onchange=recheck;
  $('save').onclick=()=>{
    const a=document.createElement('a'), blob=new Blob([JSON.stringify(team.model())],{type:'application/json'});
    a.href=URL.createObjectURL(blob);
    a.download=team.id+'-gen'+team.generation+'-'+Date.now()+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    notice('已请求下载选手模型。下次选同一项目，点「继续训练」即可导入。');
  };
  function pick(mode){fileMode=mode;$('file').value='';$('file').click()}
  $('load').onclick=()=>pick('load');
  $('peer').onclick=()=>pick('rival');
  $('file').onchange=async()=>{
    const f=$('file').files[0], owner=team, dest=fileMode;
    if(!f)return;
    try {
      if(f.size>32768)throw Error('模型文件过大，请选训练营导出的 JSON。');
      const model=Coach.parse(await f.text(),owner.id);
      if(team!==owner||remaining||page!==(dest==='load'?'lab':'contest'))return;
      if(dest==='load'){
        const apply=()=>{teams.set(owner.id,new Coach.Team(owner.id,model));choose(owner.id);notice('已载入第 '+model.generation+' 代选手，将从这个大脑重建训练队伍。')};
        if(owner.generation)popup('载入第 '+model.generation+' 代？','载入会替换当前项目的训练进度。需要保留时，先保存自己的模型。','载入模型',apply);
        else apply();
      }else{rivals.set(owner.id,model);setupDuel();notice('同学模型已就位，点击「开始比赛」。')}
    }catch(e){notice(e.message)}
  };
  $('race').onclick=()=>{show('contest');setupDuel()};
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
    box.value='请用 ai-game-coach 帮我改造'+team.game.name+'。没有装这个技能时，直接在当前网页项目里做。先复制一份作品，保留班级比赛原版。我的想法是：'+team.game.idea;
    $('dialogBody').append(box);box.focus();box.select();
    const btn=document.createElement('button');btn.className='soft';btn.textContent='复制提示词';
    btn.onclick=async()=>{box.focus();box.select();try{await navigator.clipboard.writeText(box.value);btn.textContent='已复制'}catch{btn.textContent='已选中，请手动复制'}};
    $('dialogButtons').prepend(btn);
  };
  const first=document.body.dataset.project||location.hash.slice(1);
  if(Coach.names.includes(first))choose(first);
  requestAnimationFrame(tick);
})();
