/* FigCraft web — app state, history, canvas interactions, tools, keyboard, top bar. */
var S = {
  doc: null, mode:'design', tool:'move',
  pan:{x:90,y:46}, zoom:0.55,
  selected:[], byId:{}, parent:{}, pageOf:{},
  history:[], hIndex:-1,
  dragging:false, lockAspect:false,
  liveCursors:true,
  collaborators:[{id:'maya',name:'Maya',color:'#7c5cff'},{id:'jonas',name:'Jonas',color:'#d97706'}],
  collabPos:{maya:{x:430,y:120}, jonas:{x:760,y:300}},
  presenting:false, presentStack:[], presentCurrent:null, presentStart:null,
  devTab:'css', editingTextId:null, spaceDown:false,
  pen:null, activeCommentId:null
};
var LS_DOC = 'figcraft-arena-doc-v1';
var LS_THEME = 'figcraft-arena-editor-theme';
var _saveTimer = null;
function saveLocalNow(){ try{ localStorage.setItem(LS_DOC, JSON.stringify(S.doc)); }catch(e){} }
function saveLocalDebounced(){ clearTimeout(_saveTimer); _saveTimer = setTimeout(saveLocalNow, 250); }
function snapshot(){ return JSON.stringify(S.doc); }
function pushHistory(label){
  const snap = snapshot();
  if(S.history[S.hIndex] === snap){ saveLocalDebounced(); return; }
  S.history = S.history.slice(0, S.hIndex+1);
  S.history.push(snap);
  if(S.history.length > 90) S.history.shift();
  S.hIndex = S.history.length - 1;
  saveLocalDebounced(); updateTopbar();
}
function restoreHistory(idx){
  if(idx<0 || idx>=S.history.length) return;
  S.hIndex = idx;
  S.doc = JSON.parse(S.history[idx]);
  rebuildIndex();
  S.selected = S.selected.filter(function(id){ return !!S.byId[id]; });
  renderAll();
}
function undo(){ if(S.hIndex>0) restoreHistory(S.hIndex-1); }
function redo(){ if(S.hIndex < S.history.length-1) restoreHistory(S.hIndex+1); }
function selectedNodes(){ return S.selected.map(function(id){ return S.byId[id]; }).filter(Boolean); }
function selectNode(id, shift){
  if(shift){
    const i = S.selected.indexOf(id);
    if(i===-1) S.selected.push(id); else S.selected.splice(i,1);
  } else S.selected = [id];
}
function renderAll(){
  rebuildIndex();
  applyPageLayout();
  renderCanvas();
  renderPages();
  renderLayers();
  renderAssets();
  renderRightPanel();
  updateTopbar();
  saveLocalDebounced();
}
function toast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(function(){ t.hidden = true; }, 2300);
}
function copyText(txt){
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).catch(function(){ fallbackCopy(txt); });
  } else fallbackCopy(txt);
}
function fallbackCopy(txt){
  const ta = document.createElement('textarea');
  ta.value = txt; ta.style.position='fixed'; ta.style.opacity='0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); }catch(e){}
  ta.remove();
}
function downloadBlob(content, filename, type){
  const blob = content instanceof Blob ? content : new Blob([content], {type:type||'text/plain'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); }, 800);
}
function exportSVGForNode(n){
  if(!n){ toast('Select a layer to export'); return; }
  rebuildIndex(); applyPageLayout();
  const svg = buildSVG(n);
  downloadBlob(svg, kebab(n.name)+'.svg', 'image/svg+xml');
  toast('Exported '+n.name+'.svg');
}
function updateTopbar(){
  if(!S.doc) return;
  const label = S.doc.name + (String(S.doc.name).endsWith('.fig') ? '' : '.fig');
  const el = document.getElementById('docNameLabel');
  if(el) el.textContent = label;
  const undoBtn = document.getElementById('undoBtn'), redoBtn = document.getElementById('redoBtn');
  if(undoBtn) undoBtn.disabled = S.hIndex<=0;
  if(redoBtn) redoBtn.disabled = S.hIndex>=S.history.length-1;
  const tm = document.getElementById('themeModeLabel');
  if(tm) tm.textContent = S.doc.themeMode;
  const tmi = document.getElementById('themeModeIcon');
  if(tmi) tmi.textContent = S.doc.themeMode==='Dark' ? '☾' : '☀';
  const live = document.getElementById('toggleLiveBtn');
  if(live) live.textContent = 'Live cursors: ' + (S.liveCursors?'on':'off');
  const et = document.getElementById('editorThemeBtn');
  if(et) et.textContent = 'Editor theme: ' + (document.body.classList.contains('light-editor')?'light':'dark');
  document.querySelectorAll('#modeSeg button').forEach(function(b){
    b.classList.toggle('active', b.dataset.mode===S.mode);
  });
}

/* ---------- zoom / pan ---------- */
function wrapRect(){ return document.getElementById('canvasWrap').getBoundingClientRect(); }
function setZoomAt(sx, sy, newZoom){
  newZoom = clamp(newZoom, 0.05, 8);
  const wx = (sx - S.pan.x)/S.zoom, wy = (sy - S.pan.y)/S.zoom;
  S.zoom = newZoom;
  S.pan.x = sx - wx*S.zoom; S.pan.y = sy - wy*S.zoom;
  renderCanvas();
}
function zoomCenter(factor){
  const r = wrapRect();
  setZoomAt(r.width/2, r.height/2, S.zoom*factor);
}
function boundsOfNodes(nodes){
  rebuildIndex(); applyPageLayout();
  let minX=1e9,minY=1e9,maxX=-1e9,maxY=-1e9, found=false;
  nodes.forEach(function(n){
    const r = worldRect(n); found=true;
    minX=Math.min(minX,r.x); minY=Math.min(minY,r.y);
    maxX=Math.max(maxX,r.x+r.w); maxY=Math.max(maxY,r.y+r.h);
  });
  if(!found) return null;
  return {x:minX,y:minY,w:Math.max(10,maxX-minX),h:Math.max(10,maxY-minY)};
}
function fitBounds(b, pad){
  if(!b) return;
  const r = wrapRect();
  pad = pad==null?70:pad;
  const z = clamp(Math.min((r.width-pad*2)/b.w, (r.height-pad*2)/b.h), 0.05, 2.5);
  S.zoom = z;
  S.pan.x = (r.width - b.w*z)/2 - b.x*z;
  S.pan.y = (r.height - b.h*z)/2 - b.y*z;
  renderCanvas();
}
function zoomToFit(){
  const b = boundsOfNodes(activePage().roots||[]);
  if(b) fitBounds(b, 70);
}
function zoomToSelection(){
  const sel = selectedNodes();
  if(!sel.length){ zoomToFit(); return; }
  const b = boundsOfNodes(sel);
  if(b) fitBounds(b, 90);
}

