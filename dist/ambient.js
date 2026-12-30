import {minute,reading,merge,chartEnd} from './rain.js?v=cobalt1'

const account='rainfall.account', history='rainfall.history'
let nextRequest=0
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export function load() {
  const keys=JSON.parse(sessionStorage.getItem(account)||localStorage.getItem(account)||'null')
  return keys && {...keys,save:!sessionStorage.getItem(account)}
}
export function remember(keys) {
  forgetKeys()
  ;(keys.save?localStorage:sessionStorage).setItem(account,JSON.stringify(keys))
}
function forgetKeys() {
  localStorage.removeItem(account)
  sessionStorage.removeItem(account)
}
export function forget() {
  forgetKeys()
  localStorage.removeItem(history)
}
export function cached(mac) {
  const saved=JSON.parse(localStorage.getItem(history)||'null')
  return saved?.mac===mac?saved:null
}
async function request(keys,mac,before,limit=288) {
  // Reserve slots for both live requests and background archive pages.
  const slot=Math.max(Date.now(),nextRequest)
  nextRequest=slot+1250
  if(slot>Date.now()) await wait(slot-Date.now())
  const url=new URL('https://api.ambientweather.net/v1/devices'+(mac?'/'+encodeURIComponent(mac):''))
  url.searchParams.set('apiKey',keys.apiKey)
  url.searchParams.set('applicationKey',keys.applicationKey)
  if(mac) url.searchParams.set('limit',String(limit))
  if(before!=null) url.searchParams.set('endDate',String(before*minute))
  let res
  try {
    res=await fetch(url,{cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)})
  } catch { throw Error('Couldn’t reach Ambient Weather. Check your connection or browser settings.') }
  if([400,401,403].includes(res.status)) throw Error('Ambient Weather rejected the request. Check your API key and application key.')
  if(res.status===429) throw Error('Too many requests. Wait a minute and try again.')
  if(!res.ok) throw Error('Ambient Weather is unavailable ('+res.status+').')
  const data=await res.json().catch(()=>null)
  if(!Array.isArray(data)) throw Error('Unexpected response from Ambient Weather.')
  return data
}
export async function devices(keys) {
  const list=(await request(keys)).filter(d=>d.macAddress && reading(d.lastData))
  if(!list.length) throw Error('No stations reporting rainfall were found for these keys.')
  return list.map(d=>({mac:d.macAddress,name:d.info?.name||'Station '+d.macAddress.slice(-5),
    zone:d.lastData.tz,last:d.lastData.dateutc,row:reading(d.lastData),
    tempF:d.lastData.tempf,feelsLikeF:d.lastData.feelsLike}))
}
export function temperatures(snapshot,now,unit) {
  const age=now-Math.floor(snapshot?.last/minute)
  function format(value) {
    const f=typeof value==='string' && value.trim()!=='' ? Number(value) : value
    if(!(age>=0 && age<=2) || !Number.isFinite(f))return '—'
    return unit==='mm'?Math.round((f-32)*5/9)+'°C':Math.round(f)+'°F'
  }
  return {actual:format(snapshot?.tempF),feelsLike:format(snapshot?.feelsLikeF)}
}
export async function sync(keys,device,backfill) {
  const {mac,name,last,zone,row,tempF,feelsLikeF}=device
  let archive=[],warning=''
  if(backfill) {
    try { archive=(await request(keys,mac)).map(reading) }
    catch(e) {warning='Archive unavailable. '+e.message}
  }
  const end=Math.floor(Date.now()/minute)
  const cache=cached(mac)?.rows||[]
  const baseline=chartEnd(end,row)-1440
  // 288 five-minute differences require 289 observations on a cold start.
  if(archive.length===288 && ![...archive,...cache].some(r=>r?.t===baseline)) {
    try { archive.push(...(await request(keys,mac,baseline+1,2)).map(reading)) }
    catch {warning='The oldest five-minute reading is unavailable. The daily total may be partial.'}
  }
  const previous=cached(mac)
  const rows=merge(previous?.rows||[],archive,row,end)
  const first=Math.min(...archive.filter(Boolean).map(r=>r.t))
  // A fresh page may be separated from the cache after the tab was closed.
  const contiguous=previous?.rows.at(-1)?.t>=first-5
  const cursor=Number.isFinite(first) && !contiguous ? first : previous?.cursor??rows[0]?.t
  const data={mac,name,zone,last,rows,cursor,tempF,feelsLikeF}
  localStorage.setItem(history,JSON.stringify(data))
  return {...data,warning}
}

export async function olderPage(keys,cursor) {
  const rows=(await request(keys,keys.mac,cursor-1)).map(reading)
    .filter(r=>r && r.t<cursor)
  const previous=cached(keys.mac)
  // A user can disconnect or switch stations while the fetch is pending.
  if(!previous || previous.cursor!==cursor || !rows.length) return null
  const end=Math.floor(Date.now()/minute)
  const data={...previous,rows:merge(previous.rows,rows,null,end),
    cursor:Math.min(...rows.map(r=>r.t))}
  localStorage.setItem(history,JSON.stringify(data))
  return data
}
