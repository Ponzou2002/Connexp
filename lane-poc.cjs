const fs = require('node:fs')
const path = require('node:path')

// Read-only experiment. Layout is inferred from explicit P-Edges, not titles or L-Con.
function layout(nodes, edges, simplify = true) {
  const ids = nodes.map(n => n.id).sort()
  const adj = new Map(ids.map(id => [id, []]))
  const prev = new Map(ids.map(id => [id, []]))
  for (const [a,b] of edges) {
    if (!adj.has(a) || !adj.has(b)) throw new Error('Unknown endpoint')
    adj.get(a).push(b); prev.get(b).push(a)
  }
  const degree = new Map(ids.map(id => [id,prev.get(id).length]))
  const queue = ids.filter(id => !degree.get(id)), order = []
  while (queue.length) {
    const a = queue.shift(); order.push(a)
    for (const b of adj.get(a).sort()) {
      degree.set(b,degree.get(b)-1)
      if (!degree.get(b)) { queue.push(b); queue.sort() }
    }
  }
  const cycle = order.length !== ids.length
  function indirect(a,b) {
    const seen = new Set([a]), stack = adj.get(a).filter(n => n !== b)
    while (stack.length) {
      const n = stack.pop()
      if (n === b) return true
      if (seen.has(n)) continue
      seen.add(n); stack.push(...adj.get(n))
    }
    return false
  }
  const redundant = cycle ? [] : edges.filter(([a,b]) => indirect(a,b))
  const redundantKeys = new Set(redundant.map(e => e.join('|')))
  // Keep the reduced graph as stable layout input, even when all edges are shown.
  const direct = edges.filter(e => !redundantKeys.has(e.join('|')))
  const next = new Map(ids.map(id=>[id,[]]))
  const parents = new Map(ids.map(id=>[id,[]]))
  for(const [a,b] of direct){next.get(a).push(b);parents.get(b).push(a)}
  const rank = new Map(ids.map(id=>[id,0])), depth = new Map(ids.map(id=>[id,0]))
  if (!cycle) {
    for (const a of order) for(const b of next.get(a)) rank.set(b,Math.max(rank.get(b),rank.get(a)+1))
    for(const a of order.slice().reverse()) for(const b of next.get(a)) depth.set(a,Math.max(depth.get(a),depth.get(b)+1))
  } else {
    // Cyclic data has no universal left-to-right order. Keep every edge and expose backward edges.
    const fallback = [...order,...ids.filter(id=>!order.includes(id))]
    fallback.forEach((id,i)=>rank.set(id,i))
  }
  const pos = new Map(), lanes = []
  function chain(start,lane) {
    let a = start
    while(a && !pos.has(a)){
      pos.set(a,{col:rank.get(a),lane})
      const candidates = next.get(a).filter(b=>!pos.has(b)&&rank.get(b)>rank.get(a))
      // Prefer continuation with the longest remaining path; stable ties by ID.
      candidates.sort((x,y)=>depth.get(y)-depth.get(x)||rank.get(x)-rank.get(y)||x.localeCompare(y))
      a = candidates[0]
    }
  }
  function addLane(id){lanes.push(id);chain(id,lanes.length-1)}
  const roots = ids.filter(id=>!parents.get(id).length).sort((a,b)=>depth.get(b)-depth.get(a)||a.localeCompare(b))
  // Process each root and its branches together rather than interleaving disconnected topics.
  const walk = root => {
    if (!pos.has(root)) addLane(root)
    const todo=[root], seen=new Set()
    while(todo.length){
      const a=todo.shift();if(seen.has(a))continue; seen.add(a)
      for(const b of next.get(a).slice().sort()){
        if(!pos.has(b))addLane(b)
        todo.push(b)
      }
    }
  }
  roots.forEach(walk)
  ids.forEach(id=>{if(!pos.has(id))walk(id)})
  return {positions:Object.fromEntries(pos), lanes, edges:simplify?direct:edges, redundant, cycle}
}

