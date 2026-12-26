/* FigCraft web — index, variable resolution, auto-layout engine, canvas/layers/assets rendering, prototype arcs, present, export & codegen. State lives in global `S` (app.js). */

var TYPE_GLYPH = {frame:'F', rect:'▭', ellipse:'●', text:'T', path:'P', line:'—', instance:'⬢', group:'G'};
var TYPE_CLASS = {frame:'t-frame', rect:'t-rect', ellipse:'t-ellipse', text:'t-text', path:'t-path', line:'t-line', instance:'t-instance', group:'t-group'};

function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function clamp(v,a,b){ return Math.min(b, Math.max(a, v)); }
function round1(v){ return Math.round(v*10)/10; }

/* ---------- index ---------- */
function rebuildIndex(){
  S.byId = {}; S.parent = {}; S.pageOf = {};
  S.doc.pages.forEach(function(p){
    (p.roots||[]).forEach(function(r){ walkIndex(r, null, p.id); });
  });
}
function walkIndex(n, parentId, pageId){
  S.byId[n.id] = n; S.parent[n.id] = parentId; S.pageOf[n.id] = pageId;
  (n.children||[]).forEach(function(c){ walkIndex(c, n.id, pageId); });
}
function findNode(id){ return id ? S.byId[id] : null; }
function parentNode(n){ return n ? findNode(S.parent[n.id]) : null; }
function activePage(){ return S.doc.pages.find(function(p){return p.id===S.doc.activePageId;}) || S.doc.pages[0]; }
function docVar(name){
  const vals = S.doc.variables && S.doc.variables.values[S.doc.themeMode];
  if(vals && vals[name]!=null) return vals[name];
  const light = S.doc.variables && S.doc.variables.values.Light;
  return (light && light[name]) || '#888888';
}
function allVariableNames(){
  const v = S.doc.variables && S.doc.variables.values[S.doc.themeMode];
  return v ? Object.keys(v) : [];
}
function resolveFillCSS(fill){
  if(!fill || fill.kind==='none') return 'transparent';
  if(fill.kind==='solid') return fill.color || 'transparent';
  if(fill.kind==='var') return docVar(fill.var);
  if(fill.kind==='gradient'){
    const a = fill.varFrom ? docVar(fill.varFrom) : (fill.from || '#cccccc');
    const b = fill.varTo ? docVar(fill.varTo) : (fill.to || '#999999');
    return 'linear-gradient(' + (fill.angle||135) + 'deg,' + a + ',' + b + ')';
  }
  return 'transparent';
}
function resolveFillFlat(fill){ /* single colour (for SVG export / border checks) */
  if(!fill || fill.kind==='none') return 'none';
  if(fill.kind==='solid') return fill.color;
  if(fill.kind==='var') return docVar(fill.var);
  if(fill.kind==='gradient') return fill.varFrom ? docVar(fill.varFrom) : (fill.from||'#999999');
  return 'none';
}
function resolveTextCSS(tf){
  if(!tf) return '#111827';
  if(tf.kind==='var') return docVar(tf.var);
  return tf.color || '#111827';
}
function componentOf(n){ return (S.doc.components||[]).find(function(c){return c.id===n.componentId;}) || null; }
function variantNodeOf(inst){
  const comp = componentOf(inst); if(!comp) return null;
  if(comp.kind==='single') return findNode(comp.mainId);
  const axes = Object.keys(comp.axes||{});
  const key = axes.map(function(ax){ return (inst.variant && inst.variant[ax]) || comp.defaults[ax] || comp.axes[ax][0]; }).join('/');
  return findNode(comp.variants[key]) || findNode(comp.variants[comp.defaults.Style+'/'+comp.defaults.State]);
}

/* ---------- auto layout ---------- */
var _measureCtx = (typeof document!=='undefined') ? document.createElement('canvas').getContext('2d') : null;
function measureTextNode(n){
  if(n.type!=='text' || !n.text || !_measureCtx) return;
  const t = n.text;
  _measureCtx.font = t.weight + ' ' + t.fontSize + 'px ' + t.fontFamily;
  if(n.sizing && n.sizing.h==='hug'){
    const lines = String(t.content).split('\n');
    n.w = Math.ceil(Math.max.apply(null, lines.map(function(l){ return _measureCtx.measureText(l).width; }).concat([1]))) + 2;
  }
  if(n.sizing && n.sizing.v==='hug'){
    n.h = Math.ceil(wrapLineCount(n) * t.fontSize * (t.lineHeight||1.35));
  }
}
function wrapLineCount(n){
  const t = n.text;
  _measureCtx.font = t.weight + ' ' + t.fontSize + 'px ' + t.fontFamily;
  const maxW = Math.max(8, n.w);
  let lines = 0;
  String(t.content).split('\n').forEach(function(para){
    const words = para.split(/\s+/).filter(Boolean);
    if(!words.length){ lines++; return; }
    let cur = words[0]; lines++;
    for(let i=1;i<words.length;i++){
      const test = cur + ' ' + words[i];
      if(_measureCtx.measureText(test).width > maxW){ lines++; cur = words[i]; }
      else cur = test;
    }
  });
  return Math.max(1, lines);
}
function isAL(n){ return n.layout && n.layout.enabled && (n.children||[]).length>=0; }

