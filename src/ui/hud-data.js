// Shared by the eager HUD and the lazy panel builders.
export const chanceLabel=value=>{
  const percent=Math.max(0,Math.min(100,value*100));
  return percent>0&&percent<.1?'<0.1%':percent>99.9&&percent<100?'>99.9%':percent.toFixed(percent%1===0?0:1)+'%';
};
export const forecastOptions=(state,environment)=>({...state,season:environment.season,period:environment.period==='golden'?'dusk':environment.period,zone:environment.castRange||null});

export const seasons = [{id:'spring',name:'Spring',icon:'flower',note:'New beginnings'},{id:'summer',name:'Summer',icon:'sun',note:'Long, warm days'},{id:'autumn',name:'Autumn',icon:'leaf',note:'Golden & quiet'},{id:'winter',name:'Winter',icon:'snow',note:'A softer world'}];
export const periods = [{id:'dawn',name:'First light',icon:'dawn',note:'06:30'},{id:'day',name:'Daylight',icon:'sun',note:'12:00'},{id:'golden',name:'Golden hour',icon:'sunset',note:'17:30'},{id:'night',name:'After dark',icon:'moon',note:'23:00'}];
