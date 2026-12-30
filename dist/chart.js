function scale(max,steps) {
  const target=(max||1)/steps
  const power=10**Math.floor(Math.log10(target))
  const step=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*power>=target)*power
  return {step,max:step*steps}
}
const ticks=n=>String(Number(n.toPrecision(4)))
const percent=x=>(x*100)+'%'
const node=(parent,cls,text)=>{
  const el=document.createElement('div')
  el.className=cls
  if(text!==undefined) el.textContent=text
  parent.append(el)
  return el
}
export function draw(container,{values,steps,unit,start,end,line=false,labels,describe,small=false,dayTicks=false}) {
  const focus=container.contains(document.activeElement)
  container.replaceChildren()
  const plot=node(container,'plot')
  const y=scale(Math.max(0,...values.map(r=>r.v||0)),steps)
  const scaleWidth=ticks(y.step).length
  container.style.paddingLeft=scaleWidth>3?(scaleWidth*7+11)+'px':''
  for(let i=0;i<=steps;i++) {
    const grid=node(plot,i?'grid':'grid zero')
    grid.style.bottom=percent(i/steps)
    const label=document.createElement('span')
    label.textContent=ticks(i*y.step)
    grid.append(label)
  }
  const compact=plot.clientWidth<500
  const days=(end-start)/1440
  const count=dayTicks ? (compact || small ? 3 : Math.min(days,days===7?7:6)) : (small?4:compact?3:6)
  for(let i=0;i<=count;i++) {
    const tick=node(plot,'tick'+(i===0?' first':i===count?' last':''),labels(i/count,compact))
    tick.style.left=percent(i/count)
  }
  const present=values.some(r=>r.v!==null)
  if(!present) {
    node(plot,'empty','No readings in this period')
    return
  }
  const x=(r,i)=>line?(r.t-start)/(end-start):(i+0.5)/values.length
  let bars
  if(line) {
    const parts=[]
    for (const r of values) {
      if(!parts.length || r.breakBefore) parts.push([])
      parts.at(-1).push([1000*x(r),200*(1-r.v/y.max)])
    }
    const paths=parts.map(p=>{
      const d='M'+p.map(pair=>pair.join(',')).join(' L')
      return '<path fill="url(#fill)" d="'+d+' V200 H'+p[0][0]+' Z"/><path d="'+d+'" fill="none" stroke="var(--cobalt)" stroke-width="2.75" vector-effect="non-scaling-stroke"/>'
    }).join('')
    plot.insertAdjacentHTML('beforeend','<svg viewBox="0 0 1000 200" preserveAspectRatio="none" class="curve"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="var(--light)" stop-opacity=".23"/><stop offset="1" stop-color="var(--light)" stop-opacity=".025"/></linearGradient></defs>'+paths+'</svg>')
    const dot=node(plot,'dot')
    dot.style.left=percent(x(values.at(-1)))
    dot.style.bottom=percent(values.at(-1).v/y.max)
  } else if(values.length>300) {
    // Draw narrow bars at device resolution. Preserve peaks when several
    // five-minute samples share a pixel and keep every sample inspectable.
    const canvas=document.createElement('canvas')
    canvas.className='history-canvas'
    plot.append(canvas)
    const width=canvas.width=Math.ceil(plot.clientWidth*devicePixelRatio)
    const height=canvas.height=Math.ceil(plot.clientHeight*devicePixelRatio)
    const ctx=canvas.getContext('2d')
    const css=getComputedStyle(plot)
    const colors={dry:'--dry',light:'--light',moderate:'--cobalt',heavy:'--deep'}
    for(const band in colors)colors[band]=css.getPropertyValue(colors[band]).trim()
    for(const [i,r] of values.entries()) {
      if(r.v===null) continue
      ctx.fillStyle=colors[r.band]
      const left=Math.floor(i*width/values.length)
      const right=Math.floor((i+1)*width/values.length)
      const h=Math.max(r.v===0?1:2,Math.round(height*r.v/y.max))
      ctx.fillRect(left,height-h,Math.max(1,right-left),h)
    }
  } else {
    bars=node(plot,plot.clientWidth/values.length<3?'bars dense':'bars')
    for (const r of values) {
      const el=node(node(bars,'bin'),'bar '+r.band)
      el.style.height=percent(r.v/y.max)
    }
  }
  const guide=node(plot,'guide')
  const tip=node(plot,'tip')
  let selected=values.length-1
  plot.tabIndex=0
  plot.setAttribute('role','slider')
  plot.setAttribute('aria-label',container.getAttribute('aria-label')+' in '+unit)
  plot.setAttribute('aria-valuemin','1')
  plot.setAttribute('aria-valuemax',values.length)
  function hide() {
    guide.hidden=tip.hidden=true
    bars?.children[selected].classList.remove('active')
  }
  function show(i) {
    hide()
    selected=Math.max(0,Math.min(values.length-1,i))
    const r=values[selected],pos=x(r,selected)
    const [time,detail]=describe(r)
    plot.setAttribute('aria-valuenow',selected+1)
    plot.setAttribute('aria-valuetext',time+' '+detail)
    tip.textContent=time
    const b=document.createElement('b')
    b.textContent=detail
    tip.append(b)
    tip.hidden=guide.hidden=false
    guide.style.left=percent(pos)
    bars?.children[selected].classList.add('active')
    const w=plot.clientWidth
    const left=pos*w + (pos>.56?-tip.offsetWidth-12:12)
    tip.style.left=Math.max(-10,Math.min(w-tip.offsetWidth,left))+'px'
    tip.style.top=Math.max(-15,Math.min(plot.clientHeight-tip.offsetHeight,plot.clientHeight*(1-r.v/y.max)-tip.offsetHeight/2))+'px'
  }
  plot.setAttribute('aria-valuenow',selected+1)
  plot.setAttribute('aria-valuetext',describe(values[selected]).join(' '))
  function inspect(e) {
    const box=plot.getBoundingClientRect()
    const target=(e.clientX-box.left)/box.width
    const i=line?values.reduce((j,r,k)=>Math.abs(x(r)-target)<Math.abs(x(values[j])-target)?k:j,0):Math.floor(target*values.length)
    show(i)
  }
  plot.onpointermove=plot.onpointerdown=inspect
  plot.onpointerleave=e=>{if(e.pointerType==='mouse') hide()}
  plot.onpointercancel=plot.onblur=hide
  plot.onfocus=e=>{if(e.target.matches(':focus-visible'))show(selected)}
  plot.onkeydown=e=>{
    const next={ArrowLeft:selected-1,ArrowDown:selected-1,ArrowUp:selected+1,ArrowRight:selected+1,Home:0,End:values.length-1}
    if(e.key==='Escape') hide()
    if(Object.hasOwn(next,e.key)) {e.preventDefault();show(next[e.key])}
  }
  hide()
  if(focus)plot.focus({preventScroll:true})
}
document.addEventListener('pointerdown',e=>{
  for(const plot of document.querySelectorAll('.plot')) if(!plot.contains(e.target)) plot.onblur?.()
})