function applyLayout(n, parentIsAL){
  (n.children||[]).forEach(function(c){ applyLayout(c, isAL(n)); });
  if(n.type==='text') measureTextNode(n);
  if(!isAL(n)) return;
  const L = n.layout, pad = L.padding || {t:0,r:0,b:0,l:0};
  const horiz = L.direction==='horizontal';
  const main = horiz ? 'w' : 'h', counter = horiz ? 'h' : 'w';
  const padMainS = horiz ? pad.l : pad.t, padMainE = horiz ? pad.r : pad.b;
  const padCtrS = horiz ? pad.t : pad.l, padCtrE = horiz ? pad.b : pad.r;
  const kids = (n.children||[]).filter(function(c){ return c.visible!==false; });
  if(!kids.length) return;
  const gap = L.gap||0;

  /* hug container sizes from content */
  if(parentIsAL && n.sizing && n.sizing[main]==='hug'){
    let sum = padMainS + padMainE;
    kids.forEach(function(c){ sum += (c.sizing && c.sizing[main]==='fill') ? 0 : c[main]; });
    n[main] = Math.max(1, sum + gap*Math.max(0,kids.length-1));
  }
  if(parentIsAL && n.sizing && n.sizing[counter]==='hug'){
    let mx = 0; kids.forEach(function(c){ mx = Math.max(mx, c[counter]); });
    n[counter] = Math.max(1, padCtrS + padCtrE + mx);
  }
  /* fill (main axis) + stretch (counter axis) */
  let resizedKids = false;
  const fillKids = kids.filter(function(c){ return c.sizing && c.sizing[main]==='fill'; });
  if(fillKids.length){
    let used = padMainS + padMainE + gap*Math.max(0,kids.length-1);
    kids.forEach(function(c){ if(fillKids.indexOf(c)===-1) used += c[main]; });
    const each = Math.max(4, (n[main] - used) / fillKids.length);
    fillKids.forEach(function(c){ if(Math.abs(c[main]-each)>0.01) resizedKids = true; c[main] = each; });
  }
  kids.forEach(function(c){
    if(c.sizing && c.sizing[counter]==='fill'){
      const nv = Math.max(2, n[counter] - padCtrS - padCtrE);
      if(Math.abs(c[counter]-nv)>0.01) resizedKids = true;
      c[counter] = nv;
    }
  });
  /* hug text children may have needed re-measure after fill resize */
  kids.forEach(function(c){ if(c.type==='text' && c.sizing && c.sizing.v==='hug' && !horiz) measureTextNode(c); });

  /* positions */
  let total = gap*Math.max(0,kids.length-1);
  kids.forEach(function(c){ total += c[main]; });
  const free = n[main] - padMainS - padMainE - total;
  let cursor = padMainS, extraGap = 0;
  if(L.primary==='center') cursor = padMainS + Math.max(0,free)/2;
  else if(L.primary==='end') cursor = padMainS + Math.max(0,free);
  else if(L.primary==='space-between' && kids.length>1) extraGap = Math.max(0,free)/(kids.length-1);
  kids.forEach(function(c){
    let ctrPos;
    if(L.counter==='center') ctrPos = padCtrS + (n[counter]-padCtrS-padCtrE-c[counter])/2;
    else if(L.counter==='end') ctrPos = n[counter] - padCtrE - c[counter];
    else ctrPos = padCtrS;
    if(horiz){ c.x = cursor; c.y = ctrPos; } else { c.y = cursor; c.x = ctrPos; }
    cursor += c[main] + gap + extraGap;
  });
  /* re-layout only subtrees whose size actually changed */
  if(resizedKids) kids.forEach(function(c){ applyLayout(c, true); });
}
function applyPageLayout(){
  activePage().roots.forEach(function(r){ applyLayout(r, true); });
}
function worldRect(n){
  let x=0,y=0,cur=n;
  while(cur){ x+=cur.x||0; y+=cur.y||0; cur = parentNode(cur); }
  return {x:x,y:y,w:n.w,h:n.h};
}

