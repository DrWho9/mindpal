/** The growth card hands over its own way to open a step, so the main button has no way in of its own. */
var mpLook29Open=null;
var MP_LOOK29_NAMES={settle:`Breathe`,verse:`Verse`,reading:`Read`,win:`One win`};
var MP_LOOK29_NEXT={settle:`Start my morning`,verse:`Next: the verse`,reading:`Next: a short read`,win:`Next: one win`};
/** Until MindPal's own day turns: the next of midnight, noon and six, by the phone's clock. */
function mpLook29Wait(now=new Date()){
  let hour=now.getHours(),next=new Date(now);
  next.setHours(hour<12?12:hour<18?18:24,0,1,0);
  return Math.max(1000,next-now);
}
/** The page moves under the finger, so a second tap would press whatever came there. Only Today's own panels wait; the bars and Need support? never do. */
function mpLook29Hold(){
  let hub=document.querySelector(`.mp-today-hub`),until=performance.now()+900;
  function stop(e){
    if(performance.now()<until&&(e.type===`mousedown`||e.detail)&&!e.target.closest(`.mp29-main`)){e.preventDefault();e.stopPropagation()}
  }
  [`mousedown`,`click`].forEach(e=>hub.addEventListener(e,stop,!0));
  setTimeout(()=>[`mousedown`,`click`].forEach(e=>hub.removeEventListener(e,stop,!0)),950);
}
function mpLook29Go(step){
  mpLook29Hold();
  mpLook29Open&&mpLook29Open(step);
  requestAnimationFrame(()=>{
    let at=document.querySelector(`.mp-individual-growth .mp-day-step.is-current .mp-step-main`);
    if(!at)return;
    at.focus({preventScroll:!0});
    at.closest(`li`).scrollIntoView({block:`start`,behavior:matchMedia(`(prefers-reduced-motion:reduce)`).matches?`auto`:`smooth`});
  });
}
function mpLook29Top({name:n}){
  let[growth,setGrowth]=(0,_.useState)(()=>mpIndividualGrowth.loadGrowth(mpPackA)),[,setTurn]=(0,_.useState)(0),hero=(0,_.useRef)(null),sky=(0,_.useRef)(null),state=(0,_.useRef)(null);
  let part=mpCalendar.partOfDay(),evening=part===`evening`,ids=mpIndividualGrowth.GROWTH_STEP_IDS,next=mpIndividualGrowth.nextGrowthStep(growth);
  let marks=ids.map(e=>mpIndividualGrowth.growthStepStatus(growth,e)),sunOn=marks.lastIndexOf(`done`)+1;
  state.current={evening,steps:sunOn};

  (0,_.useEffect)(()=>{
    let timer=0,load=()=>mpIndividualGrowth.loadGrowth(mpPackA),day=load().date;
    function look(){let e=load();day=e.date;setGrowth(e);setTurn(e=>e+1)}
    function wait(){timer=setTimeout(()=>{look();mpIndividualGrowth.notifyGrowthChange();wait()},mpLook29Wait())}
    // A phone that slept through midnight: the list has to hear of the new day too, as from the midnight clock.
    function back(){if(document.hidden)return;load().date===day?look():mpIndividualGrowth.notifyGrowthChange()}
    window.addEventListener(mpIndividualGrowth.GROWTH_CHANGE_EVENT,look);
    document.addEventListener(`visibilitychange`,back);
    wait();
    return()=>{clearTimeout(timer);window.removeEventListener(mpIndividualGrowth.GROWTH_CHANGE_EVENT,look);document.removeEventListener(`visibilitychange`,back)};
  },[]);

  function place(){
    let box=hero.current,space=box&&box.closest(`.workspace`),line=box&&box.querySelector(`.mp29-line`);
    if(!space||!sky.current)return;
    let page=space.getBoundingClientRect(),end=box.getBoundingClientRect(),area=line.getBoundingClientRect(),low=[...line.querySelectorAll(`li>span`)].map(e=>e.getBoundingClientRect().bottom);
    let height=end.bottom-page.top,horizon=area.bottom-page.top,root=document.documentElement;
    root.style.setProperty(`--mp29-h`,`${height}px`);
    root.style.setProperty(`--mp29-hz`,`${horizon}px`);
    let now=state.current,radius=(now.evening?46:38)*(innerHeight<=620?.72:1),rise=box.classList.contains(`is-tight`)?box.querySelector(`.mp29-rise`).offsetHeight:0;
    let shade=matchMedia(`(prefers-color-scheme:dark)`).matches,under=mpSky29.skyFor({...now,dark:shade});
    root.style.setProperty(`--mp29-floor`,under.floor);
    root.classList.toggle(`mp29-day`,under.day);
    sky.current.place({...now,width:page.width,height:height+140,horizon,left:area.left-page.left,across:area.width,up:rise?rise-2*radius-12:area.height,lift:rise?area.height-rise+radius+6:0,radius,
      clear:Math.max(24,Math.min(60,area.bottom-Math.max(...low,area.top)-3)),dark:shade});
  }
  /** A word of the greeting that is wider than the screen gets smaller letters, before it is ever broken. */
  function greet(){
    let title=hero.current.querySelector(`h1`);
    title.style.fontSize=``;
    title.style.overflowWrap=`normal`;
    let wide=title.scrollWidth/title.clientWidth;
    if(wide>1)title.style.fontSize=`max(1.6rem,${parseFloat(getComputedStyle(title).fontSize)/wide*.98}px)`;
    title.style.overflowWrap=``;
  }
  /** Four words on one line need room. With large letters or a very small phone they stand in a list instead. */
  function fit(){
    let box=hero.current,line=box&&box.querySelector(`.mp29-line`);
    if(!line)return;
    greet();
    box.classList.remove(`is-tight`);
    let area=line.getBoundingClientRect(),words=[...line.querySelectorAll(`li>span`)].map(e=>e.getBoundingClientRect());
    let dots=[...line.querySelectorAll(`li>i`)].map(e=>e.getBoundingClientRect()),meet=(a,b)=>a.left<b.right+4&&b.left<a.right+4&&a.top<b.bottom&&b.top<a.bottom;
    let clash=words.some((a,i)=>a.left<area.left-14||a.right>area.right+14||a.top<area.top-24||words.some((b,j)=>j>i&&meet(a,b))||dots.some((b,j)=>j!==i&&meet(a,b)));
    box.classList.toggle(`is-tight`,clash);
    place();
  }
  (0,_.useEffect)(()=>{
    let root=document.documentElement,box=hero.current,gone=!1,busy=0;
    root.classList.add(`mp-look-29`);
    sky.current=mpSky29.createSky(box.querySelector(`.mp29-sky`),day=>root.classList.toggle(`mp29-daysky`,day));
    let again=()=>{if(!busy&&!gone)busy=requestAnimationFrame(()=>{busy=0;gone||fit()})};
    let size=typeof ResizeObserver<`u`?new ResizeObserver(again):null,shade=matchMedia(`(prefers-color-scheme:dark)`);
    size&&[box,box.closest(`.workspace`)].forEach(e=>e&&size.observe(e));
    window.addEventListener(`resize`,again);
    shade.addEventListener&&shade.addEventListener(`change`,again);
    document.fonts&&document.fonts.ready.then(again);
    fit();
    return()=>{gone=!0;cancelAnimationFrame(busy);size&&size.disconnect();window.removeEventListener(`resize`,again);shade.removeEventListener&&shade.removeEventListener(`change`,again);sky.current.end();sky.current=null;root.classList.remove(`mp-look-29`,`mp29-day`,`mp29-daysky`);[`--mp29-h`,`--mp29-hz`,`--mp29-floor`].forEach(e=>root.style.removeProperty(e))};
  },[]);
  (0,_.useEffect)(fit,[part,marks.join(),n]);

  // The line stops where the sun is.
  let at=mpSky29.sunAt(sunOn,100,100),gap=sunOn?`radial-gradient(circle 44px at ${at.x}% ${100-at.y}%,#0000 97%,#000)`:void 0;
  let tick=(0,A.jsx)(`svg`,{viewBox:`0 0 24 24`,"aria-hidden":!0,children:(0,A.jsx)(`path`,{d:`M5 12.5l4.5 4.5L19 7.5`})});
  return(0,A.jsxs)(`header`,{className:`today-greeting mp29-hero${evening?` is-evening`:``}`,ref:hero,children:[
    (0,A.jsx)(`div`,{className:`mp29-sky`,"aria-hidden":!0,children:(0,A.jsx)(`canvas`,{hidden:!0})}),
    (0,A.jsxs)(`div`,{className:`mp29-date`,children:[
      (0,A.jsx)(`p`,{className:`eyebrow`,children:`TODAY`}),
      (0,A.jsx)(`p`,{className:`mp-civil-date`,children:mpCalendar.formatCivilDate()}),
      mpFaith.isCopticDateEnabled()?(0,A.jsx)(`p`,{className:`muted mp-coptic-date`,children:mpCalendar.formatCopticLabel()}):null
    ]}),
    (0,A.jsx)(`h1`,{children:n?[`Good ${part}, `,(0,A.jsx)(`span`,{children:`${n}.`},`name`)]:`Good ${part}.`}),
    (0,A.jsx)(`p`,{className:`lede mp-hub-flow`,children:mpTodaySteps.HUB_FLOW_LINE}),
    (0,A.jsxs)(`div`,{className:`mp29-line`,children:[
      (0,A.jsx)(`i`,{className:`mp29-rise`,"aria-hidden":!0}),
      evening?null:(0,A.jsx)(`svg`,{className:`mp29-path`,style:{maskImage:gap,WebkitMaskImage:gap},viewBox:`0 0 100 100`,preserveAspectRatio:`none`,"aria-hidden":!0,children:(0,A.jsx)(`path`,{d:`M0 100Q47.5 11.5 95 11.5`})}),
      evening?null:(0,A.jsx)(`ol`,{"aria-label":`Individual Growth steps`,children:ids.map((e,t)=>{
        let r=marks[t],i=mpSky29.sunAt(t+1,100,100);
        return(0,A.jsxs)(`li`,{className:`${r===`todo`?``:`is-${r}`}${e===next?` is-next`:``}${t+1===sunOn?` has-sun`:``}`,style:{left:`${i.x}%`,bottom:`${i.y}%`},children:[
          (0,A.jsx)(`i`,{"aria-hidden":!0}),
          (0,A.jsxs)(`span`,{children:[r===`done`?tick:null,MP_LOOK29_NAMES[e],r===`done`?(0,A.jsx)(`span`,{className:`mp29-said`,children:`, done`}):null,r===`skipped`?(0,A.jsx)(`small`,{children:` skipped`}):null]})
        ]},e)
      })})
    ]}),
    evening?null:(0,A.jsx)(`div`,{className:`mp29-act`,children:next?(0,A.jsx)(`button`,{type:`button`,className:`mp29-main`,onClick:()=>mpLook29Go(next),children:MP_LOOK29_NEXT[next]}):(0,A.jsx)(`h2`,{children:`Your morning is done`})})
  ]});
}
