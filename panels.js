/* FigCraft web — right-hand Design / Prototype / Dev Mode panels, modals. */

function h(tag, cls, text){
  const e = document.createElement(tag);
  if(cls) e.className = cls;
  if(text!=null) e.textContent = text;
  return e;
}
function sectionEl(title, extra){
  const s = h('div','rp-section');
  if(title){
    const t = h('div','rp-title');
    t.appendChild(h('span',null,title));
    if(extra) t.appendChild(extra);
    s.appendChild(t);
  }
  return s;
}
function numField(label, value, onCommit, step){
  const wrap = h('div','num-field');
  wrap.appendChild(h('span','nl',label));
  const input = document.createElement('input');
  input.type='number'; input.value = (Math.round(value*100)/100); if(step) input.step=step;
  input.addEventListener('change', function(){
    const v = parseFloat(input.value);
    if(isFinite(v)) onCommit(v);
  });
  input.addEventListener('keydown', function(e){ if(e.key==='Enter') input.blur(); e.stopPropagation(); });
  wrap.appendChild(input);
  return wrap;
}
function textInput(value, onCommit, placeholder){
  const input = document.createElement('input');
  input.type='text'; input.className='text-input'; input.value=value||''; if(placeholder) input.placeholder=placeholder;
  input.addEventListener('change', function(){ onCommit(input.value); });
  input.addEventListener('keydown', function(e){ if(e.key==='Enter') input.blur(); e.stopPropagation(); });
  return input;
}
function selectEl(options, value, onChange){
  const sel = document.createElement('select');
  options.forEach(function(o){
    const opt = document.createElement('option');
    opt.value = o.value; opt.textContent = o.label;
    if(o.value===value) opt.selected = true;
    sel.appendChild(opt);
  });
  sel.addEventListener('change', function(){ onChange(sel.value); });
  sel.addEventListener('keydown', function(e){ e.stopPropagation(); });
  return sel;
}
function segControl(options, current, onChange, iconCls){
  const seg = h('div','seg'+(iconCls?' icon-seg':''));
  options.forEach(function(o){
    const b = document.createElement('button');
    if(o.title) b.title=o.title;
    if(o.html) b.innerHTML=o.html; else b.textContent=o.label;
    if(o.value===current) b.classList.add('active');
    b.addEventListener('click', function(){ onChange(o.value); });
    seg.appendChild(b);
  });
  return seg;
}
function switchRow(label, on, onChange){
  const row = h('div','switch-row');
  row.appendChild(h('span','sr-label',label));
  const sw = document.createElement('button');
  sw.className = 'switch' + (on?' on':''); sw.setAttribute('aria-label',label);
  sw.addEventListener('click', function(){ onChange(!on); });
  row.appendChild(sw);
  return row;
}
function commit(label){
  return function(){ pushHistory(label); renderAll(); };
}
function colorControls(getFill, setFill, allowNone){
  /* Accepts a fill object (usual) or a getter function. setFill(f) commits. */
  if(typeof getFill !== 'function'){ const _obj = getFill; getFill = function(){ return _obj; }; }
  const wrap = h('div');
  const row = h('div','color-row');
  const sw = h('div','color-swatch');
  const picker = document.createElement('input'); picker.type='color';
  picker.value = toHex6(resolveFillFlat(getFill()));
  picker.addEventListener('input', function(){
    const f = getFill();
    if(f.kind==='gradient'){ /* editing via main swatch edits gradient start */ f.from = picker.value; f.varFrom=''; }
    else { f.kind='solid'; f.color = picker.value; }
    renderCanvas();
  });
  picker.addEventListener('change', function(){ pushHistory('Change colour'); renderAll(); });
  sw.appendChild(picker);
  const curBg = resolveFillCSS(getFill());
  sw.querySelector('input').style.background = curBg;
  sw.style.background = curBg;
  row.appendChild(sw);
  const hex = textInput((resolveFillFlat(getFill())||'').replace('none','Transparent'), function(v){
    const f = getFill();
    v = v.trim();
    if(v==='' || v.toLowerCase()==='transparent'){ f.kind='none'; }
    else { if(v[0]!=='#') v='#'+v; f.kind='solid'; f.color=v; f.var=''; }
    setFill(f);
  }, '#RRGGBB');
  hex.className='text-input hex';
  row.appendChild(hex);
  if(allowNone!==false){
    const x = h('button','mini-x','×'); x.title='Remove fill';
    x.addEventListener('click', function(){ const f=getFill(); f.kind='none'; setFill(f); });
    row.appendChild(x);
  }
  wrap.appendChild(row);
  const cur = getFill();
  if(cur.kind==='gradient'){
    const grow = h('div','color-row'); grow.style.marginTop='7px';
    const lab = h('span',null,'To'); lab.style.cssText='width:29px;text-align:center;color:var(--text-faint);font-weight:700'; grow.appendChild(lab);
    const sw2 = h('div','color-swatch');
    const p2 = document.createElement('input'); p2.type='color';
    p2.value = toHex6(cur.varTo?docVar(cur.varTo):(cur.to||'#999999'));
    p2.addEventListener('input', function(){ cur.to=p2.value; cur.varTo=''; renderCanvas(); });
    p2.addEventListener('change', function(){ pushHistory('Change gradient'); renderAll(); });
    sw2.appendChild(p2); sw2.style.background = cur.varTo?docVar(cur.varTo):cur.to;
    grow.appendChild(sw2);
    grow.appendChild(textInput(cur.varTo?docVar(cur.varTo):(cur.to||''), function(v){ cur.to=v[0]==='#'?v:'#'+v; cur.varTo=''; setFill(cur); }));
    wrap.appendChild(grow);
  }
  return wrap;
}
function toHex6(c){
  if(!c || c==='none' || c==='transparent') return '#888888';
  if(c[0]==='#' && c.length===7) return c;
  if(c[0]==='#' && c.length===4) return '#'+c[1]+c[1]+c[2]+c[2]+c[3]+c[3];
  const m = c.match(/rgba?\(([^)]+)\)/);
  if(m){ const p = m[1].split(',').map(function(x){return parseInt(x,10);}); return '#'+p.slice(0,3).map(function(x){ return ('0'+x.toString(16)).slice(-2); }).join(''); }
  return '#888888';
}
function fillKindSeg(n, isText){
  if(isText){
    return segControl([{value:'solid',label:'Colour'},{value:'var',label:'Variable'}], n.textFill.kind, function(v){
      if(v==='var') n.textFill = TFV(n.textFill.var||'text'); else n.textFill = TFS(toHex6(resolveTextCSS(n.textFill)));
      pushHistory('Text fill type'); renderAll();
    });
  }
  const cur = n.fill.kind==='none'?'none':n.fill.kind;
  return segControl([
    {value:'solid',label:'Colour'},{value:'var',label:'Variable'},{value:'gradient',label:'Gradient'},{value:'none',label:'None'}
  ], cur, function(v){
    if(v==='solid') n.fill = FS(toHex6(resolveFillFlat(n.fill)));
    else if(v==='var') n.fill = FV(n.fill.var||'primary');
    else if(v==='gradient'){ const f = FG('#12735A','#57B98A',135); n.fill=f; }
    else n.fill = FN();
    pushHistory('Fill type'); renderAll();
  });
}
function variableSelect(currentVar, onVar){
  const opts = [{value:'',label:'No variable'}];
  allVariableNames().forEach(function(v){ opts.push({value:v,label:v+' · '+docVar(v)}); });
  return selectEl(opts, currentVar||'', onVar);
}

