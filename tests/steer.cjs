// Check playability with only four normal direction keys, never perfect actions.
function steer(run){
  const {s,id}=run;
  const axis=(value,margin)=>Math.abs(value)>margin?Math.sign(value):0;
  let x=0,y=0;
  if(id==='bird')y=axis(s.gates[s.passed]-s.y-1.3*s.v,5);
  if(id==='car')x=axis(s.road[s.tick+22]-s.x-3*s.v,6);
  if(id==='keeper')x=axis(s.ball-s.player-s.speed,.02);
  if(id==='pong')y=axis(s.ball-s.player,.036);
  if(id==='fish'||id==='rocket'){
    const brake=id==='rocket'?12:0;
    x=axis(s.goal.x-s.x-brake*s.vx,14);
    y=axis(s.goal.y-s.y-brake*s.vy,14);
  }
  const keys=new Set();
  if(x)keys.add(x<0?'ArrowLeft':'ArrowRight');
  if(y)keys.add(y<0?'ArrowUp':'ArrowDown');
  return keys;
}
module.exports=steer;
