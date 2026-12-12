const allCases=[
  ['willow','summer',17.5,'high',1501,505],
  ['willow','spring',6.5,'high',1440,810],
  ['willow','summer',12,'balanced',1440,810],
  ['willow','summer',17.5,'high',1920,855],
  ['willow','winter',23,'high',1440,810],
  ['pines','autumn',6.5,'balanced',1440,810],
  ['pines','summer',17.5,'low',1440,810],
  ['pines','winter',12,'high',1440,810],
  ['pines','autumn',23,'balanced',1440,810],
  ['moonfall','summer',6.5,'low',1440,810],
  ['moonfall','autumn',12,'balanced',1440,810],
  ['moonfall','winter',17.5,'high',1440,810],
  ['moonfall','spring',23,'high',1440,810],
  ['willow','summer',17.5,'balanced',390,844],
  ['pines','winter',12,'low',390,844],
  ['moonfall','autumn',23,'balanced',390,844],
  ['willow','autumn',17.5,'high',1920,720],
];
const firstLookCases = new Set([0, 2, 3, 13]);

export function caseName([spot,season,hour,quality,width,height]){
  return [spot,season,hour,quality,width+'x'+height].join('-');
}

export function selectCases(env=process.env){
  const cases = allCases.filter((_, index) => {
    if (env.STILLWATER_QUICK_REVIEW === '1') return firstLookCases.has(index);
    if (env.STILLWATER_REMAINING_SCENES === '1') return !firstLookCases.has(index);
    return true;
  });

  // Local names match the artifact stems; always retain the original case order.
  const requested=new Set((env.STILLWATER_CASES??'').split(',').map(name=>name.trim()).filter(Boolean));
  if(!requested.size)return cases;
  const available=new Set(allCases.map(caseName));
  const unknown=[...requested].filter(name=>!available.has(name));
  if(unknown.length)throw new Error('Unknown STILLWATER_CASES case name(s): '+unknown.join(', '));
  const selected=cases.filter(entry=>requested.has(caseName(entry)));
  if(!selected.length)throw new Error('STILLWATER_CASES selects no cases in the active review set');
  return selected;
}

// The manual contact sheet deliberately ignores the legacy review partitions.
export function contactSheetCases(){
  const cases=[];
  for(const spot of ['willow','pines','moonfall']){
    for(const season of ['spring','summer','autumn','winter']){
      for(const [preset,hour] of [['dawn',6.5],['day',12],['golden',17.5],['night',23]]){
        cases.push({spot,season,preset,hour,quality:'balanced',width:1440,height:810,name:[spot,season,preset].join('-')});
      }
    }
  }
  return cases;
}