/* ---------------- modals ---------------- */
function openModal(html){
  const root = document.getElementById('modalRoot');
  const card = document.getElementById('modalCard');
  card.innerHTML = html + '<button class="modal-close" id="modalCloseBtn">×</button>';
  root.hidden = false;
  const close = card.querySelector('#modalCloseBtn');
  close.addEventListener('click', closeModal);
}
function closeModal(){ document.getElementById('modalRoot').hidden = true; }
function showAboutModal(){
  openModal(
    '<h2>FigCraft</h2>' +
    '<p>Interface design, rebuilt in pure Rust — frames, auto layout, components and variants, vector networks, styles, variables and prototypes. Native, offline, no account, no telemetry, no subscription.</p>' +
    '<h3>This page (Arena web run)</h3>' +
    '<p>You are using the FigCraft web editor running here in your browser preview: canvas with pan/zoom, layers &amp; pages, auto layout, components with variants, Light/Dark variable modes, prototype presenting, Dev Mode code generation, SVG export and autosave. The demo file is <b>Ridgeline</b>, like the screenshots on the FigCraft site.</p>' +
    '<p style="margin-top:8px">The upstream Rust app / WebAssembly build cannot be downloaded inside this sandbox (the GitHub release-asset host, crates.io and rustup are blocked here and no Rust toolchain is installed), so this repository runs a web implementation of FigCraft instead. To run the original app on your own machine:</p>' +
    '<div class="upstream-links">' +
      '<a href="https://github.com/storytold/figcraft/releases/download/v0.21.0/figcraft-web-0.21.0.zip" target="_blank" rel="noopener"><b>Web build (host yourself)</b><span>figcraft-web-0.21.0.zip — serve the folder statically</span></a>' +
      '<a href="https://getartcraft.com/apps/figcraft" target="_blank" rel="noopener"><b>All downloads</b><span>macOS · Windows · Linux · FreeBSD — getartcraft.com/apps/figcraft</span></a>' +
      '<a href="https://github.com/storytold/figcraft" target="_blank" rel="noopener"><b>Source on GitHub</b><span>storytold/figcraft — pure Rust workspace</span></a>' +
      '<a href="https://craft.wiki/apps/figcraft/overview/" target="_blank" rel="noopener"><b>Documentation</b><span>craft.wiki/apps/figcraft</span></a>' +
    '</div>' +
    '<h3>Build the upstream app from source</h3>' +
    '<p>Needs Rust 1.95 or newer:</p>' +
    '<p><code>git clone https://github.com/storytold/figcraft.git &amp;&amp; cd figcraft &amp;&amp; cargo run --release -p figcraft</code></p>'
  );
}
function showShortcutsModal(){
  const rows = [
    ['Move tool','V'],['Hand tool','H'],['Frame','F'],['Rectangle','R'],['Ellipse','O'],['Line','L'],['Pen','P'],['Text','T'],['Comment','C'],
    ['Undo','Ctrl+Z'],['Redo','Ctrl+Shift+Z'],['Duplicate','Ctrl+D'],['Delete','Del'],['Group selection','Ctrl+G'],
    ['Nudge','Arrow keys'],['Nudge ×10','Shift+Arrows'],['Zoom in / out','Ctrl + +/-'],['Zoom 100%','Ctrl+0'],['Zoom to fit','Shift+1'],['Zoom to selection','Shift+2'],
    ['Pan canvas','Hold Space / Hand tool'],['Zoom to cursor','Ctrl + Scroll'],['Finish pen path','Enter'],['Cancel pen','Esc'],['Present prototype','▶ top bar'],['Resize keeping ratio','Hold Shift while dragging a corner']
  ];
  let html = '<h2>Keyboard shortcuts</h2><p>Every tool, menu item and gesture in FigCraft runs a command — here are the everyday ones in this web run.</p><div class="sc-grid">';
  rows.forEach(function(r){ html += '<div><span>'+r[0]+'</span><span class="kbd">'+r[1]+'</span></div>'; });
  html += '</div>';
  openModal(html);
}
function showShareModal(){
  const fakeLink = 'https://figcraft.arena/file/' + S.doc.name.toLowerCase().replace(/\s+/g,'-') + '-' + (S.doc.activePageId||'').slice(0,6);
  openModal(
    '<h2>Share “'+esc(S.doc.name)+'”</h2>' +
    '<p>Anyone with this link can open the file. In this Arena run the file is stored in your browser (use <b>File → Download .figcraft.json</b> to move it anywhere).</p>' +
    '<div style="display:flex;gap:8px;margin-top:14px"><input class="text-input" style="flex:1" readonly id="shareLinkInput" value="'+esc(fakeLink)+'">' +
    '<button class="btn primary" id="copyShareBtn" style="flex:0 0 auto">Copy link</button></div>' +
    '<p style="margin-top:14px"><label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="liveToggleChk" '+(S.liveCursors?'checked':'')+'> Live session cursors (simulated collaborators)</label></p>' +
    '<p class="hint">FigCraft upstream also supports real-time co-editing: host the open file from the app or your own server, share the invite link, and edit together with live cursors, selections and cursor chat.</p>'
  );
  const input = document.getElementById('shareLinkInput');
  document.getElementById('copyShareBtn').addEventListener('click', function(){
    input.select();
    if(navigator.clipboard) navigator.clipboard.writeText(input.value);
    toast('Link copied');
  });
  document.getElementById('liveToggleChk').addEventListener('change', function(e){
    S.liveCursors = e.target.checked;
    document.getElementById('toggleLiveBtn').textContent = 'Live cursors: ' + (S.liveCursors?'on':'off');
    renderCanvas();
  });
}

