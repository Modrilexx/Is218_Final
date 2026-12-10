const SUITS = {
  spades: ['♠', 'M0 -12 C-4 -6 -12 -3 -11 3 C-10 9 -4 10 -1 5 L-4 12 L4 12 L1 5 C5 10 11 9 11 3 C12 -3 4 -6 0 -12Z'],
  hearts: ['♥', 'M0 11 C-3 7 -12 1 -11 -5 C-10 -12 -3 -12 0 -6 C4 -12 11 -11 11 -5 C12 1 4 8 0 11Z'],
  diamonds: ['♦', 'M0 -12 L9 0 L0 12 L-9 0Z'],
  clubs: ['♣', 'M-1 5 L-4 12 L4 12 L1 5 C9 13 17 1 9 -2 C7 -3 5 -2 4 -1 C10 -12 -3 -15 -6 -8 C-7 -5 -6 -3 -4 -1 C-14 -6 -16 7 -8 8 C-4 9 -2 7 -1 5Z'],
};
const SUIT_PATHS = Object.fromEntries(Object.entries(SUITS).map(([key, val]) => [key, new Path2D(val[1])]));
const RANK_NAMES = { A:'Ace', J:'Jack', Q:'Queen', K:'King' };
const CARD_PIPS = {
  2:[[0,-1],[0,1]], 3:[[0,-1],[0,0],[0,1]],
  4:[[-1,-1],[1,-1],[-1,1],[1,1]],
  5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],
  6:[[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]],
  7:[[-1,-1],[1,-1],[0,-.5],[-1,0],[1,0],[-1,1],[1,1]],
  8:[[-1,-1],[1,-1],[0,-.5],[-1,0],[1,0],[0,.5],[-1,1],[1,1]],
  9:[[-1,-1],[1,-1],[-1,-.34],[1,-.34],[0,0],[-1,.34],[1,.34],[-1,1],[1,1]],
  10:[[-1,-1],[1,-1],[0,-.68],[-1,-.34],[1,-.34],[-1,.34],[1,.34],[0,.68],[-1,1],[1,1]],
};

function drawArt(canvas, card) {
  const c = canvas.getContext('2d');
  if (!c) return;
  canvas.width = 156;
  canvas.height = 228;
  c.scale(2, 2);
  const ink = card.suit === 'hearts' || card.suit === 'diamonds' ? '#b63839' : '#263135';
  function pip(x, y, scale, reverse = false) {
    c.save();
    c.translate(x,y);
    if (reverse) c.rotate(Math.PI);
    c.scale(scale,scale);
    c.fillStyle = ink;
    c.fill(SUIT_PATHS[card.suit]);
    c.restore();
  }
  if (card.rank === 'A') {
    pip(39,56,1.16);
    return;
  }
  if (CARD_PIPS[card.rank]) {
    CARD_PIPS[card.rank].forEach(([x,y]) => pip(39+x*14,57+y*33, .51, y>0));
    return;
  }
  // Two reflected woodcut-style portraits. Each rank has its own headgear and prop.
  const blue = '#293f55', red = '#ac4642', gold = '#c19b51', black = '#39373b', skin = '#f2dcb0';
  function cut(path, fill, stroke = black, weight = .72) {
    const shape = new Path2D(path);
    if (fill) { c.fillStyle=fill; c.fill(shape); }
    if (stroke) { c.lineWidth=weight; c.strokeStyle=stroke; c.stroke(shape); }
  }
  c.save();
  c.beginPath(); c.rect(17,12,44,90); c.clip();
  for(let half=0;half<2;half++) {
    c.save();
    if (half) { c.translate(78,114); c.rotate(Math.PI); }
    c.beginPath(); c.rect(17,12,44,45); c.clip();
    c.fillStyle='#f3e9cd'; c.fillRect(17,12,44,45);
    cut('M17 45 Q24 37 34 35 L44 34 Q55 36 61 45 L64 61 L14 61Z', blue);
    cut('M17 41 L24 35 L42 57 L30 59Z',red);
    cut('M24 36 L27 34 L47 57 L42 59Z',gold);
    cut('M17 47 L30 60 M17 51 L26 60 M17 56 L21 60 M39 42 L49 54 M39 46 L46 54',null,gold,.85);
    cut('M29 35 Q27 22 33 19 Q41 14 47 23 L45 31 L48 36 L42 41 L32 39Z', gold);
    cut('M33 22 Q39 20 44 24 L44 27 L47 30 L43 31 L43 34 Q41 37 39 37 L39 40 L34 37 L34 33 Q32 34 31 32 L31 29Z',skin);
    cut('M39 26 L42 26 M40 27 L41 27 M41 32 L43 32 M32 28 Q34 27 34 30 M29 22 Q26 28 30 31 M29 32 L31 36',null,black,.75);
    if (card.rank==='K') {
      cut('M29 21 L27 13 L31 16 L33 11 L36 16 L39 11 L42 16 L45 13 L44 21Z',gold);
      cut('M30 21 Q37 18 44 21 L44 23 L29 23Z',red);
      cut('M39 32 Q40 30 42 32 L44 32 L43 35 L40 38 L37 35Z',black);
      cut('M50 46 L53 21 L55 17 L56 22 L53 47Z','#e0d8bc');
      cut('M47 46 L56 47 L55 49 L47 48Z',gold);
    } else if (card.rank==='Q') {
      cut('M29 21 L29 15 L33 18 L36 12 L40 17 L43 13 L44 20Z',gold);
      cut('M29 22 Q28 31 33 36 L30 38 Q24 31 26 23Z',red);
      cut('M51 48 Q52 41 54 34 M52 42 L49 39 M53 40 L56 37',null,blue,1);
      for (let i=0;i<5;i++) {
        const a=i*Math.PI*2/5;
        c.beginPath();c.arc(54+Math.cos(a)*2,33+Math.sin(a)*2,1.55,0,Math.PI*2);c.fillStyle=red;c.fill();
      }
    } else {
      cut('M28 21 Q29 15 35 16 L41 17 L45 21 Q42 24 37 22Z', red);
      cut('M32 18 Q30 11 24 12 Q29 14 28 17Z',gold);
      cut('M46 48 L55 29 L57 27 L56 32 L49 49Z','#e4d6b1');
    }
    cut('M49 48 Q50 44 53 44 L54 47 L52 50 L50 54 L45 52Z',skin);
    for (const [x,y] of [[20,47],[26,52],[55,54]]) {
      cut('M'+x+' '+(y-1.6)+' l1.1 1.6 l-1.1 1.6 l-1.1 -1.6Z',gold,null);
    }
    c.restore();
  }
  c.restore();
  c.strokeStyle=gold; c.lineWidth=.6; c.strokeRect(17.3,12.3,43.4,89.4);
}

