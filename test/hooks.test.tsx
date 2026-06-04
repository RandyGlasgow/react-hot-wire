import { describe, it, expect, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { useContext, useRef } from 'react';
import { HotWireProvider } from '../src/HotWireProvider';
import { BusContext } from '../src/context';
import { useBus } from '../src/hooks/useBus';
import { useEmitter } from '../src/hooks/useEmitter';
import { useEvent } from '../src/hooks/useEvent';
import { useEventValue } from '../src/hooks/useEventValue';
import type { Bus } from '../src/bus';

function CaptureBus({ onBus }: { onBus: (bus: Bus) => void }) {
  const bus = useContext(BusContext);
  onBus(bus);
  return null;
}

describe('useEmitter', () => {
  it('returns a function; emit triggers a handler registered on the bus', () => {
    let bus: Bus | undefined;
    let emitFn: ((name: string, payload: unknown) => void) | undefined;

    function Harness() {
      emitFn = useEmitter() as (n: string, p: unknown) => void;
      return null;
    }

    render(
      <HotWireProvider>
        <CaptureBus onBus={(b) => (bus = b)} />
        <Harness />
      </HotWireProvider>,
    );

    expect(typeof emitFn).toBe('function');
    const handler = vi.fn();
    bus!.on('ping', handler);

    act(() => {
      emitFn!('ping', { x: 1 });
    });

    expect(handler).toHaveBeenCalledWith({ x: 1 });
  });

  it('returns a stable identity across re-renders (same bus)', () => {
    const seen: Array<unknown> = [];

    function Harness() {
      const emit = useEmitter();
      seen.push(emit);
      return null;
    }

    const { rerender } = render(
      <HotWireProvider>
        <Harness />
      </HotWireProvider>,
    );
    rerender(
      <HotWireProvider>
        <Harness />
      </HotWireProvider>,
    );

    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen[0]).toBe(seen[seen.length - 1]);
  });
});