function report(nodes, edges) {
  const model = {nodes, edges, reduced:layout(nodes,edges), full:layout(nodes,edges,false)}
  const payload = JSON.stringify(model).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')
  return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Connexp — Physical Context</title><style>' + CSS + '</style></head><body>' + MARKUP + '<script type="application/json" id="model">'+payload+'</script><script>('+client.toString()+')()</script></body></html>'
}
const CSS = `
:root{color-scheme:dark;--bg:#101419;--panel:#171d24;--line:#29343e;--text:#e5e9ef;--muted:#8b9aa8;--cyan:#5cd7dd}
*{box-sizing:border-box}body{margin:0;font:14px/1.6 system-ui,"Yu Gothic UI",sans-serif;color:var(--text);background:var(--bg);height:100dvh;display:flex;flex-direction:column}
header{height:64px;display:flex;align-items:center;gap:18px;padding:0 24px;border-bottom:1px solid var(--line);flex-wrap:wrap;flex-shrink:0}
.brand{font-weight:750;font-size:20px;letter-spacing:-.7px}.brand span{color:var(--cyan)}.heading{color:var(--muted);font-size:13px}
.toolbar{padding:12px 24px;display:flex;align-items:center;gap:12px;border-bottom:1px solid var(--line);flex-wrap:wrap}
button,input{font:inherit;color:inherit;background:#202932;border:1px solid #39444f;border-radius:5px;padding:6px 10px}button{cursor:pointer}button:hover{border-color:var(--cyan)}button[aria-pressed=true]{color:var(--cyan);border-color:#397e83;background:#163136}input{width:min(290px,70vw)}.stat{color:var(--muted);font-size:12px;margin-left:auto}
main{min-height:0;flex:1;display:flex}.viewport{flex:1;overflow:auto;position:relative;background:radial-gradient(#29343e 0.65px,transparent 0.65px) 0 0 / 20px 20px;cursor:grab;touch-action:pan-x pan-y}.viewport.drag{cursor:grabbing;user-select:none}
#surface{position:relative}#map{position:absolute;left:0;top:0;transform-origin:0 0}.lane{position:absolute;left:0;right:0;pointer-events:none;border-bottom:1px solid #26313b80}.lane span{position:absolute;left:18px;top:12px;color:#91a3b2;font-size:11px;white-space:nowrap;max-width:140px;overflow:hidden;text-overflow:ellipsis}.lane:first-child{background:#162b3033}.node{position:absolute;width:206px;height:76px;text-align:left;padding:10px 12px;background:#18242d;border:1px solid #52616d;border-radius:5px;box-shadow:0 3px 8px #0003;font-size:13px;line-height:1.45;overflow:hidden;display:flex;align-items:center;cursor:pointer}.node.main{border-color:#4d9b9f;background:#163034}.node.selected{outline:2px solid var(--cyan);outline-offset:2px}.node.dim{opacity:.24}.node span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}.links{position:absolute;inset:0;pointer-events:none}.edge{fill:none;stroke:#718998;stroke-width:1.6}.edge.spine{stroke:var(--cyan);stroke-width:2}.edge.indirect{stroke:#63707d;stroke-dasharray:4 5;opacity:.6}.edge.back{stroke:#e5ad76;stroke-dasharray:5 4}
aside{width:340px;max-width:42vw;border-left:1px solid var(--line);background:var(--panel);overflow:auto;padding:22px;flex-shrink:0}aside[hidden]{display:none}aside h2{font-size:19px;font-weight:600;margin:10px 0 20px;line-height:1.45}aside .body{white-space:pre-wrap;overflow-wrap:anywhere;color:#ced6dc;font-size:13px}aside h3{color:var(--muted);font-size:12px;margin:24px 0 8px}aside .related{display:block;text-align:left;width:100%;margin:5px 0;font-size:12px}.close{float:right}.hint{font-size:12px;color:var(--muted)}footer{padding:7px 24px;border-top:1px solid var(--line);font-size:11px;color:var(--muted)}@media(max-width:700px){aside{position:absolute;right:0;top:124px;bottom:24px;max-width:90vw;z-index:2}.heading{display:none}}
`
const MARKUP = `<header><div class="brand">Conn<span>exp</span></div><div class="heading">Physical Context</div></header><div class="toolbar"><button id="simple" aria-pressed="true">簡潔表示</button><button id="all" aria-pressed="false">全接続</button><input id="search" placeholder="Componentを検索" aria-label="Component検索"><button id="minus" aria-label="縮小">−</button><button id="plus" aria-label="拡大">＋</button><button id="reset">100%</button><span class="stat" id="stat"></span></div><main><div class="viewport" id="view"><div id="surface"><div id="map"></div></div></div><aside id="detail" hidden><button class="close" id="close">閉じる</button><div id="content"></div></aside></main><footer id="foot">背景をドラッグして移動 · Componentをクリックして本文を読む</footer>`

