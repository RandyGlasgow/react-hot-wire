import { describe, it, expect, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { useContext } from 'react';
import { HotWireProvider } from '../src/HotWireProvider';
import { BusContext } from '../src/context';
import type { Bus } from '../src/bus';

// We don't have useBus yet (Phase 4), so test consumers read the bus via
// useContext(BusContext) directly. This is a test-only escape hatch; library
// consumers will go through useBus.

function CaptureBus({ onBus }: { onBus: (bus: Bus) => void }) {
  const bus = useContext(BusContext);
  onBus(bus);
  return null;
}

describe('HotWireProvider', () => {
  it('renders children without throwing', () => {
    expect(() =>
      render(
        <HotWireProvider>
          <div>child</div>
        </HotWireProvider>,
      ),
    ).not.toThrow();
  });

  it('invokes onError prop when a subscribed handler throws', () => {
    const onError = vi.fn();
    let capturedBus: Bus | undefined;

    render(
      <HotWireProvider onError={onError}>
        <CaptureBus onBus={(b) => { capturedBus = b; }} />
      </HotWireProvider>,
    );

    expect(capturedBus).toBeDefined();
    const bus = capturedBus!;

    const boom = new Error('boom');
    bus.on('explode', () => {
      throw boom;
    });

    act(() => {
      bus.emit('explode', { foo: 1 });
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(boom, 'explode');
  });

  it('provides a stable Bus instance across re-renders', () => {
    const seen: Bus[] = [];
    const { rerender } = render(
      <HotWireProvider>
        <CaptureBus onBus={(b) => seen.push(b)} />
      </HotWireProvider>,
    );
    rerender(
      <HotWireProvider>
        <CaptureBus onBus={(b) => seen.push(b)} />
      </HotWireProvider>,
    );
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen[0]).toBe(seen[seen.length - 1]);
  });
});
