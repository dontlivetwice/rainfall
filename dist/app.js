import {minute,day,totals,accumulation,demo,chartEnd,interval,rates,intensityBand} from './rain.js?v=cobalt1'
import {load,remember,forget,cached,devices,sync,olderPage,temperatures} from './ambient.js?v=weather1'
import {draw} from './chart.js?v=cobalt1'

const el=id=>document.getElementById(id)
const now=()=>Math.floor(Date.now()/minute)
const anchor=now()
let unit=localStorage.getItem('rainfall.unit')==='in'?'in':'mm'
let keys=load(),data=keys?cached(keys.mac):null
let span=60,available=[],busy=false,error='',nextArchive=0,lastPoll=0,rendered=0
let loading=false,historyError='',retryAt=0
function renderTotals(values,asOf) {
  el('asOf').textContent=asOf
  const scale=Math.max(0,values.today,values.yesterday,values.week,values.month,values.year)
  for (const [id,value] of Object.entries(values)) {
    const item=el(id)
    const pending=loading && (id==='week'||id==='yesterday')
    if(value==null) {
      item.textContent=pending?'…':'—'
      item.title=pending?'Loading history':'Unavailable from the station or archive'
    } else {
      number(id,fmt(convert(value),unit==='mm'?2:3),unit)
      item.title=id==='storm'?'Rain in the current event reported by your station':''
    }
    item.parentElement.style.setProperty('--fill',scale && value?'max(2px, '+100*value/scale+'%)':'0%')
  }
}