/* ---------- tools ---------- */
function setTool(t){
  if(t==='assets'){
    switchLeftView('assets');
    toast('Assets — insert components, apply variables & text styles');
    t = 'move';
  }
  S.tool = t;
  document.querySelectorAll('#toolbar .tool').forEach(function(b){
    b.classList.toggle('active', b.dataset.tool===t);
  });
  const wrap = document.getElementById('canvasWrap');
  wrap.classList.remove('tool-hand','tool-create','tool-text','panning');
  if(t==='hand' || S.spaceDown) wrap.classList.add('tool-hand');
  else if(t==='text') wrap.classList.add('tool-text');
  else if(['frame','rect','ellipse','line','path','comment'].indexOf(t)!==-1) wrap.classList.add('tool-create');
  if(t==='path' && !S.pen) toast('Pen: click on the canvas to add points, Enter to finish, Esc to cancel');
}
function switchLeftView(v){
  document.querySelectorAll('#leftTabs button').forEach(function(b){ b.classList.toggle('active', b.dataset.view===v); });
  document.getElementById('layersView').hidden = v!=='layers';
  document.getElementById('assetsView').hidden = v!=='assets';
}

/* ---------- canvas pointer ---------- */
var drag = null;
function screenPos(e){ const r=wrapRect(); return {x:e.clientX-r.left, y:e.clientY-r.top}; }
function worldPos(e){ const s=screenPos(e); return {x:(s.x-S.pan.x)/S.zoom, y:(s.y-S.pan.y)/S.zoom}; }
function nodeFromEvent(e){
  let el = e.target;
  while(el && el!==document.body){
    if(el.dataset && el.dataset.id && S.byId[el.dataset.id]) return S.byId[el.dataset.id];
    el = el.parentElement;
  }
  return null;
}
function pinchMetrics(){
  if(!S.activePointers) return null;
  const ids = Object.keys(S.activePointers);
  if(ids.length<2) return null;
  const a = S.activePointers[ids[0]], b = S.activePointers[ids[1]];
  return { dist: Math.hypot(a.x-b.x, a.y-b.y), mid: {x:(a.x+b.x)/2, y:(a.y+b.y)/2} };
}
function topmostSelected(){
  const set = {}; S.selected.forEach(function(id){ set[id]=true; });
  return S.selected.filter(function(id){
    let p = S.parent[id];
    while(p){ if(set[p]) return false; p = S.parent[p]; }
    return true;
  }).map(function(id){ return S.byId[id]; }).filter(Boolean);
}
function deleteSelection(){
  const tops = topmostSelected();
  if(!tops.length) return;
  tops.forEach(removeNodeFromTree);
  S.selected = [];
  pushHistory('Delete'); renderAll();
  toast(tops.length>1 ? tops.length+' layers deleted' : 'Layer deleted');
}
function removeNodeFromTree(n){
  const par = parentNode(n);
  if(par){ const i=par.children.indexOf(n); if(i!==-1) par.children.splice(i,1); }
  else{
    S.doc.pages.forEach(function(p){
      const i=(p.roots||[]).indexOf(n);
      if(i!==-1) p.roots.splice(i,1);
    });
  }
}
function cloneWithNewIds(src){
  const c = JSON.parse(JSON.stringify(src));
  (function reid(n){
    n.id = uid('n'); n.interactions = (n.interactions||[]).map(function(ix){ ix.id=uid('ix'); return ix; });
    (n.children||[]).forEach(reid);
  })(c);
  return c;
}
function duplicateSelection(){
  const tops = topmostSelected();
  if(!tops.length) return;
  const newIds = [];
  tops.forEach(function(n){
    const c = cloneWithNewIds(n);
    c.name = n.name + ' copy';
    const par = parentNode(n);
    if(par && par.layout && par.layout.enabled){
      c.x = n.x; c.y = n.y;
      const i = par.children.indexOf(n);
      par.children.splice(i+1, 0, c);
    } else if(par){
      c.x = n.x+24; c.y = n.y+24;
      const i = par.children.indexOf(n);
      par.children.splice(i+1, 0, c);
    } else {
      c.x = n.x+24; c.y = n.y+24;
      const page = S.doc.pages.find(function(p){ return p.id===S.pageOf[n.id]; }) || activePage();
      const i = page.roots.indexOf(n);
      page.roots.splice(i+1, 0, c);
    }
    newIds.push(c.id);
  });
  S.selected = newIds;
  pushHistory('Duplicate'); renderAll();
  toast('Duplicated');
}
function groupSelection(){
  const tops = topmostSelected();
  if(tops.length<2){ toast('Select at least two layers to group'); return; }
  const firstParent = parentNode(tops[0]);
  const sameParent = tops.every(function(n){ return parentNode(n)===firstParent; });
  if(!sameParent){ toast('Layers must share the same parent to group'); return; }
  rebuildIndex(); applyPageLayout();
  let minX=1e9,minY=1e9,maxX=-1e9,maxY=-1e9;
  tops.forEach(function(n){ const r=worldRect(n); minX=Math.min(minX,r.x); minY=Math.min(minY,r.y); maxX=Math.max(maxX,r.x+r.w); maxY=Math.max(maxY,r.y+r.h); });
  const pw = firstParent ? worldRect(firstParent) : {x:0,y:0};
  const frame = node('frame','Group', Math.max(10,maxX-minX), Math.max(10,maxY-minY), {fill:FN()});
  frame.x = minX-pw.x; frame.y = minY-pw.y;
  tops.forEach(function(n){
    const r = worldRect(n);
    n.x = r.x-minX; n.y = r.y-minY;
    frame.children.push(n);
  });
  if(firstParent){
    const idxs = tops.map(function(n){ return firstParent.children.indexOf(n); });
    const at = Math.min.apply(null, idxs);
    firstParent.children = firstParent.children.filter(function(c){ return tops.indexOf(c)===-1; });
    firstParent.children.splice(at, 0, frame);
  } else {
    const page = activePage();
    const idxs = tops.map(function(n){ return page.roots.indexOf(n); });
    const at = Math.min.apply(null, idxs);
    page.roots = page.roots.filter(function(c){ return tops.indexOf(c)===-1; });
    page.roots.splice(at, 0, frame);
  }
  S.selected = [frame.id];
  pushHistory('Group'); renderAll();
  toast('Grouped into “Group” frame');
}
function newNodeForTool(type, at){
  let n = null;
  if(type==='frame'){ n = node('frame','Frame',2,2,{fill:FS('#FFFFFF'), corner:0}); }
  else if(type==='rect'){ n = node('rect','Rectangle',2,2,{fill:FS('#0D99FF'), corner:0}); }
  else if(type==='ellipse'){ n = node('ellipse','Ellipse',2,2,{fill:FS('#0D99FF')}); }
  else if(type==='line'){ n = node('line','Line',2,3,{stroke:{on:true,color:'#FFFFFF',width:3}}); }
  else if(type==='text'){
    n = mkText('Text','Text',220,36,16,400,TFV('text'));
    n.fill = FN();
  }
  if(!n) return null;
  n.x = Math.round(at.x); n.y = Math.round(at.y);
  activePage().roots.push(n);
  rebuildIndex();
  return n;
}
function finishPen(commitIt){
  if(!S.pen) return;
  const pen = S.pen; S.pen = null;
  rebuildIndex();
  const n = findNode(pen.id);
  if(!commitIt || pen.points.length<2){
    if(n) removeNodeFromTree(n);
    renderAll();
    if(!commitIt) toast('Pen path cancelled');
    return;
  }
  if(n){ n.stroke = {on:true,color:'#12735A',width:3}; S.selected=[n.id]; }
  pushHistory('Vector path'); renderAll();
  toast('Vector path created — press P to draw another');
}
function penAddPoint(wp){
  if(!S.pen){
    /* first point creates the node in page coordinates */
    const n = node('path','Vector',2,2,{fill:FN(), stroke:{on:true,color:'#12735A',width:3}});
    n.points = [{x:0,y:0}]; n.closed=false;
    n.x = Math.round(wp.x); n.y = Math.round(wp.y);
    activePage().roots.push(n);
    S.pen = {id:n.id, points:[{x:wp.x,y:wp.y}], origin:{x:wp.x,y:wp.y}};
    S.selected=[n.id];
    renderAll();
    return;
  }
  const pts = S.pen.points;
  /* click near first point closes */
  if(pts.length>2){
    const f = pts[0];
    if(Math.hypot(wp.x-f.x, wp.y-f.y) < 12/S.zoom + 6){ finishPen(true); 
      const nn = findNode(S.selected[0]); if(nn) nn.closed = true;
      pushHistory('Close path'); renderAll(); return; }
  }
  pts.push({x:wp.x,y:wp.y});
  updatePenNode();
  renderCanvas(); renderRightPanel();
}
function updatePenNode(){
  if(!S.pen) return;
  rebuildIndex();
  const n = findNode(S.pen.id); if(!n) return;
  const pts = S.pen.points;
  const xs = pts.map(function(p){return p.x;}), ys = pts.map(function(p){return p.y;});
  const minX=Math.min.apply(null,xs), minY=Math.min.apply(null,ys);
  n.x=Math.round(minX); n.y=Math.round(minY);
  n.w=Math.max(2,Math.round(Math.max.apply(null,xs)-minX));
  n.h=Math.max(2,Math.round(Math.max.apply(null,ys)-minY));
  n.points = pts.map(function(p){ return {x:p.x-minX, y:p.y-minY}; });
}
function startInlineText(id, selectAll){
  const n = findNode(id);
  if(!n || n.type!=='text') return;
  const el = document.querySelector('#nodesRoot [data-id="'+id+'"]');
  if(!el) return;
  S.editingTextId = id;
  const original = n.text.content;
  el.contentEditable = 'true';
  el.focus();
  if(selectAll) document.execCommand('selectAll', false, null);
  let done = false;
  function finish(save){
    if(done) return; done = true;
    S.editingTextId = null;
    el.contentEditable = 'false';
    if(save){
      const val = el.innerText.replace(/\u00a0/g,' ').trim();
      if(val && val!==original){ n.text.content = val; pushHistory('Edit text'); }
    }
    renderAll();
  }
  el.addEventListener('blur', function(){ finish(true); }, {once:true});
  el.addEventListener('keydown', function(e){
    e.stopPropagation();
    if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); el.blur(); }
    if(e.key==='Escape'){ el.textContent = original; el.blur(); }
  });
}
function openCommentCard(id){
  const c = (S.doc.comments||[]).find(function(x){return x.id===id;});
  if(!c) return;
  S.activeCommentId = id;
  const card = document.getElementById('commentCard');
  const ta = document.getElementById('ccText');
  ta.value = c.text||'';
  document.getElementById('ccResolve').textContent = c.resolved?'Reopen':'Resolve';
  card.hidden = false;
  setTimeout(function(){ ta.focus(); }, 30);
}
function closeCommentCard(){
  document.getElementById('commentCard').hidden = true;
  S.activeCommentId = null;
}

