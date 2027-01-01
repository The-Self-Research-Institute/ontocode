import { useEffect, useRef, useState, type RefObject } from 'react';
import type Graph from 'graphology';
import type Sigma from 'sigma';

const PASSING_MS = 120;
const TO_THE_CARD_MS = 900;

export interface Renaming { id: string; value: string }

export function useHoveredClass(sigmaRef: RefObject<Sigma | null>, chosen: () => string | undefined) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<Renaming | null>(null);
  const hoveredRef = useRef<string | null>(null);
  const neighborsRef = useRef<Set<string>>(new Set());
  const renamingRef = useRef(renaming);
  renamingRef.current = renaming;
  const isOnCardRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    hoveredRef.current = hovered;
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [hovered, sigmaRef]);

  const onCard = () => hoveredRef.current ?? chosen();
  const isRenaming = () => !!renamingRef.current && renamingRef.current.id === onCard();
  const stop = () => clearTimeout(timerRef.current);
  const later = (run: () => void, ms: number) => {
    stop();
    timerRef.current = setTimeout(run, ms);
  };
  const hide = () => {
    if (isRenaming()) return;
    neighborsRef.current = new Set();
    setHovered(null);
  };
  const hideSoon = () => later(hide, TO_THE_CARD_MS);

  const watch = (renderer: Sigma, graph: Graph) => {
    const show = (id: string) => {
      neighborsRef.current = new Set(graph.neighbors(id));
      setHovered(id);
    };
    renderer.on('enterNode', ({ node }) => {
      if (isRenaming()) return;
      isOnCardRef.current = false;
      stop();
      if ((onCard() ?? node) === node) show(node);
      else later(() => show(node), PASSING_MS);
    });
    renderer.on('leaveNode', hideSoon);
    const before = hoveredRef.current;
    if (before !== null) {
      neighborsRef.current = new Set(graph.hasNode(before) ? graph.neighbors(before) : []);
      if (!isOnCardRef.current) hideSoon();
    }
    return stop;
  };

  return {
    hovered, hoveredRef, neighborsRef, renaming, watch,
    setRenaming: (next: Renaming | null) => {
      setRenaming(next);
      if (!next && !isOnCardRef.current) hideSoon();
    },
    enterCard: () => { isOnCardRef.current = true; stop(); },
    leaveCard: () => { isOnCardRef.current = false; hide(); }
  };
}
