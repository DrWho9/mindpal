/* The Help page's first two buttons: 000, then Lifeline, whole on the screen when the page opens and above "Where are you?".
 * They only repeat words the page already has. No press is ever swallowed, and there is no timer.
 */
let mpHelpPressed=null;
// Where the button that led here was, so that a second tap there does not land on a call.
window.addEventListener(`click`,e=>{
  let t=e.detail>0&&e.target instanceof Element?e.target.closest(`a,button`):null;
  if(!t){mpHelpPressed=null;return}
  // Measured on the glass, not on the page: that is where the finger is.
  let n=t.getBoundingClientRect(),r=window.visualViewport,i=r?r.offsetTop:0,a=r?r.offsetLeft:0;
  mpHelpPressed={top:n.top-i,bottom:n.bottom-i,left:n.left-a,right:n.right-a};
},!0);
// Come here with Back, or by address: nothing was pressed on the page.
window.addEventListener(`popstate`,()=>{mpHelpPressed=null},!0);
function mpHelpFirst({opening:e}){
  let t=(0,_.useRef)(null);
  (0,_.useLayoutEffect)(()=>{
    let n=t.current,r=mpHelpPressed;
    mpHelpPressed=null;
    // Chosen again under "Where are you?": the page is already open, so it stays where it is.
    if(!n||!e.current)return;
    e.current=!1;
    let i=window.visualViewport,a=[...n.children],moved=!1,shown=!0,still=!1,fits=!1,wide=0,kept=0;
    // The part of the glass between the bar on top and the tabs below, when they are there.
    function room(){
      let o=i?i.offsetTop:0,s=i?i.height:window.innerHeight,top=o,end=o+s,bar=0;
      for(let c of document.querySelectorAll(`.topbar,.bottom-tabs`)){
        let l=c.getBoundingClientRect(),u=getComputedStyle(c);
        if(u.display===`none`||!l.height||!/fixed|sticky/.test(u.position))continue;
        // With big letters the top bar's own words hang out below it.
        if(c.matches(`.topbar`)&&l.top<=o+1){bar=Math.max(l.bottom,...[...c.querySelectorAll(`*`)].map(p=>p.getBoundingClientRect()).filter(p=>p.height).map(p=>p.bottom));top=Math.max(top,bar)}
        if(c.matches(`.bottom-tabs`)&&l.top<o+s)end=Math.min(end,l.top);
      }
      let wide=i?i.width:window.innerWidth,left=i?i.offsetLeft:0;
      return{top,end,from:o,left,wide,bar};
    }
    let box=o=>o.getBoundingClientRect(),whole=o=>a.map(box).every(c=>c.top>=o.top&&c.bottom<=o.end&&c.left>=o.left-1&&c.right<=o.left+o.wide+1);
    // Is a button where the pressed one was, with some slack for a fingertip?
    let hit=(o,s,c)=>r&&s.top-o.from<r.bottom+c&&s.bottom-o.from>r.top-c&&s.left-o.left<r.right+c&&s.right-o.left>r.left-c;
    // The tabs stand still at the bottom of the page's window, so showing them moves the glass and not the page.
    let lower=()=>{let o=document.querySelector(`.bottom-tabs`),s=i?i.offsetTop:0;if(!i||!o||i.height>=window.innerHeight-1)return!1;o.scrollIntoView({block:`end`,inline:`nearest`,behavior:`instant`});return i.offsetTop>s||s>1};
    // A small phone turned on its side with large letters: no room above or below the pressed place, so both go beside it, one above the other.
    function beside(){
      let full=n.style.maxWidth;
      n.classList.remove(`is-side`);
      n.classList.add(`is-beside`);
      if(r)for(let d of[!1,!0])for(let s of[24,8,1])for(let c of[!0,!1]){
        n.classList.toggle(`is-tight`,d);
        for(let p of a)p.style.marginTop=``;
        n.style.maxWidth=full;
        n.style.marginLeft=``;
        let u=box(n).left-room().left,l=c?r.left-s-u:u+parseFloat(full)-r.right-s;
        if(l<48)continue;
        n.style.maxWidth=`${Math.floor(l)}px`;
        if(!c)n.style.marginLeft=`${Math.ceil(r.right+s-u)}px`;
        // Just under the bar on top, and then the glass over them: both bars can be off it, or nearly.
        window.scrollBy({top:box(n).top-room().bar-8,behavior:`instant`});
        for(let o of[n,a[0]])o.scrollIntoView({block:`nearest`,inline:`nearest`,behavior:`instant`});
        if(box(n).top<room().from+4)window.scrollBy({top:-4,behavior:`instant`});
        // Never with a word cut off.
        if(whole(room())&&a.every(o=>o.scrollWidth<=o.clientWidth+1)&&!a.some(o=>hit(room(),box(o),s-1)))return kept=room().wide;
      }
      n.classList.remove(`is-beside`);
      n.style.maxWidth=full;
      n.style.marginLeft=``;
      return kept=0;
    }
    function place(){
      let o=room();
      wide=o.wide;
      n.classList.remove(`is-beside`);
      n.style.marginLeft=``;
      n.style.maxWidth=`${Math.floor(Math.min(n.parentElement.clientWidth||o.wide,o.wide-16))}px`;
      let bare=()=>{for(let s of a)s.style.marginTop=``};
      // Looked at again on the same glass: they stay beside it.
      if(kept&&Math.abs(kept-wide)<=1&&beside())return;
      let raise=()=>{
        // After a turn the glass can lie to one side of a page that has grown wider than the phone.
        let s=box(n),l=room();
        if(s.left<l.left-1||s.right>l.left+l.wide+1)n.scrollIntoView({block:`nearest`,inline:`nearest`,behavior:`instant`});
        let u=box(n).top-room().top-8;
        if(Math.abs(u)>1)window.scrollBy({top:u,behavior:`instant`});
        // The page can be at its very top with the glass still lower down on it. Only this moves the glass itself.
        s=box(n);l=room();
        if(s.top<l.from||s.bottom>l.end)n.scrollIntoView({block:`nearest`,inline:`nearest`,behavior:`instant`});
      };
      let side=[o.wide>=520,o.wide<520];
      // Best: where the page opens anyway. Then just under the bar. Then moved down past the pressed place. Being seen comes first.
      // With no room for that, the two are drawn closer together, each still 48 high.
      // Last, the same again with the glass moved down the page, off the bar on top, where the page is taller than the glass.
      for(let g of[!1,!0])for(let d of[!1,!0])for(let s of[24,8,1])for(let c of side){
        if(g&&!lower())break;
        n.classList.toggle(`is-tight`,d);
        n.classList.toggle(`is-side`,c);
        bare();
        if(whole(room())&&!a.some(l=>hit(room(),box(l),s)))return;
        raise();
        if(whole(room())&&!a.some(l=>hit(room(),box(l),s)))return;
        for(let l of a)if(hit(room(),box(l),s)){
          let u=r.bottom+s+room().from-box(l).top;
          for(let p of c?a:[l])p.style.marginTop=`${Math.ceil(u)}px`;
        }
        if(whole(room())&&!a.some(l=>hit(room(),box(l),s)))return;
      }
      if(beside())return;
      bare();
      for(let d of[!1,!0])for(let s of side){n.classList.toggle(`is-tight`,d);n.classList.toggle(`is-side`,s);raise();if(whole(room()))return}
      n.classList.toggle(`is-side`,side[0]);raise();
    }
    // The two buttons push the page's own calls and texts down. None of those may land under the pressed place either.
    function rest(){
      let o=0;
      n.style.marginBottom=``;
      for(let s=0;r&&s<6;s++){
        let c=room(),l=[...n.parentElement.querySelectorAll(`a[href^="tel:"],a[href^="sms:"]`)].find(u=>!n.contains(u)&&hit(c,box(u),1));
        if(!l)return;
        o+=r.bottom+8+c.from-box(l).top;
        n.style.marginBottom=`${Math.ceil(20+o)}px`;
      }
    }
    function put(){place();rest();shown=!0;fits=whole(room())}
    let turn=()=>{
      let o=i?i.width:window.innerWidth;
      if(Math.abs(o-wide)<=1&&moved)return;
      // Turned round: brought back only for somebody who could see them. Whoever has read on is left alone.
      if(!shown&&(moved||fits)){wide=o;return}
      put();
    };
    let look=()=>{let o=room();if(still&&Math.abs(o.wide-wide)<=1)shown=whole(o)};
    let own=()=>{moved=!0};
    put();
    // The app puts its focus on the page in the next frame, and that can scroll it: looked at again in that frame and the one after.
    let again=()=>{if(!moved&&shown)put()},next=requestAnimationFrame(()=>{again();next=requestAnimationFrame(()=>{again();still=!0})});
    let sizes=typeof ResizeObserver===`function`?new ResizeObserver(again):null;
    if(sizes)for(let o of a)sizes.observe(o);
    let all=[[window,`wheel`,own],[window,`touchmove`,own],[window,`pointerdown`,own],[window,`keydown`,own],[window,`scroll`,look],[window,`resize`,turn],...(i?[[i,`resize`,turn]]:[])];
    for(let[o,s,c]of all)o.addEventListener(s,c,{passive:!0});
    return()=>{cancelAnimationFrame(next);sizes&&sizes.disconnect();for(let[o,s,c]of all)o.removeEventListener(s,c)};
  },[]);
  return(0,A.jsxs)(`div`,{className:`mp-help-first`,ref:t,children:[
    (0,A.jsx)(`a`,{className:`primary`,href:`tel:000`,children:`Call 000`}),
    (0,A.jsxs)(`a`,{className:`secondary`,href:`tel:131114`,children:[`Lifeline `,(0,A.jsx)(`span`,{children:`13 11 14`})]})
  ]});
}