function initCanvas(){
  const wrap = document.getElementById('canvasWrap');

  wrap.addEventListener('pointerdown', function(e){
    if(S.presenting) return;
    if(e.target.closest && e.target.closest('.canvas-toolbar,.canvas-zoom,#commentCard')) return;
    S.activePointers = S.activePointers || {};
    S.activePointers[e.pointerId] = {x:e.clientX, y:e.clientY};
    if(Object.keys(S.activePointers).length>=2 && e.pointerType!=='mouse'){
      if(drag && drag.kind==='move' && drag.orig){
        selectedNodes().forEach(function(n){ const o=drag.orig[n.id]; if(o){ n.x=o.x; n.y=o.y; } });
      }
      if(drag && (drag.kind==='create' || drag.kind==='createText')){
        rebuildIndex();
        const cn = findNode(drag.id); if(cn) removeNodeFromTree(cn);
      }
      document.getElementById('marquee').hidden = true;
      const m = pinchMetrics();
      drag = {kind:'pinch', lastDist: m?m.dist:0, lastMid: m?m.mid:{x:e.clientX,y:e.clientY}};
      S.dragging = true;
      try{wrap.setPointerCapture(e.pointerId);}catch(_){}
      e.preventDefault();
      return;
    }
    if(e.button===1 || S.tool==='hand' || S.spaceDown){
      drag = {kind:'pan', sx:e.clientX, sy:e.clientY, pan0:{x:S.pan.x,y:S.pan.y}};
      S.dragging = true; wrap.classList.add('panning');
      try{wrap.setPointerCapture(e.pointerId);}catch(_){}
      e.preventDefault(); return;
    }
    if(e.target.closest && e.target.closest('.comment-pin')){
      const pin = e.target.closest('.comment-pin');
      openCommentCard(pin.dataset.cid);
      return;
    }
    if(e.target.classList && e.target.classList.contains('rot-handle')){
      const id = e.target.dataset.forid; const n = findNode(id); if(!n) return;
      selectNode(id,false);
      const r = worldRect(n); const c={x:r.x+r.w/2, y:r.y+r.h/2};
      const wp = worldPos(e);
      drag = {kind:'rotate', id:id, cx:c.x, cy:c.y, startAng: Math.atan2(wp.y-c.y, wp.x-c.x)*180/Math.PI, rot0:n.rotation||0};
      S.dragging=true; try{wrap.setPointerCapture(e.pointerId);}catch(_){} e.preventDefault(); return;
    }
    if(e.target.classList && e.target.classList.contains('handle')){
      const id = e.target.dataset.forid; const n = findNode(id); if(!n) return;
      selectNode(id,false);
      drag = {kind:'resize', id:id, dir:e.target.dataset.dir, start:worldPos(e),
        orig:{x:n.x,y:n.y,w:n.w,h:n.h}};
      S.dragging=true; try{wrap.setPointerCapture(e.pointerId);}catch(_){} e.preventDefault(); return;
    }
    const wp = worldPos(e);
    if(S.tool==='comment'){
      const c = {id:uid('cm'), pageId:S.doc.activePageId, x:Math.round(wp.x), y:Math.round(wp.y), text:'', author:'You', resolved:false};
      S.doc.comments = S.doc.comments||[]; S.doc.comments.push(c);
      pushHistory('Add comment'); renderAll();
      openCommentCard(c.id);
      try{wrap.setPointerCapture(e.pointerId);}catch(_){}
      return;
    }
    if(S.tool==='path'){
      if(e.button===0){ penAddPoint(wp); try{wrap.setPointerCapture(e.pointerId);}catch(_){} }
      return;
    }
    if(['frame','rect','ellipse','line'].indexOf(S.tool)!==-1){
      const n = newNodeForTool(S.tool, wp);
      drag = {kind:'create', id:n.id, tool:S.tool, start:wp, origX:n.x, origY:n.y};
      S.dragging=true; try{wrap.setPointerCapture(e.pointerId);}catch(_){} e.preventDefault(); return;
    }
    if(S.tool==='text'){
      const n = newNodeForTool('text', wp);
      drag = {kind:'createText', id:n.id, start:wp};
      S.dragging=true; try{wrap.setPointerCapture(e.pointerId);}catch(_){} e.preventDefault(); return;
    }
    /* move tool */
    const target = nodeFromEvent(e);
    if(target){
      if(!e.shiftKey || S.selected.indexOf(target.id)===-1){
        if(e.shiftKey) selectNode(target.id, true); else selectNode(target.id, false);
      }
      const par = parentNode(target);
      const inAL = par && par.layout && par.layout.enabled && S.selected.length===1;
      drag = {kind:'move', start:wp, moved:false, inAL:!!inAL, id:target.id,
        siblingsCenters:null,
        orig:{}};
      if(inAL){
        const L = par.layout, horiz = L.direction==='horizontal';
        drag.siblingsCenters = par.children.filter(function(c){return c.visible!==false;}).map(function(c){
          return {id:c.id, center: horiz ? c.x+c.w/2 : c.y+c.h/2, mainPos: horiz?c.x:c.y, mainSize: horiz?c.w:c.h};
        });
        drag.parentId = par.id;
      } else {
        selectedNodes().forEach(function(n){ drag.orig[n.id]={x:n.x,y:n.y}; });
      }
      S.dragging = true;
      try{wrap.setPointerCapture(e.pointerId);}catch(_){}
      renderAll();
      e.preventDefault();
      return;
    }
    /* empty canvas: marquee */
    drag = {kind:'marquee', start:wp, moved:false};
    S.dragging = true;
    try{wrap.setPointerCapture(e.pointerId);}catch(_){}
  });

  wrap.addEventListener('pointermove', function(e){
    if(S.activePointers && S.activePointers[e.pointerId]) S.activePointers[e.pointerId] = {x:e.clientX, y:e.clientY};
    if(!drag) return;
    if(drag.kind==='pinch'){
      const m = pinchMetrics();
      if(m && drag.lastDist>0 && m.dist>0){
        const r = wrapRect();
        const midRel = {x:m.mid.x-r.left, y:m.mid.y-r.top};
        const wx = (midRel.x - S.pan.x)/S.zoom, wy = (midRel.y - S.pan.y)/S.zoom;
        S.zoom = clamp(S.zoom * (m.dist/drag.lastDist), 0.05, 8);
        S.pan.x = midRel.x - wx*S.zoom;
        S.pan.y = midRel.y - wy*S.zoom;
        drag.lastDist = m.dist; drag.lastMid = m.mid;
        renderCanvas();
      }
      return;
    }
    const wp = worldPos(e);
    if(drag.kind==='pan'){
      S.pan.x = drag.pan0.x + (e.clientX-drag.sx);
      S.pan.y = drag.pan0.y + (e.clientY-drag.sy);
      renderCanvas(); return;
    }
    if(drag.kind==='rotate'){
      const n = findNode(drag.id); if(!n) return;
      const ang = Math.atan2(wp.y-drag.cy, wp.x-drag.cx)*180/Math.PI;
      let rot = drag.rot0 + (ang - drag.startAng);
      if(e.shiftKey) rot = Math.round(rot/15)*15;
      n.rotation = Math.round(rot*10)/10;
      renderCanvas(); return;
    }
    if(drag.kind==='resize'){
      const n = findNode(drag.id); if(!n) return;
      const dx = wp.x-drag.start.x, dy = wp.y-drag.start.y;
      const o = drag.orig;
      let x=o.x,y=o.y,w=o.w,h=o.h;
      const d = drag.dir;
      if(d.indexOf('e')!==-1) w = o.w+dx;
      if(d.indexOf('w')!==-1){ x=o.x+dx; w=o.w-dx; }
      if(d.indexOf('s')!==-1) h = o.h+dy;
      if(d.indexOf('n')!==-1){ y=o.y+dy; h=o.h-dy; }
      if(e.shiftKey && d.length===2){
        const ratio = o.w/Math.max(1,o.h);
        if(Math.abs(dx)>Math.abs(dy)){ h = w/ratio; if(d.indexOf('n')!==-1) y = o.y+(o.h-h); }
        else { w = h*ratio; if(d.indexOf('w')!==-1) x = o.x+(o.w-w); }
      }
      if(w<2){ if(d.indexOf('w')!==-1) x -= (2-w); w=2; }
      if(h<2){ if(d.indexOf('n')!==-1) y -= (2-h); h=2; }
      n.x=Math.round(x); n.y=Math.round(y); n.w=Math.round(w); n.h=Math.round(h);
      renderCanvas(); return;
    }
    if(drag.kind==='create' || drag.kind==='createText'){
      const n = findNode(drag.id); if(!n) return;
      const x1 = Math.min(drag.start.x, wp.x), y1 = Math.min(drag.start.y, wp.y);
      const w = Math.abs(wp.x-drag.start.x), h = Math.abs(wp.y-drag.start.y);
      drag.moved = w>3 || h>3;
      if(drag.kind==='createText'){
        n.x=Math.round(drag.start.x); n.y=Math.round(drag.start.y);
        if(drag.moved) n.w = Math.max(60, Math.round(w));
      } else {
        n.x=Math.round(x1); n.y=Math.round(y1);
        n.w=Math.max(2,Math.round(w)); n.h=Math.max(2,Math.round(h));
        if(drag.tool==='line') n.h = Math.max(3, n.h);
      }
      renderCanvas(); return;
    }
    if(drag.kind==='move'){
      const dx = wp.x-drag.start.x, dy = wp.y-drag.start.y;
      if(Math.abs(dx)+Math.abs(dy) > 2/S.zoom) drag.moved = true;
      if(drag.inAL){
        const par = findNode(drag.parentId); if(!par) return;
        const horiz = par.layout.direction==='horizontal';
        const rel = horiz ? (wp.x - worldRect(par).x) : (wp.y - worldRect(par).y);
        let insertAt = drag.siblingsCenters.length;
        for(let i=0;i<drag.siblingsCenters.length;i++){
          if(rel < drag.siblingsCenters[i].center){ insertAt=i; break; }
        }
        const visible = par.children.filter(function(c){return c.visible!==false;});
        const curIdx = visible.findIndex(function(c){return c.id===drag.id;});
        let targetIdx = insertAt;
        if(curIdx!==-1 && targetIdx>curIdx) targetIdx--;
        if(curIdx!==-1 && targetIdx!==curIdx){
          const nodeObj = par.children.find(function(c){return c.id===drag.id;});
          par.children = par.children.filter(function(c){return c.id!==drag.id;});
          /* insert among all children at position corresponding to visible index */
          const visAfter = par.children.filter(function(c){return c.visible!==false;});
          if(targetIdx>=visAfter.length) par.children.push(nodeObj);
          else{
            const anchor = visAfter[targetIdx];
            const at = par.children.indexOf(anchor);
            par.children.splice(at,0,nodeObj);
          }
          drag.moved = true;
          renderCanvas();
        }
        return;
      }
      selectedNodes().forEach(function(n){
        const o = drag.orig[n.id]; if(!o) return;
        n.x = Math.round(o.x+dx); n.y = Math.round(o.y+dy);
      });
      renderCanvas(); return;
    }
    if(drag.kind==='marquee'){
      const dx = wp.x-drag.start.x, dy = wp.y-drag.start.y;
      if(Math.abs(dx)+Math.abs(dy) > 3/S.zoom) drag.moved = true;
      const m = document.getElementById('marquee');
      m.hidden = false;
      m.style.left = Math.min(drag.start.x,wp.x)+'px';
      m.style.top = Math.min(drag.start.y,wp.y)+'px';
      m.style.width = Math.abs(dx)+'px';
      m.style.height = Math.abs(dy)+'px';
      return;
    }
  });

  function endDrag(e){
    if(S.activePointers) delete S.activePointers[e.pointerId];
    if(drag && drag.kind==='pinch'){
      drag = null; S.dragging = false;
      document.getElementById('marquee').hidden = true;
      wrap.classList.remove('panning');
      return;
    }
    if(!drag) return;
    const d = drag; drag = null; S.dragging = false;
    wrap.classList.remove('panning');
    document.getElementById('marquee').hidden = true;
    if(d.kind==='move'){
      if(d.moved){ pushHistory('Move layer'); }
      renderAll(); return;
    }
    if(d.kind==='resize' || d.kind==='rotate'){
      pushHistory(d.kind==='resize'?'Resize':'Rotate'); renderAll(); return;
    }
    if(d.kind==='create'){
      const n = findNode(d.id);
      if(n){
        if(!d.moved){
          if(d.tool==='frame'){ n.w=390; n.h=844; }
          else if(d.tool==='rect'){ n.w=160; n.h=110; }
          else if(d.tool==='ellipse'){ n.w=120; n.h=120; }
          else if(d.tool==='line'){ n.w=160; n.h=3; }
        }
        if(d.tool==='frame'){ n.name = 'Frame ' + countAllNodes(); }
        /* nest into a containing root frame when dropped inside one */
        rebuildIndex();
        const pn = findNode(n.id);
        if(pn){
          const cx = pn.x+pn.w/2, cy = pn.y+pn.h/2;
          const hostFrame = (activePage().roots||[]).filter(function(r){ return r!==pn && r.type==='frame'; })
            .find(function(r){ return cx>=r.x && cx<=r.x+r.w && cy>=r.y && cy<=r.y+r.h; });
          if(hostFrame){
            activePage().roots = activePage().roots.filter(function(r){ return r!==pn; });
            pn.x = Math.round(pn.x-hostFrame.x); pn.y = Math.round(pn.y-hostFrame.y);
            hostFrame.children.push(pn);
          }
        }
        S.selected=[n.id];
      }
      pushHistory('Create '+d.tool);
      setTool('move');
      renderAll();
      return;
    }
    if(d.kind==='createText'){
      const n = findNode(d.id);
      if(n){ S.selected=[n.id]; }
      pushHistory('Add text');
      setTool('move');
      renderAll();
      if(n) startInlineText(n.id, true);
      return;
    }
    if(d.kind==='marquee'){
      if(!d.moved){
        if(S.selected.length){ S.selected=[]; renderAll(); }
        return;
      }
      const wp = worldPos(e);
      const rx1=Math.min(d.start.x,wp.x), ry1=Math.min(d.start.y,wp.y);
      const rx2=Math.max(d.start.x,wp.x), ry2=Math.max(d.start.y,wp.y);
      rebuildIndex(); applyPageLayout();
      const hits = [];
      (activePage().roots||[]).forEach(function(r){
        const rect = worldRect(r);
        if(rect.x < rx2 && rect.x+rect.w > rx1 && rect.y < ry2 && rect.y+rect.h > ry1) hits.push(r.id);
      });
      S.selected = hits;
      renderAll();
      return;
    }
  }
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', endDrag);

  wrap.addEventListener('dblclick', function(e){
    if(S.pen){ finishPen(true); return; }
    const t = nodeFromEvent(e);
    if(t && t.type==='text'){ selectNode(t.id,false); renderAll(); startInlineText(t.id,true); }
  });

  wrap.addEventListener('wheel', function(e){
    e.preventDefault();
    const s = screenPos(e);
    if(e.ctrlKey || e.metaKey){
      const factor = Math.exp(-e.deltaY*0.0016);
      setZoomAt(s.x, s.y, S.zoom*factor);
    } else {
      const dx = e.deltaMode===1 ? e.deltaX*16 : e.deltaX;
      const dy = e.deltaMode===1 ? e.deltaY*16 : e.deltaY;
      if(e.shiftKey){ S.pan.x -= dy; } else { S.pan.x -= dx; S.pan.y -= dy; }
      renderCanvas();
    }
  }, {passive:false});
  wrap.addEventListener('contextmenu', function(e){ e.preventDefault(); });
}

