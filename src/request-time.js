// Wall-clock budgets for provider requests, independent of the movie timeline.
const RequestTime=(()=>{
  const defaultMs=10*60*1000;
  // Let the server deliver its response or diagnosis before the browser gives up.
  const graceMs=15000;
  function fromSeconds(value){
    const seconds=Number(value);
    return Number.isInteger(seconds)&&seconds>0&&seconds<=3600?seconds*1000:defaultMs;
  }
  function duration(ms){
    const total=Math.ceil(ms/1000),minutes=Math.floor(total/60),seconds=total%60;
    const parts=[];
    if(minutes)parts.push(minutes+(minutes===1?' minute':' minutes'));
    if(seconds)parts.push(seconds+(seconds===1?' second':' seconds'));
    return parts.join(' ');
  }
  function elapsed(start){
    const seconds=Math.max(0,Math.floor((Date.now()-start)/1000));
    return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }
  const editTimeout=(model,ms)=>model+' timed out after '+duration(ms)+
    '. Try again or split the direction into smaller steps.';
  return {defaultMs,graceMs,fromSeconds,duration,elapsed,editTimeout};
})();
if(typeof module!=='undefined')module.exports=RequestTime;
