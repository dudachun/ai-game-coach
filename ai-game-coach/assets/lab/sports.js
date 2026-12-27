// 两项球类训练。方向输出 a 为负时向左或向上，为正时向右或向下。
// 开局就生成整场来球，训练、回放和同学对战都能用同样的种子重现。
(() => {
  'use strict';
  const { abs, max, min, round, PI, sin, cos } = Math;
  const clamp = v => max(-1, min(1, v));
  const common = () => ({ tick:0, score:0, fitness:0, done:false, hits:0, tries:0,
    player:0, speed:0, lastHit:false, quality:0 });
  function judge(s, error, reach, total) {
    s.tries++;
    s.lastHit = error <= reach;
    if (s.lastHit) s.hits++;
    // 每球 80% 看有没有接住，20% 看接球时对得准不准。
    s.quality += 1 / (1 + 6 * error);
    s.fitness = (80*s.hits + 20*s.quality) / total;
    s.score = round(10*s.fitness)/10;
  }

  const kicks = 7, fly = 56, cycle = 74;
  // 关卡只存在于训练球上。标准赛和旧录像不带关号，仍用原有判定。
  function withLevel(point,source){
    if([1,2,3].includes(source.level))point.level=source.level;
    return point;
  }
  const keeperReach=[.225,.315,.25,.225];
  function arcOf(target){
    if(target.level!==3)return 0;
    const to=(target.x-480)/311;
    // 弧线从门内侧转向落点，飞行结束时正好抵达射手指定的坐标。
    return (to<0?1:-1)*.31;
  }
  const keeper = {
    name: 'AI 守门员',
    goal: '左右移动，尽量扑住 7 次射门。',
    senses: ['球的左右偏差', '球的横向速度', '球与门的距离', '守门员位置'],
    actions: '向左扑、停住或向右扑',
    idea: '把直线射门改成弧线球，看守门员能不能提前预判。',
    limit: kicks * cycle,
    create(seed) {
      const rand = globalThis.GameRng(seed);
      const shots = Array.from({length:kicks}, () => {
        const from = (rand()-.5)*.95;
        const to = (rand()*2-1)*.94;
        return { from, to, vx:(to-from)/fly };
      });
      return { ...common(), shots, ball:shots[0].from, detail:'扑住 0 / 7 球' };
    },
    sense(s) {
      const shot = s.shots[min(s.shots.length-1, Math.floor(s.tick/cycle))];
      const vx=shot.bend ? shot.vx+shot.bend*(PI/fly)*cos(s.tick*PI/fly) : shot.vx;
      return [clamp((s.ball-s.player)*1.6), clamp(vx*34), max(0,1-(s.tick%cycle)/fly), s.player];
    },
    step(s, a) {
      if (s.done) return;
      const shot = s.shots[Math.floor(s.tick/cycle)], t = s.tick%cycle + 1;
      s.tick++;
      if (t <= fly) {
        s.speed = .58*s.speed + .42*a*.053;
        s.player = clamp(s.player+s.speed);
        s.ball = shot.from + shot.vx*t;
        if(shot.bend)s.ball=t===fly?shot.to:s.ball+shot.bend*sin(t*PI/fly);
        if (t === fly) {
          judge(s, abs(s.player-s.ball), keeperReach[s.target?.level??0], s.shots.length);
          s.detail = '扑住 '+s.hits+' / '+s.shots.length+' 球';
          if (s.target) { s.done=true; return; }
        }
      } else {
        s.speed *= .7;
      }
      if (s.tick === keeper.limit) s.done = true;
      else if (t === cycle) s.ball = s.shots[s.tries].from;
    },
    draw: drawKeeper,
    ghost(c,s,color) {
      const x=480+311*s.player;
      c.save(); c.translate(x,272); c.rotate(s.speed*2.4);
      box(c,-23,-10,46,38,color,10,ink,3);
      box(c,-30,-42,60,38,color,15,ink,3);
      box(c,-20,-32,40,19,ink,9);
      for(const k of [-1,1]){
        oval(c,k*11,-23,3,6,'#fff');
        oval(c,k*37,0,11,13,color,ink,3);
      }
      c.restore();
    },
    challenge: {
      hint:'点球门选落点，松手射门。AI 左右移动拦球。',
      label:'射门',
      aim(x,y){
        return {x:max(145,min(815,x)),y:max(152,min(296,y))};
      },
      create(target){
        const point=withLevel(keeper.challenge.aim(target.x,target.y),target);
        const to=(point.x-480)/311;
        return {...common(),target:point,ball:0,shots:[{from:0,to,vx:to/fly,bend:arcOf(point)}],detail:'点球挑战'};
      },
      guide(c,target) {
        aimGuide(c,target,p=>[480+(target.x-480)*p+311*arcOf(target)*sin(p*PI),kickHeight(target.y,p)],.16);
      },
      result(s){ return s.lastHit?'AI 扑住了！':'球进了！'; }
    }
  };

  // 每次由右侧开球，球在上下边线反弹。未接到也有下一次机会。
  const serves = 8, incoming = 36, volley = 66;
  function bounce(s) {
    s.ball += s.vy;
    if (s.ball>1 || s.ball< -1) {
      s.ball = Math.sign(s.ball)*2 - s.ball;
      s.vy = -s.vy;
    }
  }
  const pongReach=[.32,.415,.335,.30];
  // 把落点镜像到台边以外，沿同一条直线发球，撞到台边后刚好弹向指定位置。
  function serveEnd(target){
    const to=(target.y-258)/178;
    return target.level===3 ? (to<0?-2:2)-to : to;
  }
  const pong = {
    name:'AI 乒乓球手',
    goal:'控制左边的球拍，接住 8 次来球，挑战连击。',
    senses:['球的上下偏差','球的上下速度','球与拍的距离','球拍高度'],
    actions:'向上、停住或向下移动球拍',
    idea:'把台面变成冰场，给球拍加一点滑行惯性。',
    limit: serves * volley,
    create(seed) {
      const rand = globalThis.GameRng(seed);
      const angles = Array.from({length:serves*2},()=> (rand()<.5?-1:1)*(.026+rand()*.045));
      return {...common(), angles, ball:rand()*1.6-.8, vy:angles[0],
        streak:0, best:0, detail:'接住 0 / 8 球 · 连击 0'};
    },
    sense(s) {
      const t = s.tick%volley;
      return [clamp((s.ball-s.player)*1.35), s.vy/.071,
        t<incoming ? 1-t/incoming : (t-incoming)/(volley-incoming), s.player];
    },
    step(s, a) {
      if (s.done) return;
      const t = s.tick%volley + 1;
      s.tick++;
      s.speed = .3*s.speed+.7*a*.114;
      s.player = clamp(s.player+s.speed);
      bounce(s);
      if (t===incoming) {
        if(s.target?.level===3)s.ball=(s.target.y-258)/178;
        judge(s, abs(s.player-s.ball), pongReach[s.target?.level??0], s.target ? 1 : serves);
        s.streak = s.lastHit ? s.streak+1 : 0;
        s.best = max(s.best,s.streak);
        if(s.target) {
          s.detail = '接住 '+s.hits+' / 1 球';
          s.done=true; return;
        }
        s.detail = '接住 '+s.hits+' / '+serves+' 球 · 最长连击 '+s.best;
        s.vy = s.angles[2*s.tries-1];
      }
      if (s.tick===pong.limit) s.done=true;
      else if (t===volley) s.vy=s.angles[2*s.tries];
    },
    draw:drawPong,
    ghost(c,s,color) {
      c.save(); c.translate(138,258+178*s.player); c.rotate(.31+s.speed*.6);
      box(c,-8,13,16,48,ink,4);
      oval(c,0,0,25,36,color,ink,3);
      line(c,[-8,-9,7,-9,-7,10,9,10],'#fff',4);
      c.restore();
    },
    challenge: {
      hint:'在左侧上下瞄准，松手发球。试着绕开红拍。',
      label:'发球',
      aim(x,y){ return {x:182,y:max(80,min(436,y))}; },
      create(target){
        const point=withLevel(pong.challenge.aim(target.x,target.y),target);
        return {...common(),target:point,ball:0,vy:point.level===3?serveEnd(point)/incoming:(point.y-258)/(178*incoming),
          streak:0,best:0,detail:'发球挑战'};
      },
      guide(c,target){
        aimGuide(c,target,p=>{
          const y=serveEnd(target)*p;
          return [778-596*p,258+178*(abs(y)>1?Math.sign(y)*2-y:y)];
        },.055);
      },
      result(s){ return s.lastHit?'AI 接住了！':'得分！AI 没接到。'; }
    }
  };

  // 画面只读取比赛状态，不额外调用随机数。
  function fill(c, color, outline, width=3) {
    c.fillStyle=color; c.fill();
    if (outline) { c.strokeStyle=outline; c.lineWidth=width; c.stroke(); }
  }
  function box(c,x,y,w,h,color,r=0,stroke,width) {
    c.beginPath(); c.roundRect(x,y,w,h,r); fill(c,color,stroke,width);
  }
  function oval(c,x,y,rx,ry,color,stroke,width) {
    c.beginPath(); c.ellipse(x,y,rx,ry,0,0,2*PI); fill(c,color,stroke,width);
  }
  function path(c,p) {
    c.beginPath(); c.moveTo(p[0],p[1]);
    for (let i=2;i<p.length;i+=2) c.lineTo(p[i],p[i+1]);
  }
  function shape(c,p,color,stroke,width) {
    path(c,p); c.closePath(); fill(c,color,stroke,width);
  }
  function line(c,p,color,w=2) {
    path(c,p); c.lineWidth=w; c.strokeStyle=color; c.stroke();
  }
  function sky(c,y,h,...colors) {
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  const ink='#153346';
  const kickHeight=(end,p)=>459+(end-459)*p-47*sin(p*PI);
  // 虚线沿用真实飞行轨迹。瞄准时只画提示，模型观察不到光标。
  function aimGuide(c,target,at,start) {
    c.save(); c.lineJoin='round'; c.lineCap='round';
    const pathPoints=[];
    for(let i=0;i<=40;i++)pathPoints.push(...at(start+(.96-start)*i/40));
    line(c,pathPoints,'#09294673',8);
    c.setLineDash([10,13]); line(c,pathPoints,'#fffbe0',4); c.setLineDash([]);
    c.translate(target.x,target.y);
    oval(c,0,0,31,31,'#16345380','#163453',8);
    oval(c,0,0,31,31,'#0000','#fffaaf',4);
    for(let i=0;i<4;i++) {
      c.rotate(PI/2);
      line(c,[0,21,0,42],ink,8);
      line(c,[0,21,0,42],'#fffdf1',4);
    }
    oval(c,0,0,9,9,'#ff513c','#fffbe0',4);
    c.restore();
  }
  function burst(c,x,y,age,hit) {
    if (age<0 || age>16) return;
    c.save(); c.translate(x,y); c.globalAlpha=1-age/17;
    const color=hit?'#fff79c':'#ff654d';
    for (let i=0;i<10;i++) {
      c.rotate(PI/5);
      line(c,[0,24+1.8*age,0,(i%2?39:48)+2.5*age],color,5);
    }
    c.restore();
  }

  function stadium(c) {
    box(c,0,0,960,205,sky(c,0,205,'#4bc9fa','#bcf7f1','#fff6c9'));
    oval(c,727,58,60,60,'#fffbc04a'); oval(c,727,58,41,41,'#fff8bf');
    for (const [x,y,z] of [[135,68,1],[349,39,.55],[837,78,.8],[580,84,.44]]) {
      c.save(); c.translate(x,y); c.scale(z,z);
      for (const [u,v,r] of [[-40,0,25],[0,-9,39],[43,0,23]]) oval(c,u,v,r,r,'#fff');
      box(c,-79,3,158,24,'#fff',12); c.restore();
    }
    shape(c,[0,119,245,159,437,172,674,156,960,107,960,290,0,290],'#327297');
    for (const side of [-1,1]) {
      c.save(); c.translate(480,0); c.scale(side,1);
      for (let i=0;i<5;i++){
        const x=42+i*86,y=163-.12*x;
        line(c,[x,y,x,y-46],'#396683',4);
        shape(c,[x,y-47,x+34,y-36,x,y-24],i%2?'#f96848':'#ffdb4f');
      }
      line(c,[0,178,480,112],'#edf9ef',12);
      line(c,[0,235,480,169],'#71bfd2',8);
      c.restore();
    }
    const crowd=['#d9fbff','#ffdfa5','#ff8577','#62b6d5','#fff8c0','#334f80'];
    for (let i=0;i<6;i++){
      for (let j=0;j<57;j++){
        const x=j*17+(i%2)*9, y=193+i*17-abs(x-480)*.137;
        if (i===3) continue;
        box(c,x,y,10,10,crowd[(i*37+j*17+round(sin(j*i)*5))%6],4);
      }
    }
    box(c,0,240,960,44,'#175777'); box(c,0,237,960,5,'#f6fdff');
    for (let x=-3;x<980;x+=36) shape(c,[x,251,x+14,251,x+1,270,x-13,270],'#38a4ae');
    box(c,0,277,960,263,sky(c,277,263,'#31b584','#5dda72','#8cdd4c'));
    for (let i=-5;i<5;i+=2) shape(c,[480+i*117,277,480+(i+1)*117,277,480+(i+1)*204,540,480+i*204,540],'#16855228');
    line(c,[0,325,960,325],'#fffddf',5);
    line(c,[-20,446,980,446],'#fbffeea0',6);
    oval(c,480,497,18,6,'#fffddf');
    // 门框和纵深球网
    shape(c,[110,326,161,281,799,281,850,326],'#0b776c73');
    shape(c,[112,121,848,121,848,325,112,325],'#22678352');
    for(let x=112;x<=848;x+=23) line(c,[x,121,x,325],'#d7f9eb92',1.7);
    for(let y=121;y<=325;y+=17) line(c,[112,y,848,y],'#d7f9eb92',1.7);
    line(c,[114,325,114,120,846,120,846,325],'#16546a66',23);
    line(c,[112,325,112,117,848,117,848,325],'#c7e7e3',18);
    line(c,[109,325,109,114,845,114,845,325],'#fffef8',11);
  }
  function goalie(c,s,t) {
    const x=480+311*s.player;
    oval(c,x,331,77,11,'#195e674d');
    // 单球练习中的起跳动作只用于表现高球。判定始终比较真实横向位置。
    const jump=s.target ? min(65,max(0,262-s.target.y))*max(0,min(1,(t/fly-.6)*2.5)) : 0;
    c.save(); c.translate(x,262-jump); c.rotate(s.speed*2.4);
    for(const k of [-1,1]) {
      c.save(); c.scale(k,1);
      line(c,[14,29,25,45,31,56],ink,18);
      box(c,15,51,38,16,'#fff8d7',7,ink,4);
      const lift=t>=fly&&s.lastHit ? s.target ? 262-jump-s.target.y : 17 : 0;
      const extra=(keeperReach[s.target?.level??0]-.225)*311;
      line(c,[26,10,45,20-lift,60+extra*.68,5-lift],ink,23);
      line(c,[26,10,45,20-lift,60+extra*.68,5-lift],'#ff833b',14);
      c.translate(62+extra*.68,1-lift); c.rotate(.32); c.scale(1+extra/48,1+extra/48);
      box(c,-15,-16,31,35,'#ffcc3f',12,ink,4);
      oval(c,-12,4,7,8,'#ffe47a',ink,3);
      line(c,[-7,-7,8,-7],'#fff3a2',5);
      c.restore();
    }
    box(c,-30,-1,60,44,'#ff643d',13,ink,5);
    shape(c,[-23,9,0,19,23,9,23,18,0,28,-23,18],'#ffed9a');
    box(c,-46,-61,92,65,'#fffbe3',25,ink,5);
    box(c,-38,-46,76,42,ink,19);
    for(const k of [-1,1]) {
      box(c,43*k-6,-40,12,25,'#ffad39',5,ink,3);
      oval(c,16*k+5*clamp(s.ball-s.player),-26,5.5,10,'#89ffed');
    }
    line(c,[-9,-54,9,-54],'#fd703c',6);
    c.restore();
  }
  function football(c,x,y,r,angle) {
    c.save(); c.translate(x,y); c.scale(r/40,r/40); c.rotate(angle);
    oval(c,0,0,40,40,'#fffef4',ink,4);
    c.clip();
    oval(c,4,42,43,15,'#c8e0e4');
    const vertices=[];
    for(let i=0;i<5;i++) {
      const a=2*PI*i/5;
      vertices.push(cos(a)*15,sin(a)*15);
      c.save(); c.rotate(a);
      line(c,[14,0,35,0],ink,2.5);
      shape(c,[29,0,35,-13,45,-16,45,16,35,13],ink);
      c.restore();
    }
    shape(c,vertices,ink); c.restore();
  }
  function drawKeeper(c,s) {
    c.save(); c.lineJoin='round'; c.lineCap='round';
    stadium(c);
    const t=s.target?s.tick:s.done?cycle:s.tick%cycle, p=min(1,t/fly), age=max(t-fly,0);
    const x=480+311*s.ball, y=kickHeight(s.target?.y??267,p);
    goalie(c,s,t);
    oval(c,x,483-149*p,42-20*p,10-4*p,'#00595e59');
    if (t>=fly) burst(c,x,y,age,s.lastHit);
    if (!s.lastHit && age>0) c.globalAlpha=max(0,1-age/17);
    football(c,x,y-(s.lastHit?0:age*2),44-22*p,s.tick*.096);
    c.restore();
  }

  // 俯视球台。左侧珊瑚红球拍属于训练中的 AI。
  function court(c) {
    box(c,0,0,960,540,sky(c,0,540,'#31196d','#81348b','#361c73'));
    for(let i=0;i<30;i++) {
      shape(c,[i*46,0,i*46+13,0,i*46-307,540,i*46-320,540],'#ffadd61a');
    }
    box(c,45,39,870,476,'#151740',26);
    box(c,45,29,870,476,'#57d7eb',26,'#111d4a',5);
    box(c,45,24,870,466,sky(c,24,466,'#2462cf','#158fcd','#5746c2'),26,'#111d4a',5);
    box(c,65,48,830,415,'#2362c180',10,'#bef5ff',6);
    line(c,[66,258,893,258],'#b0eefe77',4);
    for(const k of [-1,1]){
      c.save(); c.translate(480,258); c.scale(k,1);
      for(let i=0;i<3;i++) {
        const x=96+i*45;
        shape(c,[x,-68,x+24,-68,x+66,0,x+24,68,x,68,x+42,0],'#d8ffff24');
      }
      c.restore();
    }
    box(c,471,24,23,470,'#150e495e',5);
    box(c,469,23,22,468,'#193977',5);
    for(let i=39;i<482;i+=12) line(c,[470,i,490,i],'#70b0e8',2);
    line(c,[478,22,478,480],'#73bcdf',2);
    line(c,[469,22,469,480],'#fffce1',4);
    for (const y of [24,490]) box(c,458,y-10,44,20,'#f9f7eb',6,'#14294f',4);
  }
  function paddle(c,x,y,side,move,size=1) {
    c.save(); c.translate(x,y); c.scale(side,1); c.rotate(.31+move*.6); c.scale(size,size);
    oval(c,-4,10,37,57,'#162e6a69');
    box(c,-14,25,26,71,'#f3c47e',8,ink,4);
    box(c,-9,47,16,42,'#40267c',4);
    line(c,[-6,81,4,81],'#ffcc86',3);
    oval(c,0,5,37,54,'#ffc679',ink,4);
    oval(c,0,0,37,53,side===1?'#ff4966':'#3be6db',ink,4);
    oval(c,0,0,29,44,side===1?'#ec3159':'#0eb9c8');
    shape(c,[-1,-20,-14,5,-3,5,-6,22,14,-7,3,-7,7,-20],'#fff5c5');
    c.restore();
  }
  function drawPong(c,s) {
    c.save(); c.lineJoin='round'; c.lineCap='round'; court(c);
    const t=s.target?s.tick:s.done?volley:s.tick%volley, age=t-incoming;
    const x=age<0?778-596*t/incoming:182+596*age/(volley-incoming);
    const y=258+178*s.ball;
    paddle(c,822,s.target?258:258+176*s.ball,-1,0);
    paddle(c,138,258+178*s.player,1,s.speed,pongReach[s.target?.level??0]/.32);
    if (age>=0) burst(c,182,y,age,s.lastHit);
    const miss=age>=0&&!s.lastHit;
    const waiting=miss && age>=13;
    const bx=waiting?778:miss?182-17*age:x;
    if (!miss || age<12 || waiting) {
      const dir=age<0||miss||s.target?-1:1;
      for(let j=waiting?0:5;j>0;j--){
        oval(c,bx-dir*j*17,y-j*178*s.vy,21-j*3,21-j*3,'#fff5a650');
      }
      oval(c,bx+4,y+17,23,13,'#131e695c');
      oval(c,bx,y,22,22,'#ffbf35','#fffbea',4);
      oval(c,bx-2,y-3,18,17,'#ffea75');
      oval(c,bx-7,y-9,7,6,'#fffdef');
    }
    c.restore();
  }
  Object.assign(globalThis.Games,{keeper,pong});
})();