/* ---------- keyboard ---------- */
function isTypingTarget(e){
  const t = e.target;
  return t && (t.tagName==='INPUT' || t.tagName==='SELECT' || t.tagName==='TEXTAREA' || t.isContentEditable);
}
function initKeyboard(){
  document.addEventListener('keydown', function(e){
    if(S.presenting){
      if(e.key==='Escape') closePresent();
      return;
    }
    if(e.key==='Escape'){
      if(!document.getElementById('modalRoot').hidden){ closeModal(); return; }
      if(S.pen){ finishPen(false); return; }
      if(!document.getElementById('commentCard').hidden){ closeCommentCard(); return; }
      closeAllMenus();
      if(S.selected.length){ S.selected=[]; renderAll(); }
      return;
    }
    if(isTypingTarget(e)) return;
    const mod = e.ctrlKey || e.metaKey;
    if(mod && (e.key==='z' || e.key==='Z')){
      e.preventDefault(); if(e.shiftKey) redo(); else undo(); return;
    }
    if(mod && e.key==='y'){ e.preventDefault(); redo(); return; }
    if(mod && e.key==='d'){ e.preventDefault(); duplicateSelection(); return; }
    if(mod && e.key==='g'){ e.preventDefault(); groupSelection(); return; }
    if(mod && e.key==='a'){ e.preventDefault(); S.selected=(activePage().roots||[]).map(function(r){return r.id;}); renderAll(); return; }
    if(mod && (e.key==='=' || e.key==='+')){ e.preventDefault(); zoomCenter(1.2); return; }
    if(mod && e.key==='-'){ e.preventDefault(); zoomCenter(1/1.2); return; }
    if(mod && e.key==='0'){ e.preventDefault(); S.zoom=1; renderCanvas(); toast('Zoom 100%'); return; }
    if(mod) return;
    if(e.key===' '){ S.spaceDown=true; document.getElementById('canvasWrap').classList.add('tool-hand'); e.preventDefault(); return; }
    if(e.key==='Enter' && S.pen){ finishPen(true); return; }
    if(e.key==='Delete' || e.key==='Backspace'){ e.preventDefault(); deleteSelection(); return; }
    if(e.shiftKey && e.key==='!'){ zoomToFit(); return; }
    if(e.shiftKey && e.key==='@'){ zoomToSelection(); return; }
    if(e.key==='?'){ showShortcutsModal(); return; }
    if(e.key.indexOf('Arrow')===0){
      const sel = selectedNodes(); if(!sel.length) return;
      const step = e.shiftKey?10:1;
      let dx=0,dy=0;
      if(e.key==='ArrowLeft') dx=-step; if(e.key==='ArrowRight') dx=step;
      if(e.key==='ArrowUp') dy=-step; if(e.key==='ArrowDown') dy=step;
      let moved=false;
      sel.forEach(function(n){
        const p=parentNode(n);
        if(p && p.layout && p.layout.enabled) return;
        n.x+=dx; n.y+=dy; moved=true;
      });
      if(moved){ pushHistory('Nudge'); renderAll(); }
      e.preventDefault(); return;
    }
    const k = e.key.toLowerCase();
    const toolMap = {v:'move',h:'hand',f:'frame',r:'rect',o:'ellipse',l:'line',p:'path',t:'text',c:'comment'};
    if(toolMap[k] && !e.shiftKey){ setTool(toolMap[k]); return; }
  });
  document.addEventListener('keyup', function(e){
    if(e.key===' '){ S.spaceDown=false; document.getElementById('canvasWrap').classList.toggle('tool-hand', S.tool==='hand'); }
  });
}

