/* FigCraft web — document model factories + seed document ("Ridgeline").
   Node shape:
   { id,type,name,x,y,w,h,rotation,opacity,visible,locked,expanded,children,
     fill:{kind:'none'|'solid'|'var'|'gradient',color,var,from,to,angle},
     stroke:{on,color,width}, corners:{tl,tr,br,bl}, shadow:{on,x,y,blur,color},
     clip, layout:{enabled,direction,padding,gap,primary,counter},
     sizing:{h:'fixed'|'hug'|'fill', v:'fixed'|'hug'|'fill'},
     text:{content,fontSize,weight,fontFamily,align,lineHeight},
     textFill:{kind:'solid'|'var',color,var},
     points:[{x,y}], closed, interactions:[{id,trigger,action,targetId,transition,duration}],
     componentId, variant:{}, textOverride }
*/
let _uidN = 0;
function uid(prefix){ _uidN++; return (prefix||'n') + '-' + Date.now().toString(36).slice(-4) + _uidN.toString(36) + Math.random().toString(36).slice(2,6); }
function FV(v){ return {kind:'var', color:'#888888', var:v, from:'#12735A', to:'#2E9E77', angle:135}; }
function FS(c){ return {kind:'solid', color:c, var:'', from:c, to:c, angle:135}; }
function FG(a,b,angle){ return {kind:'gradient', color:a, var:'', from:a, to:b||a, angle:(angle==null?135:angle)}; }
function FN(){ return {kind:'none', color:'transparent', var:'', from:'transparent', to:'transparent', angle:135}; }
function TFV(v){ return {kind:'var', color:'#111111', var:v}; }
function TFS(c){ return {kind:'solid', color:c, var:''}; }

function baseNode(type, name, w, h){
  return {
    id: uid(type==='frame'?'f':type[0]||'n'), type:type, name:name,
    x:0, y:0, w:w||100, h:h||100, rotation:0, opacity:1,
    visible:true, locked:false, expanded:true,
    fill: FN(), stroke:{on:false, color:'#111827', width:1},
    corners:{tl:0,tr:0,br:0,bl:0},
    shadow:{on:false, x:0, y:4, blur:12, color:'rgba(16,24,20,0.16)'},
    clip:false, children:[],
    layout:{enabled:false, direction:'vertical', padding:{t:0,r:0,b:0,l:0}, gap:12, primary:'start', counter:'start'},
    sizing:{h:'fixed', v:'fixed'},
    text:null, textFill: TFS('#111827'),
    points:null, closed:false,
    interactions:[], componentId:'', variant:{}, textOverride:''
  };
}
function node(type, name, w, h, opts){
  const n = baseNode(type, name, w, h);
  if(opts) Object.assign(n, opts);
  if(opts && opts.corner!=null){ n.corners = {tl:opts.corner,tr:opts.corner,br:opts.corner,bl:opts.corner}; }
  return n;
}
function AL(dir, pad, gap, primary, counter){
  const p = (typeof pad==='number') ? {t:pad,r:pad,b:pad,l:pad} : pad;
  return {enabled:true, direction:dir||'vertical', padding:p, gap:(gap==null?12:gap), primary:primary||'start', counter:counter||'start'};
}
function put(parent, child, x, y){ child.x=x||0; child.y=y||0; parent.children.push(child); return child; }

function mkText(name, content, w, h, fontSize, weight, fill){
  const n = node('text', name, w, h||Math.round(fontSize*1.4));
  n.text = {content:content, fontSize:fontSize||14, weight:weight||400, fontFamily:'Inter', align:'left', lineHeight:1.35};
  n.textFill = fill || TFV('text');
  n.sizing = {h:'fixed', v:'hug'};
  return n;
}
function mkPath(name, points, color, width, closed){
  const xs = points.map(p=>p.x), ys = points.map(p=>p.y);
  const minX = Math.min.apply(null,xs), minY = Math.min.apply(null,ys);
  const n = node('path', name, Math.max(2,Math.max.apply(null,xs)-minX), Math.max(2,Math.max.apply(null,ys)-minY));
  n.points = points.map(p=>({x:p.x-minX, y:p.y-minY}));
  n.closed = !!closed;
  n.stroke = {on:true, color:color||'#12735A', width:width||2};
  n.fill = closed ? FS(color) : FN();
  n._offX = minX; n._offY = minY;
  return n;
}
function mountainPath(w,h,color,width,closed){
  const pts = [{x:0,y:h},{x:w*0.22,y:h*0.45},{x:w*0.38,y:h*0.68},{x:w*0.55,y:h*0.18},{x:w*0.72,y:h*0.55},{x:w*0.86,y:h*0.4},{x:w,y:h}];
  if(closed) pts.push({x:w,y:h},{x:0,y:h});
  return mkPath('Mountains', pts, color, width||2, closed);
}
function interaction(targetId, transition){
  return {id: uid('ix'), trigger:'click', action:'navigate', targetId:targetId||'', transition:transition||'dissolve', duration:350};
}