/* ---------- canvas rendering ---------- */
function cornerCSS(n){
  const c = n.corners || {tl:0,tr:0,br:0,bl:0};
  return c.tl+'px '+c.tr+'px '+c.br+'px '+c.bl+'px';
}
function renderCanvas(){
  if(S.editingTextId) return;
  const wrap = document.getElementById('canvasWrap');
  const world = document.getElementById('world');
  applyPageLayout();
  world.style.transform = 'translate(' + S.pan.x + 'px,' + S.pan.y + 'px) scale(' + S.zoom + ')';
  wrap.style.backgroundSize = (26*S.zoom) + 'px ' + (26*S.zoom) + 'px';
  wrap.style.backgroundPosition = S.pan.x + 'px ' + S.pan.y + 'px';
  document.getElementById('zoomLabel').textContent = Math.round(S.zoom*100) + '%';
  const root = document.getElementById('nodesRoot');
  root.innerHTML = '';
  activePage().roots.forEach(function(r){ renderNode(r, root, {}); });
  renderComments();
  renderProtoArcs();
  renderCollabCursors();
}
function applyCommonStyle(el, n){
  el.style.left = n.x+'px'; el.style.top = n.y+'px';
  el.style.width = Math.max(0,n.w)+'px'; el.style.height = Math.max(0,n.h)+'px';
  if(n.opacity!=null && n.opacity!==1) el.style.opacity = n.opacity;
  if(n.rotation) el.style.transform = 'rotate(' + n.rotation + 'deg)';
  el.style.borderRadius = cornerCSS(n);
  if(n.shadow && n.shadow.on) el.style.boxShadow = n.shadow.x+'px '+n.shadow.y+'px '+n.shadow.blur+'px '+(n.shadow.color||'rgba(0,0,0,0.16)');
  if(n.clip) el.classList.add('clipped');
}
function renderNode(n, parentEl, opts){
  opts = opts || {};
  if(!n || n.visible===false) return null;
  const el = document.createElement('div');
  el.className = 'node ' + n.type;
  if(!opts.clone && n.id) el.dataset.id = n.id;
  applyCommonStyle(el, n);

  if(n.type==='text' && n.text){
    el.style.color = resolveTextCSS(n.textFill);
    el.style.fontFamily = n.text.fontFamily;
    el.style.fontSize = n.text.fontSize+'px';
    el.style.fontWeight = n.text.weight;
    el.style.lineHeight = n.text.lineHeight || 1.35;
    el.style.textAlign = n.text.align || 'left';
    el.textContent = (opts.clone && opts.overrideText && n.name==='Label') ? opts.overrideText : n.text.content;
  } else if(n.type==='line'){
    const inner = document.createElement('div');
    inner.style.cssText = 'position:absolute;left:0;right:0;top:calc(50% - ' + ((n.stroke&&n.stroke.width||1)/2) + 'px);height:' + ((n.stroke&&n.stroke.width)||1) + 'px;background:' + (n.stroke?resolveFillFlatSafeStroke(n):'#111');
    el.appendChild(inner);
  } else if(n.type==='ellipse'){
    el.style.borderRadius = '50%';
    el.style.background = resolveFillCSS(n.fill);
    if(n.stroke && n.stroke.on) el.style.border = n.stroke.width+'px solid '+n.stroke.color;
    (n.children||[]).forEach(function(c){ renderNode(c, el, opts); });
  } else if(n.type==='path'){
    const pts = (n.points||[]).map(function(p){ return round1(p.x)+','+round1(p.y); }).join(' ');
    const isClosed = n.closed;
    const fillCol = isClosed ? resolveFillCSS(n.fill) : 'none';
    const strokeCol = n.stroke ? n.stroke.color : '#111827';
    const sw = n.stroke ? n.stroke.width : 2;
    el.innerHTML = '<svg width="100%" height="100%" viewBox="0 0 '+Math.max(1,n.w)+' '+Math.max(1,n.h)+'" preserveAspectRatio="none" style="display:block;overflow:visible">' +
      (isClosed
        ? '<polygon points="'+pts+'" fill="'+esc(fillCol)+'" stroke="'+esc(strokeCol)+'" stroke-width="'+sw+'" stroke-linejoin="round"/>'
        : '<polyline points="'+pts+'" fill="none" stroke="'+esc(strokeCol)+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"/>') + '</svg>';
  } else if(n.type==='instance'){
    const variant = variantNodeOf(n);
    if(variant){
      const src = JSON.parse(JSON.stringify(variant));
      src.w = n.w; src.h = n.h;
      applyLayout(src, true);
      el.style.background = resolveFillCSS(src.fill);
      el.style.borderRadius = cornerCSS(src);
      if(src.stroke && src.stroke.on) el.style.border = src.stroke.width+'px solid '+src.stroke.color;
      if(n.shadow && n.shadow.on) el.style.boxShadow = n.shadow.x+'px '+n.shadow.y+'px '+n.shadow.blur+'px '+n.shadow.color;
      (src.children||[]).forEach(function(c){ renderNode(c, el, {clone:true, overrideText:n.textOverride||''}); });
    } else {
      el.style.background = '#f59e0b33'; el.style.border = '1.5px dashed #d97706';
    }
  } else { /* frame, rect, group */
    el.style.background = resolveFillCSS(n.fill);
    if(n.stroke && n.stroke.on) el.style.border = n.stroke.width+'px solid '+n.stroke.color;
    (n.children||[]).forEach(function(c){ renderNode(c, el, opts); });
  }

  if(!opts.clone && S.selected && S.selected.indexOf(n.id)!==-1){
    el.classList.add('is-selected');
    if(!S.presenting){
      ['nw','n','ne','e','se','s','sw','w'].forEach(function(d){
        const h = document.createElement('div'); h.className='handle'; h.dataset.dir=d; h.dataset.forid=n.id; el.appendChild(h);
      });
      const rh = document.createElement('div'); rh.className='rot-handle'; rh.dataset.forid=n.id; el.appendChild(rh);
    }
  }
  if(!opts.clone && S.mode==='prototype' && (n.interactions||[]).length && !S.presenting){
    const ring = document.createElement('div'); ring.className='hotspot-ring'; el.appendChild(ring);
  }
  parentEl.appendChild(el);
  return el;
}
function resolveFillFlatSafeStroke(n){ return (n.stroke && n.stroke.color) || '#111827'; }

function renderComments(){
  const root = document.getElementById('commentsRoot');
  root.innerHTML = '';
  (S.doc.comments||[]).filter(function(c){ return c.pageId===S.doc.activePageId; }).forEach(function(c, i){
    const pin = document.createElement('div');
    pin.className = 'comment-pin' + (c.resolved?' resolved':'');
    pin.dataset.cid = c.id;
    pin.style.left = c.x+'px'; pin.style.top = c.y+'px';
    pin.innerHTML = '<span>'+(i+1)+'</span>';
    pin.title = c.text;
    root.appendChild(pin);
  });
}
function renderCollabCursors(){
  const root = document.getElementById('collabRoot');
  root.innerHTML = '';
  if(!S.liveCursors) return;
  S.collaborators.forEach(function(cb){
    const el = document.createElement('div');
    el.className='collab-cursor'; el.dataset.collab=cb.id;
    el.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18"><path d="M2 1l13 7-6 1.5L6.5 16z" fill="'+cb.color+'" stroke="#fff" stroke-width="1.2"/></svg><div class="cc-pill" style="background:'+cb.color+'">'+esc(cb.name)+'</div>';
    el.style.transform = 'translate('+(S.collabPos[cb.id].x)+'px,'+(S.collabPos[cb.id].y)+'px)';
    root.appendChild(el);
  });
}
function tickCollab(now){
  if(!S.liveCursors || S.dragging) return;
  const root = document.getElementById('collabRoot');
  if(!root) return;
  S.collaborators.forEach(function(cb, i){
    const t = now/1000 * (0.22 + i*0.07) + i*2.1;
    const page = activePage();
    let maxX = 1200, maxY = 700;
    (page.roots||[]).forEach(function(r){ maxX = Math.max(maxX, r.x+r.w); maxY = Math.max(maxY, r.y+r.h); });
    const x = 180 + (Math.sin(t*0.9)+1)/2 * (maxX-560) + Math.sin(t*2.3)*26;
    const y = 140 + (Math.cos(t*0.7)+1)/2 * (maxY-480) + Math.cos(t*1.9)*22;
    S.collabPos[cb.id] = {x:x, y:y};
    const el = root.querySelector('[data-collab="'+cb.id+'"]');
    if(el) el.style.transform = 'translate('+x+'px,'+y+'px)';
  });
}

/* ---------- prototype arcs ---------- */
function renderProtoArcs(){
  const svg = document.getElementById('protoSvg');
  svg.innerHTML = '';
  const labelsHost = document.getElementById('nodesRoot');
  labelsHost.querySelectorAll('.proto-label').forEach(function(e){ e.remove(); });
  if(S.mode!=='prototype' || S.presenting) return;
  const defs = document.createElementNS('http://www.w3.org/2000/svg','defs');
  defs.innerHTML = '<marker id="protoArrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6z" fill="#7c5cff"/></marker>';
  svg.appendChild(defs);
  rebuildIndex();
  function walk(n){
    (n.interactions||[]).forEach(function(ix){
      if(ix.action!=='navigate' || !ix.targetId) return;
      const target = findNode(ix.targetId); if(!target) return;
      const a = worldRect(n), b = worldRect(target);
      const x1=a.x+a.w, y1=a.y+a.h/2, x2=b.x, y2=b.y+b.h/2;
      const bend = Math.max(60, Math.abs(x2-x1)*0.45);
      const d = 'M'+x1+' '+y1+' C '+(x1+bend)+' '+y1+', '+(x2-bend)+' '+y2+', '+(x2-4)+' '+y2;
      const path = document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d', d); path.setAttribute('fill','none');
      path.setAttribute('stroke','#7c5cff'); path.setAttribute('stroke-width','2.2');
      path.setAttribute('marker-end','url(#protoArrow)');
      svg.appendChild(path);
      const lab = document.createElement('div');
      lab.className='proto-label';
      lab.style.cssText = 'position:absolute;left:'+((x1+x2)/2)+'px;top:'+(((y1+y2)/2)-26)+'px;transform:translateX(-50%);background:#7c5cff;color:#fff;font-weight:700;font-size:11px;padding:4px 9px;border-radius:999px;white-space:nowrap;pointer-events:none;z-index:45';
      lab.textContent = 'On click · Navigate to ' + target.name;
      labelsHost.appendChild(lab);
    });
    (n.children||[]).forEach(walk);
  }
  activePage().roots.forEach(walk);
}

/* ---------- pages & layers ---------- */
function renderPages(){
  const host = document.getElementById('pagesList');
  host.innerHTML='';
  S.doc.pages.forEach(function(p){
    const row = document.createElement('div');
    row.className = 'page-item' + (p.id===S.doc.activePageId?' active':'');
    row.innerHTML = '<span style="opacity:.6">▤</span><span class="pname">'+esc(p.name)+'</span>' +
      (S.doc.pages.length>1 ? '<button class="mini-btn" data-delpage="'+p.id+'" title="Delete page">×</button>' : '');
    row.addEventListener('click', function(e){
      if(e.target.dataset && e.target.dataset.delpage) return;
      if(S.doc.activePageId!==p.id){ S.doc.activePageId=p.id; S.selected=[]; pushHistory('Switch page'); renderAll(); zoomToFit(); }
    });
    row.addEventListener('dblclick', function(){ startRenamePage(row, p); });
    host.appendChild(row);
  });
  const del = host.querySelectorAll('[data-delpage]');
  del.forEach(function(btn){
    btn.addEventListener('click', function(ev){
      ev.stopPropagation();
      const id = btn.dataset.delpage;
      const p = S.doc.pages.find(function(x){return x.id===id;});
      if(!p || S.doc.pages.length<=1) return;
      S.doc.pages = S.doc.pages.filter(function(x){return x.id!==id;});
      S.doc.comments = (S.doc.comments||[]).filter(function(c){return c.pageId!==id;});
      if(S.doc.activePageId===id) S.doc.activePageId = S.doc.pages[0].id;
      S.selected=[];
      pushHistory('Delete page'); renderAll(); zoomToFit();
      toast('Page “'+p.name+'” deleted');
    });
  });
}
function startRenamePage(rowEl, page){
  const nameEl = rowEl.querySelector('.pname'); if(!nameEl) return;
  const input = document.createElement('input'); input.className='rename-input'; input.value=page.name;
  nameEl.replaceWith(input); input.focus(); input.select();
  function commit(){ if(input.value.trim()) page.name=input.value.trim(); pushHistory('Rename page'); renderAll(); }
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', function(e){ if(e.key==='Enter') input.blur(); if(e.key==='Escape'){ input.value=page.name; input.blur(); }});
  input.addEventListener('click', function(e){ e.stopPropagation(); });
}
var eyeSVG = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M1.5 8S3.5 3.5 8 3.5 14.5 8 14.5 8 12.5 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2.2"/></svg>';
var eyeOffSVG = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M3 3l10 10M6.5 4.2c.5-.1 1-.2 1.5-.2 4.5 0 6.5 4 6.5 4a12 12 0 01-2.8 3M9.5 11.8c-.5.2-1 .2-1.5.2-4.5 0-6.5-4-6.5-4a12 12 0 012.9-3.1"/></svg>';
var lockSVG = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/></svg>';

function renderLayers(){
  const host = document.getElementById('layersTree');
  host.innerHTML='';
  const page = activePage();
  if(!(page.roots||[]).length){ host.innerHTML = '<div style="padding:14px;color:var(--text-faint)">No layers on this page.<br>Use the Frame tool (F) to add one.</div>'; return; }
  function rowFor(n, depth){
    const row = document.createElement('div');
    row.className = 'layer-row' + (S.selected.indexOf(n.id)!==-1?' selected':'') + (n.visible===false?' hidden-node':'');
    row.style.paddingLeft = (10 + depth*15)+'px';
    row.dataset.id = n.id;
    const hasKids = (n.children||[]).length>0 && n.type!=='instance';
    let html = '';
    html += hasKids
      ? '<button class="chev-btn'+(n.expanded===false?' closed':'')+'" data-chev="'+n.id+'"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg></button>'
      : '<span class="chev-btn"></span>';
    html += '<span class="type-icon '+(TYPE_CLASS[n.type]||'t-frame')+'">'+(TYPE_GLYPH[n.type]||'F')+'</span>';
    html += '<span class="layer-name">'+esc(n.name)+'</span>';
    html += '<button class="eye-btn'+(n.visible===false?' off':'')+'" data-eye="'+n.id+'" title="Toggle visibility">'+(n.visible===false?eyeOffSVG:eyeSVG)+'</button>';
    html += '<button class="lock-btn'+(n.locked?' on':'')+'" data-lock="'+n.id+'" title="Toggle lock">'+lockSVG+'</button>';
    row.innerHTML = html;
    row.addEventListener('click', function(e){
      if(e.target.closest('[data-eye],[data-lock],[data-chev],.rename-input')) return;
      selectNode(n.id, e.shiftKey);
      renderAll();
    });
    row.addEventListener('dblclick', function(e){
      if(e.target.closest('button')) return;
      const nameEl = row.querySelector('.layer-name'); if(!nameEl) return;
      const input = document.createElement('input'); input.className='rename-input'; input.value=n.name;
      nameEl.replaceWith(input); input.focus(); input.select();
      input.addEventListener('click', function(ev){ ev.stopPropagation(); });
      function commit(){ if(input.value.trim()) n.name=input.value.trim(); pushHistory('Rename'); renderAll(); }
      input.addEventListener('blur', commit);
      input.addEventListener('keydown', function(ev){ if(ev.key==='Enter') input.blur(); });
    });
    host.appendChild(row);
    if(hasKids && n.expanded!==false) (n.children||[]).forEach(function(c){ rowFor(c, depth+1); });
  }
  page.roots.forEach(function(r){ rowFor(r,0); });
  host.querySelectorAll('[data-chev]').forEach(function(b){
    b.addEventListener('click', function(e){ e.stopPropagation(); const n=findNode(b.dataset.chev); if(n){ n.expanded = n.expanded===false?true:false; renderAll(); } });
  });
  host.querySelectorAll('[data-eye]').forEach(function(b){
    b.addEventListener('click', function(e){ e.stopPropagation(); const n=findNode(b.dataset.eye); if(n){ n.visible=n.visible===false?true:false; pushHistory('Toggle visibility'); renderAll(); } });
  });
  host.querySelectorAll('[data-lock]').forEach(function(b){
    b.addEventListener('click', function(e){ e.stopPropagation(); const n=findNode(b.dataset.lock); if(n){ n.locked=!n.locked; pushHistory('Toggle lock'); renderAll(); } });
  });
}

/* ---------- assets ---------- */
function miniPreviewForVariant(variantNode){
  const d = document.createElement('div');
  d.style.height='30px'; d.style.borderRadius='7px'; d.style.display='grid'; d.style.placeItems='center';
  d.style.background = resolveFillCSS(variantNode.fill);
  d.style.borderRadius = ((variantNode.corners&&variantNode.corners.tl)||0)+'px';
  if(variantNode.stroke && variantNode.stroke.on) d.style.border = variantNode.stroke.width+'px solid '+variantNode.stroke.color;
  const lab = (variantNode.children||[]).find(function(c){return c.type==='text' && c.name==='Label';});
  d.style.color = lab ? resolveTextCSS(lab.textFill) : '#fff';
  d.style.fontWeight = lab ? lab.text.weight : 600;
  d.style.fontSize = '11.5px';
  d.textContent = lab ? lab.text.content : variantNode.name;
  return d;
}
function renderAssets(){
  const host = document.getElementById('assetsContent');
  host.innerHTML='';
  /* components */
  const b1 = document.createElement('div'); b1.className='asset-block';
  b1.innerHTML = '<div class="asset-title">Components</div>';
  (S.doc.components||[]).forEach(function(comp){
    const card = document.createElement('div'); card.className='asset-card';
    const head = document.createElement('div'); head.className='ac-name';
    head.innerHTML = '<span>'+esc(comp.name)+'</span><span style="color:var(--text-faint);font-size:10.5px">'+(comp.kind==='set'?'Component set':'Component')+'</span>';
    card.appendChild(head);
    if(comp.kind==='set'){
      const axes = Object.keys(comp.axes||{});
      axes.forEach(function(ax){
        comp.axes[ax].forEach(function(val){
          const variantKey = axes.map(function(a){ return a===ax?val:(comp.defaults[a]||comp.axes[a][0]); }).join('/');
          const vn = findNode(comp.variants[variantKey]); if(!vn) return;
          const row = document.createElement('div'); row.className='ac-variant';
          const pv = miniPreviewForVariant(vn); pv.style.flex='1'; pv.style.marginRight='8px'; pv.style.height='24px';
          const btn = document.createElement('button'); btn.className='insert-btn'; btn.textContent = ax+': '+val;
          btn.title = 'Insert Button instance ('+variantKey+')';
          btn.addEventListener('click', function(){
            const v = {}; v[ax]=val; axes.forEach(function(a){ if(!v[a]) v[a]=comp.defaults[a]; });
            insertInstance(comp, v, '');
          });
          row.appendChild(pv); row.appendChild(btn); card.appendChild(row);
        });
      });
    } else {
      const vn = findNode(comp.mainId);
      if(vn){
        const pv = document.createElement('div'); pv.className='ac-preview'; pv.style.height='52px';
        pv.innerHTML = '<div style="position:absolute;left:10px;top:8px;width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,#12735A,#57B98A)"></div>' +
          '<div style="position:absolute;left:54px;top:12px;width:96px;height:8px;border-radius:4px;background:rgba(128,140,130,.55)"></div>' +
          '<div style="position:absolute;left:54px;top:25px;width:64px;height:7px;border-radius:4px;background:rgba(128,140,130,.35)"></div>';
        card.appendChild(pv);
        const btn = document.createElement('button'); btn.className='insert-btn'; btn.style.width='100%'; btn.textContent='Insert instance';
        btn.addEventListener('click', function(){ insertInstance(comp, {}, ''); });
        card.appendChild(btn);
      }
    }
    b1.appendChild(card);
  });
  host.appendChild(b1);

  /* fill styles = theme variables */
  const b2 = document.createElement('div'); b2.className='asset-block';
  b2.innerHTML = '<div class="asset-title">Variables · Theme ('+esc(S.doc.themeMode)+')</div>';
  allVariableNames().forEach(function(vn){
    const item = document.createElement('button'); item.className='var-item';
    item.innerHTML = '<span class="sw" style="background:'+docVar(vn)+'"></span><span class="vn">'+esc(vn)+'</span><span class="vv">'+esc(docVar(vn))+'</span>';
    item.title = 'Apply as fill to selection';
    item.addEventListener('click', function(){ applyVarFillToSelection(vn); });
    b2.appendChild(item);
  });
  const hint2 = document.createElement('div'); hint2.className='hint'; hint2.textContent='Click a variable to apply it as the fill of the selected layer. Switch Light/Dark in the top bar to preview modes.';
  b2.appendChild(hint2);
  host.appendChild(b2);

  /* text styles */
  const b3 = document.createElement('div'); b3.className='asset-block';
  b3.innerHTML = '<div class="asset-title">Text styles</div>';
  (S.doc.textStyles||[]).forEach(function(ts){
    const item = document.createElement('button'); item.className='textstyle-item';
    item.innerHTML = '<span style="font-size:'+Math.min(19,ts.fontSize)+'px;font-weight:'+ts.weight+';font-family:'+ts.fontFamily+'">Ag</span><span style="flex:1;margin-left:10px">'+esc(ts.name)+'</span><span style="color:var(--text-faint);font-size:10.5px">'+ts.fontSize+'px</span>';
    item.addEventListener('click', function(){
      const sel = selectedNodes();
      const texts = sel.filter(function(n){return n.type==='text';});
      if(!texts.length){ toast('Select a text layer first'); return; }
      texts.forEach(function(n){ n.text.fontSize=ts.fontSize; n.text.weight=ts.weight; n.text.fontFamily=ts.fontFamily; n.text.lineHeight=ts.lineHeight; if(ts.muted) n.textFill=TFV('muted'); });
      pushHistory('Apply text style'); renderAll(); toast('Text style “'+ts.name+'” applied');
    });
    b3.appendChild(item);
  });
  host.appendChild(b3);
}
function applyVarFillToSelection(varName){
  const sel = selectedNodes();
  if(!sel.length){ toast('Select a layer first, then click a variable'); return; }
  sel.forEach(function(n){ if(n.type!=='text'){ n.fill = FV(varName); } else { n.textFill = TFV(varName); } });
  pushHistory('Apply variable'); renderAll();
  toast('Variable “'+varName+'” applied');
}
function insertInstance(comp, variant, textOverride){
  rebuildIndex();
  let vn = null;
  if(comp.kind==='single') vn = findNode(comp.mainId);
  else {
    const axes = Object.keys(comp.axes||{});
    const key = axes.map(function(ax){ return variant[ax] || comp.defaults[ax]; }).join('/');
    vn = findNode(comp.variants[key]);
  }
  if(!vn){ toast('Component main not found'); return; }
  const inst = node('instance', comp.name + (comp.kind==='set'?' instance':''), vn.w, vn.h, {
    componentId: comp.id, variant: JSON.parse(JSON.stringify(variant||{})), textOverride: textOverride||'',
    fill: FN(), shadow: vn.shadow ? JSON.parse(JSON.stringify(vn.shadow)) : {on:false,x:0,y:4,blur:12,color:'rgba(0,0,0,0.16)'}
  });
  const vis = visibleCenter();
  inst.x = Math.round(vis.x - inst.w/2); inst.y = Math.round(vis.y - inst.h/2);
  activePage().roots.push(inst);
  pushHistory('Insert instance');
  selectNode(inst.id, false);
  renderAll(); zoomToSelection();
  toast(comp.name+' instance inserted');
}
function visibleCenter(){
  const wrap = document.getElementById('canvasWrap');
  const r = wrap.getBoundingClientRect();
  return { x: (r.width/2 - S.pan.x)/S.zoom, y: (r.height/2 - S.pan.y)/S.zoom };
}

/* ---------- present ---------- */
function openPresent(startId){
  S.presenting = true;
  S.presentStack = [];
  let target = startId ? findNode(startId) : null;
  if(!target || target.type!=='frame'){
    const roots = activePage().roots.filter(function(r){return r.type==='frame';});
    target = roots[0] || activePage().roots[0];
  }
  if(!target){ S.presenting=false; toast('No frame to present on this page'); return; }
  document.getElementById('presentOverlay').hidden = false;
  renderPresentFrame(target.id, false);
}
function closePresent(){
  S.presenting = false;
  S.presentStack = [];
  document.getElementById('presentOverlay').hidden = true;
  renderAll();
}
function renderPresentFrame(id, pushPrev){
  const n = findNode(id); if(!n) return;
  if(pushPrev && S.presentCurrent) S.presentStack.push(S.presentCurrent);
  S.presentCurrent = id;
  rebuildIndex(); applyLayout(n, true);
  const wrap = document.getElementById('presentFrameWrap');
  wrap.innerHTML = '';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:relative;width:'+n.w+'px;height:'+n.h+'px;background:transparent';
  renderNode(n, stage, {});
  wrap.appendChild(stage);
  const availW = window.innerWidth - 80, availH = window.innerHeight - 170;
  const scale = Math.min(availW/Math.max(1,n.w), availH/Math.max(1,n.h), 1.5);
  wrap.style.width = (n.w*scale)+'px'; wrap.style.height = (n.h*scale)+'px';
  stage.style.transformOrigin = '0 0';
  stage.style.transform = 'scale('+scale+')';
  stage.style.position = 'absolute'; stage.style.left='0'; stage.style.top='0';
  stage.querySelectorAll('.is-selected').forEach(function(e){ e.classList.remove('is-selected'); });
  stage.querySelectorAll('.handle,.rot-handle,.hotspot-ring').forEach(function(e){ e.remove(); });
  document.getElementById('presentTitle').textContent = n.name;
  document.getElementById('presentStep').textContent = 'Step ' + (S.presentStack.length+1);
  wrap.style.opacity = '0';
  requestAnimationFrame(function(){ wrap.style.opacity='1'; });
  /* hotspot rings in present */
  (function markHotspots(nodeEl, nodeObj){
    (nodeObj.interactions||[]).forEach(function(ix){
      if(ix.action==='navigate' || ix.action==='back'){
        const ring = document.createElement('div'); ring.className='hotspot-ring';
        ring.style.borderColor = '#7c5cff'; ring.style.zIndex = '60';
        nodeEl.appendChild(ring);
      }
    });
    const kids = nodeObj.children||[];
    kids.forEach(function(c, i){
      const childEl = nodeEl.children[i];
      /* children indexes may differ due to path svg; find by data-id */
      const found = nodeEl.querySelector(':scope > [data-id="'+c.id+'"]');
      if(found) markHotspots(found, c);
    });
  })(stage, n);
}

/* ---------- SVG export ---------- */
function flattenForExport(n, absX, absY, out, overrideText){
  if(n.visible===false) return;
  const ax = absX + (n.x||0), ay = absY + (n.y||0);
  if(n.type==='instance'){
    const variant = variantNodeOf(n);
    if(variant){
      const src = JSON.parse(JSON.stringify(variant));
      src.w = n.w; src.h = n.h; applyLayout(src, true);
      flattenForExport(src, ax-src.x, ay-src.y, out, n.textOverride||'');
    }
    return;
  }
  out.push({n:n, ax:ax, ay:ay, overrideText:overrideText||''});
  (n.children||[]).forEach(function(c){ flattenForExport(c, ax, ay, out, overrideText); });
}
function buildSVG(root){
  const flat = [];
  flattenForExport(root, 0, 0, flat);
  let body = '';
  flat.forEach(function(item){
    const n = item.n, ax = item.ax, ay = item.ay;
    const op = (n.opacity!=null && n.opacity!==1) ? ' opacity="'+n.opacity+'"' : '';
    const rot = n.rotation ? ' transform="rotate('+n.rotation+' '+(ax+n.w/2)+' '+(ay+n.h/2)+')"' : '';
    if(n.type==='frame'||n.type==='rect'||n.type==='group'||n.type==='instance'){
      const fill = resolveFillFlat(n.fill);
      const stroke = (n.stroke&&n.stroke.on) ? ' stroke="'+esc(n.stroke.color)+'" stroke-width="'+n.stroke.width+'"' : '';
      body += '<rect x="'+round1(ax)+'" y="'+round1(ay)+'" width="'+round1(n.w)+'" height="'+round1(n.h)+'" rx="'+((n.corners&&n.corners.tl)||0)+'" fill="'+esc(fill)+'"'+stroke+op+rot+'/>\n';
    } else if(n.type==='ellipse'){
      body += '<ellipse cx="'+round1(ax+n.w/2)+'" cy="'+round1(ay+n.h/2)+'" rx="'+round1(n.w/2)+'" ry="'+round1(n.h/2)+'" fill="'+esc(resolveFillFlat(n.fill))+'"'+op+rot+'/>\n';
    } else if(n.type==='text' && n.text){
      const txtContent = (item.overrideText && n.name==='Label') ? item.overrideText : n.text.content;
      body += '<text x="'+round1(ax)+'" y="'+round1(ay+n.text.fontSize)+'" font-family="'+esc(n.text.fontFamily)+'" font-size="'+n.text.fontSize+'" font-weight="'+n.text.weight+'" fill="'+esc(resolveTextCSS(n.textFill))+'"'+op+rot+'>'+esc(txtContent)+'</text>\n';
    } else if(n.type==='path' && n.points){
      const pts = n.points.map(function(p){ return round1(ax+p.x)+','+round1(ay+p.y); }).join(' ');
      const tag = n.closed ? 'polygon' : 'polyline';
      body += '<'+tag+' points="'+pts+'" fill="'+(n.closed?esc(resolveFillFlat(n.fill)):'none')+'" stroke="'+esc(n.stroke?n.stroke.color:'#111')+'" stroke-width="'+(n.stroke?n.stroke.width:2)+'" stroke-linejoin="round"'+op+rot+'/>\n';
    } else if(n.type==='line'){
      body += '<line x1="'+round1(ax)+'" y1="'+round1(ay+n.h/2)+'" x2="'+round1(ax+n.w)+'" y2="'+round1(ay+n.h/2)+'" stroke="'+esc(n.stroke?n.stroke.color:'#111')+'" stroke-width="'+(n.stroke?n.stroke.width:1)+'"'+op+'/>\n';
    }
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+Math.round(root.w)+'" height="'+Math.round(root.h)+'" viewBox="0 0 '+Math.round(root.w)+' '+Math.round(root.h)+'">\n'+body+'</svg>';
}

/* ---------- Dev Mode codegen ---------- */
function kebab(s){ return String(s||'node').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'node'; }
function cssForNode(n){
  const cls = '.'+kebab(n.name);
  const lines = [];
  lines.push(cls+' {');
  lines.push('  width: '+Math.round(n.w)+'px;');
  lines.push('  height: '+Math.round(n.h)+'px;');
  if(n.type==='text' && n.text){
    lines.push('  font-family: '+n.text.fontFamily+';');
    lines.push('  font-size: '+n.text.fontSize+'px;');
    lines.push('  font-weight: '+n.text.weight+';');
    lines.push('  line-height: '+n.text.lineHeight+';');
    lines.push('  color: '+resolveTextCSS(n.textFill)+';');
    if(n.text.align && n.text.align!=='left') lines.push('  text-align: '+n.text.align+';');
  } else {
    lines.push('  background: '+resolveFillFlat(n.fill)+';');
  }
  const c = n.corners||{};
  if(c.tl||c.tr||c.br||c.bl) lines.push('  border-radius: '+c.tl+'px '+c.tr+'px '+c.br+'px '+c.bl+'px;');
  if(n.stroke && n.stroke.on) lines.push('  border: '+n.stroke.width+'px solid '+n.stroke.color+';');
  if(n.shadow && n.shadow.on) lines.push('  box-shadow: '+n.shadow.x+'px '+n.shadow.y+'px '+n.shadow.blur+'px '+n.shadow.color+';');
  if(n.opacity!=null && n.opacity!==1) lines.push('  opacity: '+n.opacity+';');
  if(n.rotation) lines.push('  transform: rotate('+n.rotation+'deg);');
  if(isAL(n) && (n.children||[]).length){
    const L=n.layout, p=L.padding||{t:0,r:0,b:0,l:0};
    lines.push('  display: flex;');
    lines.push('  flex-direction: '+(L.direction==='horizontal'?'row':'column')+';');
    if(p.t||p.r||p.b||p.l) lines.push('  padding: '+p.t+'px '+p.r+'px '+p.b+'px '+p.l+'px;');
    if(L.gap) lines.push('  gap: '+L.gap+'px;');
    lines.push('  justify-content: '+({start:'flex-start',center:'center',end:'flex-end','space-between':'space-between'}[L.primary]||'flex-start')+';');
    lines.push('  align-items: '+({start:'flex-start',center:'center',end:'flex-end',stretch:'stretch'}[L.counter]||'flex-start')+';');
  }
  lines.push('}');
  return lines.join('\n');
}
function reactForNode(n){
  const cls = kebab(n.name);
  const style = {};
  style.width = Math.round(n.w)+'px'; style.height = Math.round(n.h)+'px';
  if(n.type==='text' && n.text){
    style.fontFamily=n.text.fontFamily; style.fontSize=n.text.fontSize+'px'; style.fontWeight=n.text.weight; style.color=resolveTextCSS(n.textFill);
  } else style.background = resolveFillFlat(n.fill);
  const c=n.corners||{}; if(c.tl||c.tr||c.br||c.bl) style.borderRadius = c.tl+'px '+c.tr+'px '+c.br+'px '+c.bl+'px';
  const styleStr = Object.keys(style).map(function(k){ return k+': \''+style[k]+'\''; }).join(', ');
  const camel = cls.replace(/-([a-z])/g, function(_,l){return l.toUpperCase();});
  const compName = camel.charAt(0).toUpperCase()+camel.slice(1);
  let jsx;
  if(n.type==='text' && n.text) jsx = '  <span style={{ '+styleStr+' }}>{/* '+n.name+' */}</span>';
  else jsx = '  <div style={{ '+styleStr+' }}>{/* '+n.name+' */}</div>';
  let out = 'export function '+compName+'() {\n  return (\n'+jsx+'\n  );\n}';
  out += '\n\n/* CSS */\n' + cssForNode(n);
  return out;
}
function swiftForNode(n){
  const stack = isAL(n) ? (n.layout.direction==='horizontal'?'HStack':'VStack') : 'ZStack';
  let body;
  if(n.type==='text' && n.text) body = 'Text("'+String(n.text.content).replace(/"/g,'\\"').slice(0,60)+'")\n            .font(.system(size: '+n.text.fontSize+', weight: .'+(n.text.weight>=650?'bold':'regular')+'))\n            .foregroundStyle(Color(hex: "'+resolveTextCSS(n.textFill).replace('#','')+'"))';
  else body = 'RoundedRectangle(cornerRadius: '+((n.corners&&n.corners.tl)||0)+')\n            .fill(Color(hex: "'+resolveFillFlat(n.fill).replace('#','').replace(/rgba?\(([^)]+)\)/,'$1')+'"))';
  return 'struct '+ (kebab(n.name).replace(/-([a-z])/g,function(_,l){return l.toUpperCase();}).replace(/^./,function(ch){return ch.toUpperCase();})) +'View: View {\n    var body: some View {\n        '+stack+' {\n            '+body+'\n        }\n        .frame(width: '+Math.round(n.w)+', height: '+Math.round(n.h)+')\n    }\n}';
}
function htmlForNode(n){
  const tag = n.type==='text' ? 'span' : 'div';
  const inner = n.type==='text' && n.text ? esc(n.text.content) : '';
  return '<'+tag+' class="'+kebab(n.name)+'">'+inner+'</'+tag+'>\n\n<style>\n'+cssForNode(n)+'\n</style>';
}
