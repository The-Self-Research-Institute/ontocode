import { MOST_AT_ONCE } from '../services/graphBranches';
import { count, GRAPH_LIST_LIMIT } from '../services/graphLoad';
import type { GraphMessageContent } from './GraphMessage';

export const MOST_IN_A_DRAWING = 1500;
const MOST_ON_REQUEST = 3000;

interface Expanding { added?: number; isAdding?: boolean }
export type GraphQuestion = ({ type: 'expand' } & Expanding) | { type: 'export' };

interface Drawing extends Expanding {
  shown: number;
  total: number;
  hasMore: boolean;
  isNetwork: boolean;
  showList?: () => void;
  listHoldsAll: boolean;
  drawAll: () => void;
  addMore: () => void;
}

const NOTHING_YET = () => undefined;
const ONE_AT_A_TIME = 'Double-click a class to see what is below it, or search for a name.';

export function expandOffer({ shown, total, hasMore, isNetwork, added, isAdding, showList, listHoldsAll, drawAll, addMore }: Drawing): GraphMessageContent {
  if (shown >= total && !isAdding) return { type: 'success', message: `All ${count(total)} classes are drawn now. Zoom or move the picture to see them.` };
  const mayDrawAll = isNetwork && total <= GRAPH_LIST_LIMIT;
  const isFull = !isNetwork && shown >= MOST_IN_A_DRAWING;
  const why = !hasMore ? 'Every branch here is open.'
    : isFull ? 'More would be slow and too small to read.'
    : mayDrawAll ? 'All of them together get crowded.'
    : 'All of them together would be too small to read.';
  const where = !showList ? (hasMore ? ONE_AT_A_TIME : 'Search for a name to see another one.')
    : listHoldsAll ? 'The list shows every class.' : 'The list shows more of them.';
  const now = `This drawing ${added ? 'now shows' : 'shows'} ${count(shown)} of ${count(total)} classes.`;
  return {
    type: 'choice',
    title: 'How to see more classes',
    message: isAdding ? 'Drawing more classes…' : added && hasMore && !isFull ? `${now} Zoom or move the picture to see them.` : `${now} ${why} ${where}`,
    choices: [
      ...(showList ? [{ label: listHoldsAll ? 'Show all in the list' : 'Show the list', run: showList }] : []),
      ...(mayDrawAll ? [{ label: `Draw all ${count(total)} here`, run: drawAll }]
        : isFull || !hasMore ? [] : [{ label: `Draw up to ${MOST_AT_ONCE} more`, run: isAdding ? NOTHING_YET : addMore, busy: isAdding }])
    ]
  };
}

interface SmallDrawing { shown: number; total: number; showInNetwork?: () => void; drawAll: () => void }

export const allHereOffer = ({ shown, total, showInNetwork, drawAll }: SmallDrawing): GraphMessageContent => ({
  type: 'choice',
  title: 'How to see more',
  message: `This drawing shows ${count(shown)} of ${count(total)} nodes. All of them together would be slow and too small to read here. ${ONE_AT_A_TIME}`,
  choices: [
    ...(showInNetwork ? [{ label: 'Show all in the Network', run: showInNetwork }] : []),
    ...(total <= MOST_ON_REQUEST ? [{ label: `Draw all ${count(total)} here`, run: drawAll }] : [])
  ]
});

export const drawingAll =(total: number): GraphMessageContent => ({ type: 'waiting', message: `Drawing all ${count(total)} nodes…` });

export const allDrawn = (total: number): GraphMessageContent => ({
  type: 'success',
  message: `All ${count(total)} nodes are drawn now. Zoom in to read them, or press Collapse All and open only what you need.`
});

export const drawnSoFar = (shown: number, total: number): GraphMessageContent => ({
  type: 'success',
  message: `This picture has ${count(shown)} of the ${count(total)} classes. Press “Show more” to see how to get the others.`
});

export const EXPORTING: GraphMessageContent = { type: 'waiting', message: 'Exporting the classes. This can take a while…' };

export const exportOffer = (total: number, exportAll: () => void): GraphMessageContent => ({
  type: 'choice',
  title: 'Export all classes',
  message: total > GRAPH_LIST_LIMIT
    ? `This ontology has ${count(total)} classes. Only the first ${count(GRAPH_LIST_LIMIT)} can be exported at once, and it can take a while.`
    : `This ontology has ${count(total)} classes. Exporting them all can take a while.`,
  choices: [{ label: 'Load and export', run: exportAll }]
});
