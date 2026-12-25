'use client';
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { ArrowLeft, Focus, Pause, Play, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { Poke } from '@/components/blockchain/BlockchainRoom';
import {
  initialWorld,
  tick,
  readyToSeal,
  forgeBlock,
  commitBlock,
  toggle,
  bump,
  alter,
  auditChain,
  fingerprint,
  onlineCount,
  type World,
} from '@/components/blockchain/simulation';
import './blockchain.css';
const BlockchainRoom = lazy(
  () => import('@/components/blockchain/BlockchainRoom'),
);
class SceneBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="chain-loading">
        The workshop needs WebGL, which this browser couldn’t start. Try another
        browser or turn on hardware acceleration.
      </p>
    ) : (
      this.props.children
    );
  }
}
const letter = (i: number) => String.fromCharCode(65 + i);

/** Seconds since load, frozen while paused, shared by logic and renderer. */
function createClock() {
  let offset = 0;
  let frozenAt: number | null = null;
  const real = () => performance.now() / 1000;
  return {
    now: () => (frozenAt ?? real()) - offset,
    pause() {
      frozenAt ??= real();
    },
    resume() {
      if (frozenAt === null) return;
      offset += real() - frozenAt;
      frozenAt = null;
    },
  };
}

export default function BlockchainPage() {
  const router = useRouter();
  const [view, setView] = useState(0);
  const [clock] = useState(createClock);
  const [world, setWorld] = useState(() => initialWorld(clock.now()));
  const current = useRef(world);
  const [audit, setAudit] = useState<boolean[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [contentHash, setContentHash] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [tried, setTried] = useState<Poke[]>([]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (selected !== null) setSelected(null);
      else router.push('/');
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [selected, router]);
  /** Every change goes through here so the interval always sees the latest world. */
  function update(change: (w: World) => World) {
    current.current = change(current.current);
    setWorld(current.current);
  }
  const tryIt = (poke: Poke) =>
    setTried((t) => (t.includes(poke) ? t : [...t, poke]));
  // A visitor's own action stays on screen a while before narration resumes.
  const [poke, setPoke] = useState<{ text: string; until: number } | null>(
    null,
  );
  const note = (text: string) => setPoke({ text, until: clock.now() + 6 });

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      const now = clock.now();
      update((w) => tick(w, now));
      const w = current.current;
      if (!readyToSeal(w, now)) return;
      update((x) => ({ ...x, sealing: true }));
      forgeBlock(w)
        .then((block) => update((x) => commitBlock(x, block, clock.now())))
        .catch(() => {
          setPaused(true);
          setPoke({
            text: 'This browser couldn’t compute block hashes. Open the page over HTTPS or localhost.',
            until: Infinity,
          });
        });
    }, 150);
    return () => clearInterval(timer);
  }, [paused, clock]);

  // Re-verify whenever the chain changes; stale results are discarded.
  useEffect(() => {
    let live = true;
    void auditChain(world.blocks).then((result) => live && setAudit(result));
    return () => {
      live = false;
    };
  }, [world.blocks]);

  // Fingerprint the open ride's contents as they are now, for the seal check.
  const opened = world.blocks.find((b) => b.height === selected);
  useEffect(() => {
    if (!opened) return;
    let live = true;
    void fingerprint(opened).then((hash) => live && setContentHash(hash));
    return () => {
      live = false;
    };
  }, [opened]);

  function power(index: number) {
    const online = world.online[index];
    const left = onlineCount(world) + (online ? -1 : 1);
    update((w) => toggle(w, index));
    tryIt('power');
    note(
      online
        ? left >= 2
          ? `Checker ${letter(index)} off. Two can still agree.`
          : `One checker left. Plug another in to keep moving.`
        : `Checker ${letter(index)} is awake again.`,
    );
  }
  function pay(id: number) {
    update((w) => bump(w, id, clock.now()));
    tryIt('bump');
    note('Bigger tip. Earlier ride.');
  }
  function open(height: number | null) {
    setSelected(height);
    if (height === null) return;
    tryIt('open');
    note(`Block ${height} opened. Try changing its contents.`);
  }
  function tamper(index: number) {
    update((w) => alter(w, index, clock.now()));
    tryIt('tamper');
    note('Seal broken. The checkers are restoring their copies.');
  }
  function playPause() {
    if (paused) clock.resume();
    else clock.pause();
    setPaused(!paused);
  }
  function reset() {
    current.current = initialWorld(clock.now());
    setWorld(current.current);
    setSelected(null);
    setPoke(null);
    setTried([]);
    setView((v) => v + 1);
  }
  const stalled = onlineCount(world) < 2;
  const alarm = world.alteredAt !== null;
  return (
    <main className="chain-page">
      <h1 className="chain-sr-only">
        The trust workshop — interactive blockchain room
      </h1>
      <Link
        href="/"
        className="chain-exit"
        aria-label="Back to island"
        title="Back to island · Esc"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        <span>Island</span>
      </Link>
      <section
        className={`chain-world ${alarm ? 'is-alarm' : ''}`}
        aria-label="Interactive blockchain workshop"
      >
        <SceneBoundary>
          <Suspense
            fallback={<p className="chain-loading">Opening the workshop…</p>}
          >
            <BlockchainRoom
              view={view}
              onExit={() => router.push('/')}
              world={world}
              audit={audit}
              selected={selected}
              contentHash={opened ? contentHash : null}
              tried={tried}
              paused={paused}
              clock={clock.now}
              onToggle={power}
              onBump={pay}
              onBlock={open}
              onAlter={tamper}
            />
          </Suspense>
        </SceneBoundary>
      </section>
      <div className="chain-hud">
        <output className="chain-status" aria-live="polite">
          {stalled
            ? 'Plug in a checker to keep things moving.'
            : poke && poke.until > clock.now()
              ? poke.text
              : paused
                ? 'Paused'
                : ''}
        </output>
        <span className="chain-intro" aria-hidden="true">
          Drag to look around · Tap to explore
        </span>
      </div>
      <nav className="chain-tools" aria-label="Room controls">
        <button
          onClick={playPause}
          aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
          title={paused ? 'Resume' : 'Pause'}
        >
          {paused ? <Play size={17} /> : <Pause size={17} />}
        </button>
        <button
          onClick={() => setView((v) => v + 1)}
          aria-label="Recenter room"
          title="Recenter"
        >
          <Focus size={17} />
        </button>
        <button onClick={reset} aria-label="Restart simulation" title="Restart">
          <RotateCcw size={16} />
        </button>
      </nav>
    </main>
  );
}
