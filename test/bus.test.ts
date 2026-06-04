import { describe, it, expect, vi } from 'vitest';
import { Bus } from '../src/bus';

describe('Bus', () => {
  it('emit fires all registered handlers with the payload', () => {
    const bus = new Bus();
    const a = vi.fn();
    const b = vi.fn();
    bus.on('ping', a);
    bus.on('ping', b);
    const payload = { n: 1 };
    bus.emit('ping', payload);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenCalledWith(payload);
    expect(b).toHaveBeenCalledWith(payload);
  });

  it('emit only invokes handlers for the matching name (no wildcards)', () => {
    const bus = new Bus();
    const a = vi.fn();
    const b = vi.fn();
    bus.on('alpha', a);
    bus.on('beta', b);
    bus.emit('alpha', 1);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    // '*' is not a wildcard — it's just a literal name.
    bus.emit('*', 'hi');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
  });

  it('unsubscribe stops future delivery and removes from the set', () => {
    const bus = new Bus();
    const a = vi.fn();
    const off = bus.on('e', a);
    bus.emit('e', 1);
    off();
    bus.emit('e', 2);
    expect(a).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenCalledWith(1);
  });

  it('unsubscribe is idempotent', () => {
    const bus = new Bus();
    const a = vi.fn();
    const b = vi.fn();
    const offA = bus.on('e', a);
    bus.on('e', b);
    offA();
    offA(); // safe second call
    bus.emit('e', 1);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('a throwing handler does not abort siblings; onError gets (err, name)', () => {
    const onError = vi.fn();
    const bus = new Bus({ onError });
    const boom = new Error('boom');
    const a = vi.fn(() => {
      throw boom;
    });
    const b = vi.fn();
    bus.on('e', a);
    bus.on('e', b);
    bus.emit('e', 'payload');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(boom, 'e');
  });

  it('default onError is console.error when no handler is provided', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const bus = new Bus();
      bus.on('e', () => {
        throw new Error('nope');
      });
      bus.emit('e', 1);
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('getLast / hasLast track the last emitted payload by reference', () => {
    const bus = new Bus();
    expect(bus.hasLast('e')).toBe(false);
    expect(bus.getLast('e')).toBeUndefined();
    const p1 = { v: 1 };
    bus.emit('e', p1);
    expect(bus.hasLast('e')).toBe(true);
    expect(bus.getLast('e')).toBe(p1);
    const p2 = { v: 2 };
    bus.emit('e', p2);
    expect(bus.getLast('e')).toBe(p2);
  });

  it('subscribe callback fires on every emit and unsubscribe stops it', () => {
    const bus = new Bus();
    const cb = vi.fn();
    const off = bus.subscribe('e', cb);
    bus.emit('e', 1);
    bus.emit('e', 2);
    expect(cb).toHaveBeenCalledTimes(2);
    off();
    bus.emit('e', 3);
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it('subscribe is independent of on()', () => {
    const bus = new Bus();
    const sub = vi.fn();
    const handler = vi.fn();
    bus.subscribe('e', sub);
    bus.on('e', handler);
    bus.emit('e', 42);
    expect(sub).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(42);
  });

  it('emit with same payload reference → getSnapshot returns Object.is-equal values', () => {
    const bus = new Bus();
    const payload = { stable: true };
    bus.emit('e', payload);
    const first = bus.getSnapshot('e');
    bus.emit('e', payload);
    const second = bus.getSnapshot('e');
    expect(Object.is(first, second)).toBe(true);
    expect(first).toBe(payload);
  });

  it('getSnapshot does not clone — returns the exact reference emitted', () => {
    const bus = new Bus();
    const payload = { items: [1, 2, 3] };
    bus.emit('e', payload);
    expect(bus.getSnapshot('e')).toBe(payload);
  });

  it('getSnapshot returns undefined for an event that was never emitted', () => {
    const bus = new Bus();
    expect(bus.getSnapshot('never')).toBeUndefined();
  });

  it('clear() drops listeners, store subs, and last values', () => {
    const bus = new Bus();
    const a = vi.fn();
    const s = vi.fn();
    bus.on('e', a);
    bus.subscribe('e', s);
    bus.emit('e', 1);
    expect(bus.hasLast('e')).toBe(true);
    bus.clear();
    expect(bus.hasLast('e')).toBe(false);
    bus.emit('e', 2);
    expect(a).toHaveBeenCalledTimes(1); // only the pre-clear emit
    expect(s).toHaveBeenCalledTimes(1);
  });

  it('emit is synchronous (no microtask / setTimeout deferral)', () => {
    const bus = new Bus();
    let seen: unknown;
    bus.on('e', (p) => {
      seen = p;
    });
    bus.emit('e', 'now');
    // If emit deferred, `seen` would still be undefined here.
    expect(seen).toBe('now');
  });

  it('handler unsubscribing itself mid-emit does not break sibling delivery', () => {
    const bus = new Bus();
    const calls: string[] = [];
    let off: () => void = () => {};
    const a = () => {
      calls.push('a');
      off();
    };
    const b = () => {
      calls.push('b');
    };
    off = bus.on('e', a);
    bus.on('e', b);
    bus.emit('e', null);
    expect(calls).toEqual(['a', 'b']);
    bus.emit('e', null);
    expect(calls).toEqual(['a', 'b', 'b']);
  });
});
