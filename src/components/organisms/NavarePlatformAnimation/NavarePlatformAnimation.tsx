'use client';
import type { SolutionCard } from '@/components/molecules/LandingPageServiceSection/LandingPageServiceSection';
import { useEffect, useRef } from 'react';
import NavarePlatformCard from '@/components/molecules/NavarePlatformCard/NavarePlatformCard';
import { buildPlatformCards } from '@/components/organisms/NavarePlatformAnimation/buildPlatformCards';
import './NavarePlatformAnimation.css';

interface NavarePlatformAnimationProps {
  solutionSectionCard?: SolutionCard[];
}

// Circuit lines are plain CSS segments laid out in NavarePlatformAnimation.css.
const segments = [
  'nvp-seg-q-v nvp-v',
  'nvp-seg-hub-v nvp-v',
  'nvp-seg-c-d nvp-h',
  'nvp-seg-c-v nvp-v',
  'nvp-seg-bus nvp-h',
  'nvp-seg-loop-h nvp-h',
  'nvp-seg-loop-v nvp-v',
  'nvp-seg-row nvp-h',
  'nvp-seg-s-v nvp-v',
  'nvp-seg-s-h nvp-h',
  'nvp-seg-fb-v1 nvp-v',
  'nvp-seg-fb-h nvp-h',
  'nvp-seg-fb-v2 nvp-v',
];

// Travelling dots. Each route is the ordered list of line pieces a dot runs along, with the
// direction it travels on each piece: `rev` means against the piece's drawn direction
// (right to left for a horizontal piece, bottom to top for a vertical one).
// A dot follows its whole route at one steady speed, hands over from one piece to the next
// at the corner, and fades in at the start and out at the end of the route.
interface RoutePiece {
  cls: string;
  rev?: boolean;
}
const routes: { start: number; pieces: RoutePiece[] }[] = [
  // Transport -> diamond
  { start: 0, pieces: [{ cls: 'loop-h', rev: true }, { cls: 'loop-v' }, { cls: 'row', rev: true }] },
  // Container -> diamond
  { start: 0.5, pieces: [{ cls: 'c-d' }, { cls: 'c-v' }, { cls: 'bus' }] },
  // Scanning -> hub
  { start: 1, pieces: [{ cls: 's-v', rev: true }, { cls: 's-h' }] },
  // hub -> Freight (runs the other way, from the hub out to the card)
  { start: 1.5, pieces: [{ cls: 'fb-v2' }, { cls: 'fb-h' }, { cls: 'fb-v1', rev: true }] },
  // hub -> quote badge
  { start: 2, pieces: [{ cls: 'hub-v', rev: true }, { cls: 'q-v', rev: true }] },
];

const DOT_SIZE = 5; // px, matches .nvp-dot
const SPEED = 40; // px per second along a route
const FADE = 0.2; // seconds to fade in at the start and out at the end of a route
const DOT_GAP = 3; // seconds between one dot and the next on a route: a steady, endless stream

