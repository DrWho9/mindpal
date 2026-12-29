export const suits = ['♠','♥','♣','♦'];
const red = card => card.suit === '♥' || card.suit === '♦';
const stacks = (lower, upper) => lower.rank === upper.rank + 1 && red(lower) !== red(upper);

export function deal(draw = 1, random = Math.random) {
  if (![1,3].includes(draw)) throw Error('Choose draw one or three');
  const stock = suits.flatMap(suit => Array.from({length:13}, (_,i) => ({suit,rank:i+1,up:false})));
  for (let i = stock.length-1; i > 0; i--) {
    const j = Math.floor(random()*(i+1));
    [stock[i],stock[j]] = [stock[j],stock[i]];
  }
  const columns = Array.from({length:7}, (_,i) => {
    const pile = stock.splice(-i-1);
    pile.at(-1).up = true;
    return pile;
  });
  return {stock,waste:[],columns,homes:suits.map(()=>[]),draw};
}

export function turn(game) {
  if (!game.stock.length) {
    game.stock = game.waste.reverse();
    game.waste = [];
    for (const card of game.stock) card.up = false;
    return;
  }
  for (let i=0; i<game.draw && game.stock.length; i++) {
    const card = game.stock.pop();
    card.up = true;
    game.waste.push(card);
  }
}

export function move(game, source, start, target) {
  const table = game.columns.includes(source);
  if (!(table || source === game.waste || game.homes.includes(source)) || source === target) return false;
  if (!Number.isInteger(start) || start < 0 || start >= source.length) return false;
  const run = source.slice(start);
  if (!table && run.length !== 1) return false;
  if (!run.every((card,i)=>card.up && (!i || stacks(run[i-1],card)))) return false;
  const first = run[0], last = target.at(-1);
  if (game.columns.includes(target)) {
    if (last ? !last.up || !stacks(last,first) : first.rank !== 13) return false;
  } else if (game.homes.includes(target)) {
    if (run.length !== 1 || suits[game.homes.indexOf(target)] !== first.suit ||
        first.rank !== (last?.rank || 0)+1) return false;
  } else return false;
  target.push(...source.splice(start));
  if (table && source.length) source.at(-1).up = true;
  return true;
}

export const won = game => game.homes.every(pile=>pile.length === 13);
