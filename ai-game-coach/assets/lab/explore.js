// 两个任务共用一块 960 × 540 画布。位置向右、向下为正。
// 控制器只能看到 sense() 的四个数。画面、食物序列和评分都不替它做决定。
(() => {
  'use strict';
  const clip = (v, min, max) => Math.max(min, Math.min(max, v));
  const offset = v => clip(v / 130, -1, 1);
  const dist = s => Math.hypot(s.x - s.goal.x, s.y - s.goal.y);

  const levelOf=seed=>{const n=Math.floor(seed/2**32);return n>=1&&n<=3?n:0};
  const FISH_TIME = 480, MEALS = 6, BITE = 44;
  function reef(seed) {
    const roll = globalThis.GameRng(seed);
    const level=levelOf(seed);
    const meals = level===1 ? [{x:485+90*roll(),y:220+100*roll()}]
      : [{x:535+180*roll(),y:135+225*roll()}];
    for (let i = 1; i < MEALS; i++) {
      const prev = meals[i - 1];
      let point;
      for (let k = 0; k < 60; k++) {
        point = {x: 130 + 700 * roll(), y: 90 + 322 * roll()};
        const d = Math.hypot(prev.x - point.x, prev.y - point.y);
        if (level===1 ? d>125&&d<238 : d>185&&d<382) break;
        if (k === 59) point = {x: prev.x > 480 ? prev.x - 225 : prev.x + 225, y: prev.y};
      }
      meals.push(point);
    }
    const state = {level,bite:[BITE,60,46,40][level],x: 306, y: 277, vx: 0, vy: 0, face: 1, meals, goal: meals[0],
      tick: 0, eaten: 0, flash: 0, done: false, score: 0, fitness: 0, detail: '吃到 0 / ' + MEALS + ' 颗'};
    state.initial = state.closest = dist(state);
    return state;
  }

  function swim(s, a, b) {
    if (s.done) return;
    s.tick++;
    s.vx = .74 * s.vx + 1.56 * a;
    s.vy = .74 * s.vy + 1.56 * b;
    // 末关食物随洋流做小幅椭圆漂移。基准坐标和帧数决定位置，录像可精确重放。
    if(s.level===3){
      const home=s.meals[s.eaten], t=s.tick*.047+s.eaten;
      s.goal={x:home.x+25*Math.sin(t),y:home.y+19*Math.cos(t)};
    }
    if (Math.abs(s.vx) > .45) s.face = Math.sign(s.vx);
    s.x = clip(s.x + s.vx, 74, 886);
    s.y = clip(s.y + s.vy, 57, 468);
    s.closest = Math.min(s.closest, dist(s));
    if (s.target) {
      // 同一道手动题只考一颗食物，第一次吃到时停下，保留星光作反馈。
      const reached = s.closest <= BITE;
      s.eaten = reached ? 1 : 0;
      s.flash = reached ? 10 : 0;
      s.done = reached || s.tick >= TASK_TIME;
      s.detail = reached ? '吃到食物' : s.done ? '还差一点' : '正在找食物';
      s.score = reached ? 90 + 10 * (1 - s.tick / TASK_TIME)
        : 90 * (s.initial - s.closest) / (s.initial - BITE);
      s.fitness = s.score;
      return;
    }
    if (s.flash) s.flash--;
    if (s.closest <= s.bite) {
      s.flash = 17;
      s.eaten++;
      if (s.eaten === MEALS) s.done = true;
      else {
        s.goal = s.meals[s.eaten];
        s.initial = s.closest = dist(s);
      }
      s.detail = '吃到 ' + s.eaten + ' / ' + MEALS + ' 颗';
    }
    // 靠近下一颗也有进步分，反复游远再回来不会刷分。
    const progress = (s.initial - s.closest) / (s.initial - s.bite);
    s.score = s.done ? 94 + 6 * (1 - s.tick / FISH_TIME) : 94 * (s.eaten + progress) / MEALS;
    s.fitness = s.score;
    if (s.tick >= FISH_TIME) s.done = true;
  }

  const SPACE_TIME = 390, RADIUS = 65, SAFE_SPEED = 2.2, HOLD = 24;
  function launch(seed) {
    const roll = globalThis.GameRng(seed);
    const s = {x: 246, y: 200 + 178 * roll(), vx: 0, vy: 0,
      goal: {x: 570 + 233 * roll(), y: 113 + 248 * roll()},
      angle: -.34, tick: 0, landed: 0, record: 0, done: false, score: 0, fitness: 0, detail: '正在接近星环'};
    s.level=levelOf(seed);
    s.radius=[RADIUS,92,67,50][s.level];
    s.safeSpeed=[SAFE_SPEED,3.5,2.4,1.85][s.level];
    if(s.level===1){
      s.goal.x-=105;
      s.goal.y=270+(s.goal.y-270)*.6;
    }
    s.initial = s.closest = dist(s);
    return s;
  }

  function steer(s, a, b) {
    if (s.done) return;
    s.tick++;
    // 有惯性，也有阻尼。仅仅穿过目标不算停靠成功。
    const damping=s.level===1 ? .914 : .944;
    s.vx = clip(damping * s.vx + a * .49, -8, 8);
    s.vy = clip(damping * s.vy + b * .49, -8, 8);
    s.x += s.vx;
    s.y += s.vy;
    if (s.x < 68 || s.x > 892) { s.vx *= -.4; s.x = clip(s.x, 68, 892); }
    if (s.y < 68 || s.y > 472) { s.vy *= -.4; s.y = clip(s.y, 68, 472); }
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > .55) s.angle = Math.atan2(s.vy, s.vx);
    const d = dist(s);
    s.closest = Math.min(s.closest, d);
    s.landed = d < s.radius && speed < s.safeSpeed ? s.landed + 1 : 0;
    s.record = Math.max(s.record, s.landed);
    const time = s.target ? TASK_TIME : SPACE_TIME;
    s.done = s.landed === HOLD || s.tick >= time;
    // 先接近，再刹车，最后比较停靠用时。
    const braking = clip(1 - (speed - s.safeSpeed) / 8, 0, 1);
    s.bestBrake = Math.max(s.bestBrake || 0, clip((150 - d) / (150-s.radius), 0, 1) * braking);
    s.score = s.landed === HOLD ? 85 + 15 * (1 - s.tick / time)
      : 50 * (1 - s.closest / s.initial) + 15 * s.bestBrake + 20 * s.record / HOLD;
    s.fitness = s.score;
    s.detail = s.landed === HOLD ? '停靠成功' : s.landed ? '正在停稳' : d < s.radius ? '需要减速' : '正在接近星环';
    if (s.target && s.done && s.landed < HOLD) s.detail = s.closest < RADIUS ? '没能停稳' : '未进入星环';
  }

  // 手动出题和重放用同一个起点，目标不能与出发区重合。
  const TASK_TIME = 210, HOME_X = 240, HOME_Y = 270, CLEARANCE = 142;
  function aimPoint(x, y, margin) {
    x = clip(x, margin, 960 - margin);
    y = clip(y, margin, 540 - margin);
    const dx = x - HOME_X, dy = y - HOME_Y;
    if (Math.hypot(dx, dy) < CLEARANCE) {
      const angle = Math.atan2(dy, dx);
      x = HOME_X + CLEARANCE * Math.cos(angle);
      y = HOME_Y + CLEARANCE * Math.sin(angle);
    }
    return {x, y};
  }
  function setTask(s, point) {
    s.x = HOME_X; s.y = HOME_Y;
    s.goal = s.target = point;
    s.initial = s.closest = dist(s);
    return s;
  }

  // 背景只绘制一次。训练时只更新数值，不需要页面和画布。
  const TAU = Math.PI * 2;
  function cached(paint) {
    let bg;
    return c => {
      if (typeof document === 'undefined') return paint(c);
      if (!bg) {
        bg = document.createElement('canvas');
        bg.width = 960; bg.height = 540;
        paint(bg.getContext('2d'));
      }
      c.drawImage(bg, 0, 0);
    };
  }
  function oval(c, x, y, w, h, color, angle = 0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, TAU);
    c.fill();
  }
  function shape(c, d, color, edge, thick = 2) {
    const p = new Path2D(d);
    c.fillStyle = color;
    c.fill(p);
    if (edge) { c.lineWidth = thick; c.strokeStyle = edge; c.stroke(p); }
  }
  function line(c, d, color, w) {
    c.strokeStyle = color; c.lineWidth = w; c.stroke(new Path2D(d));
  }
  function gradient(c, y, h, colors) {
    const g = c.createLinearGradient(0, y, 0, h);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function halo(c, x, y, r, color) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function star(c, x, y, scale, color) {
    c.save(); c.translate(x, y); c.scale(scale, scale);
    shape(c, 'M0 -14 Q2 -2 11 0 Q2 2 0 14 Q-2 2 -11 0 Q-2 -2 0 -14', color);
    c.restore();
  }
  function bubble(c, x, y, r) {
    oval(c, x, y, r, r, '#d9ffff1c');
    c.lineWidth = 1.6; c.strokeStyle = '#ceffff78'; c.stroke();
    oval(c, x - r * .32, y - r * .5, r * .33, r * .17, '#eeffffd1', -.52);
  }
  const water = cached(c => {
    const roll = globalThis.GameRng(7621);
    c.fillStyle = gradient(c, 0, 540, ['#53e8d1','#0da7b9','#055a89','#063668']);
    c.fillRect(0, 0, 960, 540);
    halo(c, 590, -20, 540, '#cbffd990');
    for (let i = 0; i < 13; i++) {
      const x = roll() * 1200;
      c.save(); c.translate(x, 0); c.scale(.3 + 1.3 * roll(), 1);
      shape(c,'M0 0 L62 0 L-91 450 L-280 450Z', gradient(c, 0, 450, ['#ffffe32a','#ffffff00']));
      c.restore();
    }
    for (let i=0;i<45;i++) oval(c,roll()*960,roll()*48-16,roll()*57+5,roll()*5+1,'#e6ffff42',-.04);
    for (let i=0;i<76;i++) oval(c,roll()*960,45+roll()*370,1.6,1.6,'#ddfffba8');
    shape(c,'M0 162Q95 129 130 301Q204 380 330 351Q603 460 766 318Q880 295 960 175V540H0Z','#075d8250');
    for (let i=0;i<10;i++) {
      const x=130+roll()*695, y=105+roll()*115;
      c.save(); c.translate(x,y); c.scale(.46+roll()*.5,.42+roll()*.42);
      shape(c,'M-24 0 Q-7 -13 11 -2 L21 -10 L18 0 L22 9 L11 3 Q-7 13 -24 0','#02608659'); c.restore();
    }
    shape(c,'M0 400Q130 427 279 477T730 456Q878 372 960 389V540H0Z','#076076');
    shape(c,'M0 490Q207 438 415 484T960 439V540H0Z','#4baca5');
    shape(c,'M0 520Q305 455 493 505T960 470V540H0Z','#88cbc0');
    c.lineCap='round';
    for (let i = 0; i < 40; i++) {
      const x=roll()*960;
      oval(c,x,500+roll()*42,roll()*10+4,3,'#31647e58');
    }
    function kelp(x, y, h, color) {
      c.save(); c.translate(x, y); c.scale(h, h);
      shape(c,'M0 0 Q-20 -37 -4 -99 T-19 -180 Q26 -148 13 -97 T21 0Z',color);
      line(c,'M11 0Q-6 -64 4 -98T-10 -158','#b6ffd752',2); c.restore();
    }
    for (const base of [4,72,895,941]) {
      for(let i=0;i<6;i++) kelp(base+roll()*92-47,509,.55+roll()*.95,['#0b365c','#005c72','#0f8b8e','#26bab1'][i%4]);
    }
    function coral(x,y,k,color) {
      c.save(); c.translate(x,y); c.scale(k,k);
      line(c,'M0 0Q-4 -46 -1 -88T-6 -145M-1 -77Q-39 -71 -42 -109L-40 -125M-39 -101Q-63 -97 -66 -117M-1 -43Q36 -35 41 -75L39 -98M39 -69Q64 -69 65 -88M-3 -102Q21 -99 19 -126',color,15);
      c.restore();
    }
    coral(132,502,.85,'#ef847c'); coral(865,519,1.03,'#ff8268'); coral(920,504,.7,'#ffb666');
    for (const x of [8,69,144,210,729,784,850,909,957]) {
      const y=489 + 37 * Math.sin(x/111);
      oval(c,x,y,76,42,'#144a67'); oval(c,x,y+21,70,36,'#0a3559');
      for(let i=-2;i<=2;i++) oval(c,x+i*20,y-25+Math.abs(i)*5,10,28,['#2ab19f','#76dad0','#14898d'][Math.abs(i)],i*.48);
    }
    shape(c,'M0 473Q107 471 231 540H0ZM960 462Q876 461 739 540H960Z','#091f42');
  });

  function drawFish(c,s) {
    c.save(); water(c);
    const t=s.tick/60, wave=Math.sin(7*t);
    for(let i=0;i<15;i++) {
      const x=66+(i*293)%845+6*Math.sin(t+i);
      bubble(c,x,464-((i*127+t*28)%441),i%4===0?10:4);
    }
    if(s.eaten < (s.target ? 1 : MEALS)) {
      c.save(); c.translate(s.goal.x,s.goal.y);
      const size=(s.bite-20)/(BITE-20);
      c.scale(size,size);
      halo(c,0,0,86,'#fff2808a');
      oval(c,0,0,24+wave,24+wave,'#c38418');
      oval(c,0,-2,23,23,'#ffc33c');
      c.lineWidth=3; c.strokeStyle='#fff8c8'; c.stroke();
      star(c,0,-2,1.33,'#fffce7'); star(c,25,-25,.61+.13*wave,'#fffce7'); star(c,-28,16,.47,'#fffce7');
      c.restore();
    }
    const x=s.x,y=s.y;
    if(s.flash) for(let i=0;i<8;i++) {
      const r=120-s.flash*4;
      star(c,x+r*Math.sin(i*TAU/8),y+r*Math.cos(i*TAU/8),s.flash/18,'#fffcb6');
    }
    c.translate(x,y); c.scale(s.face,1); c.rotate(s.vy*.056);
    c.lineJoin='round'; c.lineCap='round';
    for (let i=0;i<4;i++) bubble(c,-76-i*18,Math.sin(i+t*5)*9-i*3,7-i*1.4);
    c.save(); c.translate(-35,0); c.rotate(.18*wave);
    shape(c,'M2 0 Q-21 -43 -55 -39 Q-39 -16 -47 0 Q-39 16 -55 39 Q-21 43 2 0Z','#f57536','#793d30',3);
    line(c,'M-10 0L-39 -19M-10 0L-41 17','#ffb746',4); c.restore();
    shape(c,'M-38 -13 Q-47 -47 -24 -54 Q-6 -54 15 -29 L-8 -10Z','#ff982e','#793d30',3);
    shape(c,'M-32 17 Q-39 46 -22 48 Q-8 46 3 31Z','#ff8131','#793d30',3);
    oval(c,3,0,54,39,gradient(c,-39,39,['#fff070','#ffa130','#ed612f']));
    c.lineWidth=3; c.strokeStyle='#793d30'; c.stroke();
    c.save(); c.clip();
    oval(c,17,33,49,16,'#ffe1a1');
    shape(c,'M-30 -42Q-47 2 -26 44H-14Q-35 1 -15 -42ZM0 -41Q-16 0 4 42L17 41Q1 -1 15 -41Z','#fff3cf');
    oval(c,5,-27,23,4,'#fffdd69c'); c.restore();
    shape(c,'M-3 8Q-20 1 -30 17Q-12 30 -3 8Z','#ff9021','#a44a32',2);
    oval(c,30,-7,14,16,'#fffef2'); oval(c,34,-7,8,11,'#233251'); oval(c,37,-12,3,4,'white');
    oval(c,23,11,8,4,'#f47651');
    line(c,'M37 10Q43 18 50 9','#5d3435',3); c.restore();
  }

  function planet(c,x,y,r,body,light,shadow) {
    c.save(); c.translate(x,y); c.scale(r/100,r/100);
    oval(c,0,0,100,100,body);
    c.clip();
    oval(c,-26,-24,106,103,light);
    oval(c,-10,-4,96,91,body);
    for (const [a,b,z] of [[-49,-31,22],[49,43,33],[-30,68,12],[-19,-65,9],[42,-50,20],[-58,26,10]]) {
      oval(c,a,b+4,z,z*.85,light,.38); oval(c,a,b,z,z*.85,shadow,.38);
    }
    shape(c,'M64 -85C96 11 26 95 -83 63L-28 121L77 106L110 -30Z',shadow);
    c.restore();
  }
  const space = cached(c=>{
    const roll=globalThis.GameRng(98201);
    c.fillStyle=gradient(c,0,540,['#121542','#3a2877','#774aaf']); c.fillRect(0,0,960,540);
    halo(c,750,430,490,'#d468b87a'); halo(c,180,97,400,'#275ac384');
    c.save(); c.translate(450,230); c.rotate(-.36); c.scale(1,.24);
    halo(c,0,0,690,'#aa8ee853'); c.restore();
    for(let i=0;i<270;i++) {
      const x=960*roll(),y=530*roll(),z=.45+roll()*1.65;
      oval(c,x,y,z,z,['#fce5ff','#f3f6ff8c','#a9dbff98'][i%3]);
      if(i%19===0) star(c,x,y,.41+roll()*.42,'#fce5ff');
    }
    c.save(); c.translate(118,70); c.rotate(-.35);
    oval(c,0,0,133,29,'#d794ff8c'); c.lineWidth=4;c.strokeStyle='#d99dfd88';c.stroke();
    planet(c,0,0,78,'#9663d8','#ffc8ce','#6738a699');
    c.beginPath();c.ellipse(0,0,129,28,0,0,Math.PI);c.lineWidth=11;c.strokeStyle='#f4c1f8';c.stroke();
    c.restore();
    planet(c,900,131,31,'#c484ba','#ffb896','#693d96a6');
    planet(c,411,424,21,'#6a78e9','#96cdec','#3b369c95');
    for(const [x,y] of [[321,92],[776,53],[167,438],[473,320]]) {
      const g=c.createLinearGradient(x,y,x+126,y-54);
      g.addColorStop(0,'#ffe1fc');g.addColorStop(1,'#ffffff00');
      c.fillStyle=g;c.beginPath();c.moveTo(x,y);c.lineTo(x+126,y-54);c.lineTo(x+4,y+2);c.fill();
      star(c,x,y,.68,'#ffeefa');
    }
    halo(c,731,769,480,'#ffaec7c7');
    oval(c,785,886,671,464,'#fbaff5');
    oval(c,785,908,676,480,gradient(c,400,570,['#ffc0aa','#c66fcc','#662e96']));
    for (let i=0;i<21;i++) oval(c,390+roll()*578,486+roll()*88,roll()*65,roll()*13,'#8c479944',-.13);
    shape(c,'M0 424L59 443L94 487L198 466L272 507L399 540H0ZM960 456L891 495L826 484L699 540H960Z','#282052');
    shape(c,'M0 424L59 443L94 487L50 460L24 471ZM198 466L272 507L178 494L94 487ZM960 456L891 495L930 480L936 497Z','#914db5');
    shape(c,'M0 511L71 476L155 524L286 514L323 540H0ZM960 528L850 513L796 540H960Z','#171537');
  });

  function drawRocket(c,s) {
    c.save(); space(c);
    const t=s.tick/60, goal=s.goal, distNow=dist(s);
    c.lineCap='round'; c.lineJoin='round';
    if(distNow>135 && !(s.target && !s.tick)) {
      c.save(); c.strokeStyle='#eee3ff83'; c.lineWidth=3; c.setLineDash([2,14]); c.lineDashOffset=-s.tick*.7;
      c.beginPath(); c.moveTo(s.x,s.y); c.lineTo(goal.x,goal.y); c.stroke(); c.restore();
    }
    c.save(); c.translate(goal.x,goal.y);
    c.save(); c.scale(s.radius/RADIUS,s.radius/RADIUS);
    halo(c,0,0,132,'#42fff1bf');
    oval(c,0,0,RADIUS,RADIUS,'#6df3e61f'); c.lineWidth=3; c.strokeStyle='#69f1df91'; c.stroke();
    c.save(); c.rotate(t*.42);
    for(let i=0;i<8;i++) {
      c.rotate(TAU/8);
      c.beginPath(); c.arc(0,0,RADIUS,.16,.61); c.strokeStyle='#e6fff2'; c.lineWidth=6; c.stroke();
      shape(c,'M72 -5 L81 0 L72 5Z','#99fdee');
    }
    c.restore();
    if(s.landed>0) {
      c.strokeStyle='#ffea78'; c.lineWidth=7;
      c.beginPath(); c.arc(0,0,87,-Math.PI/2,TAU*s.landed/HOLD-Math.PI/2); c.stroke();
    }
    c.restore();
    star(c,0,0,2+Math.sin(t*4)*.25,'#f2ffdc'); c.restore();
    c.translate(s.x,s.y); c.rotate(s.angle);
    c.save(); c.translate(-44,0);
    c.scale(.7+Math.hypot(s.vx,s.vy)*.055+Math.sin(30*t)*.13,1);
    halo(c,-36,0,87,'#ff884cb8');
    shape(c,'M2 -19Q-31 -29 -53 -12L-48 -8L-106 0L-48 9L-54 13Q-20 24 2 17Z','#ff7446');
    shape(c,'M3 -12Q-21 -15 -75 0Q-27 15 3 11Z','#ffe264');
    shape(c,'M3 -8L-45 0L3 8Z','#fffccd'); c.restore();
    const ink='#27204f';
    shape(c,'M-11 -17Q-22 -51 -62 -49L-47 -8V8L-62 49Q-22 51 -11 17Z','#fa5064',ink,4);
    shape(c,'M-38 -16L-57 -22V22L-38 16Z','#9291bf',ink,4);
    shape(c,'M-43 -17Q-2 -51 69 0Q-2 51 -43 17Z',gradient(c,-29,32,['#ffffff','#fff5dc','#b8b6db']),ink,4);
    shape(c,'M28 -23Q51 -15 69 0Q51 16 28 23Q38 0 28 -23Z','#f45264',ink,3);
    line(c,'M41 -13L55 -5','#ffa391',4);
    shape(c,'M-36 -20L-23 -24Q-29 0 -23 24L-36 20Q-41 0 -36 -20Z','#f75463');
    oval(c,2,0,19,19,ink); oval(c,2,0,15,15,gradient(c,-15,15,['#8bf8ec','#319bd3','#544ca8']));
    oval(c,7,-6,6,3,'#ffffffd8',.6);
    shape(c,'M-21 0Q-31 -7 -63 -2L-64 2Q-31 7 -21 0Z','#fc6b57',ink,2); c.restore();
  }

  function reticle(c, target, r, tint) {
    const dx = target.x - HOME_X, dy = target.y - HOME_Y;
    const angle = Math.atan2(dy, dx), length = Math.hypot(dx, dy);
    c.save(); c.translate(target.x, target.y);
    c.lineCap = 'round';
    c.save(); c.rotate(angle);
    for (let d = r + 19; d < length - 74; d += 18) {
      oval(c,-d,0,4,4,'#19324c66'); oval(c,-d,-1,3,3,'#fffbe5');
    }
    c.restore();
    for (let i=0;i<4;i++) {
      c.rotate(Math.PI/2);
      c.beginPath(); c.arc(0,0,r,-.32,.32);
      c.lineWidth=9; c.strokeStyle='#12224582'; c.stroke();
      c.lineWidth=4; c.strokeStyle=tint; c.stroke();
      c.beginPath(); c.moveTo(r-6,0); c.lineTo(r+6,0); c.stroke();
    }
    c.restore();
  }

  function ghostFish(c,s,color) {
    c.save(); c.translate(s.x,s.y); c.scale(s.face,1); c.rotate(s.vy*.056);
    c.lineJoin='round';
    shape(c,'M-11 0L-27 -11L-24 0L-27 11Z',color,'#103355',1.5);
    oval(c,2,0,18,12,color); c.stroke();
    oval(c,10,-2,4,4,'#fffbea'); oval(c,11,-2,2,2,'#103355');
    c.restore();
  }
  function ghostRocket(c,s,color) {
    c.save(); c.translate(s.x,s.y); c.rotate(s.angle); c.lineJoin='round';
    shape(c,'M-11 -5L-32 0L-11 5Z','#ffcf64');
    shape(c,'M-8 -7L-18 -14L-15 0L-18 14L-8 7Q7 12 23 0Q7 -12 -8 -7Z',color,'#362255',1.5);
    oval(c,4,0,4,4,'#e4ffff'); c.stroke();
    c.restore();
  }

  Object.assign(globalThis.Games, {
    fish: {
      name:'AI 小鱼', goal:'游向发光的食物，尽快吃完 6 颗。',
      senses:['食物左右距离','食物上下距离','横向速度','纵向速度'],
      actions:'左右、上下摆尾', idea:'让食物随洋流漂动，试试小鱼能追上几颗。',
      limit:FISH_TIME, create:reef,
      sense:s=>[offset(s.goal.x-s.x),offset(s.goal.y-s.y),s.vx/6,s.vy/6],
      step:swim, draw:drawFish, ghost:ghostFish,
      challenge:{
        label:'投放食物', hint:'点一下海水投食，看看小鱼能不能吃到。',
        aim:(x,y)=>aimPoint(x,y,60),
        create(target) {
          const s = setTask(reef(0), aimPoint(target.x,target.y,60));
          s.meals = [s.goal]; s.detail = '等你投食';
          return s;
        },
        guide:(c,target)=>reticle(c,target,44,'#fff9b5'),
        result:s=>s.eaten ? '吃到了！用时 ' + (s.tick/60).toFixed(1) + ' 秒。' : '没吃到，最近还差 ' + Math.ceil(s.closest-BITE) + ' 像素。'
      }
    },
    rocket: {
      name:'AI 火箭', goal:'飞进星环，减速停稳 0.4 秒。',
      senses:['星环左右距离','星环上下距离','横向速度','纵向速度'],
      actions:'左右、上下喷气', idea:'把星环缩小一些，看看火箭还能不能停稳。',
      limit:SPACE_TIME, create:launch,
      sense:s=>[offset(s.goal.x-s.x),offset(s.goal.y-s.y),s.vx/8,s.vy/8],
      step:steer, draw:drawRocket, ghost:ghostRocket,
      challenge:{
        label:'放置星环', hint:'点一下太空放置星环，让火箭进圈停稳。',
        aim:(x,y)=>aimPoint(x,y,96),
        create(target) {
          const s = setTask(launch(0), aimPoint(target.x,target.y,96));
          s.detail = '等待发射';
          return s;
        },
        guide:(c,target)=>reticle(c,target,87,'#fff198'),
        result:s=>s.landed === HOLD ? '停靠成功！用时 ' + (s.tick/60).toFixed(1) + ' 秒。'
          : s.closest < RADIUS ? '进圈了，但没停稳 0.4 秒。' : '时间到，火箭还没进圈。'
      }
    }
  });
})();