/* ---------------- right panel: Design / Prototype ---------------- */
function renderRightPanel(){
  const host = document.getElementById('rightContent');
  host.innerHTML = '';
  rebuildIndex();
  if(S.mode==='dev'){ renderDevPanel(host); return; }
  const sel = selectedNodes();
  if(!sel.length){ renderPagePanel(host); return; }
  const n = sel[0];
  const protoMode = S.mode==='prototype';

  if(protoMode) renderInteractionsSection(host, n, true);

  /* header / name */
  let sec = sectionEl(null);
  const nameRow = h('div'); nameRow.style.cssText='display:flex;gap:8px;align-items:center';
  const chip = h('span','type-icon '+(TYPE_CLASS[n.type]||'t-frame'), TYPE_GLYPH[n.type]||'F');
  nameRow.appendChild(chip);
  const nameInput = textInput(n.name, function(v){ if(v.trim()){ n.name=v.trim(); pushHistory('Rename'); renderAll(); } });
  nameInput.style.flex='1'; nameRow.appendChild(nameInput);
  sec.appendChild(nameRow);
  if(sel.length>1){
    const hint = h('div','hint','+ '+(sel.length-1)+' more layers selected. Editing applies to the first layer; drag to move all of them together.');
    sec.appendChild(hint);
  }
  const typeHint = h('div','hint', typeLabel(n) + ' · parent: ' + ((parentNode(n)&&parentNode(n).name)||'Page canvas'));
  sec.appendChild(typeHint);
  host.appendChild(sec);

  /* position & size */
  sec = sectionEl('Position & size');
  let g = h('div','grid2');
  g.appendChild(numField('X', n.x, function(v){ n.x=v; commit('Move')(); }));
  g.appendChild(numField('Y', n.y, function(v){ n.y=v; commit('Move')(); }));
  sec.appendChild(g);
  g = h('div','grid2'); g.style.marginTop='8px';
  g.appendChild(numField('W', n.w, function(v){ setNodeSize(n, Math.max(1,v), null); commit('Resize')(); }));
  g.appendChild(numField('H', n.h, function(v){ setNodeSize(n, null, Math.max(1,v)); commit('Resize')(); }));
  sec.appendChild(g);
  /* rotation + opacity */
  const rotRow = h('div','grid2'); rotRow.style.marginTop='8px';
  rotRow.appendChild(numField('°', n.rotation||0, function(v){ n.rotation=v; commit('Rotate')(); }));
  const opWrap = h('div'); opWrap.appendChild(h('span','field-label','Opacity · '+Math.round((n.opacity==null?1:n.opacity)*100)+'%'));
  const opRange = document.createElement('input'); opRange.type='range'; opRange.min='0'; opRange.max='100'; opRange.value=Math.round((n.opacity==null?1:n.opacity)*100);
  opRange.addEventListener('input', function(){ n.opacity = parseInt(opRange.value,10)/100; opWrap.querySelector('.field-label').textContent='Opacity · '+opRange.value+'%'; renderCanvas(); });
  opRange.addEventListener('change', function(){ pushHistory('Opacity'); renderAll(); });
  opWrap.appendChild(opRange);
  rotRow.appendChild(opWrap);
  sec.appendChild(rotRow);
  sec.appendChild(switchRow('Locked', !!n.locked, function(v){ n.locked=v; renderAll(); }));
  host.appendChild(sec);

  /* sizing inside auto-layout parent */
  const par = parentNode(n);
  if(par && par.layout && par.layout.enabled){
    sec = sectionEl('Layout sizing');
    let lab = h('span','field-label','Width'); sec.appendChild(lab);
    sec.appendChild(segControl([{value:'fixed',label:'Fixed'},{value:'hug',label:'Hug'},{value:'fill',label:'Fill'}], n.sizing.h, function(v){ n.sizing.h=v; pushHistory('Sizing'); renderAll(); }));
    lab = h('span','field-label','Height'); lab.style.marginTop='8px'; sec.appendChild(lab);
    sec.appendChild(segControl([{value:'fixed',label:'Fixed'},{value:'hug',label:'Hug'},{value:'fill',label:'Fill'}], n.sizing.v, function(v){ n.sizing.v=v; pushHistory('Sizing'); renderAll(); }));
    host.appendChild(sec);
  }

  /* auto layout */
  if(n.type==='frame'||n.type==='group'){
    sec = sectionEl('Auto layout');
    sec.appendChild(switchRow('Auto layout', !!(n.layout&&n.layout.enabled), function(v){
      n.layout.enabled=v;
      if(v && !(n.children||[]).length){ /* keep */ }
      pushHistory('Auto layout'); renderAll();
    }));
    if(n.layout && n.layout.enabled){
      const L = n.layout;
      sec.appendChild(segControl([
        {value:'vertical',label:'Vertical',title:'Vertical auto layout', html:'<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="2" width="6" height="4"/><rect x="5" y="10" width="6" height="4"/></svg>'},
        {value:'horizontal',label:'Horizontal',title:'Horizontal auto layout', html:'<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="4" height="6"/><rect x="10" y="5" width="4" height="6"/></svg>'}
      ], L.direction, function(v){ L.direction=v; pushHistory('Layout direction'); renderAll(); }, true));
      const plab = h('span','field-label','Padding'); plab.style.marginTop='10px'; sec.appendChild(plab);
      const pg = h('div','grid4');
      [['T',L.padding.t,function(v){L.padding.t=v;}],['R',L.padding.r,function(v){L.padding.r=v;}],['B',L.padding.b,function(v){L.padding.b=v;}],['L',L.padding.l,function(v){L.padding.l=v;}]].forEach(function(f){
        pg.appendChild(numField(f[0], f[1], function(v){ f[2](Math.max(0,v)); pushHistory('Padding'); renderAll(); }));
      });
      sec.appendChild(pg);
      const g2 = h('div','grid2'); g2.style.marginTop='8px';
      g2.appendChild(numField('Gap', L.gap, function(v){ L.gap=Math.max(0,v); pushHistory('Gap'); renderAll(); }));
      const hugWrap = h('div');
      hugWrap.appendChild(h('span','field-label','Self sizing'));
      hugWrap.appendChild(segControl([{value:'fixed',label:'Fixed'},{value:'hug',label:'Hug'}], n.sizing[L.direction==='horizontal'?'h':'v'], function(v){
        if(L.direction==='horizontal') n.sizing.h=v; else n.sizing.v=v;
        pushHistory('Hug sizing'); renderAll();
      }));
      g2.appendChild(hugWrap);
      sec.appendChild(g2);
      const alab = h('span','field-label','Align primary (along direction)'); alab.style.marginTop='10px'; sec.appendChild(alab);
      sec.appendChild(segControl([
        {value:'start',label:'Start',title:'Pack at start'},{value:'center',label:'Centre',title:'Centre'},{value:'end',label:'End',title:'Pack at end'},{value:'space-between',label:'Spread',title:'Space between'}
      ], L.primary, function(v){ L.primary=v; pushHistory('Align'); renderAll(); }));
      const clab = h('span','field-label','Align counter (cross axis)'); clab.style.marginTop='8px'; sec.appendChild(clab);
      sec.appendChild(segControl([
        {value:'start',label:'Start'},{value:'center',label:'Centre'},{value:'end',label:'End'},{value:'stretch',label:'Stretch'}
      ], L.counter, function(v){ L.counter=v; pushHistory('Align'); renderAll(); }));
      if(L.direction==='horizontal' && L.counter==='stretch'){
        /* stretch handled by fill sizing on children counter axis; note */
        sec.appendChild(h('div','hint','Stretch applies to children whose Height sizing is Fill.'));
      }
      const preview = h('div','al-preview');
      const horiz = L.direction==='horizontal';
      const nKids = Math.min(4,(n.children||[]).filter(function(c){return c.visible!==false;}).length||3);
      preview.style.flexDirection = horiz?'row':'column';
      preview.style.alignItems = L.counter==='center'?'center':(L.counter==='end'?'flex-end':'flex-start');
      preview.style.justifyContent = L.primary==='center'?'center':(L.primary==='end'?'flex-end':(L.primary==='space-between'?'space-between':'flex-start'));
      for(let i=0;i<nKids;i++){ const b=h('i'); b.style.width = horiz?'26px':'44px'; b.style.height = horiz?'16px':'10px'; preview.appendChild(b); }
      sec.appendChild(preview);
    } else {
      const hint = h('div','hint','Stack children with padding, gap and alignment. Children can be Hug, Fill or Fixed along the stack.');
      sec.appendChild(hint);
    }
    host.appendChild(sec);
  }

  /* text */
  if(n.type==='text' && n.text){
    sec = sectionEl('Text');
    const ta = document.createElement('textarea'); ta.className='text-input'; ta.rows=3; ta.value=n.text.content;
    ta.addEventListener('change', function(){ n.text.content=ta.value; pushHistory('Edit text'); renderAll(); });
    ta.addEventListener('keydown', function(e){ e.stopPropagation(); });
    sec.appendChild(ta);
    const tLab = h('span','field-label','Font'); tLab.style.marginTop='9px'; sec.appendChild(tLab);
    sec.appendChild(selectEl([
      {value:'Inter',label:'Inter'},{value:'Arial, sans-serif',label:'Arial'},{value:'Georgia, serif',label:'Georgia'},{value:'ui-monospace, monospace',label:'Monospace'}
    ], n.text.fontFamily, function(v){ n.text.fontFamily=v; pushHistory('Font'); renderAll(); }));
    const g3 = h('div','grid3'); g3.style.marginTop='8px';
    g3.appendChild(numField('Size', n.text.fontSize, function(v){ n.text.fontSize=Math.max(1,v); pushHistory('Font size'); renderAll(); }));
    const wWrap = h('div'); wWrap.appendChild(h('span','field-label','Weight'));
    wWrap.appendChild(selectEl([400,500,600,650,700,750,800].map(function(w){return {value:String(w),label:String(w)};}), String(n.text.weight), function(v){ n.text.weight=parseInt(v,10); pushHistory('Font weight'); renderAll(); }));
    g3.appendChild(wWrap);
    g3.appendChild(numField('Line', n.text.lineHeight||1.35, function(v){ n.text.lineHeight=Math.max(0.5,v); pushHistory('Line height'); renderAll(); }, 0.05));
    sec.appendChild(g3);
    const aLab = h('span','field-label','Alignment'); aLab.style.marginTop='9px'; sec.appendChild(aLab);
    sec.appendChild(segControl([
      {value:'left',label:'Left',html:'<svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.6"><path d="M2 4h12M2 8h8M2 12h10"/></svg>'},
      {value:'center',label:'Centre',html:'<svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.6"><path d="M2 4h12M4 8h8M3 12h10"/></svg>'},
      {value:'right',label:'Right',html:'<svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.6"><path d="M2 4h12M6 8h8M4 12h10"/></svg>'}
    ], n.text.align||'left', function(v){ n.text.align=v; pushHistory('Text align'); renderAll(); }, true));
    host.appendChild(sec);
  }

  /* component / instance */
  if(n.type==='instance'){
    const comp = componentOf(n);
    sec = sectionEl('Component');
    if(comp){
      const compTitleEl = h('div',null, comp.name + (comp.kind==='set'?' · component set':' · component'));
      compTitleEl.style.cssText='font-weight:650;margin-bottom:8px';
      sec.appendChild(compTitleEl);
      const axes = Object.keys(comp.axes||{});
      axes.forEach(function(ax){
        const lab = h('span','field-label',ax); lab.style.marginTop='7px'; sec.appendChild(lab);
        sec.appendChild(selectEl(comp.axes[ax].map(function(v){return {value:v,label:v};}), n.variant[ax]||comp.defaults[ax], function(v){
          n.variant[ax]=v;
          const vn = variantNodeOf(n);
          if(vn){ n.w=vn.w; n.h=vn.h; }
          pushHistory('Variant'); renderAll();
        }));
      });
      const olab = h('span','field-label','Text override (Label)'); olab.style.marginTop='9px'; sec.appendChild(olab);
      sec.appendChild(textInput(n.textOverride||'', function(v){ n.textOverride=v; pushHistory('Override'); renderAll(); }, 'Use main component label'));
      const btns = h('div','row-btns'); btns.style.marginTop='10px';
      const editMain = h('button','btn','Edit main component');
      editMain.addEventListener('click', function(){
        let mainId = comp.mainId;
        if(comp.kind==='set'){ const vn = variantNodeOf(n); mainId = vn?vn.id:mainId; const setFrame = vn?parentNode(vn):null; if(setFrame) mainId=setFrame.id; }
        if(mainId){
          const pgId = S.pageOf[mainId];
          if(pgId) S.doc.activePageId = pgId;
          S.selected=[mainId];
          pushHistory('Edit main'); renderAll(); zoomToSelection();
          toast('Editing main component — instances update live');
        }
      });
      const detach = h('button','btn','Detach instance');
      detach.addEventListener('click', function(){ detachInstance(n); });
      btns.appendChild(editMain); btns.appendChild(detach);
      sec.appendChild(btns);
      sec.appendChild(h('div','hint','Overrides on an instance survive edits to the main component. Detaching turns it into a plain frame.'));
    } else {
      sec.appendChild(h('div','hint','This instance points at a missing component.'));
    }
    host.appendChild(sec);
  }

  /* fill */
  sec = sectionEl(n.type==='text' ? 'Text fill' : 'Fill');
  sec.appendChild(fillKindSeg(n, n.type==='text'));
  if(n.type==='text'){
    const tfWrap = h('div'); tfWrap.style.marginTop='8px';
    if(n.textFill.kind==='var'){
      tfWrap.appendChild(variableSelect(n.textFill.var, function(v){ if(v){ n.textFill=TFV(v); pushHistory('Text variable'); renderAll(); } }));
    } else {
      tfWrap.appendChild(colorControls(n.textFill, function(f){ n.textFill=f; pushHistory('Text colour'); renderAll(); }, false));
    }
    sec.appendChild(tfWrap);
  } else {
    const fWrap = h('div'); fWrap.style.marginTop='8px';
    if(n.fill.kind==='var'){
      fWrap.appendChild(variableSelect(n.fill.var, function(v){ if(v){ n.fill=FV(v); pushHistory('Fill variable'); renderAll(); } }));
    } else if(n.fill.kind!=='none') {
      fWrap.appendChild(colorControls(n.fill, function(f){ n.fill=f; pushHistory('Fill'); renderAll(); }));
    } else {
      fWrap.appendChild(h('div','hint','No fill. Choose Colour, Variable or Gradient above.'));
    }
    sec.appendChild(fWrap);
  }
  host.appendChild(sec);

  /* stroke */
  if(n.type!=='text'){
    sec = sectionEl('Stroke');
    sec.appendChild(switchRow('Stroke', !!(n.stroke&&n.stroke.on), function(v){ n.stroke.on=v; pushHistory('Stroke'); renderAll(); }));
    if(n.stroke && n.stroke.on){
      const swrap = h('div'); swrap.style.marginTop='8px';
      swrap.appendChild(colorControls({kind:'solid',color:n.stroke.color,var:''}, function(f){ n.stroke.color=f.color; pushHistory('Stroke colour'); renderAll(); }, false));
      const gw = h('div','grid2'); gw.style.marginTop='8px';
      gw.appendChild(numField('Width', n.stroke.width, function(v){ n.stroke.width=Math.max(0.5,v); pushHistory('Stroke width'); renderAll(); }, 0.5));
      sec.appendChild(gw);
    }
    host.appendChild(sec);
  }

  /* corners */
  sec = sectionEl('Corner radius');
  const cRow = h('div','grid2');
  const cWrap = h('div');
  cWrap.appendChild(h('span','field-label','All corners · '+Math.round(n.corners.tl)+'px'));
  const cRange = document.createElement('input'); cRange.type='range'; cRange.min='0'; cRange.max=String(Math.max(10,Math.floor(Math.max(n.w,n.h)/2))); cRange.value=Math.round(n.corners.tl);
  cRange.addEventListener('input', function(){
    const v=parseInt(cRange.value,10);
    n.corners={tl:v,tr:v,br:v,bl:v};
    cWrap.querySelector('.field-label').textContent='All corners · '+v+'px';
    renderCanvas();
  });
  cRange.addEventListener('change', function(){ pushHistory('Corner radius'); renderAll(); });
  cWrap.appendChild(cRange);
  cRow.appendChild(cWrap);
  cRow.appendChild(numField('Radius', n.corners.tl, function(v){ const vv=Math.max(0,v); n.corners={tl:vv,tr:vv,br:vv,bl:vv}; pushHistory('Corner radius'); renderAll(); }));
  sec.appendChild(cRow);
  const cg = h('div','grid4'); cg.style.marginTop='7px';
  [['TL','tl'],['TR','tr'],['BR','br'],['BL','bl']].forEach(function(pair){
    cg.appendChild(numField(pair[0], n.corners[pair[1]], function(v){ n.corners[pair[1]]=Math.max(0,v); pushHistory('Corner radius'); renderAll(); }));
  });
  sec.appendChild(cg);
  host.appendChild(sec);

  /* effects + clip */
  sec = sectionEl('Effects');
  sec.appendChild(switchRow('Drop shadow', !!(n.shadow&&n.shadow.on), function(v){ n.shadow.on=v; pushHistory('Shadow'); renderAll(); }));
  if(n.shadow && n.shadow.on){
    const sg = h('div','grid3'); sg.style.marginTop='8px';
    sg.appendChild(numField('X', n.shadow.x, function(v){ n.shadow.x=v; pushHistory('Shadow'); renderAll(); }));
    sg.appendChild(numField('Y', n.shadow.y, function(v){ n.shadow.y=v; pushHistory('Shadow'); renderAll(); }));
    sg.appendChild(numField('Blur', n.shadow.blur, function(v){ n.shadow.blur=Math.max(0,v); pushHistory('Shadow'); renderAll(); }));
    sec.appendChild(sg);
    const sc = h('div'); sc.style.marginTop='8px';
    sc.appendChild(textInput(n.shadow.color, function(v){ n.shadow.color=v; pushHistory('Shadow colour'); renderAll(); }, 'rgba(0,0,0,0.16)'));
    sec.appendChild(sc);
  }
  if(n.type==='frame'||n.type==='group') sec.appendChild(switchRow('Clip content', !!n.clip, function(v){ n.clip=v; pushHistory('Clip'); renderAll(); }));
  host.appendChild(sec);

  if(!protoMode) renderInteractionsSection(host, n, false);

  /* export */
  sec = sectionEl('Export');
  const eb = h('div','row-btns');
  const bSvg = h('button','btn','Export SVG'); bSvg.addEventListener('click', function(){ exportSVGForNode(n); });
  const bCss = h('button','btn primary','Copy CSS'); bCss.addEventListener('click', function(){ copyText(cssForNode(n)); toast('CSS copied'); });
  eb.appendChild(bSvg); eb.appendChild(bCss);
  sec.appendChild(eb);
  sec.appendChild(h('div','hint','SVG exports the selected layer (variables resolved to the current '+S.doc.themeMode+' mode).'));
  host.appendChild(sec);
}
function typeLabel(n){
  return {frame:'Frame',rect:'Rectangle',ellipse:'Ellipse',text:'Text',path:'Vector path',line:'Line',instance:'Component instance',group:'Group'}[n.type]||n.type;
}
function setNodeSize(n, w, h){
  if(w!=null && h!=null){ n.w=w; n.h=h; return; }
  if(w!=null){
    if(S.lockAspect && n.h>0){ const r=n.h/n.w; n.w=w; n.h=Math.max(1,Math.round(w*r)); }
    else n.w=w;
  }
  if(h!=null){
    if(S.lockAspect && n.w>0){ const r=n.w/n.h; n.h=h; n.w=Math.max(1,Math.round(h*r)); }
    else n.h=h;
  }
}
function frameTargets(){
  const out=[];
  S.doc.pages.forEach(function(p){
    (p.roots||[]).forEach(function(r){ if(r.type==='frame') out.push({value:r.id,label:p.name+' / '+r.name}); });
  });
  return out;
}
function renderInteractionsSection(host, n, prominent){
  const sec = sectionEl(prominent?'Prototype interactions':'Interactions');
  if(prominent){
    const hint = h('div','hint','Wire this layer to navigate between frames. Connections are drawn on the canvas; press ▶ Present to try the flow.');
    sec.appendChild(hint);
  }
  (n.interactions||[]).forEach(function(ix){
    const card = h('div','interaction-card');
    const head = h('div','ic-head');
    head.appendChild(h('span',null, ix.trigger==='click'?'On click':(ix.trigger==='hover'?'On hover':'While hovering')));
    const del = h('button','del','×'); del.title='Delete interaction';
    del.addEventListener('click', function(){ n.interactions = n.interactions.filter(function(x){return x.id!==ix.id;}); pushHistory('Delete interaction'); renderAll(); });
    head.appendChild(del);
    card.appendChild(head);
    const g1 = h('div','grid2');
    const trig = h('div'); trig.appendChild(h('span','field-label','Trigger'));
    trig.appendChild(selectEl([{value:'click',label:'On click'},{value:'hover',label:'On hover'},{value:'whileHover',label:'While hovering'}], ix.trigger, function(v){ ix.trigger=v; pushHistory('Interaction'); renderAll(); }));
    g1.appendChild(trig);
    const act = h('div'); act.appendChild(h('span','field-label','Action'));
    act.appendChild(selectEl([{value:'navigate',label:'Navigate to'},{value:'back',label:'Back'},{value:'none',label:'None'}], ix.action, function(v){ ix.action=v; pushHistory('Interaction'); renderAll(); }));
    g1.appendChild(act);
    card.appendChild(g1);
    if(ix.action==='navigate'){
      const lab = h('span','field-label','Destination'); lab.style.marginTop='8px'; card.appendChild(lab);
      card.appendChild(selectEl(frameTargets(), ix.targetId||'', function(v){ ix.targetId=v; pushHistory('Interaction target'); renderAll(); }));
      const g2 = h('div','grid2'); g2.style.marginTop='8px';
      const tr = h('div'); tr.appendChild(h('span','field-label','Transition'));
      tr.appendChild(selectEl([{value:'dissolve',label:'Dissolve'},{value:'smart',label:'Smart animate'},{value:'move-in',label:'Move in'}], ix.transition, function(v){ ix.transition=v; pushHistory('Transition'); renderAll(); }));
      g2.appendChild(tr);
      g2.appendChild(numField('ms', ix.duration||350, function(v){ ix.duration=Math.max(0,v); pushHistory('Duration'); renderAll(); }));
      card.appendChild(g2);
    }
    sec.appendChild(card);
  });
  const add = h('button','add-btn','+ Add interaction');
  add.addEventListener('click', function(){
    const targets = frameTargets().filter(function(t){ return t.value!==n.id; });
    n.interactions = n.interactions||[];
    n.interactions.push({id:uid('ix'), trigger:'click', action:'navigate', targetId: targets.length?targets[0].value:'', transition:'dissolve', duration:350});
    pushHistory('Add interaction'); renderAll();
    if(S.mode!=='prototype'){ /* stay in design; user can switch tab */ }
  });
  sec.appendChild(add);
  host.appendChild(sec);
}
function detachInstance(n){
  const variant = variantNodeOf(n); if(!variant) { toast('Nothing to detach'); return; }
  const clone = JSON.parse(JSON.stringify(variant));
  (function reid(nodeObj){
    nodeObj.id = uid('n');
    (nodeObj.children||[]).forEach(reid);
  })(clone);
  clone.name = n.name + ' (detached)';
  clone.x = n.x; clone.y = n.y; clone.w = n.w; clone.h = n.h;
  clone.interactions = JSON.parse(JSON.stringify(n.interactions||[]));
  clone.componentId=''; clone.variant={};
  const par = parentNode(n);
  if(par){
    const idx = par.children.indexOf(n);
    par.children.splice(idx,1,clone);
  } else {
    const page = S.doc.pages.find(function(p){ return (p.roots||[]).indexOf(n)!==-1; });
    if(page){ const idx=page.roots.indexOf(n); page.roots.splice(idx,1,clone); }
  }
  S.selected=[clone.id];
  pushHistory('Detach instance'); renderAll();
  toast('Instance detached into a plain frame');
}