function startDotAnimations(stage: HTMLElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return () => {};
  }

  const planned = routes.map((route) => {
    let distance = 0;
    const pieces = route.pieces.map((piece) => {
      const el = stage.querySelector<HTMLElement>(`.nvp-seg-${piece.cls}`);
      const horizontal = !!el?.classList.contains('nvp-h');
      const length = el ? (horizontal ? el.offsetWidth : el.offsetHeight) : 0;
      const entry = { el, horizontal, length, rev: !!piece.rev, from: distance };
      distance += length;
      return entry;
    });
    return { start: route.start, pieces, duration: distance / SPEED };
  });

  // Routes that merge onto the same piece (the line from the diamond down to the hub) are spread
  // evenly over one DOT_GAP, so the dots that share that piece are equally spaced, not bunched.
  const merged = planned.filter(r => r.pieces.some(p => p.el?.classList.contains('nvp-seg-hub-v')));
  merged.forEach((route, slot) => {
    const reach = (route.pieces.find(p => p.el?.classList.contains('nvp-seg-hub-v'))?.from ?? 0) / SPEED;
    const offset = (slot * DOT_GAP) / merged.length - reach;
    route.start = ((offset % DOT_GAP) + DOT_GAP) % DOT_GAP;
  });

  // One loop is a whole number of gaps long and at least as long as the longest route, so a
  // route emits a dot every DOT_GAP seconds with no break when the loop restarts: a dot still
  // on its way when the loop ends simply carries on at the start of the next one.
  const gaps = Math.ceil(Math.max(...planned.map(r => r.duration)) / DOT_GAP);
  const cycle = gaps * DOT_GAP;
  const dots: HTMLElement[] = [];
  const animations: Animation[] = [];

  for (const route of planned) {
    for (let n = 0; n < gaps; n++) {
      const begin = route.start + n * DOT_GAP; // when this dot leaves the card
      const routeEnd = begin + route.duration;
      const opacityAt = (u: number) =>
        Math.max(0, Math.min(1, (u - begin) / FADE, (routeEnd - u) / FADE));

      for (const piece of route.pieces) {
        if (!piece.el || piece.length <= DOT_SIZE) {
          continue;
        }

        const travel = piece.length - DOT_SIZE;
        const t0 = begin + piece.from / SPEED; // when the dot enters this piece
        const t1 = t0 + piece.length / SPEED; // when it leaves
        const posAt = (u: number) => {
          const f = Math.max(0, Math.min(1, (u - t0) / (t1 - t0)));
          return travel * (piece.rev ? 1 - f : f);
        };
        const move = (u: number) =>
          `translate${piece.horizontal ? 'X' : 'Y'}(${posAt(u)}px)`;

        // the time on this piece, cut where it crosses the end of a loop
        const frames: { offset: number; opacity: number; transform: string }[] = [];
        const frame = (u: number, loops: number, opacity: number) => ({
          offset: (u - loops * cycle) / cycle,
          opacity,
          transform: move(u),
        });
        const first = Math.floor(t0 / cycle);
        const last = Math.floor((t1 - 1e-9) / cycle);
        for (let loops = first; loops <= last; loops++) {
          const ua = Math.max(t0, loops * cycle);
          const ub = Math.min(t1, (loops + 1) * cycle);
          const inside = [ua, t0 + FADE, t1 - FADE, ub].filter(u => u >= ua && u <= ub);
          frames.push(
            frame(ua, loops, 0),
            ...inside.map(u => frame(u, loops, opacityAt(u))),
            frame(ub, loops, 0),
          );
        }

        const dot = document.createElement('i');
        dot.className = 'nvp-dot';
        piece.el.appendChild(dot);
        dots.push(dot);

        animations.push(
          dot.animate(
            [
              { offset: 0, opacity: 0, transform: move(t0) },
              ...frames,
              { offset: 1, opacity: 0, transform: move(t1) },
            ].sort((x, y) => x.offset - y.offset),
            { duration: cycle * 1000, iterations: Infinity, easing: 'linear' },
          ),
        );
      }
    }
  }

  return () => {
    animations.forEach(animation => animation.cancel());
    dots.forEach(dot => dot.remove());
  };
}

