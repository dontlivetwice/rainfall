import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rates,reading,accumulation,chartEnd,minute,merge,demo,totals,midnight,day,intensityBand} from './dist/rain.js'
import {devices,sync,olderPage,remember,forget,load,temperatures} from './dist/ambient.js'
const date=()=> '2026-12-29'
test('rain colors follow the live intensity bands with separate dry and missing states',()=>{
  assert.deepEqual([null,0,0.1,2.49,2.5,7.59,7.6,51].map(intensityBand),
    ['missing','dry','light','light','moderate','moderate','heavy','heavy'])
})
test('12 five-minute slots, with gaps distinct from dry readings',()=>{
  const {n,avg,peak,bins}=rates([{t:0,rate:12},{t:1,rate:2},{t:30,rate:0},{t:60,rate:4},{t:61,rate:10}],60,60)
  assert.equal(bins.length,12)
  assert.deepEqual([n,avg,peak],[3,2,4])
  assert.deepEqual([bins[0].v,bins[1].v,bins[5].v,bins[11].v],[2,null,0,4])
})
test('selected rainfall total uses the gauge counter for the chosen period',()=>{
  const rows=[{t:0,total:10},{t:120,total:15},{t:180,total:17}]
  assert.equal(accumulation(rows,120,180,date).v,2)
  assert.equal(accumulation(rows,0,180,date).v,7)
  assert.equal(accumulation(rows,60,180,date).partial,true)
  assert.equal(accumulation(rows,125,180,date).v,null)
})
test('prefer live observations and remove stale and future rows',()=>{
  const live={t:60,rate:4}
  const data=merge([{t:59,rate:2}],[{t:59,rate:12},{t:60,rate:3},{t:-2000},{t:-50000},{t:80}],live,60)
  assert.deepEqual(data,[{t:-2000},{t:59,rate:2},live])
})
test('inch conversion, missing counter, and invalid records',()=>{
  assert.equal(reading({dateutc:minute,hourlyrainin:1}).rate,25.4)
  assert.equal(reading({dateutc:minute,hourlyrainin:0}).daily,null)
  assert.equal(reading({dateutc:minute,tempf:17}),null)
})
test('counter changes across midnight and counter reset',()=>{
  const rows=[{t:0,total:10,daily:3},{t:5,total:12,daily:0},{t:10,total:0,daily:0},{t:15,total:1,daily:1}]
  const acc=accumulation(rows,0,15,t=>t<5?'2026-12-29':'2026-12-30')
  assert.equal(acc.v,3)
  assert.equal(acc.points.length,4)
  assert.equal(acc.partial,false)
  const reset=accumulation([{t:0,daily:5},{t:5,daily:1}],0,5,t=>String(t))
  assert.equal(reset.v,null)
  assert.equal(reset.partial,true)
})
test('288 five-minute increments add up to daily rain and are independent of intensity',()=>{
  const rows=demo(1440,1440)
  const day=accumulation(rows,0,1440,date)
  assert.equal(day.partial,false)
  assert.ok(Math.abs(day.bins.reduce((a,r)=>a+r.v,0)-day.v)<1e-7)
  for(const span of [60,180,360,720,1440]) {
    const start=1440-span
    const totals=accumulation(rows,start,1440,date)
    assert.equal(totals.bins.length,span/5)
    assert.equal(totals.points.length,span/5+1)
    assert.ok(totals.points.every(r=>r.t%5===0))
    assert.equal(rates(rows,1440,span).bins.length,span/5)
  }
})
test('five-minute history plus live samples gives 12 bars without weighting the latest bin more heavily',()=>{
  const rows=Array.from({length:12},(_,i)=>({t:(i+1)*5,rate:1}))
  rows.push({t:58,rate:4},{t:59,rate:7},{t:61,rate:100})
  const stats=rates(rows,chartEnd(61,rows.at(-1)),60)
  assert.equal(stats.n,12)
  assert.equal(stats.bins.at(-1).v,4)
  assert.equal(stats.avg,1.25)
  assert.equal(stats.peak,4)
  assert.equal(chartEnd(60,{t:59}),55)
  assert.equal(chartEnd(63,{t:59}),60)
})
test('no invented five-minute rainfall over a missed boundary',()=>{
  const totals=accumulation([{t:0,total:0},{t:4,total:1},{t:10,total:5},{t:15,total:5}],0,15,date)
  assert.equal(totals.v,5)
  assert.deepEqual(totals.bins.map(b=>b.v),[null,null,0])
  assert.equal(totals.points[1].breakBefore,true)
})
test('temperature preserves zero and negatives, hides missing and stale values',()=>{
  const snapshot={last:10*minute,tempF:0,feelsLikeF:'-7'}
  const missing={actual:'—',feelsLike:'—'}
  assert.deepEqual(temperatures(snapshot,12,'in'),{actual:'0°F',feelsLike:'-7°F'})
  assert.deepEqual(temperatures(snapshot,13,'in'),missing)
  assert.deepEqual(temperatures(null,10,'mm'),missing)
  assert.deepEqual(temperatures({last:10*minute,tempF:null,feelsLikeF:' '},10,'in'),missing)
  assert.deepEqual(temperatures({last:10*minute,tempF:32},10,'mm'),{actual:'0°C',feelsLike:'—'})
})
test('direct browser requests with a simulated Ambient station and archive',async t=>{
  const end=Math.floor(Date.now()/minute)
  const sample={dateutc:end*minute,hourlyrainin:0.1,dailyrainin:0.3,tempf:51.8,feelsLike:41}
  const station={macAddress:'AA:00',lastData:sample,info:{name:'Test station'}}
  const store=()=>{const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
  globalThis.localStorage=store()
  globalThis.sessionStorage=store()
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(url.origin,'https://api.ambientweather.net')
    assert.equal(opts.credentials,'omit')
    assert.equal(url.searchParams.get('apiKey'),'example')
    if(url.pathname==='/v1/devices')return Response.json([station])
    assert.equal(decodeURIComponent(url.pathname),'/v1/devices/AA:00')
    return Response.json([{...sample,dateutc:(end-5)*minute,dailyrainin:0.2}])
  })
  const keys={apiKey:'example',applicationKey:'mock',save:false}
  remember(keys)
  assert.equal(localStorage.getItem('rainfall.account'),null)
  assert.deepEqual(load(),keys)
  const [device]=await devices(keys)
  const data=await sync(keys,device,true)
  assert.deepEqual(temperatures(data,end,'mm'),{actual:'11°C',feelsLike:'5°C'})
  assert.deepEqual(temperatures(data,end,'in'),{actual:'52°F',feelsLike:'41°F'})
  assert.equal(data.rows.length,2)
  assert.equal(data.warning,'')
  assert.equal(rates(data.rows,end,60).n,2)
  assert.equal(JSON.stringify(data).includes('example'),false)
  forget()
  assert.equal(load(),null)
})
test('cold start fetches the extra counter needed for 288 five-minute changes',async t=>{
  const end=chartEnd(Math.floor(Date.now()/minute))
  const sample=i=>({dateutc:(end-1440+5*i)*minute,hourlyrainin:0.1,totalrainin:i/100})
  const device={mac:'test-cold',row:reading(sample(288))}
  const keys={apiKey:'example',applicationKey:'mock'}
  const calls=[]
  globalThis.localStorage={getItem:()=>null,setItem:()=>{}}
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url.searchParams.get('limit'))
    if(url.searchParams.has('endDate')) {
      assert.equal(Number(url.searchParams.get('endDate')),(end-1440+1)*minute)
      return Response.json([sample(0)])
    }
    return Response.json(Array.from({length:288},(_,i)=>sample(288-i)))
  })
  const data=await sync(keys,device,true)
  assert.deepEqual(calls,['288','2'])
  const day=accumulation(data.rows,end-1440,end,date)
  assert.equal(day.partial,false)
  assert.equal(day.bins.filter(b=>b.v>0).length,288)
})
test('totals use actual event, calendar, lifetime and rolling counters',()=>{
  const end=Date.UTC(2026,11,29,20)/minute
  const calendar=t=>new Date(t*minute).toISOString().slice(0,10)
  const today=midnight(end,calendar)
  const latest=reading({dateutc:end*minute,totalrainin:100,eventrainin:2,dailyrainin:1,
    monthlyrainin:5,yearlyrainin:30,weeklyrainin:0.2})
  const rows=[{t:end-7*day,total:2400},{t:today-day,total:2500},{t:today,total:2514.6},latest]
  const result=totals(rows,end,calendar,end)
  assert.equal(result.storm,50.8)
  assert.equal(result.today,25.4)
  assert.ok(Math.abs(result.yesterday-14.6)<1e-6)
  assert.equal(result.week,140)
  assert.equal(result.month,127)
  assert.equal(result.year,762)
  assert.equal(result.lifetime,2540)
  assert.equal(totals(rows,end,calendar,end+3).storm,null)
  assert.equal(totals([],end,calendar,end).lifetime,null)
  assert.equal(totals([{t:end,storm:0}],end,calendar,end).storm,0)
})
test('station-local yesterday spans a daylight-saving transition',()=>{
  const end=Date.UTC(2026,2,9,10)/minute
  const zone=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'})
  const local=t=>zone.format(t*minute)
  const today=midnight(end,local), yesterday=midnight(today-1,local)
  assert.equal(today-yesterday,23*60)
  assert.equal(totals([{t:yesterday,total:30},{t:today,total:35}],end,local,end).yesterday,5)
})
test('3, 7 and 30 days retain five-minute detail and a counter baseline',()=>{
  const end=Date.UTC(2026,11,29,20,3)/minute
  const rows=merge([],demo(end,end),null,end)
  for(const days of [3,7,30]){
    const span=days*day
    const hist=rates(rows,chartEnd(end),span)
    assert.equal(hist.n,days*288)
    const acc=accumulation(rows,chartEnd(end)-span,chartEnd(end),date)
    assert.equal(acc.partial,false)
    assert.equal(acc.points.length,days*288+1)
  }
})
test('backfill advances endDate, retains the latest observation and stops on an empty page',async t=>{
  const end=chartEnd(Math.floor(Date.now()/minute))
  const keys={mac:'gauge',apiKey:'example',applicationKey:'mock'}
  const latest={t:end,rate:1.5,total:64}
  let stored=JSON.stringify({mac:keys.mac,rows:[latest],cursor:end})
  globalThis.localStorage={getItem:()=>stored,setItem:(k,v)=>{stored=v}}
  t.mock.method(globalThis,'fetch',async url=>{
    const before=Number(url.searchParams.get('endDate'))/minute
    assert.equal(url.searchParams.get('limit'),'288')
    if(before===end-1)return Response.json(Array.from({length:288},(_,i)=>({dateutc:(end-(i+1)*5)*minute,totalrainin:1})))
    assert.equal(before,end-1441)
    return Response.json([])
  })
  const page=await olderPage(keys,end)
  assert.equal(page.cursor,end-day)
  assert.equal(page.rows.length,289)
  assert.deepEqual(page.rows.at(-1),latest)
  assert.equal(await olderPage(keys,page.cursor),null)
})