async function loadHistory(){
  if(!keys || loading || !data?.cursor || Date.now()<retryAt) return
  const target=()=>chartEnd(now(),data.rows.at(-1))-Math.max(7*day,span)
  if(data.cursor<=target()) return
  const account=keys
  loading=true
  historyError=''
  render()
  try {
    while(keys===account && data.cursor>target()){
      const page=await olderPage(account,data.cursor)
      if(keys!==account) return
      if(!page) {
        retryAt=Date.now()+60*minute
        historyError='No earlier readings available.'
        break
      }
      data={...page,warning:data.warning}
      if(span>day || data.cursor>now()-3*day)render()
    }
  } catch(e) {
    if(keys===account) {
      historyError='History paused. '+e.message
      retryAt=Date.now()+minute
    }
  } finally {
    loading=false
    render()
    if(keys && account!==keys)loadHistory()
  }
}
const convert=v=>v===null?null:v/(unit==='mm'?1:25.4)
const converted=rows=>rows.map(r=>({...r,v:convert(r.v)}))
function fmt(v,digits=unit==='mm'?1:2) {
  if(v==null)return '—'
  if(v>0 && v<10**-digits)return '<'+(10**-digits).toFixed(digits)
  return v.toFixed(digits)
}
function number(id,value,suffix,partial=false) {
  const target=el(id)
  target.textContent=value
  const s=document.createElement('span')
  s.textContent=suffix
  target.append(s)
  if(partial && value!=='—') {
    const note=document.createElement('small')
    note.textContent='Partial'
    target.append(note)
  }
}
function stationName(name) {
  el('name').textContent=name
  el('name').title=name
}
function render() {
  const liveTime=now()
  rendered=liveTime
  const rows=keys?data?.rows||[]:demo(liveTime,anchor)
  const latest=rows.at(-1)
  const end=chartEnd(liveTime,latest), start=end-span
  const zone=keys?data?.zone:'America/Los_Angeles'
  let timeZone
  try {timeZone=new Intl.DateTimeFormat('en-US',{timeZone:zone}).resolvedOptions().timeZone} catch {}
  const clock=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone})
  const cal=new Intl.DateTimeFormat('sv-SE',{timeZone})
  const date=t=>cal.format(t*minute)
  const time=t=>clock.format(t*minute)
  const multi=span>day
  const shortDate=new Intl.DateTimeFormat('en-US',{timeZone,month:'short',day:'numeric'})
  const stamp=t=>(multi?shortDate.format(t*minute)+' · ':'')+time(t)
  const range=r=>stamp(r.from)+' – '+time(r.t)
  const status=el('status')
  const age=latest?liveTime-latest.t:Infinity
  const stale=age>2
  const current=stale?null:latest.rate
  stationName(keys?data?.name||'Ambient Weather':'Oakland, CA')
  const outdoor=temperatures(keys?data:{last:liveTime*minute,tempF:51.8,feelsLikeF:41},liveTime,unit)
  el('temperature').textContent=outdoor.actual
  el('feelsLike').textContent=outdoor.feelsLike
  status.className=!keys?'sample':stale||error?'stale':'live'
  status.textContent=!keys?'Sample data':error?'Update failed':stale?'Offline':'Live'
  el('action').textContent=keys?'Station settings':'Connect station'
  for(const b of document.querySelectorAll('[data-unit]'))b.setAttribute('aria-pressed',b.dataset.unit===unit)
  for(const b of document.querySelectorAll('[data-hours]'))b.setAttribute('aria-pressed',Number(b.dataset.hours)*60===span)
  const per=unit+'/h'
  number('current',fmt(convert(current)),per)
  const conditions={missing:'No recent rate',dry:'No rain',light:'Light rain',moderate:'Moderate rain',heavy:'Heavy rain'}
  el('condition').textContent=conditions[intensityBand(current)]
  const stats=rates(rows,end,span)
  const note='5-minute intervals'
  const period=multi?'Past '+span/day+' days':span===60?'Past hour':'Past '+span/60+' hours'
  el('interval').textContent=period+'  ·  '+note
  el('period').textContent=period
  number('peakRate',fmt(convert(stats.peak)),per)
  number('average',fmt(convert(stats.avg)),per)
  const count=stats.bins.length
  const warnings=[error||data?.warning]
  if(keys && stale && latest) warnings.push('Last reading '+date(latest.t)+' at '+time(latest.t)+'.')
  const pending=keys && multi && loading && data?.cursor>start
  el('progress').hidden=!pending
  if(pending)el('progress').textContent='Loading history · '+Math.max(0,Math.floor((end-data.cursor)/day))+' of '+span/day+' days'
  if(keys && historyError && data?.cursor>Math.min(start,end-7*day)) warnings.push(historyError)
  if(keys && !pending && stats.n<count) warnings.push(stats.n+' of '+count+' five-minute intervals recorded. Missing intervals are excluded from statistics.')
  el('alert').textContent=warnings.filter(Boolean).join(' ')
  el('alert').hidden=!el('alert').textContent
  const axis=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone})
  const labels=f=>{
    const t=(start+Math.round(f*span))*minute
    return multi?shortDate.format(t):axis.format(t)
  }
  const bars=stats.bins.map(r=>({...r,band:intensityBand(r.v),v:convert(r.v)}))
  draw(el('intensity'),{values:bars,steps:5,unit:per,start,end,labels,dayTicks:multi,
    describe:r=>[range(r),r.v===null?'No reading':fmt(r.v,unit==='mm'?2:3)+' '+per+(r.n>1?' avg':'')]})
  const accumulated=accumulation(rows,start,end,date)
  const summary=totals(rows,end,date,liveTime)
  renderTotals(summary,latest?'As of '+time(latest.t):'')
  const selectedTotal=fmt(convert(accumulated.v),unit==='mm'?2:3)
  for(const id of ['rainTotal','total']) number(id,selectedTotal,unit,accumulated.partial)
  const amount=v=>v===null?'No reading':fmt(v,unit==='mm'?2:3)+' '+unit
  draw(el('accumulated'),{values:accumulated.covered?converted(accumulated.points):[],line:true,steps:3,unit,start,end,small:true,
    labels,dayTicks:multi,
    describe:r=>[stamp(r.t),amount(r.v)]})
  el('stamp').textContent=(keys?'Ambient Weather':'Sample data')+(latest?'  ·  '+time(latest.t)+' '+new Intl.DateTimeFormat('en-US',{timeZone,timeZoneName:'short'}).formatToParts(latest.t*minute).find(p=>p.type==='timeZoneName').value:'')
  el('csv').disabled=!rows.some(r=>r.t>start)
}
function privacy(){
  el('privacy').textContent=el('save').checked?'Keys will be saved unencrypted in this browser. Only use this option on a trusted device.':'Keys stay in this tab’s session. Requests go directly to Ambient Weather. Readings are cached in this browser.'
}
function settings(){
  el('form').hidden=!!keys
  el('manage').hidden=!keys
  el('connectedName').textContent=data?.name||'Ambient Weather station'
  el('keyStatus').textContent=keys?.save?'Keys saved in this browser.':'Keys kept for this tab session.'
  el('choose').hidden=available.length<2
  el('station').replaceChildren(...available.map((d,i)=>new Option(d.name,i,d.mac===keys?.mac,d.mac===keys?.mac)))
  privacy()
}
async function refresh(candidate=keys,manual=false) {
  if(!candidate||busy)return
  busy=true
  lastPoll=Date.now()
  const controls=el('settings').querySelectorAll('button:not(#closeBtn),input,select')
  controls.forEach(b=>b.disabled=true)
  if(manual)el('feedback').textContent='Fetching readings…'
  try {
    const list=await devices(candidate)
    const selected=candidate.mac?list.find(d=>d.mac===candidate.mac):list[0]
    if(!selected)throw Error('Station unavailable. Disconnect and reconnect to choose another gauge.')
    const backfill=manual||Date.now()>=nextArchive
    const newData=await sync(candidate,selected,backfill)
    if(backfill)nextArchive=Date.now()+(newData.warning?1:interval)*minute
    if(candidate!==keys){
      keys={...candidate,mac:selected.mac}
      remember(keys)
    }
    if(manual || !data){retryAt=0;historyError=''}
    available=list
    data=newData
    error=''
    el('feedback').textContent=newData.warning||''
    el('form').reset()
    settings()
    if(manual && !newData.warning)el('settings').close()
  }catch(e) {
    if(candidate===keys) error=e.message
    el('feedback').textContent=e.message
    if(available.length)settings()
  }finally{
    busy=false
    controls.forEach(b=>b.disabled=false)
    render()
    if(!error)loadHistory()
  }
}
el('open').onclick=()=>{settings();el('feedback').textContent=error;el('settings').showModal()}
el('closeBtn').onclick=()=>el('settings').close()
el('settings').onclose=()=>el('form').reset()
el('save').onchange=privacy
el('form').onsubmit=e=>{
  e.preventDefault()
  refresh({apiKey:el('apiKey').value.trim(),applicationKey:el('applicationKey').value.trim(),save:el('save').checked},true)
}
el('refresh').onclick=()=>refresh(keys,true)
el('station').onchange=e=>refresh({...keys,mac:available[Number(e.target.value)].mac},true)
el('disconnect').onclick=()=>{
  if(!confirm('Remove your keys and cached readings from this browser?'))return
  forget()
  keys=data=null
  retryAt=0;historyError=''
  available=[]
  error=''
  el('settings').close()
  render()
}
for(const b of document.querySelectorAll('[data-unit]'))b.onclick=()=>{
  unit=b.dataset.unit;localStorage.setItem('rainfall.unit',unit);render()
}
for(const b of document.querySelectorAll('[data-hours]'))b.onclick=()=>{
  span=Number(b.dataset.hours)*60;render()
  if(!busy)loadHistory()
}
el('csv').onclick=()=>{
  const end=rendered
  const rows=(keys?data?.rows||[]:demo(end,anchor)).filter(r=>r.t>end-span && r.t<=end)
  const csv=['timestamp_utc,rate_'+unit+'_per_hour,total_'+unit+',year_'+unit+',day_'+unit,
    ...rows.map(r=>[new Date(r.t*minute).toISOString(),...[r.rate,r.total,r.yearly,r.daily].map(v=>v==null?'':+convert(v).toFixed(5))].join(','))].join('\r\n')
  const link=document.createElement('a')
  link.download='rainfall-'+(keys?'':'sample-')+span+'min-'+end+'.csv'
  link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
let resizeTimer
window.onresize=()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(render,120)}
function tick(){
  if(keys && Date.now()-lastPoll>=(error?60000:20000))refresh()
  if(rendered!==now())render()
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()})
render()
tick()
setInterval(tick,2500)