export default function NavarePlatformAnimation({ solutionSectionCard }: NavarePlatformAnimationProps) {
  const cards = buildPlatformCards(solutionSectionCard);
  const stageRef = useRef<HTMLDivElement>(null);

  // Build the dots once the lines are laid out, and again whenever the diagram is resized
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) {
      return undefined;
    }

    let stop = startDotAnimations(stage);
    let lastWidth = stage.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (stage.offsetWidth !== lastWidth) {
        lastWidth = stage.offsetWidth;
        stop();
        stop = startDotAnimations(stage);
      }
    });
    observer.observe(stage);

    return () => {
      observer.disconnect();
      stop();
    };
  }, []);

  return (
    <div className="nvp">
      <div aria-label="Navare platform products" className="nvp-stage" ref={stageRef} role="group">
        {segments.map(cls => (
          <span aria-hidden="true" className={`nvp-seg ${cls}`} key={cls} />
        ))}
        <span aria-hidden="true" className="nvp-diamond" />
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative inline SVG data URI */}
        <img alt="" className="nvp-decor nvp-quote" src="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAiIGhlaWdodD0iODAiIHZpZXdCb3g9IjAgMjUgODAgODAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxjaXJjbGUgY3g9IjQwIiBjeT0iNjUiIHI9IjM0LjUiIGZpbGw9InVybCgjcGFpbnQwX2xpbmVhcl8xNjIwXzE3NjQpIiBzdHJva2U9IiMwRDMxMjQiLz4KPGNpcmNsZSBjeD0iNDAiIGN5PSI2NSIgcj0iMzkuNSIgc3Ryb2tlPSIjMEExRTE4Ii8+CjxwYXRoIGQ9Ik00OC41IDc3Ljc1QzQ2LjkxNjcgNzcuNzUgNDUuNSA3Ny4yNzA4IDQ0LjI1IDc2LjMxMjVDNDMgNzUuMzU0MiA0Mi4yNSA3NC4zNTQyIDQyIDczLjMxMjVDNDEuNzkxNyA3Mi4yNzA4IDQxLjY4NzUgNzEuMjcwOCA0MS42ODc1IDcwLjMxMjVDNDEuNjg3NSA2OS4yMjkyIDQxLjgzMzMgNjcuODk1OCA0Mi4xMjUgNjYuMzEyNUM0Mi40NTgzIDY0LjcyOTIgNDIuODU0MiA2My4zMTI1IDQzLjMxMjUgNjIuMDYyNUM0My43MjkyIDYwLjkzNzUgNDQuMjcwOCA1OS43MjkyIDQ0LjkzNzUgNTguNDM3NUM0NS42MDQyIDU3LjE0NTggNDYuMjA4MyA1Ni4wODMzIDQ2Ljc1IDU1LjI1QzQ2Ljc5MTcgNTUuMjA4MyA0Ny4zMTI1IDU0LjM5NTggNDguMzEyNSA1Mi44MTI1TDQ5LjM3NSA1MS4zMTI1TDUyLjg3NSA1My4yNUM0OS44NzUgNTcuNTQxNyA0OC4zNzUgNjEuMjUgNDguMzc1IDY0LjM3NUM0OS41IDY0LjM3NSA1MC41ODMzIDY0LjY0NTggNTEuNjI1IDY1LjE4NzVDNTIuNjY2NyA2NS43MjkyIDUzLjUgNjYuNSA1NC4xMjUgNjcuNUM1NC43OTE3IDY4LjQ1ODMgNTUuMTI1IDY5LjU4MzMgNTUuMTI1IDcwLjg3NUM1NS4xMjUgNzIuNzkxNyA1NC40NTgzIDc0LjQxNjcgNTMuMTI1IDc1Ljc1QzUxLjgzMzMgNzcuMDgzMyA1MC4yOTE3IDc3Ljc1IDQ4LjUgNzcuNzVaTTI3Ljg3NSA3Ny42MjVDMjYuMjkxNyA3Ny42MjUgMjQuODc1IDc3LjE0NTggMjMuNjI1IDc2LjE4NzVDMjIuMzc1IDc1LjIyOTIgMjEuNjI1IDc0LjIyOTIgMjEuMzc1IDczLjE4NzVDMjEuMTY2NyA3Mi4xNDU4IDIxLjA2MjUgNzEuMTQ1OCAyMS4wNjI1IDcwLjE4NzVDMjEuMDYyNSA2OS4xMDQyIDIxLjIwODMgNjcuNzcwOCAyMS41IDY2LjE4NzVDMjEuODMzMyA2NC42MDQyIDIyLjIyOTIgNjMuMTg3NSAyMi42ODc1IDYxLjkzNzVDMjMuMTA0MiA2MC44MTI1IDIzLjY0NTggNTkuNjA0MiAyNC4zMTI1IDU4LjMxMjVDMjQuOTc5MiA1Ny4wMjA4IDI1LjU4MzMgNTUuOTU4MyAyNi4xMjUgNTUuMTI1QzI2LjE2NjcgNTUuMDgzMyAyNi42ODc1IDU0LjI3MDggMjcuNjg3NSA1Mi42ODc1TDI4Ljc1IDUxLjE4NzVMMzIuMjUgNTMuMTI1QzI5LjI1IDU3LjQxNjcgMjcuNzUgNjEuMTI1IDI3Ljc1IDY0LjI1QzI4Ljg3NSA2NC4yNSAyOS45NTgzIDY0LjUyMDggMzEgNjUuMDYyNUMzMi4wNDE3IDY1LjYwNDIgMzIuODc1IDY2LjM3NSAzMy41IDY3LjM3NUMzNC4xNjY3IDY4LjMzMzMgMzQuNSA2OS40NTgzIDM0LjUgNzAuNzVDMzQuNSA3Mi42NjY3IDMzLjgzMzMgNzQuMjkxNyAzMi41IDc1LjYyNUMzMS4yMDgzIDc2Ljk1ODMgMjkuNjY2NyA3Ny42MjUgMjcuODc1IDc3LjYyNVoiIGZpbGw9InVybCgjcGFpbnQxX2xpbmVhcl8xNjIwXzE3NjQpIi8+CjxwYXRoIGQ9Ik0zOS41IDkwQzQ2LjUyODIgOTAgNTMuMjY4NiA4Ny4yMDggNTguMjM4MyA4Mi4yMzgzQzYzLjIwOCA3Ny4yNjg2IDY2IDcwLjUyODIgNjYgNjMuNUM2NiA1Ni40NzE4IDYzLjIwOCA0OS43MzE0IDU4LjIzODMgNDQuNzYxN0M1My4yNjg2IDM5Ljc5MiA0Ni41MjgyIDM3IDM5LjUgMzdMMzkuNSAzOC41Nzg1QzQ2LjEwOTYgMzguNTc4NSA1Mi40NDg1IDQxLjIwNDIgNTcuMTIyMSA0NS44Nzc5QzYxLjc5NTggNTAuNTUxNiA2NC40MjE1IDU2Ljg5MDQgNjQuNDIxNSA2My41QzY0LjQyMTUgNzAuMTA5NiA2MS43OTU4IDc2LjQ0ODUgNTcuMTIyMSA4MS4xMjIxQzUyLjQ0ODUgODUuNzk1OCA0Ni4xMDk2IDg4LjQyMTUgMzkuNSA4OC40MjE1TDM5LjUgOTBaIiBmaWxsPSJ1cmwoI3BhaW50Ml9saW5lYXJfMTYyMF8xNzY0KSIvPgo8cGF0aCBkPSJNMzkuNSAzN0MzMi40NzE4IDM3IDI1LjczMTQgMzkuNzkyIDIwLjc2MTcgNDQuNzYxN0MxNS43OTIgNDkuNzMxNCAxMyA1Ni40NzE4IDEzIDYzLjVDMTMgNzAuNTI4MiAxNS43OTIgNzcuMjY4NiAyMC43NjE3IDgyLjIzODNDMjUuNzMxNCA4Ny4yMDggMzIuNDcxOCA5MCAzOS41IDkwTDM5LjUgODguNDIxNUMzMi44OTA0IDg4LjQyMTUgMjYuNTUxNSA4NS43OTU4IDIxLjg3NzkgODEuMTIyMUMxNy4yMDQyIDc2LjQ0ODQgMTQuNTc4NSA3MC4xMDk2IDE0LjU3ODUgNjMuNUMxNC41Nzg1IDU2Ljg5MDQgMTcuMjA0MiA1MC41NTE1IDIxLjg3NzkgNDUuODc3OUMyNi41NTE1IDQxLjIwNDIgMzIuODkwNCAzOC41Nzg1IDM5LjUgMzguNTc4NUwzOS41IDM3WiIgZmlsbD0idXJsKCNwYWludDNfbGluZWFyXzE2MjBfMTc2NCkiLz4KPGRlZnM+CjxsaW5lYXJHcmFkaWVudCBpZD0icGFpbnQwX2xpbmVhcl8xNjIwXzE3NjQiIHgxPSI0MCIgeTE9IjMwIiB4Mj0iNDAiIHkyPSIxMDAiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj4KPHN0b3Agc3RvcC1jb2xvcj0iIzEyMzEyOCIvPgo8c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwNjE4MTIiLz4KPC9saW5lYXJHcmFkaWVudD4KPGxpbmVhckdyYWRpZW50IGlkPSJwYWludDFfbGluZWFyXzE2MjBfMTc2NCIgeDE9IjM4IiB5MT0iNTQiIHgyPSIzOCIgeTI9IjgwIiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CjxzdG9wIHN0b3AtY29sb3I9IiMyRUQ5NjAiLz4KPHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMEY1NDIzIi8+CjwvbGluZWFyR3JhZGllbnQ+CjxsaW5lYXJHcmFkaWVudCBpZD0icGFpbnQyX2xpbmVhcl8xNjIwXzE3NjQiIHgxPSI1My4wMjA0IiB5MT0iODcuODM2NyIgeDI9IjQxLjEyMjQiIHkyPSI0MC4yNDQ5IiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CjxzdG9wIHN0b3AtY29sb3I9IiMyRUQ5NjAiLz4KPHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMEIzNzE4Ii8+CjwvbGluZWFyR3JhZGllbnQ+CjxsaW5lYXJHcmFkaWVudCBpZD0icGFpbnQzX2xpbmVhcl8xNjIwXzE3NjQiIHgxPSIyNS45Nzk2IiB5MT0iMzkuMTYzMyIgeDI9IjM3Ljg3NzYiIHkyPSI4Ni43NTUxIiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CjxzdG9wIHN0b3AtY29sb3I9IiMyRUQ5NjAiLz4KPHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMEIzNzE4Ii8+CjwvbGluZWFyR3JhZGllbnQ+CjwvZGVmcz4KPC9zdmc+Cg==" />
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative inline SVG data URI */}
        <img alt="" className="nvp-decor nvp-waves" src="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTkxIiBoZWlnaHQ9IjE0MyIgdmlld0JveD0iNDcgOTggMTkxIDE0MyIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTYxLjE5MjMgMTkwLjUzNkM3My41OTIzIDE5Ny43MzYgODcuMzU5IDE4Ni4yMDMgOTIuNjkyMyAxNzkuNTM2QzEwMC40OTkgMTcxLjUgMTIzLjg5MiAxNjYuMzM1IDE0Mi42OTIgMTc5LjUzNkMxNjYuMTkyIDE5Ni4wMzcgMTY4Ljk5OSAxODkuNjU3IDE3OC4xOTIgMTg3LjUzNUMxODMuOTk5IDE4Ni4xOTUgMTkzLjY5MiAxNjkuMDM2IDE4NS4xOTIgMTU2LjUzNkMxNzYuNjkyIDE0NC4wMzYgMTU5LjE5MiAxNDMuMDM2IDE1MC4xOTIgMTUxLjUzNkMxNDIuOTkyIDE1OC4zMzYgMTMzLjE5MiAxNjMuMDM2IDEyOS4xOTIgMTY0LjUzNkMxMTguOTk5IDE2OC4zNTggMTAxLjk5OSAxNjYgOTIuNjkyMyAxNTguNTM2Qzg1LjUwODMgMTUyLjc3NSA3OS41MjU2IDE0Ny43MDMgNzYuMTkyMyAxNDcuMDM2QzU3LjM5MjMgMTQzLjQzNiA0OS42OTIzIDE1Ny4yMDMgNDguMTkyMyAxNjQuNTM2QzQ3LjM1OSAxNzAuMjAzIDQ4Ljc5MjMgMTgzLjMzNiA2MS4xOTIzIDE5MC41MzZaIiBmaWxsPSJ1cmwoI3BhaW50MF9saW5lYXJfMTYyMF8xNzYzKSIgc3Ryb2tlPSIjMjk1MDM0IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz4KPHBhdGggZD0iTTEwOS4xOTIgMTQzLjUzNkMxMjEuNTkyIDE1MC43MzYgMTM1LjM1OSAxMzkuMjAzIDE0MC42OTIgMTMyLjUzNkMxNDguNDk5IDEyNC41IDE3MS44OTIgMTE5LjMzNSAxOTAuNjkyIDEzMi41MzZDMjE0LjE5MiAxNDkuMDM3IDIxNi45OTkgMTQyLjY1NyAyMjYuMTkyIDE0MC41MzVDMjMxLjk5OSAxMzkuMTk1IDI0MS42OTIgMTIyLjAzNiAyMzMuMTkyIDEwOS41MzZDMjI0LjY5MiA5Ny4wMzY1IDIwNy4xOTIgOTYuMDM2NSAxOTguMTkyIDEwNC41MzZDMTkwLjk5MiAxMTEuMzM2IDE4MS4xOTIgMTE2LjAzNiAxNzcuMTkyIDExNy41MzZDMTY2Ljk5OSAxMjEuMzU4IDE0OS45OTkgMTE5IDE0MC42OTIgMTExLjUzNkMxMzMuNTA4IDEwNS43NzUgMTI3LjUyNiAxMDAuNzAzIDEyNC4xOTIgMTAwLjAzNkMxMDUuMzkyIDk2LjQzNjEgOTcuNjkyMyAxMTAuMjAzIDk2LjE5MjMgMTE3LjUzNkM5NS4zNTkgMTIzLjIwMyA5Ni43OTIzIDEzNi4zMzYgMTA5LjE5MiAxNDMuNTM2WiIgZmlsbD0idXJsKCNwYWludDFfbGluZWFyXzE2MjBfMTc2MykiIHN0cm9rZT0iIzI5NTAzNCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CjxnIGZpbHRlcj0idXJsKCNmaWx0ZXIwX2RfMTYyMF8xNzYzKSIgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMzMgMTQ4KSI+CjxwYXRoIGQ9Ik03Ni4xOTIzIDg5LjUzNjFDODguNTkyMyA5Ni43MzYxIDEwMi4zNTkgODUuMjAyOCAxMDcuNjkyIDc4LjUzNjFDMTE1LjQ5OSA3MC41IDEzOC44OTIgNjUuMzM1MyAxNTcuNjkyIDc4LjUzNjFDMTgxLjE5MiA5NS4wMzcgMTg0LjQ5OSA4OSAxOTMuMTkyIDg2LjUzNTJDMTk4LjkyNiA4NC45MDk0IDIwOC42OTIgNjguMDM2NCAyMDAuMTkyIDU1LjUzNjVDMTkxLjY5MiA0My4wMzY1IDE3NC4xOTIgNDIuMDM2NSAxNjUuMTkyIDUwLjUzNjVDMTU3Ljk5MiA1Ny4zMzY1IDE0OC4xOTIgNjIuMDM2MiAxNDQuMTkyIDYzLjUzNjFDMTMzLjk5OSA2Ny4zNTgyIDExNi45OTkgNjUgMTA3LjY5MiA1Ny41MzY1QzEwMC41MDggNTEuNzc1NCA5NC41MjU2IDQ2LjcwMjkgOTEuMTkyMyA0Ni4wMzYxQzcyLjM5MjMgNDIuNDM2MSA2NC42OTIzIDU2LjIwMjggNjMuMTkyMyA2My41MzYxQzYyLjM1OSA2OS4yMDI4IDYzLjc5MjMgODIuMzM2MSA3Ni4xOTIzIDg5LjUzNjFaIiBmaWxsPSJ1cmwoI3BhaW50Ml9saW5lYXJfMTYyMF8xNzYzKSIvPgo8cGF0aCBkPSJNNzYuMTkyMyA4OS41MzYxQzg4LjU5MjMgOTYuNzM2MSAxMDIuMzU5IDg1LjIwMjggMTA3LjY5MiA3OC41MzYxQzExNS40OTkgNzAuNSAxMzguODkyIDY1LjMzNTMgMTU3LjY5MiA3OC41MzYxQzE4MS4xOTIgOTUuMDM3IDE4NC40OTkgODkgMTkzLjE5MiA4Ni41MzUyQzE5OC45MjYgODQuOTA5NCAyMDguNjkyIDY4LjAzNjQgMjAwLjE5MiA1NS41MzY1QzE5MS42OTIgNDMuMDM2NSAxNzQuMTkyIDQyLjAzNjUgMTY1LjE5MiA1MC41MzY1QzE1Ny45OTIgNTcuMzM2NSAxNDguMTkyIDYyLjAzNjIgMTQ0LjE5MiA2My41MzYxQzEzMy45OTkgNjcuMzU4MiAxMTYuOTk5IDY1IDEwNy42OTIgNTcuNTM2NUMxMDAuNTA4IDUxLjc3NTQgOTQuNTI1NiA0Ni43MDI5IDkxLjE5MjMgNDYuMDM2MUM3Mi4zOTIzIDQyLjQzNjEgNjQuNjkyMyA1Ni4yMDI4IDYzLjE5MjMgNjMuNTM2MUM2Mi4zNTkgNjkuMjAyOCA2My43OTIzIDgyLjMzNjEgNzYuMTkyMyA4OS41MzYxWiIgc3Ryb2tlPSIjMjk1MDM0IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz4KPC9nPgo8ZGVmcz4KPGZpbHRlciBpZD0iZmlsdGVyMF9kXzE2MjBfMTc2MyIgeD0iMCIgeT0iMCIgd2lkdGg9IjIxMC41MjUiIGhlaWdodD0iMTE2LjgyIiBmaWx0ZXJVbml0cz0idXNlclNwYWNlT25Vc2UiIGNvbG9yLWludGVycG9sYXRpb24tZmlsdGVycz0ic1JHQiI+CjxmZUZsb29kIGZsb29kLW9wYWNpdHk9IjAiIHJlc3VsdD0iQmFja2dyb3VuZEltYWdlRml4Ii8+CjxmZUNvbG9yTWF0cml4IGluPSJTb3VyY2VBbHBoYSIgdHlwZT0ibWF0cml4IiB2YWx1ZXM9IjAgMCAwIDAgMCAwIDAgMCAwIDAgMCAwIDAgMCAwIDAgMCAwIDEyNyAwIiByZXN1bHQ9ImhhcmRBbHBoYSIvPgo8ZmVPZmZzZXQgZHg9Ii0yOCIgZHk9Ii0xMCIvPgo8ZmVHYXVzc2lhbkJsdXIgc3RkRGV2aWF0aW9uPSIxNy4yNSIvPgo8ZmVDb21wb3NpdGUgaW4yPSJoYXJkQWxwaGEiIG9wZXJhdG9yPSJvdXQiLz4KPGZlQ29sb3JNYXRyaXggdHlwZT0ibWF0cml4IiB2YWx1ZXM9IjAgMCAwIDAgMCAwIDAgMCAwIDAgMCAwIDAgMCAwIDAgMCAwIDAuMjUgMCIvPgo8ZmVCbGVuZCBtb2RlPSJub3JtYWwiIGluMj0iQmFja2dyb3VuZEltYWdlRml4IiByZXN1bHQ9ImVmZmVjdDFfZHJvcFNoYWRvd18xNjIwXzE3NjMiLz4KPGZlQmxlbmQgbW9kZT0ibm9ybWFsIiBpbj0iU291cmNlR3JhcGhpYyIgaW4yPSJlZmZlY3QxX2Ryb3BTaGFkb3dfMTYyMF8xNzYzIiByZXN1bHQ9InNoYXBlIi8+CjwvZmlsdGVyPgo8bGluZWFyR3JhZGllbnQgaWQ9InBhaW50MF9saW5lYXJfMTYyMF8xNzYzIiB4MT0iMTMxLjY5MiIgeTE9IjE4MC4wMzUiIHgyPSIxMzQuMTkyIiB5Mj0iMTU2LjAzNSIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPgo8c3RvcCBzdG9wLWNvbG9yPSIjMkM2RjMyIi8+CjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzE1M0IyQiIvPgo8L2xpbmVhckdyYWRpZW50Pgo8bGluZWFyR3JhZGllbnQgaWQ9InBhaW50MV9saW5lYXJfMTYyMF8xNzYzIiB4MT0iMTc5LjY5MiIgeTE9IjEzMy4wMzUiIHgyPSIxODIuMTkyIiB5Mj0iMTA5LjAzNSIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPgo8c3RvcCBzdG9wLWNvbG9yPSIjMkM2RjMyIi8+CjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzE1M0IyQiIvPgo8L2xpbmVhckdyYWRpZW50Pgo8bGluZWFyR3JhZGllbnQgaWQ9InBhaW50Ml9saW5lYXJfMTYyMF8xNzYzIiB4MT0iMTQ2LjY5MiIgeTE9Ijc5LjAzNTIiIHgyPSIxNDkuMTkyIiB5Mj0iNTUuMDM1MiIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPgo8c3RvcCBzdG9wLWNvbG9yPSIjMkM2RjMyIi8+CjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzE1M0IyQiIvPgo8L2xpbmVhckdyYWRpZW50Pgo8L2RlZnM+Cjwvc3ZnPgo=" />

        {cards.map(card => (
          <NavarePlatformCard
            key={card.variant}
            ariaLabel={card.ariaLabel}
            description={card.description}
            href={card.href}
            logo={card.logo}
            logoAlt={card.logoAlt}
            title={card.title}
            variant={card.variant}
          />
        ))}
      </div>
    </div>
  );
}
