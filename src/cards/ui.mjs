import {deal,turn,move,suits,won} from './rules.mjs';
const board = document.querySelector('#board'), status = document.querySelector('output');
const mode = document.querySelector('select');
let game, selected;
function end() {
  game = selected = null;
  board.replaceChildren();
  mode.value = '1';
  status.textContent = 'Session ended. Choose New deal to play.';
}
function begin() {
  game = deal(Number(mode.value));
  selected = null;
  status.textContent = 'New deal';
  render();
}
function button(parent,label,action,focusKey=label) {
  const element = document.createElement('button');
  element.dataset.focusKey = focusKey;
  element.textContent = label;
  element.onclick = action;
  parent.append(element);
  return element;
}
function render() {
  const focusKey = document.activeElement?.dataset.focusKey;
  board.replaceChildren();
  button(board,game.stock.length ? 'Draw · '+game.stock.length : 'Recycle waste',()=>{
    turn(game); selected=null; status.textContent=''; render();
  },'stock');
  function pile(title,cards,table,destination) {
    const row = document.createElement('div');
    row.className='pile';
    board.append(row);
    row.append(title+' ');
    if(table) row.append(cards.filter(c=>!c.up).length+' hidden ');
    cards.forEach((card,index)=>{
      if (!card.up || (!table && index !== cards.length-1)) return;
      const rank = ({1:'A',11:'J',12:'Q',13:'K'})[card.rank] || card.rank;
      const label = rank+card.suit;
      const b = button(row,label,()=>{
        selected={cards,index}; status.textContent='Selected '+label; render();
      });
      if (['♥','♦'].includes(card.suit)) b.className='red';
      b.setAttribute('aria-pressed',String(selected?.cards===cards && selected.index===index));
    });
    if(destination) button(row,'Move to '+title,()=>{
      if (!selected || !move(game,selected.cards,selected.index,cards)) {
        status.textContent='Choose a legal move.'; return;
      }
      selected=null; status.textContent=won(game)?'All four suits complete.':'Moved'; render();
    });
  }
  pile('Waste',game.waste,false,false);
  game.homes.forEach((cards,i)=>pile(suits[i]+' foundation',cards,false,true));
  game.columns.forEach((cards,i)=>pile('Column '+(i+1),cards,true,true));
  if (focusKey) board.querySelector('[data-focus-key="'+CSS.escape(focusKey)+'"]')?.focus();
}
document.querySelector('#new').onclick=begin;
document.querySelector('#end').onclick=end;
mode.onchange=begin;
addEventListener('pagehide',end);
begin();