function makeElement(doc, tag, className, text) {
  const node = doc.createElement(tag);
  node.className=className;
  if (text!==undefined) node.textContent=text;
  return node;
}
function score(cards) {
  let total=0, aces=0;
  for(const card of cards) {
    if(card.rank==='A') aces++;
    total+=card.rank==='A'?11:['K','Q','J'].includes(card.rank)?10:Number(card.rank);
  }
  while(total>21 && aces>0) { total-=10; aces--; }
  return total;
}
function cardFront(doc, card) {
  const front=makeElement(doc,'div','jt-face jt-front');
  front.dataset.red=String(card.suit==='diamonds'||card.suit==='hearts');
  for(const corner of ['top','bottom']) {
    const index=makeElement(doc,'span','jt-index jt-'+corner);
    index.append(makeElement(doc,'b','',card.rank),makeElement(doc,'i','',SUITS[card.suit][0]));
    front.append(index);
  }
  const canvas=makeElement(doc,'canvas','jt-art');
  drawArt(canvas,card);
  front.append(canvas);
  return front;
}

function createTable(container) {
  const doc=container.ownerDocument;
  const win=doc.defaultView;
  const root=makeElement(doc,'div','jt-root');
  root.innerHTML=`
    <div class="jt-table" role="group" aria-label="Simulated blackjack table">
      <div class="jt-leather" aria-hidden="true"></div><div class="jt-felt" aria-hidden="true"></div>
      <div class="jt-arc" aria-hidden="true"></div>
      <div class="jt-brand" aria-hidden="true"><span>JACKFISH</span><strong>BLACKJACK</strong><i>◆</i></div>
      <div class="jt-shoe" role="img" aria-label="Dealing shoe"><div class="jt-shoe-base"></div><div class="jt-stack"></div><div class="jt-shoe-wall"></div><div class="jt-mouth"></div></div>
      <div class="jt-dealer-place"></div><div class="jt-player-places"></div>
      <div class="jt-traces" aria-hidden="true"></div>
    </div>`;
  container.append(root);
  const table=root.querySelector('.jt-table'), shoe=root.querySelector('.jt-mouth');
  const dealerPlace=root.querySelector('.jt-dealer-place'), playerPlaces=root.querySelector('.jt-player-places');
  const traces=root.querySelector('.jt-traces');
  const reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  const nodes=new Map(), seats=new Map(), animations=new Set();
  let revision=0, handKey='', hiddenId=null, destroyed=false;

  function cancel() {
    revision++;
    for(const animation of animations) animation.cancel();
    animations.clear();
    traces.replaceChildren();
  }
  function animate(node,keyframes,settings) {
    if (reduced.matches || !node.animate) return Promise.resolve();
    const anim=node.animate(keyframes,settings);
    animations.add(anim);
    return anim.finished.catch(()=>{}).finally(()=>{animations.delete(anim);});
  }
  function seat(key, player, handIndex) {
    if (seats.has(key)) return seats.get(key);
    const box=makeElement(doc,'div','jt-seat');
    const label=makeElement(doc,'div','jt-seat-label');
    const name=makeElement(doc,'span','jt-seat-name');
    const count=makeElement(doc,'span','jt-count');
    const pile=makeElement(doc,'div','jt-pile');
    label.append(name,count);
    box.append(...(player?[pile,label]:[label,pile]));
    (player?playerPlaces:dealerPlace).append(box);
    const result={box,name,count,pile,player,handIndex};
    seats.set(key,result);
    return result;
  }
  function cardNode(id) {
    if(nodes.has(id)) return nodes.get(id);
    const slot=makeElement(doc,'div','jt-slot');
    const card=makeElement(doc,'div','jt-card');
    const flipper=makeElement(doc,'div','jt-flipper');
    const back=makeElement(doc,'div','jt-face jt-back');
    back.setAttribute('aria-hidden','true');
    const emblem=makeElement(doc,'span','jt-back-emblem','◆');
    back.append(emblem);
    slot.setAttribute('role','img');
    const drawTag=makeElement(doc,'span','jt-draw-id');
    drawTag.hidden=true;
    drawTag.setAttribute('aria-hidden','true');
    flipper.append(back);card.append(flipper);slot.append(card,drawTag);
    const node={slot,card,flipper,drawTag,front:null,angle:0};
    nodes.set(id,node);
    return node;
  }
  function showCard(node,desc,hidden) {
    if (!hidden && desc.card && !node.front) {
      node.front=cardFront(doc,desc.card);
      node.front.setAttribute('aria-hidden','true');
      node.flipper.append(node.front);
    }
    node.flipper.dataset.hidden=String(hidden);
    node.slot.setAttribute('aria-label',hidden?'Face-down card':
      (RANK_NAMES[desc.card.rank]||desc.card.rank)+' of '+desc.card.suit);
  }
  function trace(start,end,enabled) {
    if (!enabled || reduced.matches) return;
    const rect=table.getBoundingClientRect();
    const line=makeElement(doc,'div','jt-line');
    const dx=end.x-start.x,dy=end.y-start.y;
    Object.assign(line.style,{left:(start.x-rect.left)+'px',top:(start.y-rect.top)+'px',
      width:Math.hypot(dx,dy)+'px',transform:'rotate('+Math.atan2(dy,dx)+'rad)'});
    traces.append(line);
    animate(line,[{opacity:0},{opacity:.95,offset:.18},{opacity:0}],{duration:730}).then(()=>line.remove());
  }
  function middle(rect) {return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};}

  async function render(state,cues=[],options={}) {
    if(destroyed) return;
    cancel();
    const turn=revision;
    const key=String(state.shoeNumber)+'/'+String(state.handNumber);
    if (key!==handKey || state.phase==='ready') {
      for (const n of nodes.values()) n.slot.remove();
      nodes.clear();hiddenId=null;handKey=key;
    }
    const hands=state.hands?.length?state.hands.map(h=>h.cards):[state.player||[]];
    const descriptors=[];
    const conceal=cues.find(c=>c.seat==='dealer' && c.hidden);
    if (conceal) hiddenId=conceal.id;
    (state.dealer||[]).forEach((card,index)=>descriptors.push({id:card.id,card,seat:'dealer',index}));
    if(!state.holeRevealed && state.dealer?.length===1 && state.phase!=='ready'){
      descriptors.push({id:hiddenId||'dealer-hole',hidden:true,card:null,seat:'dealer',index:1});
    }
    hands.forEach((hand,handIndex)=>hand.forEach((card,index)=>descriptors.push({id:card.id,card,seat:'player',handIndex,index})));
    const pending=new Set(cues.filter(c=>c.kind==='deal').map(c=>c.id));
    const toReveal=new Set(cues.filter(c=>c.kind==='reveal').map(c=>c.id));
    const visible=new Map(descriptors.filter(d=>!pending.has(d.id)).map(d=>[d.id,{...d,hidden:!!d.hidden||toReveal.has(d.id)}]));
    const byId=new Map(descriptors.map(d=>[d.id,d]));
    const count=Math.max(1,hands.length);
    const keys=['dealer',...Array.from({length:count},(_,i)=>'p'+i)];
    const before=new Map(Array.from(nodes,([id,n])=>[id,n.slot.getBoundingClientRect()]));
    for(const [id,n] of nodes) if(!visible.has(id)){n.slot.remove();nodes.delete(id);}
    for(const [k,s] of seats) if(!keys.includes(k)){s.box.remove();seats.delete(k);}
    seat('dealer',false,0);
    for(let i=0;i<count;i++) seat('p'+i,true,i);
    playerPlaces.dataset.split=String(count>1);
    function layout() {
      for(const [k,s] of seats) {
        const group=Array.from(visible.values()).filter(d=>s.player ? d.seat==='player'&&d.handIndex===s.handIndex : d.seat==='dealer').sort((a,b)=>a.index-b.index);
        s.name.textContent=s.player?(count===1?'You':'Hand '+(s.handIndex+1)):'Dealer';
        s.box.dataset.active=String(s.player&&count>1&&state.phase==='player'&&s.handIndex===state.activeIndex);
        s.box.dataset.empty=String(!group.length);
        const exposed=group.filter(d=>!d.hidden&&d.card).map(d=>d.card);
        s.count.textContent=exposed.length?String(score(exposed)):'';
        s.count.hidden=!exposed.length;
        s.count.setAttribute('aria-label','Visible total '+s.count.textContent);
        group.forEach((d,i)=>{
          const n=cardNode(d.id);
          if(n.slot.parentNode!==s.pile) s.pile.append(n.slot);
          const offset=group.length===1?0:i/(group.length-1)-.5;
          n.angle=offset*Math.min(8,(group.length-1)*1.7);
          n.slot.style.left='calc(50% + '+offset+' * min('+((group.length-1)*.82)+' * var(--jt-card), 100% - var(--jt-card)))';
          n.slot.style.zIndex=String(i+1);
          n.card.style.setProperty('--jt-tilt',n.angle+'deg');
          showCard(n,d,d.hidden);
          const identified=options.tracers!==false && !d.hidden && !!d.card;
          n.slot.dataset.identified=String(identified);
          n.drawTag.hidden=!identified;
          // Print only the stable draw number, after the face has been exposed.
          n.drawTag.textContent=identified ? '#'+String(d.id).split('-').at(-1) : '';
          if (identified) n.slot.setAttribute('aria-description','Simulated draw '+d.id);
          else n.slot.removeAttribute('aria-description');
          n.slot.style.setProperty('--jt-tag-row',group.length>=5 ? String(i%2) : '0');
        });
      }
    }
    layout();
    // Cards already on the felt slide into their new piles when a hand splits.
    const transfers=[];
    for(const [id,old] of before) {
      const n=nodes.get(id);
      if(!n||!visible.has(id)) continue;
      const final=n.slot.getBoundingClientRect();
      const dx=old.left-final.left, dy=old.top-final.top;
      if(Math.abs(dx)+Math.abs(dy)>3) transfers.push(animate(n.card,[
        {transform:'translate('+dx+'px,'+dy+'px) rotate('+n.angle+'deg)'},
        {transform:'rotate('+n.angle+'deg)'}],{duration:230,easing:'ease-out'}));
    }
    await Promise.all(transfers);
    for(const cue of cues) {
      if(destroyed||revision!==turn)return;
      const item=byId.get(cue.id);
      if(!item) continue;
      const isDeal=cue.kind==='deal', hidden=!!cue.hidden;
      visible.set(item.id,{...item,hidden:true});
      layout();
      const n=nodes.get(item.id);
      const target=middle(n.slot.getBoundingClientRect()), mouth=middle(shoe.getBoundingClientRect());
      if(isDeal) trace(mouth,target,options.tracers!==false);
      if(isDeal){
        const dx=mouth.x-target.x,dy=mouth.y-target.y;
        n.slot.classList.add('jt-flying');
        await animate(n.card,[
          { transform:'translate('+dx+'px,'+dy+'px) rotate(17deg) scale(.63)',opacity:.82 },
          { transform:'translate('+dx*.42+'px,'+(dy*.47-8)+'px) rotate('+(n.angle+4)+'deg) scale(.97)',opacity:1,offset:.55 },
          { transform:'rotate('+n.angle+'deg) scale(1)' }
        ],{duration:310,easing:'cubic-bezier(.27,.68,.39,1)'});
        n.slot.classList.remove('jt-flying');
      }
      if(destroyed||revision!==turn)return;
      if(!hidden && item.card) {
        showCard(n,item,false);
        await animate(n.flipper,[{transform:'rotateY(180deg)'},{transform:'rotateY(0deg)'}],
          {duration:isDeal?135:290,easing:'ease-in-out'});
      }
      if(destroyed||revision!==turn)return;
      visible.set(item.id,{...item,hidden});layout();
      options.onLand?.(cue);
    }
  }
  function destroy() {
    if(destroyed)return;
    destroyed=true;cancel();nodes.clear();seats.clear();root.remove();
  }
  return {render,cancel,destroy};
}

export { createTable };
