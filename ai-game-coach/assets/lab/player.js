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

  // 单人来球可按编号重放。落点避开正中，让玩家至少主动移动一次。
  function serve(id,seed) {
    const rng = GameRng(seed), side = rng()<.5 ? -1 : 1;
    if (id==='keeper') return {x:480+side*(112+Math.floor(rng()*220)), y:154+Math.floor(rng()*141)};
    return {x:182, y:258+side*(72+Math.floor(rng()*105))};
  }
  function start(id,{seed=1,target=null}={}) {
    const g=Games[id];
    if(!g)throw Error('请选择一个训练项目。');
    if(!Number.isSafeInteger(seed))throw Error('回合编号必须是整数。');
    let point=null;
    if(id==='keeper'||id==='pong') {
      // 双人时由同桌定落点。复现单球只要保存落点，不需要保存鼠标轨迹。
      const p=target??serve(id,seed);
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y)) throw Error('请在场地里指定落点。');
      point=g.challenge.aim(p.x,p.y);
    }
    const s=point?g.challenge.create(point):g.create(seed);
    return {id,g,s,seed,target:point,frames:[]};
  }

  function down(keys,dir,letter) {
    return Number(keys.has(dir)||keys.has('Key'+letter)||keys.has(letter)||keys.has(letter.toLowerCase()));
  }
  function controls(id,keys) {
    const x=down(keys,'ArrowRight','D')-down(keys,'ArrowLeft','A');
    const y=down(keys,'ArrowDown','S')-down(keys,'ArrowUp','W');
    // 键盘只有开和关，分项目调节力度，避免轻按一下就冲出边界。
    // 与模型一致，单轴项目只用第一个输出，另一个保持为零。
    switch(id) {
      case 'bird': return [y*.76,0];
      case 'car': return [x*.87,0];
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
    const obs=g.sense(s),action=controls(id,keys);
    frames.push({obs,action});
    g.step(s,action[0],action[1]);
  }
  function success(id,s,g) {
    if(!s.done)return false;
    switch(id) {
      case 'bird': return s.passed===s.gates.length;
      case 'car': return s.tick===g.limit && Math.abs(s.x-s.road[s.tick+18])<=100;
      case 'fish': return s.eaten===s.meals.length;
      case 'rocket': return s.landed===24;
      case 'keeper':
      case 'pong': return s.lastHit;
    }
  }
  function finish({id,g,s,seed,target,frames}) {
    const won=success(id,s,g);
    let detail=s.detail;
    if(s.done){
      if(id==='keeper')detail=won?'守门员扑住了！':'球进了！射手得分。';
      if(id==='pong')detail=won?'红拍接住了！':'红拍没接到，发球方得分！';
      if(id==='rocket'&&!won)detail=s.closest<65?'进圈了，还没停稳。':'时间到，还没进入星环。';
    }
    return {seed,target,frames,score:s.score,success:won,detail};
  }
  globalThis.Player={start,step,finish,hint:id=>tips[id]};
})();
