/** Where a button is on the glass of the person's screen now, whatever the page's zoom, or null. */
function mpOnScreen(e){
  if(!e||!e.getClientRects().length)return null;
  let t=e.getBoundingClientRect(),n=window.visualViewport,r=n?n.offsetTop:0,i=n?n.scale:1;
  return{top:(t.top-r)*i,bottom:(t.bottom-r)*i};
}
/** Where the last press landed on the glass, a fingertip tall: opening a stopped chat with a double tap must not press a help button. */
let mpLastPress={top:-1,bottom:-1};
typeof window===`undefined`||window.addEventListener(`pointerdown`,e=>{
  let t=window.visualViewport,n=(e.clientY-(t?t.offsetTop:0))*(t?t.scale:1);
  mpLastPress={top:n-24,bottom:n+24};
},{capture:!0,passive:!0});
/**
 * Human help, the one box Reflect, the Companion and the Appointment chat share. The heading, 000, Lifeline and Help me now fill the
 * top of the person's screen, over the bars, and none of the three lies where the button they just pressed was, so a second tap there
 * hits nothing. `pressed` holds that place. A stopped chat opened again has none, so the last press, whatever it was, is kept clear.
 */
function mpHumanHelp({onHelp:e,pressed:t}){
  let n=(0,_.useRef)(null);
  (0,_.useLayoutEffect)(()=>{
    let r=n.current,i=t&&t.current;
    if(!r)return;
    if(t)t.current=null;
    let a=window.visualViewport,o=[...r.querySelectorAll(`a,button`)],head=r.querySelector(`strong`),shown=!1,moved=!1,wide=0,spaced=!1;
    // The very top of the screen: the page keeps a gap there for its top bar, which this box covers.
    function top(){
      let u=document.documentElement,d=u.style.scrollPadding;
      u.style.scrollPadding=`0px`;
      r.scrollIntoView({block:`start`,inline:`start`,behavior:`instant`});
      let f=r.getBoundingClientRect(),p=a?a.offsetTop:0;
      if(Math.abs(f.top-p)>1)window.scrollBy({top:f.top-p,behavior:`instant`});
      u.style.scrollPadding=d;
    }
    function s(){
      // The page can be put away with the chat still stopped. Each time it is shown again, help comes back to the top.
      if(!r.getClientRects().length){shown=!1;i=null;return}
      if(!shown){
        shown=!0;moved=spaced=!1;
        if(!i||i.bottom<=0)i=mpLastPress;
        r.focus({preventScroll:!0});
      }
      let u=a?a.width:window.innerWidth,d=a?a.height:window.innerHeight,f=u<700||d<500,side=!f||u>d;
      // Turned round: bring it back to the top. The pressed place is kept, so turning back does not put a button there either.
      if(wide&&Math.abs(wide-u)>1)moved=!1;
      wide=u;
      r.classList.add(`mp-help-now`);
      r.style.marginLeft=r.style.marginRight=r.style.width=``;
      for(let p of o)p.style.marginTop=``;
      if(f){
        // As wide as the screen, yet it asks for no more room in its column than before: beside the Companion's picture the column
        // would grow with it, and take the box off the left edge.
        let c=r.getBoundingClientRect(),left=c.left+window.scrollX;
        r.style.marginLeft=`${-left}px`;
        r.style.marginRight=`${left+c.width-u}px`;
        r.style.width=`${u}px`;
      }
      r.style.minHeight=`${d}px`;
      // Turning the phone can change the page's zoom, so the pressed place is read from the glass again.
      let zoom=a?a.scale:1,from=i.top/zoom,to=i.bottom/zoom;
      function place({need,row,above,room}){
        r.classList.toggle(`is-side`,row);
        r.classList.toggle(`is-above`,above);
        for(let p of o)p.style.marginTop=``;
        for(let p=0;p<o.length;){
          // The box's own top is read with its buttons each time: laying them out can move the page under it.
          let c=r.getBoundingClientRect(),first=o[p].getBoundingClientRect().top,line=o.filter(h=>Math.abs(h.getBoundingClientRect().top-first)<2),end=Math.max(...line.map(h=>h.getBoundingClientRect().bottom));
          if(to>0&&first-c.top<to+room&&end-c.top>from-room)for(let h of line)h.style.marginTop=`${Math.ceil(to+room-(first-c.top))}px`;
          p+=line.length;
        }
        let c=r.getBoundingClientRect();
        return need.every(h=>{let p=h.getBoundingClientRect();return p.bottom-c.top<=d&&p.right-c.left<=u});
      }
      // A phone gives a fingertip some slack and picks a button near it, so the space round the pressed place is wide.
      // All of it is seen where there is room: one under another, else with the buttons above the heading (a press on the heading does
      // nothing, so it can lie where Send was), else side by side. With no room for all of it, 000 and the heading come first, then 000,
      // and the rest is a small scroll away. A button is never put back where Send was to save room.
      let ways=[[head,...o],[head,o[0]],[o[0]]].flatMap(need=>(side?[!0]:[!1,!0]).flatMap(row=>[!1,!0].flatMap(above=>[24,17].map(room=>({need,row,above,room})))));
      ways.some(place)||place({need:[],row:side,above:!0,room:17});
      if(!moved)top();
    }
    // Only what really scrolls counts as the person moving on: not the Enter that sent the words, nor pressing it again.
    // The first Space after sending, and one held down, must not scroll the heading away. The next one scrolls as usual.
    let l=u=>{
      if(u.type===`keydown`){
        if(u.key===` `&&u.target===r&&(u.repeat||!spaced)){spaced=!0;u.preventDefault();return}
        if(![` `,`Tab`,`ArrowUp`,`ArrowDown`,`PageUp`,`PageDown`,`Home`,`End`].includes(u.key))return;
      }
      moved=!0;
    },q=[`wheel`,`touchmove`,`keydown`],z=typeof ResizeObserver===`function`?new ResizeObserver(()=>s()):null;
    // A page loaded again is put back where it was last scrolled to, as it finishes loading. Help comes after that.
    let loaded=()=>requestAnimationFrame(()=>requestAnimationFrame(s));
    s();
    if(document.readyState!==`complete`)window.addEventListener(`load`,loaded,{once:!0});
    for(let u of q)window.addEventListener(u,l,{passive:u!==`keydown`});
    a&&a.addEventListener(`resize`,s);
    window.addEventListener(`resize`,s);
    if(z)for(let u of[head,...o])z.observe(u);
    return()=>{
      for(let u of q)window.removeEventListener(u,l);
      window.removeEventListener(`load`,loaded);
      a&&a.removeEventListener(`resize`,s);
      window.removeEventListener(`resize`,s);
      z&&z.disconnect();
    };
  },[]);
  return(0,A.jsxs)(`div`,{className:`urgent-box mp-reflect-crisis`,role:`alert`,tabIndex:-1,ref:n,children:[
    (0,A.jsx)(`strong`,{children:mpReflect.CRISIS_COPY.title}),
    (0,A.jsxs)(`div`,{className:`button-row`,children:[
      (0,A.jsx)(`a`,{className:`primary`,href:mpReflect.CRISIS_COPY.emergencyHref,children:mpReflect.CRISIS_COPY.emergencyLabel}),
      (0,A.jsx)(`a`,{className:`secondary`,href:mpReflect.CRISIS_COPY.lifelineHref,children:mpReflect.CRISIS_COPY.lifelineLabel}),
      (0,A.jsx)(`button`,{className:`secondary`,type:`button`,onClick:e,children:`Help me now`})
    ]}),
    (0,A.jsx)(`p`,{children:mpReflect.CRISIS_COPY.body})
  ]});
}
function mpReflectPage({active:e,onHelp:t,onDiary:n}){
  let[r,i]=(0,_.useState)(()=>mpReflect.loadThread());
  let[a,o]=(0,_.useState)(``);
  let[s,c]=(0,_.useState)({available:!1,model:null,reason:`pending`});
  let[l,u]=(0,_.useState)(!1);
  let[d,f]=(0,_.useState)(``);
  let[k,j]=(0,_.useState)(0);
  let p=(0,_.useRef)(null);
  let sendAt=(0,_.useRef)(null);
  let stopAt=(0,_.useRef)(null);
  let m=s.available===!0;
  (0,_.useEffect)(()=>{
    let n=!1;
    mpCompanion.fetchCompanionStatus().then(e=>{if(!n)c(e)});
    return()=>{n=!0};
  },[k]);
  (0,_.useEffect)(()=>{
    if(p.current)p.current.scrollTop=p.current.scrollHeight;
  },[r.messages.length,l]);
  function h(e){
    let t=mpReflect.saveThread(e);
    i(t);
    return t;
  }
  function g(){
    let e=mpReflect.clearThread();
    i(e);
    o(``);
    f(`Reflection cleared from this device for today.`);
  }
  function v(e){
    return mpReflect.appendMessage(r,e);
  }
  async function y(){
    let w=a.trim();
    if(!mpReflect.canSendText(w)||l||r.crisis)return;
    f(``);
    let C=mpReflect.detectCrisisIntent(w);
    o(``);
    let T=v({role:`user`,text:w,at:new Date().toISOString()});
    if(C.crisis){
      let k=mpReflect.appendMessage(T,{role:`note`,kind:`crisis`,text:mpReflect.CRISIS_COPY.body,at:new Date().toISOString()});
      k.crisis=!0;
      stopAt.current=mpOnScreen(sendAt.current)||{top:-1,bottom:-1};
      h(k);
      return;
    }
    if(!m){
      h(mpReflect.appendMessage(T,{role:`note`,kind:`unavailable`,text:mpCompanion.UNAVAILABLE_NOTE,at:new Date().toISOString()}));
      return;
    }
    u(!0);
    try{
      let q=T.messages.filter(z=>z.role===`user`||z.role===`assistant`).map(z=>({role:z.role,content:z.text}));
      let R=await mpCompanion.sendCompanionChat({
        message:w,
        messages:q,
        system:mpReflect.REFLECT_SYSTEM_PROMPT,
        lane:mpReflect.REFLECT_LANE,
        safetyState:mpReflect.safetyStateForText(w)
      });
      if(R.kind===`reply`&&R.value&&R.value.reply){
        let k=mpReflect.appendMessage(T,{role:`assistant`,text:R.value.reply,at:new Date().toISOString()});
        if(R.value.kind===`human_help`){
          k=mpReflect.appendMessage(k,{role:`note`,kind:`crisis`,text:mpReflect.CRISIS_COPY.body,at:new Date().toISOString()});
          k.crisis=!0;
          stopAt.current=mpOnScreen(sendAt.current)||{top:-1,bottom:-1};
        }else if(R.value.modelDisclosure){
          k=mpReflect.appendMessage(k,{role:`note`,kind:`disclosure`,text:R.value.modelDisclosure,at:new Date().toISOString()});
        }
        h(k);
        return;
      }
      o(w);
      h(mpReflect.appendMessage(T,{role:`note`,kind:`unavailable`,text:mpCompanion.companionFailureCopy(R&&R.reason),at:new Date().toISOString()}));
    }finally{
      u(!1);
    }
  }
  function b(e){
    if(mpReflect.shouldSendOnKey(e)){
      e.preventDefault();
      y();
    }
  }
  function x(){
    let e=mpReflect.downloadableTranscript(r);
    if(typeof Hi==`function`){Hi(`mindpal-reflection.txt`,e);return}
    let t=URL.createObjectURL(new Blob([e],{type:`text/plain`}));
    let n=document.createElement(`a`);
    n.href=t;n.download=`mindpal-reflection.txt`;n.click();
    setTimeout(()=>URL.revokeObjectURL(t),1e3);
  }
  let S=r.messages.some(e=>e.role===`user`||e.role===`assistant`);
  let statusCopy=mpCompanion.companionStatusCopy(s,{savedBase:mpCompanion.storedCompanionBase(),surface:`reflect`});
  return(0,A.jsxs)(`section`,{hidden:!e,className:`reflection-space mp-reflect-chat`,"aria-label":`Talk with MindPal`,children:[
    (0,A.jsx)(`p`,{className:`eyebrow`,children:`TALK WITH MINDPAL`}),
    (0,A.jsx)(`img`,{className:`section-photo`,src:Ge(`/journal-scene.jpg`),alt:`A woman taking a quiet moment with tea`,loading:`lazy`}),
    (0,A.jsx)(`h1`,{children:`Talk with MindPal`}),
    (0,A.jsxs)(`p`,{className:`lede`,children:[`A conversation about your day — reflective listening, a gentle reframe if it fits, and one small next step. You can stop anytime.`] }),
    (0,A.jsx)(`p`,{className:`mp-support-disclaimer mp-reflect-disclaimer`,children:mpReflect.CLINICAL_DISCLAIMER}),
    (0,A.jsxs)(`p`,{className:`mp-reflect-status${m?` is-live`:s.reason===`pending`?` is-checking`:``}`,role:`status`,children:[
      (0,A.jsx)(`span`,{className:`mp-reflect-pill`,children:statusCopy.label}),
      (0,A.jsx)(`span`,{children:` ${statusCopy.detail}`}),
      (0,A.jsx)(`button`,{className:`text-button`,type:`button`,onClick:()=>j(e=>e+1),children:`Check again`})
    ]}),
    (0,A.jsxs)(`details`,{className:`mp-reflect-setup`,open:!m,children:[
      (0,A.jsx)(`summary`,{children:`Live companion address`}),
      (0,A.jsx)(mpCompanionBaseCard,{onChanged:()=>j(e=>e+1)}),
      (0,A.jsx)(`p`,{children:`Live chat is off on this phone until you save the companion address. Tap Save the MindPal address, or paste another one. Nothing is invented if it does not answer.`})
    ]}),
    (0,A.jsxs)(`details`,{children:[
      (0,A.jsx)(`summary`,{children:`A thought to reflect on`}),
      (0,A.jsx)(`blockquote`,{children:`Thoughts are one part of an experience. Your circumstances, health and support matter too.`}),
      (0,A.jsx)(`p`,{children:`Original MindPal reflection prompt. You do not have to change your thoughts or feelings.`})
    ]}),
    r.crisis?(0,A.jsx)(mpHumanHelp,{onHelp:t,pressed:stopAt}):null,
    (0,A.jsxs)(`div`,{className:`mp-reflect-thread`,ref:p,role:`log`,"aria-live":`polite`,"aria-relevant":`additions`,children:[
      r.messages.length?r.messages.map(e=>(0,A.jsxs)(`article`,{className:`mp-reflect-msg mp-reflect-msg-${e.role}${e.kind?` is-${e.kind}`:``}`,children:[
        (0,A.jsx)(`p`,{className:`mp-reflect-who`,children:e.role===`user`?`You`:e.role===`assistant`?`MindPal`:`MindPal note`}),
        (0,A.jsx)(`p`,{children:e.text})
      ]},e.id)):(0,A.jsx)(`p`,{className:`muted mp-reflect-empty`,children:`Your conversation with MindPal will appear here. Enter sends · Shift+Enter starts a new line.`}),
      l?(0,A.jsx)(`p`,{className:`muted mp-reflect-pending`,role:`status`,children:`MindPal is writing a reply…`}):null
    ]}),
    (0,A.jsxs)(`form`,{className:`mp-reflect-composer`,onSubmit:e=>{e.preventDefault();y()},children:[
      (0,A.jsx)(`label`,{htmlFor:`mp-reflect-input`,children:`Message MindPal`}),
      (0,A.jsx)(`textarea`,{id:`mp-reflect-input`,maxLength:mpReflect.MESSAGE_TEXT_MAX,value:a,disabled:r.crisis||l,onChange:e=>o(e.target.value),onKeyDown:b,placeholder:r.crisis?`This chat has stopped so you can use human help.`:m?`What’s on your mind today?`:`Write here. Send stays on this device until Live is connected.`}),
      (0,A.jsxs)(`div`,{className:`button-row`,children:[
        (0,A.jsx)(`button`,{className:`primary`,type:`submit`,ref:sendAt,disabled:!mpReflect.canSendText(a)||l||r.crisis,children:l?`Sending…`:`Send`}),
        (0,A.jsx)(`button`,{className:`secondary`,type:`button`,onClick:n,children:`Open my diary · no automatic copying`})
      ]}),
      (0,A.jsx)(`p`,{className:`muted`,children:`Enter sends. Shift+Enter adds a line. Nothing is sent until you press Send.`})
    ]}),
    (0,A.jsx)(`p`,{children:`The downloaded file may be visible to others using this device. Clearing this page does not delete downloaded copies.`}),
    (0,A.jsx)(`button`,{className:`secondary`,type:`button`,disabled:!S,onClick:x,children:`Download a copy of my reflection`}),
    d?(0,A.jsx)(`p`,{role:`status`,children:d}):null,
    (0,A.jsxs)(`div`,{className:`button-row`,children:[
      (0,A.jsx)(`button`,{className:`text-button`,type:`button`,onClick:g,children:`Clear reflection & finish`}),
      (0,A.jsx)(`button`,{className:`text-button`,type:`button`,onClick:t,children:`Help me now · stop reflection`})
    ]})
  ]});
}