describe('useEvent', () => {
  it('invokes the handler on emit and never causes the host to re-render', () => {
    let bus: Bus | undefined;
    let renderCount = 0;
    const handler = vi.fn();

    function Host() {
      renderCount++;
      useEvent('msg', handler);
      return null;
    }

    render(
      <HotWireProvider>
        <CaptureBus onBus={(b) => (bus = b)} />
        <Host />
      </HotWireProvider>,
    );

    const beforeRenders = renderCount;

    act(() => {
      bus!.emit('msg', 'hello');
      bus!.emit('msg', 'world');
    });

    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenNthCalledWith(1, 'hello');
    expect(handler).toHaveBeenNthCalledWith(2, 'world');
    // useEvent must never schedule a re-render.
    expect(renderCount).toBe(beforeRenders);
  });

  it('updates handler ref without re-subscribing', () => {
    let bus: Bus | undefined;
    const counts = { sub: 0, unsub: 0 };

    function CaptureAndInstrument({ onBus }: { onBus: (b: Bus) => void }) {
      const b = useContext(BusContext);
      const onceRef = useRef(false);
      if (!onceRef.current) {
        onceRef.current = true;
        const realOn = b.on.bind(b);
        b.on = (name: string, handler: (p: unknown) => void) => {
          counts.sub++;
          const u = realOn(name, handler);
          return () => {
            counts.unsub++;
            u();
          };
        };
        onBus(b);
      }
      return null;
    }

    function Host({ handler }: { handler: (p: unknown) => void }) {
      useEvent('e', handler);
      return null;
    }

    const handlerA = vi.fn();
    const handlerB = vi.fn();

    const { rerender } = render(
      <HotWireProvider>
        <CaptureAndInstrument onBus={(b) => (bus = b)} />
        <Host handler={handlerA} />
      </HotWireProvider>,
    );

    const subsAfterMount = counts.sub;
    const unsubsAfterMount = counts.unsub;

    // Re-render with a new handler identity. Should NOT cause re-subscribe.
    rerender(
      <HotWireProvider>
        <CaptureAndInstrument onBus={(b) => (bus = b)} />
        <Host handler={handlerB} />
      </HotWireProvider>,
    );

    expect(counts.sub).toBe(subsAfterMount);
    expect(counts.unsub).toBe(unsubsAfterMount);

    act(() => {
      bus!.emit('e', 42);
    });

    // Only the latest handler runs.
    expect(handlerA).not.toHaveBeenCalled();
    expect(handlerB).toHaveBeenCalledWith(42);
  });

  it('unmount removes the handler from the bus (no observable delivery after)', () => {
    let bus: Bus | undefined;
    const handler = vi.fn();

    function Host() {
      useEvent('e', handler);
      return null;
    }

    const { unmount } = render(
      <HotWireProvider>
        <CaptureBus onBus={(b) => (bus = b)} />
        <Host />
      </HotWireProvider>,
    );

    act(() => {
      bus!.emit('e', 1);
    });
    expect(handler).toHaveBeenCalledTimes(1);

    unmount();

    act(() => {
      bus!.emit('e', 2);
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe('useEventValue', () => {
  it('returns the last emitted payload after mount (replay default)', () => {
    let bus: Bus | undefined;
    let lastSeen: unknown;

    function Capture({ onBus }: { onBus: (b: Bus) => void }) {
      const b = useContext(BusContext);
      onBus(b);
      return null;
    }

    function Host() {
      const v = useEventValue('counter');
      lastSeen = v;
      return null;
    }

    // Render Capture first to get the bus, then emit, then mount Host so it
    // sees a "replay" on mount.
    const { rerender } = render(
      <HotWireProvider>
        <Capture onBus={(b) => (bus = b)} />
      </HotWireProvider>,
    );

    act(() => {
      bus!.emit('counter', 7);
    });

    rerender(
      <HotWireProvider>
        <Capture onBus={(b) => (bus = b)} />
        <Host />
      </HotWireProvider>,
    );

    expect(lastSeen).toBe(7);
  });

  it('with { replay: false } and no prior emit returns undefined; resumes after emit', () => {
    let bus: Bus | undefined;
    const renders: Array<unknown> = [];

    function Capture({ onBus }: { onBus: (b: Bus) => void }) {
      const b = useContext(BusContext);
      onBus(b);
      return null;
    }

    function Host() {
      const v = useEventValue<string>(
        'fresh-event',
        (p) => p,
        Object.is,
        { replay: false },
      );
      renders.push(v);
      return null;
    }

    render(
      <HotWireProvider>
        <Capture onBus={(b) => (bus = b)} />
        <Host />
      </HotWireProvider>,
    );

    expect(renders[0]).toBeUndefined();

    act(() => {
      bus!.emit('fresh-event', 'hi');
    });

    expect(renders[renders.length - 1]).toBe('hi');
  });

  it('with a selector only re-renders when the selected slice changes (per isEqual)', () => {
    let bus: Bus | undefined;
    let renderCount = 0;
    let lastSlice: unknown;

    function Capture({ onBus }: { onBus: (b: Bus) => void }) {
      const b = useContext(BusContext);
      onBus(b);
      return null;
    }

    function Host() {
      renderCount++;
      const slice = useEventValue<{ a: number; b: number }, number>(
        'obj',
        (p) => (p ? p.a : 0),
      );
      lastSlice = slice;
      return null;
    }

    render(
      <HotWireProvider>
        <Capture onBus={(b) => (bus = b)} />
        <Host />
      </HotWireProvider>,
    );

    const initial = renderCount;

    act(() => {
      bus!.emit('obj', { a: 1, b: 1 });
    });
    expect(lastSlice).toBe(1);
    const afterFirstEmit = renderCount;
    expect(afterFirstEmit).toBeGreaterThan(initial);

    // Same `a`, different `b` — selector returns same number, no re-render.
    act(() => {
      bus!.emit('obj', { a: 1, b: 2 });
    });
    expect(renderCount).toBe(afterFirstEmit);
    expect(lastSlice).toBe(1);

    // Now `a` changes — should re-render.
    act(() => {
      bus!.emit('obj', { a: 2, b: 2 });
    });
    expect(lastSlice).toBe(2);
    expect(renderCount).toBeGreaterThan(afterFirstEmit);
  });

  it('unmount removes store subscriber from the bus', () => {
    let bus: Bus | undefined;
    const counts = { sub: 0, unsub: 0 };

    function CaptureAndInstrument({ onBus }: { onBus: (b: Bus) => void }) {
      const b = useContext(BusContext);
      const onceRef = useRef(false);
      if (!onceRef.current) {
        onceRef.current = true;
        const realSub = b.subscribe.bind(b);
        b.subscribe = (name: string, cb: () => void) => {
          counts.sub++;
          const u = realSub(name, cb);
          return () => {
            counts.unsub++;
            u();
          };
        };
        onBus(b);
      }
      return null;
    }

    function Host() {
      useEventValue('e2');
      return null;
    }

    const { unmount } = render(
      <HotWireProvider>
        <CaptureAndInstrument onBus={(b) => (bus = b)} />
        <Host />
      </HotWireProvider>,
    );

    expect(counts.sub).toBeGreaterThan(0);
    expect(counts.unsub).toBe(0);

    unmount();

    expect(counts.unsub).toBe(counts.sub);
    // Touch bus so it's "used" and we don't get unused-var warnings.
    expect(bus).toBeDefined();
  });
});

describe('useBus', () => {
  it('returns the bus from the nearest provider', () => {
    let providerBus: Bus | undefined;
    let hookBus: Bus | undefined;

    function Inner() {
      hookBus = useBus();
      return null;
    }

    render(
      <HotWireProvider>
        <CaptureBus onBus={(b) => (providerBus = b)} />
        <Inner />
      </HotWireProvider>,
    );

    expect(hookBus).toBe(providerBus);
  });
});