/* ---------------- page / empty panel ---------------- */
function renderPagePanel(host){
  const page = activePage();
  let sec = sectionEl('Page');
  const nameLab = h('span','field-label','Page name'); sec.appendChild(nameLab);
  sec.appendChild(textInput(page.name, function(v){ if(v.trim()){ page.name=v.trim(); pushHistory('Rename page'); renderAll(); } }));
  sec.appendChild(h('div','hint', (page.roots||[]).length+' top-level frames · '+countAllNodes()+' layers total'));
  host.appendChild(sec);

  sec = sectionEl('Page background');
  sec.appendChild(segControl([{value:'var',label:'Variable'},{value:'solid',label:'Colour'}], page.background.kind==='var'?'var':'solid', function(v){
    page.background = v==='var' ? FV(page.background.var||'bg') : FS(toHex6(resolveFillFlat(page.background)));
    pushHistory('Page background'); renderAll();
  }));
  const bw = h('div'); bw.style.marginTop='8px';
  if(page.background.kind==='var'){
    bw.appendChild(variableSelect(page.background.var, function(v){ if(v){ page.background=FV(v); pushHistory('Page background'); renderAll(); } }));
  } else {
    bw.appendChild(colorControls(page.background, function(f){ page.background=f; pushHistory('Page background'); renderAll(); }, false));
  }
  sec.appendChild(bw);
  host.appendChild(sec);

  sec = sectionEl('Theme variable mode');
  sec.appendChild(segControl([{value:'Light',label:'☀ Light'},{value:'Dark',label:'🌙 Dark'.replace('🌙 ','☾ ')}], S.doc.themeMode, function(v){
    S.doc.themeMode=v; pushHistory('Theme mode'); renderAll(); toast('Theme mode: '+v);
  }));
  sec.appendChild(h('div','hint','Layers filled with variables (bg, surface, text, primary…) recolour instantly — try it with the Ridgeline screens.'));
  host.appendChild(sec);

  sec = sectionEl('Getting started');
  const tips = [
    'Press F and drag on the canvas to draw a frame, R for a rectangle, T for text.',
    'Select a frame, turn on Auto layout, then drag children to reorder them.',
    'Open Assets (bottom-left panel tab) to insert Button & TrailCard instances.',
    'Switch to Prototype and press ▶ to click through the Ridgeline flow.',
    'Switch to Dev Mode to inspect measurements and copy CSS / React.',
    'Everything autosaves to this browser. File → Download saves a portable .figcraft.json.'
  ];
  tips.forEach(function(t){
    const p = h('div',null,'•  '+t); p.style.cssText='color:var(--text-dim);line-height:1.55;margin-bottom:5px'; sec.appendChild(p);
  });
  host.appendChild(sec);
}
function countAllNodes(){
  let c=0;
  (function walk(n){ c++; (n.children||[]).forEach(walk); })(activePage());
  function dummy(){}
  /* count page roots properly */
  c=0;
  function w2(n){ c++; (n.children||[]).forEach(w2); }
  (activePage().roots||[]).forEach(w2);
  return c;
}