/* ---------------- Seed document ---------------- */
function buildSeedDocument(){
  const BG = FV('bg'), SURF = FV('surface'), CARD = FV('card'), MUT = TFV('muted'), TXT = TFV('text');

  function statusBar(){
    const f = node('frame','Status bar',390,44,{fill:FN(), layout:AL('horizontal',{t:0,r:24,b:0,l:24},0,'space-between','center')});
    put(f, mkText('Time','9:41',44,18,13,650,TXT));
    const right = mkText('Signal','5G  ▂▄▆',60,16,11,650,TXT); right.text.align='right'; put(f,right);
    return f;
  }
  function bottomNav(activeIdx){
    const f = node('frame','Bottom nav',358,64,{fill:FV('nav'), corner:24, stroke:{on:true,color:'#E3E7E2',width:1}, layout:AL('horizontal',{t:8,r:20,b:8,l:20},0,'space-between','center'), shadow:{on:true,x:0,y:8,blur:24,color:'rgba(16,24,20,0.10)'}});
    const items = [['⌂','Home'],['◎','Explore'],['♡','Saved'],['◯','Profile']];
    items.forEach(function(it,i){
      const cell = node('frame', it[1]+' tab', 62, 44, {fill:FN(), layout:AL('vertical',0,1,'center','center')});
      const a = (i===activeIdx);
      put(cell, mkText('Icon', it[0], 28, 20, 17, a?700:400, a?TFV('primary'):MUT));
      cell.children[0].text.align='center';
      const lb = mkText('Label', it[1], 52, 14, 10, a?650:500, a?TFV('primary'):MUT); lb.text.align='center'; put(cell,lb);
      put(f, cell);
    });
    return f;
  }
  function thumb(w,h,from,to,sunColor){
    const t = node('frame','Thumbnail',w,h,{fill:FG(from,to,120), corner:14, clip:true});
    put(t, mountainPath(w,h,'rgba(255,255,255,0.85)',2.5,true), 0, h*0.35);
    const sun = node('ellipse','Sun',Math.round(w*0.22),Math.round(w*0.22),{fill:FS(sunColor||'#F6C453')});
    put(t, sun, w*0.66, h*0.14);
    return t;
  }
  function trailRow(name, meta, rating, from, to){
    const r = node('frame', name, 342, 92, {fill:CARD, corner:18, stroke:{on:true,color:'#E3E7E2',width:1}, layout:AL('horizontal',{t:10,r:12,b:10,l:10},12,'start','center')});
    put(r, thumb(72,72,from,to));
    const col = node('frame','Texts',196,48,{fill:FN(), layout:AL('vertical',0,3,'start','start')});
    const t1 = mkText('Name', name, 196, 20, 15, 650, TXT); put(col,t1);
    put(col, mkText('Meta', meta, 196, 16, 12, 400, MUT));
    const rt = mkText('Rating', rating, 196, 16, 12, 600, TFV('accent')); put(col,rt);
    put(r,col);
    const ch = mkText('Chevron','›',16,24,20,600,MUT); ch.text.align='center'; put(r,ch);
    return r;
  }

  /* --- Components (built first so ids can be referenced) --- */
  const buttonVariants = {};
  function buttonVariant(style, state){
    const isP = style==='Primary', isS = style==='Secondary';
    let fill, txtFill, stroke = {on:false,color:'#111827',width:1};
    if(isP){ fill = state==='Hover' ? FS('#0B5C47') : FV('primary'); txtFill = TFV('onPrimary'); }
    else if(isS){ fill = state==='Hover' ? FV('chip') : FV('surface2'); txtFill = TXT; if(state==='Hover') stroke={on:true,color:'#CBD5CE',width:1}; }
    else { fill = state==='Hover' ? FV('surface') : FN(); txtFill = TFV('primary'); }
    const f = node('frame','Button/'+style+'/'+state,150,44,{fill:fill, corner:12, stroke:stroke, layout:AL('horizontal',0,0,'center','center'), shadow:(isP&&state==='Hover')?{on:true,x:0,y:6,blur:16,color:'rgba(18,115,90,0.35)'}:{on:false,x:0,y:4,blur:12,color:'rgba(0,0,0,0.16)'}});
    const lb = mkText('Label','Get started',110,19,14,650,txtFill); lb.text.align='center'; lb.sizing={h:'hug',v:'hug'}; put(f,lb);
    return f;
  }
  const btnSet = node('frame','Button / Component set',520,166,{fill:FV('surface'), corner:16, stroke:{on:true,color:'#E3E7E2',width:1}});
  put(btnSet, mkText('Set title','Button — Style × State',300,18,13,700,TXT), 20, 14);
  const stylesList = ['Primary','Secondary','Ghost'], statesList = ['Default','Hover'];
  stylesList.forEach(function(st,si){
    statesList.forEach(function(sv,vi){
      const v = buttonVariant(st,sv);
      buttonVariants[st+'/'+sv] = v.id;
      put(btnSet, v, 20 + si*162, 44 + vi*58);
    });
  });
  put(btnSet, mkText('Axis note','Style →  ·  State ↓',160,14,10.5,500,MUT), 20, 144);

  const tcMain = node('frame','TrailCard / Main',342,112,{fill:CARD, corner:18, stroke:{on:true,color:'#E3E7E2',width:1}, layout:AL('horizontal',{t:12,r:14,b:12,l:12},12,'start','center'), shadow:{on:true,x:0,y:8,blur:20,color:'rgba(16,24,20,0.08)'}});
  put(tcMain, thumb(88,88,'#12735A','#57B98A','#F6C453'));
  const tcCol = node('frame','Texts',188,56,{fill:FN(), layout:AL('vertical',0,3,'start','start')});
  put(tcCol, mkText('Name','Eagle Ridge Loop',188,21,16,650,TXT));
  put(tcCol, mkText('Meta','Cascade Range · 12.4 mi loop',188,16,12,400,MUT));
  put(tcCol, mkText('Rating','★ 4.9 (312 reviews)',188,16,12,600,TFV('accent')));
  put(tcMain, tcCol);
  const tcCh = mkText('Chevron','›',16,24,20,600,MUT); tcCh.text.align='center'; put(tcMain,tcCh);

  const compInfo = mkText('About components','This page holds the main components. Instances on the Screens page reference them: edit a main here (or switch its variant on the instance) and every instance updates.',560,52,12.5,400,MUT);
  compInfo.text.lineHeight = 1.5;
  const compTitle = mkText('Components','Components',300,26,20,750,TXT);
  put(compTitle, compInfo, 0, 0); /* placeholder replaced below */
  compTitle.children = [];

  /* --- Screen 1: Home --- */
  const home = node('frame','Home / Featured',390,844,{fill:BG, corner:48, clip:true, stroke:{on:true,color:'#D8DDD8',width:1}, shadow:{on:true,x:0,y:18,blur:48,color:'rgba(0,0,0,0.22)'}});
  put(home, statusBar(), 0, 0);
  const hdr = node('frame','Header',300,72,{fill:FN(), layout:AL('vertical',0,2,'start','start')});
  put(hdr, mkText('Title','Ridgeline',260,36,28,750,TXT));
  put(hdr, mkText('Subtitle','Find your next trail',240,20,14,400,MUT));
  put(home, hdr, 24, 54);
  const avatar = node('ellipse','Avatar',44,44,{fill:FG('#12735A','#57B98A',135)});
  const avT = mkText('Initials','A',44,18,14,700,TFS('#FFFFFF')); avT.text.align='center'; put(avatar, avT, 0, 13);
  put(home, avatar, 322, 66);
  const search = node('frame','Search',342,48,{fill:FV('search'), corner:24, layout:AL('horizontal',{t:0,r:16,b:0,l:16},8,'start','center')});
  put(search, mkText('Icon','⌕',20,22,17,600,MUT));
  put(search, mkText('Placeholder','Search trails, parks, peaks…',260,19,13.5,400,MUT));
  put(home, search, 24, 140);
  const secRow = node('frame','Section row',342,24,{fill:FN(), layout:AL('horizontal',0,0,'space-between','center')});
  put(secRow, mkText('Section','Featured trail',180,22,17,700,TXT));
  const seeAll = mkText('See all','See all',60,19,13,650,TFV('primary')); seeAll.text.align='right'; put(secRow,seeAll);
  put(home, secRow, 24, 204);

  /* --- Screen 2: Trail Detail (created before instance so interaction can point to it) --- */
  const detail = node('frame','Trail Detail',390,844,{fill:BG, corner:48, clip:true, stroke:{on:true,color:'#D8DDD8',width:1}, shadow:{on:true,x:0,y:18,blur:48,color:'rgba(0,0,0,0.22)'}});
  const hero = node('frame','Hero',390,352,{fill:FG('#0C5B47','#3FAe82'.toUpperCase(),135), corner:0});
  hero.fill = {kind:'gradient', color:'#0C5B47', var:'hero1', from:'#0C5B47', to:'#2E9E77', angle:135};
  /* gradient using variables: store var names in from/toVar via fill.varFrom/varTo */
  hero.fill.varFrom = 'hero1'; hero.fill.varTo = 'hero2';
  const mtn = mountainPath(390,352,'rgba(255,255,255,0.5)',3,true); put(hero, mtn, 0, 120);
  const mtn2 = mountainPath(390,352,'rgba(6,40,30,0.35)',3,true); mtn2.scaleY = 1; put(hero, mtn2, 0, 185);
  const sun = node('ellipse','Sun',64,64,{fill:FS('#F6C453')}); put(hero, sun, 292, 54);
  const backBtn = node('ellipse','Back button',38,38,{fill:FS('rgba(255,255,255,0.92)')});
  const backT = mkText('Glyph','‹',38,26,22,700,TFS('#14201B')); backT.text.align='center'; put(backBtn, backT, 0, 6);
  put(hero, backBtn, 20, 54);
  const heartBtn = node('ellipse','Save button',38,38,{fill:FS('rgba(255,255,255,0.92)')});
  const heartT = mkText('Glyph','♡',38,24,17,600,TFS('#14201B')); heartT.text.align='center'; put(heartBtn, heartT, 0, 7);
  put(hero, heartBtn, 332, 54);
  hero.corners = {tl:0,tr:0,br:28,bl:28};
  put(detail, hero, 0, 0);
  put(detail, mkText('Category','CASCADE RANGE · DAY HIKE',300,15,11,700,TFV('accent')), 24, 376);
  put(detail, mkText('Title','Eagle Ridge Loop',342,34,26,750,TXT), 24, 396);
  const stats = node('frame','Stats',342,66,{fill:FV('surface'), corner:16, layout:AL('horizontal',{t:10,r:12,b:10,l:12},8,'space-between','center')});
  [['12.4 mi','Distance'],['2,140 ft','Elevation gain'],['4.9 ★','Rating']].forEach(function(s){
    const c = node('frame', s[1], 92, 42, {fill:FN(), layout:AL('vertical',0,1,'center','center')});
    const v = mkText('Value', s[0], 92, 19, 15, 700, TXT); v.text.align='center'; put(c,v);
    const l = mkText('Label', s[1], 92, 14, 10.5, 500, MUT); l.text.align='center'; put(c,l);
    put(stats,c);
  });
  put(detail, stats, 24, 442);
  const desc = mkText('Description','A steady climb through pine forest to an open ridge with views of the volcano chain, a waterfall at mile three, and plenty of shade. Snow-free from June to October.',342,66,13.5,400,MUT);
  desc.text.lineHeight = 1.55; put(detail, desc, 24, 524);
  const elev = node('frame','Elevation',342,96,{fill:FV('surface'), corner:16, layout:AL('vertical',{t:12,r:14,b:12,l:14},8,'start','start')});
  put(elev, mkText('Label','Elevation profile',200,17,12.5,650,TXT));
  const bars = node('frame','Bars',314,42,{fill:FN(), layout:AL('horizontal',0,4,'start','end')});
  [12,18,22,16,28,34,26,38,30,42].forEach(function(hh,i){
    put(bars, node('rect','Bar '+(i+1), 24, hh, {fill: i===9?FV('accent'):FV('primary'), corner:4}));
  });
  put(elev, bars);
  put(detail, elev, 24, 606);
  const cta = node('instance','Button / Save trail',342,54,{componentId:'cmp-button', variant:{Style:'Primary',State:'Default'}, textOverride:'Save trail'});
  put(detail, cta, 24, 714);

  /* --- Screen 3: Explore --- */
  const explore = node('frame','Explore / Saved',390,844,{fill:BG, corner:48, clip:true, stroke:{on:true,color:'#D8DDD8',width:1}, shadow:{on:true,x:0,y:18,blur:48,color:'rgba(0,0,0,0.22)'}});
  put(explore, statusBar(), 0, 0);
  const exHdr = node('frame','Header',342,60,{fill:FN(), layout:AL('vertical',0,2,'start','start')});
  put(exHdr, mkText('Title','Explore',260,32,26,750,TXT));
  put(exHdr, mkText('Subtitle','Saved trails & new places near you',320,19,13.5,400,MUT));
  put(explore, exHdr, 24, 56);
  const map = node('frame','Map',342,238,{fill:FG('#DCE8DF','#BFD8C8',135), corner:20, clip:true, stroke:{on:true,color:'#C8D6CB',width:1}});
  map.fill.varFrom='surface2'; map.fill.varTo='chip';
  const route = mkPath('Route',[{x:16,y:196},{x:80,y:150},{x:130,y:168},{x:196,y:96},{x:258,y:110},{x:316,y:44}],'#12735A',3.5,false);
  put(map, route, 0, 0);
  [[70,142],[190,88],[310,36]].forEach(function(p,i){
    const pin = node('ellipse','Pin '+(i+1),16,16,{fill: i===2?FV('accent'):FV('primary'), stroke:{on:true,color:'#FFFFFF',width:2}});
    put(map, pin, p[0], p[1]);
  });
  const mapChip = node('frame','Map chip',150,30,{fill:FS('rgba(255,255,255,0.94)'), corner:15, layout:AL('horizontal',{t:0,r:12,b:0,l:12},6,'start','center'), shadow:{on:true,x:0,y:4,blur:12,color:'rgba(16,24,20,0.18)'}});
  put(mapChip, mkText('Dot','●',12,14,10,700,TFV('primary')));
  put(mapChip, mkText('Label','Eagle Ridge · 12.4 mi',120,16,11.5,650,TFS('#14201B')));
  put(map, mapChip, 18, 18);
  put(explore, map, 24, 132);
  put(explore, mkText('Section','Saved near you',200,22,17,700,TXT), 24, 392);
  put(explore, trailRow('Fern Hollow Falls','Columbia Gorge · 4.2 mi','★ 4.8 · Easy','#8A6D3B','#C9A227'), 24, 422);
  put(explore, trailRow('Lakeside Meadow Loop','Bend, Oregon · 3.6 mi','★ 4.7 · Easy','#0F766E','#2DD4BF'), 24, 526);
  put(explore, trailRow('Summit Pine Trail','Mt. Hood · 8.1 mi','★ 4.9 · Moderate','#155E75','#0EA5C6'), 24, 630);
  put(explore, bottomNav(1), 16, 756);

  /* interactions */
  cta.interactions.push(interaction(explore.id,'dissolve'));
  backBtn.interactions.push({id:uid('ix'), trigger:'click', action:'back', targetId:'', transition:'dissolve', duration:300});

  /* --- Featured instance on Home --- */
  const featured = node('instance','Featured trail card',342,112,{componentId:'cmp-trailcard', variant:{}, textOverride:'', shadow:{on:true,x:0,y:8,blur:20,color:'rgba(16,24,20,0.08)'}});
  featured.interactions.push(interaction(detail.id,'dissolve'));
  put(home, featured, 24, 234);

  const chips = node('frame','Chips',342,34,{fill:FN(), layout:AL('horizontal',0,8,'start','center')});
  [['All',58,true],['Nearby',84,false],['Easy',62,false],['Views',70,false]].forEach(function(c){
    const chip = node('frame','Chip / '+c[0], c[1], 34, {fill: c[2]?FV('primary'):FV('chip'), corner:17, layout:AL('horizontal',0,0,'center','center')});
    const t = mkText('Label', c[0], c[1]-16, 18, 13, 650, c[2]?TFV('onPrimary'):TXT); t.text.align='center'; t.sizing={h:'hug',v:'hug'}; put(chip,t);
    put(chips, chip);
  });
  put(home, chips, 24, 362);
  put(home, mkText('Section','Near you',200,22,17,700,TXT), 24, 412);
  put(home, trailRow('Fern Hollow Falls','Columbia Gorge · 4.2 mi','★ 4.8 · Easy','#8A6D3B','#C9A227'), 24, 442);
  put(home, trailRow('Summit Pine Trail','Mt. Hood · 8.1 mi','★ 4.9 · Moderate','#155E75','#0EA5C6'), 24, 546);
  put(home, trailRow('Lakeside Meadow Loop','Bend, Oregon · 3.6 mi','★ 4.7 · Easy','#0F766E','#2DD4BF'), 24, 650);
  put(home, bottomNav(0), 16, 756);

  const compHead = mkText('Components','Components',320,26,20,750,TXT);
  const compSub = mkText('Info','Main components live here. Instances on the Screens page reference them — edit a main, or change an instance variant, and everything updates.',520,38,12.5,400,MUT);
  compSub.text.lineHeight=1.5;

  const screensPage = {id:uid('page'), name:'Screens', background:FV('bg'), roots:[home,detail,explore]};
  const compPage = {id:uid('page'), name:'Components', background:FV('surface'), roots:[compHead, compSub, btnSet, tcMain]};
  compHead.x=0; compHead.y=0; compSub.x=0; compSub.y=34; btnSet.x=0; btnSet.y=84; tcMain.x=0; tcMain.y=278;

  return {
    name:'Ridgeline', themeMode:'Light',
    pages:[screensPage, compPage], activePageId:screensPage.id,
    comments:[{id:uid('cm'), pageId:screensPage.id, x:512, y:104, text:'Detail screen — check hero contrast in dark mode', author:'Maya', resolved:false}],
    variables:{
      collectionName:'Theme', modes:['Light','Dark'],
      values:{
        Light:{bg:'#FFFFFF',surface:'#F3F4F1',surface2:'#E7EAE5',card:'#FFFFFF',search:'#EFF1EE',chip:'#E9EDE9',nav:'#FFFFFF',text:'#14201B',muted:'#68736D',border:'#E1E6E0',primary:'#12735A',onPrimary:'#FFFFFF',accent:'#C47F17',hero1:'#0C5B47',hero2:'#2E9E77'},
        Dark:{bg:'#0F1514',surface:'#1B2320',surface2:'#26312D',card:'#1D2723',search:'#212B27',chip:'#28332E',nav:'#151D1A',text:'#EEF3EF',muted:'#9DB0A5',border:'#2E3B35',primary:'#3ECF9E',onPrimary:'#06231B',accent:'#F0B455',hero1:'#0A3D2F',hero2:'#17614B'}
      }
    },
    textStyles:[
      {name:'Title / 28 bold', fontSize:28, weight:750, fontFamily:'Inter', lineHeight:1.2},
      {name:'Heading / 17 semibold', fontSize:17, weight:700, fontFamily:'Inter', lineHeight:1.3},
      {name:'Body / 14 regular', fontSize:14, weight:400, fontFamily:'Inter', lineHeight:1.45},
      {name:'Caption / 12 muted', fontSize:12, weight:500, fontFamily:'Inter', lineHeight:1.4, muted:true},
      {name:'Button / 14 semibold', fontSize:14, weight:650, fontFamily:'Inter', lineHeight:1.2}
    ],
    components:[
      {id:'cmp-button', name:'Button', kind:'set', mainId:null, axes:{Style:['Primary','Secondary','Ghost'],State:['Default','Hover']}, defaults:{Style:'Primary',State:'Default'}, variants:buttonVariants},
      {id:'cmp-trailcard', name:'TrailCard', kind:'single', mainId:tcMain.id, axes:{}, defaults:{}, variants:{'':tcMain.id}}
    ]
  };
}
