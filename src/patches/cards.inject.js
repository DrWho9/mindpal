/** Solitaire's card on Explore, and its page. The words are stand-ins, for the owner to change. The game is in src/cards. */
function mpCardsCard(){
  return(0,A.jsxs)(`button`,{type:`button`,className:`feature-card mp-cards-entry`,onClick:()=>mpOpenHash(`Solitaire`),children:[
    (0,A.jsx)(`span`,{className:`card-type`,children:`A GAME`}),
    (0,A.jsx)(`h3`,{children:`Solitaire`}),
    (0,A.jsx)(`p`,{children:`Klondike, one or three cards at a time. It works without internet too.`}),
    (0,A.jsx)(`span`,{className:`card-link`,children:`Open solitaire`})
  ]});
}
/**
 * What a press does before and after it reaches the game, whose own files stay as they are (IN10-794, 795).
 * One press is one press: a held Enter counts once, and so do two quick taps on one button. Straight after a move or a question, a
 * second press on the same place is the end of the first, even if something else is under it by then.
 * The pressed place says the answer, and so does the line that stays under the top bar. A press never moves the page.
 * New deal asks once if a game has begun. Where Keep playing was there is only New deal, and where Deal again was no button at all, so a
 * slower second tap ends nothing either (IN10-862). Cards per draw counts from the next deal.
 */
function mpCardsPresses(page){
  let find=what=>page.querySelector(what),said=find(`output`),fresh=find(`#new`),QUICK=400,SAME=700,NEAR=30;
  let last=null,begun=!1,asking=!1,was=``,top=0,timer=0,dealt=0,pick=find(`select`);
  let named=button=>button.dataset.focusKey??button.id;
  let quiet=()=>{clearTimeout(timer);page.querySelectorAll(`[data-said]`).forEach(one=>delete one.dataset.said)};
  let ask=(on,back)=>{asking=on;page.classList.toggle(`mp-cards-asking`,on);if(on){was=said.textContent;said.textContent=`End this game?`}else back&&(said.textContent=was)};
  // Cards per draw is where Deal again was. A quick second tap doesn't open it.
  let rest=()=>{clearTimeout(dealt);page.classList.add(`mp-cards-dealt`);dealt=setTimeout(()=>page.classList.remove(`mp-cards-dealt`),SAME)};
  let same=(event,button)=>{
    if(!last||!named(button))return!1;
    let since=event.timeStamp-last.at,again=named(button)===last.name;
    return since<QUICK&&again&&event.detail>0||last.firm&&since<SAME&&(again||event.detail>0&&last.x!==null&&Math.hypot(event.clientX-last.x,event.clientY-last.y)<NEAR);
  };
  let keep=(event,name,firm)=>{last={name,firm,at:event.timeStamp,x:event.detail>0?event.clientX:null,y:event.clientY}};
  let held=event=>{event.repeat&&event.key===`Enter`&&event.target.closest(`button`)&&event.preventDefault()};
  let before=event=>{
    let button=event.target.closest(`button`);if(!button)return;
    if(same(event,button)){event.stopImmediatePropagation();return}
    quiet();top=button.getBoundingClientRect().top;
    if(button===fresh&&begun){event.stopImmediatePropagation();ask(!0);find(`#cards-keep`).focus({preventScroll:!0});keep(event,`new`,!0)}
    else if(button.id===`cards-keep`||button.id===`cards-again`){
      let yes=button.id===`cards-again`;ask(!1,!yes);last=null;yes&&(begun=!1,fresh.click(),rest());(yes?pick:fresh).focus({preventScroll:!0});keep(event,button.id,!0);
    }else asking&&ask(!1,!0);
  };
  let after=event=>{
    let button=event.target.closest(`button`),name=button?named(button):``;if(!name||button.id.startsWith(`cards-`))return;
    let words=said.textContent,to=name.startsWith(`Move to `),won=words===`All four suits complete.`,moved=to&&(won||words===`Moved`);
    if(button.id)begun=!1;else if(moved||name===`stock`)begun=!won;
    keep(event,name,moved);
    let now=[...page.querySelectorAll(`#board button`)].find(one=>named(one)===name);if(!now)return;
    // The board may have grown or shrunk above it: the pressed place stays under the finger.
    window.scrollBy({top:now.getBoundingClientRect().top-top,behavior:`instant`});event.detail===0&&now.scrollIntoView({block:`nearest`,behavior:`instant`});
    if(to){now.dataset.said=words;timer=setTimeout(quiet,4e3)}
  };
  let picked=event=>{if(event.target.matches(`select`)){event.stopImmediatePropagation();asking&&ask(!1);said.textContent=`From the next deal.`}};
  page.addEventListener(`keydown`,held,!0);page.addEventListener(`click`,before,!0);page.addEventListener(`click`,after);page.addEventListener(`change`,picked,!0);
  // How tall the top bar and the line are, so neither lies over what the keyboard is on. The line has room for its longest answer from the start.
  let bar=document.querySelector(`.topbar`),under=()=>{
    let how=bar&&getComputedStyle(bar).position;page.style.setProperty(`--mp-cards-under`,`${how===`sticky`||how===`fixed`?bar.offsetHeight:0}px`);
    let copy=said.cloneNode();copy.removeAttribute(`role`);copy.style.cssText=`position:absolute;visibility:hidden;min-height:0;box-sizing:border-box;width:${said.offsetWidth}px`;page.append(copy);
    let tall=[`Choose a legal move.`,`All four suits complete.`,`Selected 10♠`].map(words=>{copy.textContent=words;return Math.ceil(copy.getBoundingClientRect().height)});copy.remove();page.style.setProperty(`--mp-cards-line`,`${Math.max(...tall)}px`);
  };
  let size=new ResizeObserver(under);size.observe(said);bar&&size.observe(bar);window.addEventListener(`resize`,under);under();
  return()=>{quiet();clearTimeout(dealt);page.removeEventListener(`keydown`,held,!0);page.removeEventListener(`click`,before,!0);page.removeEventListener(`click`,after);page.removeEventListener(`change`,picked,!0);size.disconnect();window.removeEventListener(`resize`,under)};
}
/**
 * After Back to Explore, a second tap on the same place would open the card that's there by then (IN10-1122). For a second and a half that one
 * place opens nothing. Anywhere else, the keyboard, the bars at the top and bottom, and every way to help answer at once: whatever calls or
 * texts, whatever its words say, and everything on the help page.
 */