/* ---------- menus & top bar ---------- */
function closeAllMenus(){
  ['fileMenu','themeMenu','zoomMenu'].forEach(function(id){
    const m=document.getElementById(id); if(m) m.hidden=true;
  });
}
function toggleMenu(id){
  const m = document.getElementById(id);
  const wasHidden = m.hidden;
  closeAllMenus();
  m.hidden = !wasHidden;
}
function confirmModal(title, bodyText, confirmLabel, onYes){
  openModal('<h2>'+esc(title)+'</h2><p>'+esc(bodyText)+'</p>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:18px">' +
    '<button class="btn" id="confirmNo">Cancel</button><button class="btn primary" id="confirmYes">'+esc(confirmLabel)+'</button></div>');
  document.getElementById('confirmNo').addEventListener('click', closeModal);
  document.getElementById('confirmYes').addEventListener('click', function(){ closeModal(); onYes(); });
}
function loadDocument(doc, label){
  S.doc = doc;
  if(!S.doc.themeMode) S.doc.themeMode='Light';
  if(!S.doc.comments) S.doc.comments=[];
  if(!S.doc.components) S.doc.components=[];
  if(!S.doc.textStyles) S.doc.textStyles=[];
  if(!S.doc.pages || !S.doc.pages.length) S.doc.pages=[{id:uid('page'),name:'Page 1',background:FV('bg'),roots:[]}];
  if(!S.doc.activePageId || !S.doc.pages.find(function(p){return p.id===S.doc.activePageId;})) S.doc.activePageId=S.doc.pages[0].id;
  S.selected=[];
  S.history=[]; S.hIndex=-1;
  pushHistory('Open file');
  renderAll(); zoomToFit();
  if(label) toast(label);
}
function presentForSelectionOrFirst(){
  rebuildIndex();
  const sel = selectedNodes();
  let startId = null;
  if(sel.length){
    let cur = sel[0];
    while(parentNode(cur)) cur = parentNode(cur);
    startId = cur.id;
  }
  checkPresentStart(startId);
}
function checkPresentStart(startId){
  /* find a frame on the active (or target's) page */
  let n = startId?findNode(startId):null;
  if(n && n.type!=='frame'){
    let cur=n; while(parentNode(cur)) cur=parentNode(cur); n=cur;
  }
  if(!n || n.type!=='frame'){
    const roots=(activePage().roots||[]).filter(function(r){return r.type==='frame';});
    n = roots[0]||null;
  }
  if(!n){ toast('No frame on this page to present'); return; }
  const pg = S.pageOf[n.id];
  if(pg && pg!==S.doc.activePageId){ S.doc.activePageId=pg; rebuildIndex(); }
  S.presentStart = n.id;
  openPresent(n.id);
}
function initTopbar(){
  document.getElementById('fileMenuBtn').addEventListener('click', function(e){ e.stopPropagation(); toggleMenu('fileMenu'); });
  document.getElementById('themeModeBtn').addEventListener('click', function(e){ e.stopPropagation(); toggleMenu('themeMenu'); });
  document.getElementById('zoomBtn').addEventListener('click', function(e){ e.stopPropagation(); toggleMenu('zoomMenu'); });
  document.addEventListener('click', function(e){
    if(!e.target.closest('.menu-wrap')) closeAllMenus();
  });
  document.getElementById('fileMenu').addEventListener('click', function(e){
    const btn = e.target.closest('button[data-act]'); if(!btn) return;
    closeAllMenus();
    const act = btn.dataset.act;
    if(act==='new'){
      confirmModal('New file','Start a blank Figma-style document? The current file stays saved in this browser until you edit — use Download first if you need a copy.','New file', function(){
        const doc = {name:'Untitled', themeMode:S.doc.themeMode||'Light', pages:[{id:uid('page'),name:'Page 1',background:FV('bg'),roots:[]}], comments:[], components:[], textStyles:S.doc.textStyles||[], variables:S.doc.variables};
        loadDocument(doc,'New blank file — press F and drag to draw a frame');
      });
    } else if(act==='open' || act==='import'){
      document.getElementById('importFile').click();
    } else if(act==='saveLocal'){
      saveLocalNow(); toast('Saved to this browser');
    } else if(act==='download'){
      downloadBlob(JSON.stringify(S.doc,null,2), S.doc.name.replace(/\s+/g,'-')+'.figcraft.json', 'application/json');
      toast('Downloaded .figcraft.json');
    } else if(act==='exportSvg'){
      const sel = selectedNodes();
      if(sel.length) exportSVGForNode(sel[0]); else toast('Select a frame first');
    } else if(act==='presentSel'){
      presentForSelectionOrFirst();
    } else if(act==='shortcuts'){ showShortcutsModal(); }
    else if(act==='about'){ showAboutModal(); }
    else if(act==='reset'){
      confirmModal('Reset demo document','Replace the current file with the original Ridgeline demo? Your edits in this browser will be lost.','Reset document', function(){
        localStorage.removeItem(LS_DOC);
        loadDocument(buildSeedDocument(),'Ridgeline demo restored');
      });
    }
  });
  document.getElementById('importFile').addEventListener('change', function(e){
    const file = e.target.files && e.target.files[0];
    e.target.value='';
    if(!file) return;
    const reader = new FileReader();
    reader.onload = function(){
      try{
        const doc = JSON.parse(String(reader.result));
        if(!doc || !Array.isArray(doc.pages)) throw new Error('Not a FigCraft file');
        loadDocument(doc, 'Opened '+file.name);
      }catch(err){ toast('Could not open that file — expected a .figcraft.json'); }
    };
    reader.readAsText(file);
  });
  document.getElementById('themeMenu').addEventListener('click', function(e){
    const tb = e.target.closest('button[data-theme]');
    if(tb){
      S.doc.themeMode = tb.dataset.theme;
      pushHistory('Theme mode'); renderAll();
      toast('Theme mode: '+tb.dataset.theme);
      return;
    }
    const ab = e.target.closest('button[data-act]');
    if(ab){
      if(ab.dataset.act==='toggleLive'){ S.liveCursors=!S.liveCursors; renderCanvas(); updateTopbar(); }
      if(ab.dataset.act==='toggleEditorTheme') toggleEditorTheme();
    }
  });
  document.getElementById('zoomMenu').addEventListener('click', function(e){
    const b = e.target.closest('button[data-zoom]'); if(!b) return;
    closeAllMenus();
    const z = b.dataset.zoom;
    if(z==='fit') zoomToFit();
    else if(z==='selection') zoomToSelection();
    else { const r=wrapRect(); setZoomAt(r.width/2, r.height/2, parseFloat(z)); }
  });
  document.getElementById('undoBtn').addEventListener('click', undo);
  document.getElementById('redoBtn').addEventListener('click', redo);
  document.getElementById('logoBtn').addEventListener('click', showAboutModal);
  document.getElementById('shareBtn').addEventListener('click', showShareModal);
  document.getElementById('avatarStack').addEventListener('click', showShareModal);
  document.getElementById('presentBtn').addEventListener('click', presentForSelectionOrFirst);
  document.querySelectorAll('#modeSeg button').forEach(function(b){
    b.addEventListener('click', function(){
      S.mode = b.dataset.mode;
      updateTopbar();
      renderAll();
      if(S.mode==='prototype') toast('Prototype — connections shown on canvas. Press ▶ Present to click through.');
      if(S.mode==='dev') toast('Dev Mode — inspect measurements and copy production code.');
    });
  });
  document.getElementById('addPageBtn').addEventListener('click', function(){
    let i = S.doc.pages.length+1;
    const page = {id:uid('page'), name:'Page '+i, background:FV('bg'), roots:[]};
    S.doc.pages.push(page); S.doc.activePageId=page.id; S.selected=[];
    pushHistory('Add page'); renderAll();
    toast('Page “'+page.name+'” added');
  });
  document.querySelectorAll('#leftTabs button').forEach(function(b){
    b.addEventListener('click', function(){ switchLeftView(b.dataset.view); });
  });
  document.querySelectorAll('#toolbar .tool').forEach(function(b){
    b.addEventListener('click', function(){ setTool(b.dataset.tool); });
  });
  document.getElementById('zoomInBtn').addEventListener('click', function(){ zoomCenter(1.25); });
  document.getElementById('zoomOutBtn').addEventListener('click', function(){ zoomCenter(1/1.25); });
  document.getElementById('zoomFitBtn').addEventListener('click', zoomToFit);

  const mlb = document.getElementById('mobileLeftBtn');
  if(mlb) mlb.addEventListener('click', function(){ document.body.classList.toggle('left-open'); document.body.classList.remove('panel-open'); });
  const mpb = document.getElementById('mobilePanelBtn');
  if(mpb) mpb.addEventListener('click', function(){ document.body.classList.toggle('panel-open'); document.body.classList.remove('left-open'); });

  /* comments card */
  document.getElementById('ccClose').addEventListener('click', closeCommentCard);
  document.getElementById('ccSave').addEventListener('click', saveCommentCard);
  document.getElementById('ccResolve').addEventListener('click', function(){
    const c=(S.doc.comments||[]).find(function(x){return x.id===S.activeCommentId;});
    if(c){ c.text=document.getElementById('ccText').value; c.resolved=!c.resolved; pushHistory('Comment'); renderAll(); if(c.resolved) closeCommentCard(); else openCommentCard(c.id); }
  });
  document.getElementById('ccDelete').addEventListener('click', function(){
    S.doc.comments=(S.doc.comments||[]).filter(function(x){return x.id!==S.activeCommentId;});
    pushHistory('Delete comment'); closeCommentCard(); renderAll();
  });
  document.getElementById('ccText').addEventListener('keydown', function(e){ e.stopPropagation(); if(e.key==='Enter' && (e.metaKey||e.ctrlKey)) saveCommentCard(); });

  /* present */
  document.getElementById('presentClose').addEventListener('click', closePresent);
  document.getElementById('presentBack').addEventListener('click', function(){
    if(S.presentStack.length){
      const prev = S.presentStack.pop();
      renderPresentFrame(prev, false);
    }
  });
  document.getElementById('presentRestart').addEventListener('click', function(){
    S.presentStack=[]; if(S.presentStart) renderPresentFrame(S.presentStart,false);
  });
  const stage = document.getElementById('presentStage');
  stage.addEventListener('click', function(e){
    const ix = interactionFromEvent(e);
    if(!ix) return;
    if(ix.action==='navigate' && ix.targetId) renderPresentFrame(ix.targetId, true);
    else if(ix.action==='back' && S.presentStack.length){ const prev=S.presentStack.pop(); renderPresentFrame(prev,false); }
  });
  stage.addEventListener('mouseover', function(e){
    const ix = interactionFromEvent(e);
    if(ix && ix.trigger==='hover' && ix.action==='navigate' && ix.targetId && ix.targetId!==S.presentCurrent) renderPresentFrame(ix.targetId, true);
  });
  window.addEventListener('resize', function(){
    if(S.presenting && S.presentCurrent) renderPresentFrame(S.presentCurrent,false);
  });
  document.getElementById('modalBackdrop').addEventListener('click', closeModal);
}
function saveCommentCard(){
  const c=(S.doc.comments||[]).find(function(x){return x.id===S.activeCommentId;});
  if(!c){ closeCommentCard(); return; }
  c.text = document.getElementById('ccText').value.trim();
  if(c.text){ pushHistory('Comment'); renderAll(); toast('Comment posted'); }
  else { S.doc.comments=S.doc.comments.filter(function(x){return x.id!==c.id;}); pushHistory('Comment'); renderAll(); }
  closeCommentCard();
}
function interactionFromEvent(e){
  let el = e.target;
  while(el && el!==document.body){
    if(el.dataset && el.dataset.id){
      const n = findNode(el.dataset.id);
      if(n && (n.interactions||[]).length){
        const ix = n.interactions.find(function(x){ return x.action!=='none'; });
        if(ix) return ix;
      }
    }
    el = el.parentElement;
  }
  return null;
}
function toggleEditorTheme(){
  const light = document.body.classList.toggle('light-editor');
  try{ localStorage.setItem(LS_THEME, light?'light':'dark'); }catch(e){}
  updateTopbar(); renderCanvas();
}

/* ---------- init ---------- */
function init(){
  let doc = null;
  try{
    const raw = localStorage.getItem(LS_DOC);
    if(raw){ const parsed = JSON.parse(raw); if(parsed && Array.isArray(parsed.pages) && parsed.pages.length) doc = parsed; }
  }catch(e){}
  if(!doc) doc = buildSeedDocument();
  S.doc = doc;
  if(!S.doc.themeMode) S.doc.themeMode='Light';
  if(!S.doc.comments) S.doc.comments=[];
  try{
    if(localStorage.getItem(LS_THEME)==='light') document.body.classList.add('light-editor');
  }catch(e){}
  rebuildIndex();
  S.history = [snapshot()]; S.hIndex = 0;

  initTopbar();
  initCanvas();
  initKeyboard();
  setTool('move');
  renderAll();
  requestAnimationFrame(function(){ zoomToFit(); });

  /* simulated collaborator cursors */
  function loop(now){ tickCollab(now); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);

  if('serviceWorker' in navigator){ try{ navigator.serviceWorker.register('sw.js').catch(function(){}); }catch(e){} }
  window.addEventListener('beforeunload', saveLocalNow);
}
document.addEventListener('DOMContentLoaded', init);