function client(){
  const data=JSON.parse(document.getElementById('model').textContent)
  const el=id=>document.getElementById(id), view=el('view'), map=el('map'), surface=el('surface'), detail=el('detail')
  const byId=new Map(data.nodes.map(n=>[n.id,n]))
  const W=206,H=76, DX=264,DY=126,OX=170,OY=36
  let simple=true, zoom=1, selected=null, bounds
  const NS='http://www.w3.org/2000/svg'
  function svg(tag,attrs){const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);return n}
  function render(){
    const l=simple?data.reduced:data.full
    const p=new Map(Object.entries(l.positions).map(([id,v])=>[id,{x:OX+v.col*DX,y:OY+v.lane*DY,...v}]))
    bounds={w:Math.max(650,...[...p.values()].map(n=>n.x+W+60)),h:Math.max(300,l.lanes.length*DY+30)}
    map.replaceChildren();map.style.width=bounds.w+'px';map.style.height=bounds.h+'px'
    l.lanes.forEach((id,i)=>{
      const lane=document.createElement('div');lane.className='lane';lane.style.top=i*DY+'px';lane.style.height=DY+'px'
      const label=document.createElement('span');label.textContent=byId.get(id).title;label.title=label.textContent;lane.append(label);map.append(lane)
    })
    const lines=svg('svg',{width:bounds.w,height:bounds.h,class:'links',viewBox:'0 0 '+bounds.w+' '+bounds.h})
    const defs=svg('defs',{})
    for(const [id,color] of [['arrow','#718998'],['spine','#5cd7dd'],['back','#e5ad76']]){
      const m=svg('marker',{id,markerWidth:7,markerHeight:7,refX:6,refY:3.5,orient:'auto'})
      m.append(svg('path',{d:'M0 0 L7 3.5 L0 7 Z',fill:color}));defs.append(m)
    }
    lines.append(defs);const redundant=new Set(l.redundant.map(e=>e.join('|')))
    for(const e of l.edges){
      const [a,b]=e.map(id=>p.get(id));if(!a||!b)continue
      const back=b.x<=a.x, spine=a.lane===b.lane&&!back, indirect=redundant.has(e.join('|'))
      const x=a.x+W,y=a.y+H/2,tx=b.x,ty=b.y+H/2
      let d
      if(back){const gutter=Math.min(a.y,b.y)-14;d='M'+x+' '+y+' H'+(x+16)+' V'+gutter+' H'+(tx-16)+' V'+ty+' H'+tx}
      else if(spine&&b.col===a.col+1){d='M'+x+' '+y+' H'+tx}
      else if(b.col===a.col+1){const m=(x+tx)/2;d='M'+x+' '+y+' C'+m+' '+y+' '+m+' '+ty+' '+tx+' '+ty}
      else{const g=a.y+H+14;d='M'+x+' '+y+' H'+(x+17)+' V'+g+' H'+(tx-18)+' V'+ty+' H'+tx}
      const edge=svg('path',{d,class:'edge'+(spine?' spine':'')+(indirect?' indirect':'')+(back?' back':''),'marker-end':'url(#'+(back?'back':spine?'spine':'arrow')+')'})
      lines.append(edge)
    }
    map.append(lines)
    const query=el('search').value.toLowerCase().trim()
    for(const n of data.nodes){
      const v=p.get(n.id);const b=document.createElement('button');b.type='button';b.className='node'+(v.lane===0?' main':'')+(selected===n.id?' selected':'')+(query&&!((n.title+' '+n.body).toLowerCase().includes(query))?' dim':'')
      b.style.left=v.x+'px';b.style.top=v.y+'px';b.title=n.title;b.dataset.id=n.id
      const s=document.createElement('span');s.textContent=n.title;b.append(s);b.onclick=()=>show(n.id);map.append(b)
    }
    el('simple').setAttribute('aria-pressed',String(simple));el('all').setAttribute('aria-pressed',String(!simple))
    el('stat').textContent=data.nodes.length+' Components · '+l.edges.length+'/'+data.edges.length+' 接続 · '+l.lanes.length+' lanes'
    if(l.cycle)el('foot').textContent='循環があるため全接続を保持しています。逆方向の接続は橙色です。'
    scale()
  }
  function scale(){map.style.transform='scale('+zoom+')';surface.style.width=bounds.w*zoom+'px';surface.style.height=bounds.h*zoom+'px';el('reset').textContent=Math.round(zoom*100)+'%'}
  function show(id){
    const n=byId.get(id);if(!n)return;selected=id
    detail.hidden=false;const content=el('content');content.replaceChildren()
    const h=document.createElement('h2');h.textContent=n.title;content.append(h)
    const b=document.createElement('div');b.className='body';b.textContent=n.body||'本文なし';content.append(b)
    for(const [title,items] of [['派生元',data.edges.filter(e=>e[1]===id).map(e=>e[0])],['派生先',data.edges.filter(e=>e[0]===id).map(e=>e[1])]]){
      const h=document.createElement('h3');h.textContent=title;content.append(h)
      if(!items.length){const t=document.createElement('div');t.className='hint';t.textContent='なし';content.append(t)}
      for(const x of items){const btn=document.createElement('button');btn.className='related';btn.textContent=byId.get(x).title;btn.onclick=()=>{show(x);const v=map.querySelector('[data-id="'+x+'"]');if(v)v.scrollIntoView({block:'nearest',inline:'center'})};content.append(btn)}
    }
    render()
  }
  el('simple').onclick=()=>{simple=true;render()};el('all').onclick=()=>{simple=false;render()}
  el('search').oninput=render;el('close').onclick=()=>{detail.hidden=true;selected=null;render()}
  el('plus').onclick=()=>{zoom=Math.min(1.6,zoom+.1);scale()};el('minus').onclick=()=>{zoom=Math.max(.35,zoom-.1);scale()};el('reset').onclick=()=>{zoom=1;scale()}
  let drag=null
  view.addEventListener('pointerdown',e=>{if(e.target.closest('button')||e.button!==0)return;drag={x:e.clientX,y:e.clientY,sx:view.scrollLeft,sy:view.scrollTop};view.setPointerCapture(e.pointerId);view.classList.add('drag')})
  view.addEventListener('pointermove',e=>{if(drag){view.scrollLeft=drag.sx-(e.clientX-drag.x);view.scrollTop=drag.sy-(e.clientY-drag.y)}})
  for(const event of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(event,()=>{drag=null;view.classList.remove('drag')})
  render()
}
function fromModel(data){
  const nodes=[...data.components].map(([id,c])=>({id,title:c.metadata.title,body:c.body}))
  const edges=[...data.graph].flatMap(([id,n])=>[...n.outgoing].map(to=>[id,to]))
  return {nodes,edges}
}
if(require.main===module){
  const root=process.argv[2];if(!root)throw new Error('Usage: node lane-poc.cjs <data-root> [output.html]')
  const {nodes,edges}=fromModel(require('./model.cjs').load(root))
  const target=path.resolve(process.argv[3]||path.join(__dirname,'out','lanes.html'))
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,report(nodes,edges));console.log(target)
}
module.exports={layout,report,fromModel}
