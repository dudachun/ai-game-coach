// 两个驾驶实验。每一帧只从网络读取一个转向信号，正值向下或向右。
// 随机数只用来铺设赛道。绘制不改变训练结果。
(() => {
  'use strict';
  const {sin, cos, PI, abs, min, max, round} = Math;
  const clamp = (v, lo = -1, hi = 1) => max(lo, min(v, hi));

  // 云端石门。路过石门后再切换目标，防止尾部尚未飞出就突然拐弯。
  const birdX = 216, stride = 380, pillar = 36, birdR = 24, speed = 8;
  const doors = 10;
  // 分关场地的高 32 位是关号；普通练习和比赛保留原尺寸与路线。
  const levelOf=seed=>{const n=Math.floor(seed/2**32);return n>=1&&n<=3?n:0};
  const gateAt = (s, i) => (s.target?.x ?? 565) + stride * i;
  const bird = {
    name: 'AI 飞行员',
    goal: '上下飞行，穿过 10 道云端石门。',
    senses: ['洞口高度', '当前高度', '上下速度', '到门的距离'],
    actions: '向上飞、平飞或向下飞',
    idea: '把石门换成云环，试试窄一点的洞口。',
    limit: 490,
    create(seed) {
      const rand = globalThis.GameRng(seed);
      const level=levelOf(seed), gap=[96,122,102,87][level];
      const start=rand()>.5?-1:1;
      const gates = [270+start*(level===1 ? 35 : 62)];
      // 第一关先沿同一侧缓慢升降，让新手找到松手的时机。
      if(level===1){
        const period=.67+rand()*.16;
        for(let i=1;i<doors;i++)gates.push(270+start*sin(period*i+.23)*(105+rand()*9));
      }
      while (gates.length < doors) {
        const prev = gates[gates.length - 1];
        const dir = prev < 215 ? 1 : prev > 325 ? -1 : rand() > .5 ? 1 : -1;
        const step=level===2?78+rand()*65:level===3?122+rand()*68:94+rand()*91;
        gates.push(clamp(prev+dir*step,145,395));
      }
      // 保证分关路线至少需要一次主动转向。
      if(level && gates.every(y=>abs(y-270)<=gap-birdR))gates[4]=270+start*104;
      return {gates,level,gap,tick: 0, passed: 0, y: 270, v: 0, done: false, score: 0,
        fitness: 0, quality: 0, accuracy: 0, detail: '穿过 0 / 10 道门'};
    },
    sense(s) {
      const i = min(s.passed, s.gates.length - 1);
      return [(s.gates[i] - 270) / 140, clamp((s.y - 270) / 250), s.v / 10,
        clamp((gateAt(s, i) - birdX - s.tick * speed) / stride)];
    },
    step(s, a) {
      if (s.done) return;
      s.tick++;
      s.v += (a * 10 - s.v) * .44;
      s.y += s.v;
      const count = s.gates.length, clear=s.gap;
      const delta = gateAt(s, s.passed) - birdX - s.tick * speed;
      const offset = abs(s.gates[s.passed] - s.y);
      const dx = max(abs(delta) - pillar, 0), dy = max(clear - offset, 0);
      s.done = s.y < birdR || s.y > 540 - birdR || dx * dx + dy * dy < birdR * birdR;
      const progress = s.tick * speed / (gateAt(s, count - 1) - birdX + pillar + birdR);
      s.quality += max(0, 1 - offset / 180);
      // 70 分看飞行进度，30 分看穿门瞬间离中心有多近。
      if (delta <= 0 && delta > -speed) s.precision = max(0, 1 - offset / (clear - birdR));
      if (!s.done && delta < -pillar - birdR) {
        s.accuracy += s.precision;
        s.passed++;
        s.done = s.passed === count;
        s.detail = '穿过 ' + s.passed + ' / ' + count + ' 道门';
      }
      s.score = 35 * min(1,progress) + (35 * s.passed + 30 * s.accuracy) / count;
      s.fitness = s.score + 10 * s.quality / bird.limit;
    },
    draw: drawFlight,
    ghost(c, s, color) {
      c.save();
      c.translate(birdX, s.y);
      c.rotate(s.v * .043);
      poly(c, '#234456', -8, 1, -28, -12, -24, 3, -27, 8, -9, 10);
      poly(c, color, -9, 1, -25, -9, -21, 3, -23, 6, -9, 8);
      dot(c, '#234456', 0, 0, 19, 14);
      dot(c, color, 0, 0, 16.5, 11.5);
      poly(c, '#ffbf49', 16, -4, 26, 0, 16, 5);
      dot(c, '#fff', 9, -3, 4);
      dot(c, '#234456', 10, -3, 2.3);
      dot(c, '#ffffffa0', -6, 2 - 4*sin(s.tick*.45), 8, 4);
      c.restore();
    },
    challenge: {
      label: '摆放石门',
      hint: '拖动第一道石门，松手看小鸟能穿过几道门。',
      aim(x,y) {
        return {x:round(clamp(x,480,860)), y:round(clamp(y,130,410))};
      },
      create(target) {
        const point = bird.challenge.aim(target.x,target.y);
        const dy = point.y - 270;
        // 让第二、三道门跟着第一道门起伏，避免出现飞不过去的陡坡。
        return {...bird.create(0), target:point, gates:[point.y,270-.55*dy,270+.45*dy],
          detail:'穿过 0 / 3 道门'};
      },
      guide(c, target) {
        const {x,y} = target;
        aimPath(c,x,y,()=>{
          c.moveTo(birdX+62,270);
          c.bezierCurveTo(birdX+160,270,x-150,y,x-41,y);
        });
      },
      result(s) {
        if (s.passed===s.gates.length) return '三道石门全都飞过了！';
        if (s.y<birdR || s.y>540-birdR) return '飞出天空了！穿过了 '+s.passed+' 道门。';
        return '撞上第 '+(s.passed+1)+' 道石门了。';
      }
    }
  };

  // 将道路中心缓存成一列采样点。训练、回放和绘制读取同一条道路。
  const finish = 480, halfRoad = 132, halfCar = 32;
  const car = {
    name: 'AI 赛车手',
    goal: '沿着海岸公路过弯，别冲出赛道。',
    senses: ['偏离路心', '前方弯度', '左右速度', '远处弯度'],
    actions: '向左转、直行或向右转',
    idea: '设计夜间赛道，让路灯为赛车指路。',
    limit: finish,
    create(seed) {
      const rand = globalThis.GameRng(seed);
      const turn = rand() * 2 * PI, sway = rand() * 2 * PI;
      const level=levelOf(seed), width=[halfRoad,154,141,125][level];
      const period = level===1 ? .017+rand()*.005 : level===2 ? .023+rand()*.007 : .029+rand()*.011;
      const main = [128,136,126,128][level], secondary = [46,12,32,46][level];
      const road = new Float64Array(finish + 160);
      // 起步路段逐渐进入弯道，给刚换关或刚重返赛道的玩家留反应时间。
      const lead=[0,42,34,28][level];
      for (let i = 0; i < road.length; i++) {
        const u = i - 18;
        const t = lead && u<2*lead ? max(0,u)**2/(4*lead) : u-lead;
        road[i] = sin(period * t + turn) * main + sin(t * .064 + sway) * secondary;
      }
      return {road, level, halfRoad:width, x: road[18], tick: 0, v: 0, done: false, score: 0, fitness: 0,
        quality: 0, detail: '行驶 0 / 480 米'};
    },
    sense(s) {
      const i = s.tick + 18, road = s.road;
      return [clamp((road[i] - s.x) / 100), clamp((road[i + 16] - road[i]) / 128),
        s.v / 11, clamp((road[i + 42] - road[i + 16]) / 185)];
    },
    step(s, a) {
      if (s.done) return;
      s.tick++;
      s.v += (a * 11 - s.v) * .24;
      s.x += s.v;
      const offset = abs(s.x - s.road[s.tick + 18]);
      const tolerance = (s.halfRoad??halfRoad)-halfCar;
      const offRoad = offset > tolerance;
      s.quality += max(0, 1 - offset / tolerance);
      const distance = s.distance ?? finish;
      s.done = offRoad || s.tick >= distance;
      // 70 分看完成里程，30 分看保持在路中心的时间和精度。
      s.score = (70 * s.tick + 30 * s.quality) / distance;
      s.fitness = s.score + 12 * s.quality / finish;
      s.detail = '行驶 ' + s.tick + ' / ' + distance + ' 米';
    },
    draw: drawRace,
    ghost(c,s,color) {
      c.save();
      c.translate(480+(s.x-s.road[s.tick+18])*2.85,421);
      c.rotate(-s.v*.006);
      poly(c,'#251d37',-35,12,-35,-6,-24,-11,-17,-24,17,-24,24,-11,35,-6,35,12);
      poly(c,color,-32,9,-32,-5,-21,-9,-16,-21,16,-21,21,-9,32,-5,32,9);
      poly(c,'#273454',-16,-10,-12,-18,12,-18,16,-10);
      box(c,'#fff9ce',-26,-1,12,6);
      box(c,'#fff9ce',14,-1,12,6);
      box(c,'#251d37',-31,11,11,4);
      box(c,'#251d37',20,11,11,4);
      c.restore();
    },
    challenge: {
      label: '设计弯道',
      hint: '左右拖动选转向，上下拖动改远近，松手发车。',
      aim(x,y) {
        // 从屏幕反推弯心里程，让准星刚好落在道路中心线上。
        const d = round((301/(clamp(y,220,290)-120)-1)/.03);
        return {x:round(clamp(x,254,706)), y:120+301/(1+d*.03)};
      },
      create(target) {
        const point = car.challenge.aim(target.x,target.y);
        const d = round((301/(point.y-120)-1)/.03);
        const arc = (point.x-480)*(1+d*.03)/2.85;
        const bend = v => .5 - .5*cos(PI * clamp(v,0,1));
        const road = new Float64Array(350);
        for(let i=0;i<road.length;i++) {
          const t=i-18;
          road[i]=arc*(bend(t/d)-1.55*bend((t-d)/68)+.55*bend((t-d-68)/48));
        }
        const distance = d+116;
        return {target:point,road,x:0,v:0,tick:0,distance,quality:0,
          done:false,score:0,fitness:0,detail:'行驶 0 / '+distance+' 米'};
      },
      guide(c,target) {
        const {x,y} = target;
        const d = round((301/(y-120)-1)/.03);
        aimPath(c,x,y,()=>{
          for(let t=9;t<=d;t++){
            const k=1/(1+t*.03);
            const sx=480+(x-480)*k*(1+d*.03)*(.5-.5*cos(PI*t/d));
            c.lineTo(sx,120+301*k);
          }
        });
      },
      result(s) {
        if(abs(s.x-s.road[s.tick+18])>halfRoad-halfCar) return '冲出赛道了！开了 '+s.tick+' 米。';
        return '顺利冲线！跑完了 '+s.distance+' 米。';
      }
    }
  };

  // 绘制工具，所有尺寸使用 960 × 540 的画布坐标。
  function gradient(c, y1, y2, ...colors) {
    const g = c.createLinearGradient(0, y1, 0, y2);
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    return g;
  }
  function box(c, color, x, y, w, h) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function dot(c, color, x, y, rx, ry = rx) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 2 * PI);
    c.fillStyle = color;
    c.fill();
  }
  function poly(c, color, ...points) {
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  function sun(c, x, y, r, shine) {
    const lamp = c.createRadialGradient(x, y, r * .4, x, y, r * 2.7);
    lamp.addColorStop(0, '#fff7bccc');
    lamp.addColorStop(.47, shine);
    lamp.addColorStop(1, '#ffffdc00');
    dot(c, lamp, x, y, r * 2.7);
    dot(c, '#fffbd8', x, y, r);
  }
  function cloud(c, x, y, size, color) {
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    c.beginPath();
    c.moveTo(-116, 0);
    c.quadraticCurveTo(-100, -8, -70, -9);
    c.bezierCurveTo(-65, -28, -46, -32, -34, -25);
    c.bezierCurveTo(-23, -74, 41, -68, 46, -24);
    c.quadraticCurveTo(75, -31, 78, -13);
    c.quadraticCurveTo(115, -12, 127, -2);
    c.lineTo(-116, 0);
    c.fillStyle = color;
    c.fill();
    c.restore();
  }
  function sparkle(c, x, y, r, color) {
    poly(c, color, x, y-r, x+r*.24, y-r*.2, x+r*.76, y, x+r*.24, y+r*.2,
      x, y+r, x-r*.24, y+r*.2, x-r*.76, y, x-r*.24, y-r*.2);
  }
  function aimPath(c,x,y,trace) {
    c.save();
    c.lineCap='round';
    c.setLineDash([8,12]);
    c.beginPath();
    trace();
    c.lineWidth=8;
    c.strokeStyle='#15304b8c';
    c.stroke();
    c.lineWidth=4;
    c.strokeStyle='#fffae8';
    c.stroke();
    c.setLineDash([]);
    c.translate(x,y);
    c.beginPath();
    c.arc(0,0,31,0,2*PI);
    c.lineWidth=8;
    c.strokeStyle='#183653';
    c.stroke();
    c.lineWidth=4;
    c.strokeStyle='#fffbea';
    c.stroke();
    for(let i=0;i<4;i++){
      c.rotate(PI/2);
      poly(c,'#183653',39,-12,55,0,39,12);
      poly(c,'#ffdc56',41,-7,51,0,41,7);
    }
    c.restore();
  }
  function hills(c, time, base, relief, color) {
    c.beginPath();
    c.moveTo(-4, 540);
    for (let x = -4; x < 980; x += 18) {
      const z = x + time;
      c.lineTo(x, base + relief * (sin(z * .014) * .73 + sin(z * .037) * .28 + .09 * sin(z * .19)));
    }
    c.lineTo(980, 540);
    c.fillStyle = color;
    c.fill();
  }
  // 云海上的遗迹。每座门的发光菱形标出洞口中心。
  function pillarTip(c, x, y, sign) {
    c.save();
    c.translate(x, y);
    c.scale(1, sign);
    const stone = gradient(c, 0, 240, '#405967', '#2a4454', '#263948');
    box(c, stone, -30, 18, 60, 366);
    box(c, '#70a09a', -29, 22, 7, 355);
    box(c, '#243a4e', 17, 22, 12, 355);
    for (let j = 0; j < 8; j++) {
      const t = 39 + j * 48;
      box(c, '#203344', -30, t, 60, 3);
      box(c, '#d9f3c660', -29, t+3, 46, 2);
      box(c, '#203344', j % 2 ? -15 : 7, t, 2, 49);
      poly(c, '#81b6aa4a', -22, t+34, -7, t+15, 13, t+8, -10, t+30);
    }
    box(c, '#263641', -35, 13, 70, 19);
    box(c, '#6f9b96', -35, 13, 70, 14);
    box(c, '#fdcf7f', -35, 23, 70, 4);
    poly(c, '#244850', -36, 5, -30, 0, 31, 0, 36, 6, 36, 17, -36, 17);
    box(c, '#73bf76', -34, 4, 68, 6);
    box(c, '#dafa92', -30, 0, 60, 5);
    poly(c, '#294551', 0, 8, 16, 24, 0, 40, -16, 24);
    poly(c, '#ffd581', 0, 11, 13, 24, 0, 37, -13, 24);
    poly(c, '#157278', 0, 15, 9, 24, 0, 33, -9, 24);
    poly(c, '#95fff1', 0, 18, 6, 24, 0, 30, -6, 24);
    for (let i = 0; i < 3; i++) {
      const u = i === 2 ? 31 : i * 8 - 34;
      const h = [64, 37, 48][i];
      poly(c, '#358264', u, 8, u+6, 7, u+3, h);
      for (let j = 11; j < h; j += 12) {
        const k = (j + i) % 8 > 3 ? 1 : -1;
        poly(c, j % 3 ? '#92ce67' : '#78ad57', u+3, j, u+10*k, j+3, u+6*k, j+10, u+2, j+6);
      }
    }
    c.restore();
  }
  function pilot(c, s) {
    c.save();
    c.translate(birdX, s.y);
    c.rotate(s.v * .043);
    c.scale(1.34, 1.34);
    const ink = '#512d31', flutter = sin(s.tick * .45);
    // 两尾风巾。
    poly(c, ink, -10, -4, -35, -3, -50, -11 + flutter*3, -46, 3, -53, 9,
      -36, 12, -8, 5);
    poly(c, '#f24b39', -10, -2, -35, -1, -47, -7 + flutter*3, -43, 3, -48, 8,
      -36, 10, -8, 3);
    poly(c, ink, -23, 1, -39, -10, -34, 6, -21, 12);
    dot(c, ink, -4, 1, 26, 21);
    dot(c, '#f69c26', -4, 1, 24, 19);
    dot(c, '#ffd738', -4, -1, 23, 17);
    dot(c, '#fff5bb', 0, 7, 17, 11);
    dot(c, ink, 8, -6, 20, 20);
    dot(c, '#ffdc40', 8, -6, 18, 18);
    dot(c, '#fff0a1', 10, -10, 14, 12);
    poly(c, ink, 20, -3, 29, -4, 38, 1, 25, 6, 20, 3);
    poly(c, '#f97920', 21, -2, 29, -2, 34, 1, 25, 4, 21, 2);
    dot(c, ink, 17, -5, 3.4, 5.7);
    dot(c, '#fff', 18, -7, 1.4);
    dot(c, '#ff9250', 9, 1, 5, 3);
    // 飞行帽和护目镜。
    c.beginPath();
    c.moveTo(-14, -3);
    c.bezierCurveTo(-17,-25,3,-37,20,-23);
    c.lineTo(24,-17);
    c.lineTo(5,-14);
    c.lineTo(-1, -3);
    c.closePath();
    c.fillStyle = '#a85c34';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = ink;
    c.stroke();
    box(c, '#ffdd98', -12, -16, 21, 4);
    dot(c, ink, -7, -6, 8);
    dot(c, '#e49145', -7, -6, 6);
    dot(c, '#ffcd70', -7, -6, 3);
    for (const x of [23, 10]) {
      dot(c, ink, x, -19, 8, 8.6);
      dot(c, '#fff4c0', x, -19, 6, 6.5);
      dot(c, '#25788c', x, -19, 4.8, 5.2);
      dot(c, '#8ff8ec', x+1.3, -21, 2.5, 1.8);
    }
    poly(c, ink, -12, 2, 5, 10, 11, 8, 8, 15, -10, 13, -20, 6);
    poly(c, '#fb4c36', -12, 4, 5, 12, 8, 11, 7, 13, -10, 11, -18, 6);
    c.translate(-14, 5);
    c.rotate(flutter * .58);
    dot(c, ink, -6, 0, 14, 8);
    dot(c, '#ffb62b', -6, 0, 12, 6);
    dot(c, '#ffe349', -7, -2, 10, 3);
    c.restore();
  }
  function drawFlight(c, s) {
    c.save();
    const t=s.tick, clear=s.gap;
    const sky=s.level===3 ? ['#584886','#ff9e88','#ffd18c']
      : s.level===2 ? ['#3c86c4','#bbdef6','#fff7d5'] : ['#4aafd5','#9fe2e3','#ffedbd'];
    box(c, gradient(c, 0, 440, ...sky), 0, 0, 960, 540);
    sun(c, 730, 123, 55, '#fff39c55');
    for (let i = 0; i < 8; i++) {
      cloud(c, ((i*417 + 200 - t*.42) % 1290 + 1290)%1290 - 140,
        73 + i*79 % 260, .48+(i%3)*.37, '#fffff0a1');
    }
    for (let i = 0; i < 5; i++) {
      const x = 304*i - 240 - t*.43;
      const y = 126 + (i*77)%126;
      poly(c, '#9ccccd', x-280, 460, x, y, x+240, 460);
      poly(c, '#77b6c1', x, y, x+240, 460, x+45, 411, x+33, y+99);
      poly(c, '#f3fbec', x-72, y+(460-y)*72/280, x, y, x+69, y+(460-y)*69/240,
        x+22,y+51,x+18,y+77, x-14,y+45,x-21,y+68,x-34,y+61);
    }
    hills(c, t*.86, 363, 47, '#6ab7b3');
    hills(c, 204+t*1.2, 406, 84, '#338f91');
    for (let i = 0; i < 5; i++) {
      const x = (i*345+1900-t*1.6)%1500-180, y = 377+i*27%77;
      poly(c, '#276f74', x-48, y, x+62, y, x+30, y+42, x-7, y+62);
      box(c, gradient(c, y+4, y+145, '#e9fff4','#abeadc00'), x-19,y+4,19,140);
      dot(c, '#74bf88', x+5, y, 58, 8);
      for (let j = 0; j < 3; j++) {
        const u = x+18*j;
        poly(c, '#195e64', u-13,y,u,y-48+(j%2)*21,u+13,y);
      }
    }
    hills(c, 789+t*2.2, 500, 59, '#1e6269');
    for (let i = 0; i < s.gates.length; i++) {
      const x = gateAt(s,i) - t * speed, y = s.gates[i];
      if (x < -56 || x > 1016) continue;
      pillarTip(c, x, y-clear, -1);
      pillarTip(c, x, y+clear, 1);
      if (i < s.passed) continue;
      const r = 13+sin(t*.09+i)*2;
      dot(c, '#fff5ad5f', x, y, r*1.72);
      poly(c, '#d77523', x-r, y, x, y-r*1.5, x+r, y, x, y+r*1.5);
      poly(c, '#ffda44', x-r+2, y, x, y-r*1.5+3, x+r-2, y, x, y+r*1.5-3);
      poly(c, '#fffbc4', x-r+2, y, x, y-r*1.5+3, x+3, y);
      sparkle(c, x+14, y-14, 7, '#fffdeb');
    }
    for (let i=0; i<9; i++) {
      const age = (i*27+t*3)%132;
      sparkle(c, birdX-47-age, s.y + 19*sin(i*5+t*.03) - age*s.v*.05, (132-age)*.05, '#fffbd0');
    }
    pilot(c,s);
    c.restore();
  }

  // 日落海岸。采用透视投影绘制高低起伏的地平线和蜿蜒的公路。
  function coast(c, time,level) {
    const sky=level===1 ? ['#3063ae','#72b6ee','#f4ddb8','#ffe9bd']
      : level===3 ? ['#1b203f','#424781','#9666ad','#e89697']
      : ['#534b97','#da748a','#ffbb7f','#ffe3a1'];
    box(c, gradient(c,0,184,...sky),0,0,960,540);
    if(level===3){
      for(let i=0;i<39;i++)dot(c,'#fff6dd',i*113%957,15+i*71%103,1.7);
    }
    sun(c, 314, 131, 65, '#ffc07655');
    for (let i=0; i<4; i++) cloud(c, i*335-time*.14, 73+i%2*36, .62, '#ffdda96a');
    for (let i=0; i<5; i++) {
      const x = 70+i*110-time*.09, y = 49+i*19%44;
      poly(c, '#4a395e', x-9,y, x,y+2,x+9,y-4,x,y+5);
    }
    poly(c, '#b26f87', 400,176,520,132,540,138,578,109,650,136,780,65,865,123,960,91,960,230,400,230);
    poly(c, '#674775', 520,178,583,167,620,142,697,149,812,102,840,114,960,46,960,240,520,240);
    box(c, gradient(c, 172, 475, '#fcbd8e', '#89769f', '#444b79'), 0, 172, 960, 368);
    for(let i=0; i<22; i++) {
      const w = (22-i)*3+12*(1+cos(i*124+time*.07));
      box(c, '#fff2b3a8', 303-w+14*sin(i*6), 172+4*i, 2*w, 2);
    }
    poly(c, '#514369', 0,122, 75,156, 115,151, 130,159, 211,181, 0,181);
    poly(c, '#44385e', 488,181, 580,161, 683,182, 890,99, 960,128, 960,540, 699,540);
  }
  function pine(c, x, y, z, tone) {
    c.save();
    c.translate(x,y); c.scale(z,z);
    box(c,'#302642',-4,-89,8,89);
    for(let n=0;n<3;n++){
      const w=35-n*8, b=-17-24*n;
      poly(c,tone,-w,b,0,b-65+n*6,w,b);
      poly(c,'#ff9d8a4d',-w,b,0,b-65+n*6,-w*.55,b-6);
    }
    c.restore();
  }
  function coupe(c,x,y,dir){
    c.save();
    c.translate(x,y);
    c.rotate(-dir*.06);
    c.lineJoin = 'round';
    dot(c,'#180e2acc',0,33,111,15);
    for (const side of [-1,1]) {
      box(c, '#201c31', 71*side-14, -4, 28, 46);
      box(c, '#473c50', 72*side-9, 21, 18, 8);
      box(c, '#a42539', 81*side-10, -18, 20, 10);
      box(c, '#ff795f', 81*side-10, -18, 20, 4);
    }
    poly(c, '#641e38', -94,25,-94,-14,-69,-23,-51,-60,52,-60,69,-23,94,-14,94,25,66,33,-66,33);
    poly(c, gradient(c,-62,6,'#ff9852','#ff5637','#ec3036'), -91,12,-91,-12,-66,-21,-50,-57,50,-57,66,-21,91,-12,91,12);
    poly(c, gradient(c,-52,-19,'#54345d','#15223e'), -57,-19,-44,-51,44,-51,57,-19);
    poly(c, '#d394a755', -43,-49,-10,-49,-35,-21,-54,-21);
    box(c,'#ffdf98',-46,-58,92,3);
    box(c,'#541f37',-66,-21,132,9);
    for(const sign of [-1,1]) {
      box(c, '#2e2034', sign*54-4,-28,8,16);
      box(c, '#ffe6a2', sign*81-5,-17,10,3);
    }
    box(c,'#281b36',-81,-33,162,7);
    box(c,'#ff8960',-81,-33,162,2);
    box(c,'#ff572b',-91,-10,182,8);
    box(c,'#341d35',-89,-2,178,21);
    poly(c, '#1d172a', -86,20,86,20,75,31,-75,31);
    box(c,'#ffcb80',-16,4,32,12);
    box(c,'#b12b3c',-10,8,20,3);
    for (const sign of [-1,1]) {
      for(const u of [49,72]){
        dot(c,'#ca4051',u*sign,8,9);
        dot(c,'#ff835e',u*sign,8,7);
        dot(c,'#fff3a3',u*sign,8,4);
      }
      dot(c,'#a992a0',sign*53,27,6);
      dot(c,'#17132a',sign*53,27,4);
      box(c, '#f8e2af', sign*10-5, -11, 10, 9);
      box(c, '#f8e2af', sign*10-5, -58, 10, 6);
    }
    c.restore();
  }
  function drawRace(c,s){
    c.save();
    coast(c,s.tick,s.level);
    const ctr = s.road[s.tick+18];
    const distance = s.distance ?? finish;
    function point(d) {
      const p = 1/(1+d*.03);
      const u = clamp(s.tick+18+d,0,s.road.length-1);
      const q = Math.floor(u), f=u-q;
      const road = s.road[q]*(1-f) + s.road[min(q+1,s.road.length-1)]*f;
      return {x:480+(road-ctr)*2.85*p, y:120+301*p, w:(s.halfRoad??halfRoad)*2.85*p, p};
    }
    // 将前方道路投影成梯形。路上的虚线、警示带和树木随里程后移。
    let back = point(126);
    for(let d=124;d>=-10;d-=2) {
      const front=point(d), u=s.tick+d;
      const strip = (l,r,color) => poly(c,color,back.x+back.w*l,back.y-1,
        back.x+back.w*r,back.y-1,front.x+front.w*r,front.y+1,front.x+front.w*l,front.y+1);
      strip(-1.5,5, '#85435b');
      strip(-1.27,1.32, '#bb655c');
      strip(-1.075,1.075, (Math.floor(u/5)&1) ? '#f47e65' : '#ffdfb4');
      strip(-1,1,(Math.floor(u/8)&1) ? '#433c56' : '#413a53');
      strip(-.95,-.935, '#facbad');
      strip(.935,.95, '#facbad');
      strip(-.64,-.58,'#332d472e');
      strip(.58,.64,'#332d472e');
      if ((Math.floor(u/7)&1) && u<distance) strip(-.018,.018,'#ffcf96');
      if(u>=distance-5 && u<distance+3) {
        for(let j=0;j<16;j++)strip(j/8-1,(j+1)/8-1,(Math.floor((u-distance+5)/4)+j)%2 ? '#fffbe5' : '#29283c');
      }
      back=front;
    }
    for(let d=120-s.tick%9;d>=-7;d-=9){
      const z=point(d), k=round((s.tick+d)/9);
      if(k%2===0) pine(c,z.x+1.34*z.w,z.y,z.p*1.8,'#33273f');
      else pine(c,z.x+1.46*z.w,z.y,z.p*2.5,'#51334c');
      const w = 6*z.p;
      for (const side of [-1,1]) {
        const x=z.x+side*z.w*1.13;
        box(c,'#3c293f',x-w,z.y-w*7,w*2,w*7);
        box(c,'#ffe399',x-w,z.y-w*7,w*2,w*2.4);
      }
    }
    for(let j=0;j<10;j++){
      const x=(j%2?1:-1)*(110+(j*89%216));
      const y=264+(s.tick*4+57*j)%286;
      poly(c,'#ffebca57',480+x*(y-125)/209,y,480+x*(y-103)/209,y+22,483+x*(y-103)/209,y+22);
    }
    coupe(c,480+(s.x-ctr)*2.85,421,s.v/11);
    c.restore();
  }
  Object.assign(globalThis.Games,{bird,car});
})();
