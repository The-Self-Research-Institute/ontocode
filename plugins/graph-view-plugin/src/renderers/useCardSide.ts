import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import type Sigma from 'sigma';
import type { Size } from './networkFrame';
import type { Point } from './steadyLayout';

export const CARD_EDGE = 10;
const CARD_TOP = 90;
const ROOM = 12;
const GAP = 8;

export type Side = 'top' | 'bottom';
interface CardPlace { side: Side; top: number }

export function nextSide(now: Side, at: Point, reach: number, card: Size, stage: Size, top = CARD_TOP): Side {
  if (top > CARD_TOP && top + card.height + CARD_EDGE > stage.height) return 'bottom';
  const covers = (side: Side) => {
    const from = side === 'top' ? top : stage.height - CARD_EDGE - card.height;
    return at.x + reach > CARD_EDGE && at.x - reach < CARD_EDGE + card.width && at.y + reach > from && at.y - reach < from + card.height;
  };
  const other = now === 'top' ? 'bottom' : 'top';
  return covers(now) && !covers(other) ? other : now;
}

function freeTop(card: HTMLElement): number {
  const stage = card.offsetParent?.getBoundingClientRect();
  if (!stage) return CARD_TOP;
  const right = stage.left + CARD_EDGE + card.offsetWidth;
  const above = [...document.querySelectorAll('[data-above-card]')].map(item => item.getBoundingClientRect())
    .filter(item => item.height > 0 && item.left < right && item.right > stage.left);
  return Math.max(CARD_TOP, ...above.map(item => Math.round(item.bottom - stage.top) + GAP));
}

export function useCardSide(renderer: Sigma | null | undefined, id: string, card: RefObject<HTMLElement | null>): CardPlace {
  const [place, setPlace] = useState<CardPlace>({ side: 'bottom', top: CARD_TOP });
  const look = useCallback(() => {
    const node = renderer?.getNodeDisplayData(id);
    if (!renderer || !node || !card.current) return;
    const { offsetWidth: width, offsetHeight: height } = card.current;
    const at = renderer.framedGraphToViewport(node);
    const top = freeTop(card.current);
    setPlace(now => {
      const side = nextSide(now.side, at, renderer.scaleSize(node.size) + ROOM, { width, height }, renderer.getDimensions(), top);
      return side === now.side && top === now.top ? now : { side, top };
    });
  }, [renderer, id, card]);
  useLayoutEffect(look);
  useEffect(() => {
    renderer?.on('afterRender', look);
    return () => { renderer?.off('afterRender', look); };
  }, [renderer, look]);
  return place;
}