/* ---------------- Dev Mode panel ---------------- */
function renderDevPanel(host){
  const sel = selectedNodes();
  const n = sel[0] || null;
  let sec = sectionEl('Dev Mode');
  if(!n){
    sec.appendChild(h('div',null,'Select a layer to inspect its measurements and generated code.').style.cssText='color:var(--text-dim);line-height:1.6');
    sec.appendChild(h('div','hint','Tip: in Dev Mode, hover frames to see their bounds and spacing helpers.'));
    host.appendChild(sec);
    renderPagePanelSectionsOnly(host);
    return;
  }
  const badge = h('span','dev-badge','✓ Ready for dev');
  const head = h('div'); head.style.cssText='display:flex;align-items:center;gap:9px;margin-bottom:4px';
  head.appendChild(h('span','type-icon '+(TYPE_CLASS[n.type]||'t-frame'), TYPE_GLYPH[n.type]||'F'));
  const title = h('div'); title.style.cssText='flex:1;min-width:0';
  title.appendChild(h('div',null,n.name)).style.cssText='font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  title.appendChild(h('div',null,typeLabel(n))).style.cssText='color:var(--text-faint);font-size:11px';
  head.appendChild(title); head.appendChild(badge);
  sec.appendChild(head);
  host.appendChild(sec);

  /* measurements */
  sec = sectionEl('Measurements');
  const wr = worldRect(n);
  const rows = [
    ['Position', Math.round(wr.x)+', '+Math.round(wr.y)],
    ['Size', Math.round(n.w)+' × '+Math.round(n.h)+' px'],
    ['Rotation', (n.rotation||0)+'°'],
    ['Parent', (parentNode(n)&&parentNode(n).name)||'Page']
  ];
  if(n.type==='frame' && n.layout && n.layout.enabled){
    const p=n.layout.padding;
    rows.push(['Padding', p.t+' / '+p.r+' / '+p.b+' / '+p.l]);
    rows.push(['Gap', n.layout.gap+'px']);
    rows.push(['Direction', n.layout.direction]);
  }
  if(n.type==='text' && n.text) rows.push(['Font', n.text.fontFamily+' · '+n.text.weight+' · '+n.text.fontSize+'px']);
  rows.forEach(function(r){
    const row = h('div','inspect-row'); row.appendChild(h('span',null,r[0])); row.appendChild(h('b',null,r[1])); sec.appendChild(row);
  });
  const chips = h('div'); chips.style.marginTop='9px';
  chips.appendChild(h('span','measure-chip','W '+Math.round(n.w)));
  chips.appendChild(h('span','measure-chip','H '+Math.round(n.h)));
  if(n.corners && n.corners.tl) chips.appendChild(h('span','measure-chip','Radius '+n.corners.tl));
  const par = parentNode(n);
  if(par && par.layout && par.layout.enabled) chips.appendChild(h('span','measure-chip','AL gap '+par.layout.gap));
  if(par){
    const sibs = (par.children||[]).filter(function(c){return c.id!==n.id && c.visible!==false;});
    if(sibs.length){
      let best=null;
      sibs.forEach(function(s){
        const dx = Math.max(0, Math.max(s.x-(n.x+n.w), n.x-(s.x+s.w)));
        const dy = Math.max(0, Math.max(s.y-(n.y+n.h), n.y-(s.y+s.h)));
        const d = Math.hypot(dx,dy);
        if(best==null||d<best) best=d;
      });
      if(best!=null) chips.appendChild(h('span','measure-chip','Nearest '+Math.round(best)+'px'));
    }
  }
  sec.appendChild(chips);
  host.appendChild(sec);

  /* code */
  sec = sectionEl('Code');
  const tabs = [{value:'css',label:'CSS'},{value:'react',label:'React'},{value:'html',label:'HTML'},{value:'swift',label:'SwiftUI'}];
  sec.appendChild(segControl(tabs, S.devTab||'css', function(v){ S.devTab=v; renderRightPanel(); }));
  const code = S.devTab==='react' ? reactForNode(n) : S.devTab==='html' ? htmlForNode(n) : S.devTab==='swift' ? swiftForNode(n) : cssForNode(n);
  const box = h('div','code-box'); box.style.marginTop='10px'; box.textContent = code;
  sec.appendChild(box);
  const bRow = h('div','row-btns'); bRow.style.marginTop='9px';
  const copyBtn = h('button','btn primary','Copy code');
  copyBtn.addEventListener('click', function(){ copyText(code); toast('Code copied'); });
  const dlBtn = h('button','btn','Download .css');
  dlBtn.addEventListener('click', function(){
    const ext = S.devTab==='react'?'jsx':S.devTab==='html'?'html':S.devTab==='swift'?'swift':'css';
    downloadBlob(code, kebab(n.name)+'.'+ext, 'text/plain');
  });
  bRow.appendChild(copyBtn); bRow.appendChild(dlBtn);
  sec.appendChild(bRow);
  host.appendChild(sec);

  /* annotation */
  sec = sectionEl('Annotation');
  const ta = document.createElement('textarea'); ta.className='text-input'; ta.rows=2;
  ta.placeholder='Add a dev annotation… (saved with the layer)';
  ta.value = n.devNote||'';
  ta.addEventListener('change', function(){ n.devNote=ta.value; pushHistory('Annotation'); renderAll(); toast('Annotation saved'); });
  ta.addEventListener('keydown', function(e){ e.stopPropagation(); });
  sec.appendChild(ta);
  host.appendChild(sec);

  sec = sectionEl('Export');
  const eb = h('div','row-btns');
  const bs = h('button','btn','Export SVG'); bs.addEventListener('click', function(){ exportSVGForNode(n); });
  const bc = h('button','btn primary','Copy CSS'); bc.addEventListener('click', function(){ copyText(cssForNode(n)); toast('CSS copied'); });
  eb.appendChild(bs); eb.appendChild(bc);
  sec.appendChild(eb);
  host.appendChild(sec);
}
function renderPagePanelSectionsOnly(host){
  /* small theme switcher also in dev mode when nothing selected */
  const sec = sectionEl('Theme');
  sec.appendChild(segControl([{value:'Light',label:'Light'},{value:'Dark',label:'Dark'}], S.doc.themeMode, function(v){
    S.doc.themeMode=v; pushHistory('Theme mode'); renderAll();
  }));
  host.appendChild(sec);
}
