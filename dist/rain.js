export const minute = 60000, day = 1440
const inches = v => {
  const number=typeof v==='string' && v.trim()!=='' ? Number(v) : v
  return Number.isFinite(number) && number>=0 ? number*25.4 : null
}

// Ambient's hourlyrainin is an intensity in inches/hour, not a rolling total.
export function reading(row) {
  if (!Number.isFinite(row?.dateutc)) return null
  const rate=inches(row.hourlyrainin), total=inches(row.totalrainin)
  const yearly=inches(row.yearlyrainin), daily=inches(row.dailyrainin)
  const storm=inches(row.eventrainin), monthly=inches(row.monthlyrainin)
  if ([rate,total,yearly,daily,storm,monthly].every(v=>v===null)) return null
  return {t:Math.floor(row.dateutc/minute),rate,total,yearly,daily,storm,monthly}
}

export function merge(cache,archive,live,end) {
  const map=new Map()
  // Prefer the cached live sample over a later download of the coarser archive.
  for(const r of [...archive,...cache,live]) {
    if(!r || r.t>end || r.t<end-30*day-interval) continue
    // Retain only a single sample per five minutes beyond the recent live buffer.
    const key=r.t<end-1510 ? Math.ceil(r.t/interval)*interval : r.t
    if(!map.has(key) || map.get(key).t<=r.t) map.set(key,r)
  }
  return [...map.values()].sort((a,b)=>a.t-b.t)
}

export const interval=5
// Classify the original mm/h rate so changing display units preserves its color.
export function intensityBand(rate) {
  if(rate==null) return 'missing'
  if(rate===0) return 'dry'
  return rate<2.5?'light':rate<7.6?'moderate':'heavy'
}

export function chartEnd(now,latest) {
  // Allow for a station report arriving just after a five-minute boundary.
  const last=latest && now-latest.t<=2 ? Math.min(now,latest.t) : now
  return Math.floor(last/interval)*interval
}

export function rates(rows,end,span) {
  const start=end-span
  const bins=Array.from({length:span/interval},(_,i)=>({
    from:start+i*interval,t:start+(i+1)*interval,n:0,v:null
  }))
  for (const r of rows) {
    if (r.t<=start || r.t>end || !Number.isFinite(r.rate)) continue
    const bin=bins[Math.floor((r.t-start-1)/interval)]
    bin.v=((bin.v??0)*bin.n+r.rate)/(bin.n+1)
    bin.n++
  }
  // Each period gets equal weight even if live data is denser than the archive.
  const samples=bins.filter(b=>b.n).map(b=>b.v)
  const n=samples.length
  return {bins,n,peak:n?Math.max(...samples):null,
    avg:n?samples.reduce((sum,v)=>sum+v,0)/n:null}
}

function delta(a,b,date) {
  for(const field of ['total','yearly','monthly','daily']) {
    if(a[field]==null || b[field]==null) continue
    if(field==='daily' && date(a.t)!==date(b.t)) continue
    if(field==='monthly' && date(a.t).slice(0,7)!==date(b.t).slice(0,7)) continue
    if(field==='yearly' && date(a.t).slice(0,4)!==date(b.t).slice(0,4)) continue
    if(b[field]>=a[field]) return b[field]-a[field]
  }
  return null
}

// Use counter observations at interval boundaries. A longer difference can
// establish the cumulative total but cannot tell us which five minutes were wet.
export function accumulation(rows,start,end,date) {
  const boundaries=new Map(rows.filter(r=>r.t>=start && r.t<=end &&
    [r.total,r.yearly,r.monthly,r.daily].some(Number.isFinite)).map(r=>[r.t,r]))
  let previous=null, sum=0, covered=0
  const points=[],bins=[]
  for(let t=start;t<=end;t+=interval) {
    const row=boundaries.get(t)
    const change=previous && row ? delta(previous,row,date) : null
    const consecutive=previous?.t===t-interval
    if(t>start) bins.push({from:t-interval,t,v:consecutive?change:null})
    if(!row) continue
    if(change!==null) {
      sum+=change
      covered+=t-previous.t
    }
    points.push({t,v:sum,breakBefore:change===null || !consecutive})
    previous=row
  }
  return {points,bins,v:covered?sum:null,covered,partial:covered<end-start}
}

// Find the first minute of a station-local date, including 23/25 hour days.
export function midnight(t,date) {
  const target=date(t)
  let lo=t-27*60,hi=t
  while(lo<hi){
    const mid=Math.floor((lo+hi)/2)
    if(date(mid)<target) lo=mid+1
    else hi=mid
  }
  return lo
}

export function totals(rows,end,date,liveTime) {
  const last=rows.at(-1)
  const today=midnight(liveTime,date)
  const yesterday=midnight(today-1,date)
  const current=last?.t>=today?last:null
  const amount=(from,to)=>{
    const a=accumulation(rows,from,to,date)
    return a.partial?null:a.v
  }
  return {
    storm:liveTime-last?.t<=2 ? last.storm??null : null,
    today:current?.daily??amount(today,end),
    yesterday:amount(yesterday,today),
    week:amount(end-7*day,end),
    month:current?.monthly??null,
    year:current?.yearly??null,
    lifetime:last?.total??null
  }
}

const shower=[
  0.4,0.6,0.9,1.3,1.1,1.8,2.5,3.4,3.1,4.3,
  5.2,4.5,3.6,2.6,2.9,1.7,1.2,0.6,0.3,0,
  0,0,0,0.3,0.7,1.2,2.1,1.9,3.2,4.6,
  5.8,5.1,6.4,7.8,6.9,8.7,9.4,8.1,7.2,7.6,
  6.1,5.5,4.1,3.6,2.8,3.2,2.1,1.5,1,0.7,
  0.9,1.6,2.8,3.5,4.6,5.2,4.9,3.7,3.5,3.2
]
const prev=[0,0,0,0.1,0.6,1.4,2.1,1.1,0.2,0,0,0,0,0.3,0.8,0.4,0,0.5,1.6,3.2,4.9,2.7,1.2]
export function demo(end,anchor) {
  const rows=[]
  let total=0
  // Earlier sample days contain intermittent showers at archive resolution.
  const cutoff=anchor-1440
  for(let t=chartEnd(end)-30*day;t<cutoff;t+=interval) {
    const i=Math.floor((cutoff-t)/interval)
    const wave=Math.max(0,Math.sin(i/147)+0.6*Math.cos(i/63)-0.65)
    const rate=wave*Math.max(0,Math.sin(i/8)+0.5)*4
    total+=rate/12
    rows.push({t,rate,total})
  }
  for(let t=Math.max(cutoff,end-30*day);t<=end;t++) {
    const i=t-anchor+59
    const rate=i>=0 ? shower[i%60] : (prev[Math.floor((i+1380)/60)]||0)*(1+0.6*Math.sin(i*Math.PI/30))
    total+=rate/60
    rows.push({t,rate,total})
  }
  const latest=rows.at(-1)
  for(const row of rows) row.total+=640
  const recent=rows.find(r=>r.t>=anchor-6*60)
  latest.storm=latest.total-(recent?.total??0)
  latest.monthly=latest.total-640+12
  latest.yearly=latest.total-640+210
  return rows
}