function mpCardsLeft(press){
  if(!press.detail)return;
  let LONG=1500,NEAR=30,until=press.timeStamp+LONG,{clientX:x,clientY:y}=press;
  let second=event=>{
    let on=event.target.closest?.(`main button,main a,main summary,main label,main input,main select`);
    if(event.timeStamp>=until||!event.detail||!on||Math.hypot(event.clientX-x,event.clientY-y)>=NEAR)return;
    if(/^(tel|sms):/i.test(on.getAttribute(`href`)||``)||/support|help|call|lifeline|000/i.test(on.textContent)||document.querySelector(`.mp-help-first`))return;
    event.preventDefault();event.stopImmediatePropagation();
  };
  window.addEventListener(`click`,second,!0);setTimeout(()=>window.removeEventListener(`click`,second,!0),LONG);
}
function mpCardsPage({onBack}){
  let page=(0,_.useRef)(null);
  // It starts at its top however far down Explore was. The game draws its own cards in the empty box. Leaving the page ends it, and nothing is kept.
  (0,_.useEffect)(()=>{window.scrollTo({top:0,behavior:`instant`});let end=mpCards.start(page.current),still=mpCardsPresses(page.current);return()=>{still();end()}},[]);
  return(0,A.jsxs)(`section`,{className:`mp-lane mp-lane-cards`,"aria-label":`Solitaire`,ref:page,children:[
    (0,A.jsx)(`p`,{className:`eyebrow`,children:`A GAME`}),
    (0,A.jsx)(`h1`,{children:`Solitaire`}),
    (0,A.jsx)(`p`,{children:`Select a card or run, then choose a destination. A game ends when you leave this page.`}),
    (0,A.jsxs)(`div`,{className:`mp-cards-top`,children:[
      // The question takes the others' places, so nothing below it moves. Each pair shares one place: New deal with the safe answer, just as
      // wide, and Cards per draw with Deal again. End session shares its place with nothing.
      (0,A.jsxs)(`div`,{className:`mp-cards-place`,children:[(0,A.jsx)(`button`,{className:`mp-cards-play`,type:`button`,id:`new`,children:`New deal`}),(0,A.jsx)(`button`,{className:`mp-cards-ask`,type:`button`,id:`cards-keep`,children:`Keep playing`})]}),
      (0,A.jsxs)(`div`,{className:`mp-cards-place`,children:[(0,A.jsxs)(`label`,{className:`mp-cards-play`,children:[`Cards per draw `,(0,A.jsxs)(`select`,{children:[(0,A.jsx)(`option`,{children:`1`}),(0,A.jsx)(`option`,{children:`3`})]})]}),(0,A.jsx)(`button`,{className:`mp-cards-ask`,type:`button`,id:`cards-again`,children:`Deal again`})]}),
      (0,A.jsx)(`div`,{className:`mp-cards-place`,children:(0,A.jsx)(`button`,{className:`mp-cards-play`,type:`button`,id:`end`,children:`End session`})})
    ]}),
    (0,A.jsx)(`output`,{role:`status`}),
    (0,A.jsx)(`div`,{id:`board`}),
    (0,A.jsx)(`button`,{className:`text-button mp-cards-back`,type:`button`,onClick:event=>{mpCardsLeft(event);onBack()},children:`Back to Explore`})
  ]});
}
