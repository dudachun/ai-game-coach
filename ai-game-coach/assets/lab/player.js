// 玩家与 AI 共用各项目的传感器、碰撞和评分。这里仅做输入映射、开局和示范记录。
// 录制一次调用 step 就代表一个物理帧，浏览器绘制频率和暂停时间不进入样本。
(() => {
  'use strict';
  const tips = {
    bird: '↑ ↓ 控制高度，松开就平飞。飞过石门再转向。',
    car: '← → 转向，车会自己往前开。过弯前轻点方向键。',
    fish: '方向键控制小鱼。可以同时按两个方向，追上发光的食物。',
    rocket: '方向键控制喷气。快到星环时反向轻点刹车，在圈里停稳。',
    keeper: '← → 移动守门员，看准方向扑住足球。',
    pong: '↑ ↓ 移动左边的红拍，接住右边发来的球。'
  };

  // 三关使用同一套按键和观察值。帧率只影响真人操作节奏，不影响训练判定。
  const levels = {
    bird: [
      ['云海宽门','轻点上下键，飞过宽门',28],
      ['山谷起伏','看准下一扇门的高度',35],
      ['峡谷窄门','连续升降，贴近洞口中心',41]
    ],
    car: [
      ['海滨大道','宽路缓弯，轻点方向键',28],
      ['落日弯道','提前转向，跟住路中线',34],
      ['夜色山路','连续 S 弯，别冲出窄路',40]
    ],
    fish: [
      ['浅滩觅食','靠近大颗的金色星果',31],
      ['珊瑚迷湾','斜着游，追逐远处的星果',36],
      ['漂流星果','星果会漂动，提前拦截',40]
    ],
    rocket: [
      ['新手停机坪','飞进大圆环，松手等停稳',30],
      ['星际对接','靠近星环，反向喷气刹车',36],
      ['精准着陆','小星环，要更慢才能停稳',40]
    ],
    keeper: [
      ['大手套','左右移动，大手套帮你扑球',24],
      ['门柱险球','盯住两侧，及时出击',30],
      ['弧线球','球会拐弯，看准最后的方向',38]
    ],
    pong: [
      ['大球拍','用大球拍接住直线球',22],
      ['大角度发球','注意球台两端的斜线球',28],
      ['反弹高手','球会碰边反弹，预判落点',34]
    ]
  };
  function level(id,n=1){
    const row=levels[id]?.[n-1];
    if(!row)throw Error('请选择一个游戏和第 1 至 3 关。');
    return {name:row[0],hint:row[1],fps:row[2]};
  }

  // 单人来球可按编号重放。落点避开正中，让玩家至少主动移动一次。
  function serve(id,seed,n) {
    const rng = GameRng(seed), side = rng()<.5 ? -1 : 1;
    if (id==='keeper'){
      const left=[112,120,132,178][n], range=[220,118,200,150][n];
      return {x:480+side*(left+Math.floor(rng()*range)), y:154+Math.floor(rng()*141)};
    }
    if(n){
      const offset=[0,86,102,60][n]+Math.floor(rng()*[0,48,74,85][n]);
      return {x:182,y:258+side*offset};
    }
    return {x:182, y:258+side*(72+Math.floor(rng()*105))};
  }
  function start(id,{seed=1,target=null,level:n}={}) {
    const g=Games[id];
    if(!g)throw Error('请选择一个训练项目。');
    if(!Number.isSafeInteger(seed))throw Error('回合编号必须是整数。');
    // GameRng 只用低 32 位。把关号放入高位后，旧的赛题号与未分关题仍按原规则运行。
    // 同一条记录可以直接传回 start，或者只把 seed / target 交给 Coach.run。
    const encoded=Math.floor(seed/2**32);
    n=n??target?.level??(encoded>=1&&encoded<=3?encoded:0);
    if(!Number.isInteger(n)||n<0||n>3)throw Error('关号必须是 1、2 或 3。');
    let point=null;
    if(id==='keeper'||id==='pong') {
      // 双人时由同桌定落点。复现单球只要保存落点，不需要保存鼠标轨迹。
      const p=target??serve(id,seed,n);
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y)) throw Error('请在场地里指定落点。');
      point=g.challenge.aim(p.x,p.y);
      if(n)point.level=n;
    }else if(n)seed=n*2**32+(seed>>>0);
    const s=point?g.challenge.create(point):g.create(seed);
    return {id,g,s,level:n,seed,target:point,frames:[]};
  }

  function down(keys,dir,letter) {
    return Number(keys.has(dir)||keys.has('Key'+letter)||keys.has(letter)||keys.has(letter.toLowerCase()));
  }
  function controls(id,keys,n) {
    const x=down(keys,'ArrowRight','D')-down(keys,'ArrowLeft','A');
    const y=down(keys,'ArrowDown','S')-down(keys,'ArrowUp','W');
    // 键盘只有开和关，分项目调节力度，避免轻按一下就冲出边界。
    // 与模型一致，单轴项目只用第一个输出，另一个保持为零。
    switch(id) {
      case 'bird': return [y*(n===1 ? .55 : .76),0];
      case 'car': return [x*(n===1 ? .52 : n===2 ? .74 : .87),0];
      case 'keeper': return [x*.68,0];
      case 'pong': return [y*.51,0];
      case 'fish': return [x,y];
      case 'rocket': return [x*.72,y*.72];
    }
  }

  function step(run,keys) {
    const {id,g,s,frames}=run;
    if(s.done)return;
    // 先记录当下能看到的信息和人的选择，再推进物理，避免把未来信息教给模型。
    const obs=g.sense(s),action=controls(id,keys,run.level);
    frames.push({obs,action});
    g.step(s,action[0],action[1]);
  }
  function success(id,s,g) {
    if(!s.done)return false;
    switch(id) {
      case 'bird': return s.passed===s.gates.length;
      case 'car': return s.tick===g.limit && Math.abs(s.x-s.road[s.tick+18])<=(s.halfRoad??132)-32;
      case 'fish': return s.eaten===s.meals.length;
      case 'rocket': return s.landed===24;
      case 'keeper':
      case 'pong': return s.lastHit;
    }
  }
  function finish({id,g,s,seed,target,frames,level=0}) {
    const won=success(id,s,g);
    let detail=s.detail;
    if(s.done){
      if(id==='keeper')detail=won?'守门员扑住了！':'球进了！射手得分。';
      if(id==='pong')detail=won?'红拍接住了！':'红拍没接到，发球方得分！';
      if(id==='rocket'&&!won)detail=s.closest<(s.radius??65)?'进圈了，还没停稳。':'时间到，还没进入星环。';
    }
    return {seed,target,level,frames,score:s.score,success:won,detail};
  }
  globalThis.Player={start,step,finish,controls,level,hint:id=>tips[id]};
})();
