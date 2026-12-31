// The player for sounds that are made while they are heard. The browser's part
// of it is made up here, except for the worklet, which is the real one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSoundPlayer } from '../src/helpers/soundPlayer.js';
import { createOlderSounds } from '../src/helpers/olderSoundsWorker.js';

const sampleRate = 1000;
const block = 128;
const chunkSize = 250;
// Lets everything that is waiting for a promise or a message go on
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

let Processor;
let contexts;

class FakeContext {
  constructor(options) {
    this.options = options;
    this.audioWorklet = { addModule: async () => {} };
    this.close = vi.fn();
    this.outputLatency = 0.001;
    contexts.push(this);
  }

  async resume() {}
}

class FakeNode {
  constructor(context) {
    const [page, worklet] = [{}, {}];
    page.postMessage = (data) => worklet.onmessage({ data });
    worklet.postMessage = (data) => page.onmessage({ data });
    Processor.port = worklet;
    this.port = page;
    this.processor = new Processor();
    context.node = this;
  }

  connect() {}
}

beforeEach(async () => {
  contexts = [];
  vi.stubGlobal('sampleRate', sampleRate);
  vi.stubGlobal('AudioWorkletProcessor', class { port = Processor.port; });
  vi.stubGlobal('registerProcessor', (_, processor) => { Processor = processor; });
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('AudioWorkletNode', FakeNode);
  vi.resetModules();
  await import('../src/worklets/samplePlayer.js');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Gives chunks with the numbers from 1
function makeSource(count, { failAt } = {}) {
  let made = 0;
  return {
    sampleRate,
    next: vi.fn(async () => {
      if (made === failAt) {
        throw new Error('it is damaged');
      }
      if (made === count) {
        return null;
      }
      const chunk = Int16Array.from({ length: chunkSize }, (_, i) => made * chunkSize + i + 1);
      made++;
      return chunk;
    }),
    close: vi.fn(),
  };
}

// What is heard in the next blocks, up to the end
async function hear(blocks) {
  const heard = [];
  for (let i = 0; i < blocks; i++) {
    const output = new Float32Array(block);
    const goesOn = contexts.at(-1).node.processor.process([], [[output]]);
    heard.push(...output.map((sample) => sample * 0x8000));
    await settle();
    if (!goesOn) {
      break;
    }
  }
  return heard;
}

describe('a sound that is played while it is made', () => {
  it('is heard whole, without gaps, and ends by itself', async () => {
    const player = createSoundPlayer();
    const source = makeSource(9);
    expect(await player.playWhileMade('a', source, vi.fn())).toBe(true);
    expect(player.playing).toBe('a');
    expect(contexts[0].options).toEqual({ sampleRate });
    await settle();
    const heard = await hear(100);
    const length = 9 * chunkSize;
    expect(heard.slice(0, length)).toEqual(Array.from({ length }, (_, i) => i + 1));
    expect(heard.slice(length).every((sample) => sample === 0)).toBe(true);
    await vi.waitFor(() => expect(player.playing).toBeNull());
    expect(contexts[0].close).toHaveBeenCalledOnce();
    expect(source.close).toHaveBeenCalledOnce();
  });

  it('is made a little ahead, and not all at once', async () => {
    const player = createSoundPlayer();
    const source = makeSource(1000);
    await player.playWhileMade('a', source, vi.fn());
    await settle();
    expect(source.next).toHaveBeenCalledTimes(5);
    await hear(300);
    // 300 blocks are 153 chunks
    expect(source.next.mock.calls.length).toBeGreaterThan(180);
    expect(source.next.mock.calls.length).toBeLessThan(200);
    player.stop();
    expect(source.close).toHaveBeenCalledOnce();
  });

  it('waits when the samples run out, and leaves nothing out', async () => {
    const player = createSoundPlayer();
    const source = makeSource(8);
    const { next } = source;
    let answer;
    source.next = () => (next.mock.calls.length === 3 && !answer ? new Promise((resolve) => { answer = () => resolve(next()); }) : next());
    await player.playWhileMade('a', source, vi.fn());
    await settle();
    const before = await hear(10);
    expect(before.at(-1)).toBe(0);
    answer();
    await settle();
    const heard = [...before, ...await hear(50)].filter((sample) => sample !== 0);
    expect(heard).toEqual(Array.from({ length: 8 * chunkSize }, (_, i) => i + 1));
  });

  it('tells when there is nothing, or something fails', async () => {
    const player = createSoundPlayer();
    const onError = vi.fn();
    expect(await player.playWhileMade('a', makeSource(0), onError)).toBe(false);
    expect(player.playing).toBeNull();
    await expect(player.playWhileMade('a', makeSource(3, { failAt: 0 }), onError)).rejects.toThrow('it is damaged');
    expect(player.playing).toBeNull();
    expect(onError).not.toHaveBeenCalled();
    await player.playWhileMade('a', makeSource(3, { failAt: 2 }), onError);
    await settle();
    expect(onError).toHaveBeenCalledOnce();
    expect(player.playing).toBeNull();
    expect(contexts.every(({ close }) => close.mock.calls.length === 1)).toBe(true);
  });

  it('is stopped by another, also before it has started', async () => {
    const player = createSoundPlayer();
    const first = player.playWhileMade('a', makeSource(9), vi.fn());
    const second = player.playWhileMade('b', makeSource(9), vi.fn());
    expect(await first).toBeUndefined();
    expect(player.playing).toBe('b');
    expect(await second).toBe(true);
    expect(player.playing).toBe('b');
    const third = player.playWhileMade('c', makeSource(9), vi.fn());
    player.stop();
    expect(await third).toBeUndefined();
    expect(player.playing).toBeNull();
  });
});

describe('the worker for sounds from before DCS', () => {
  const workers = [];
  beforeEach(() => {
    workers.length = 0;
    vi.stubGlobal('Worker', class {
      messages = [];
      terminate = vi.fn();
      constructor() { workers.push(this); }
      postMessage(message) { this.messages.push(message); }
      answer(result) { this.onmessage({ data: { id: this.messages.findLast(({ id }) => id).id, result } }); }
    });
  });

  it('goes on after a sound that was stopped, without mixing up the answers', async () => {
    const sounds = createOlderSounds([], []);
    const first = sounds.stream('trackChunks', 1, 2);
    const [worker] = workers;
    expect(worker.messages[1]).toEqual({ open: { method: 'trackChunks', args: [1, 2] } });
    const chunk = first.next();
    worker.answer('one');
    expect(await chunk).toBe('one');
    const late = first.next();
    const { id } = worker.messages.at(-1);
    const second = sounds.stream('trackChunks', 2);
    expect(await late).toBeUndefined();
    expect(await first.next()).toBeUndefined();
    const other = second.next();
    worker.onmessage({ data: { id, result: 'too late' } });
    worker.answer('two');
    expect(await other).toBe('two');
    // Closing what is over already doesn't stop the new one
    first.close();
    const more = second.next();
    worker.answer('three');
    expect(await more).toBe('three');
    second.close();
    expect(worker.messages.at(-1)).toEqual({ close: true });
    expect(workers).toHaveLength(1);
  });

  it('is replaced when something long is stopped', async () => {
    const sounds = createOlderSounds([], []);
    const lists = sounds.run('lists');
    sounds.stop();
    expect(await lists).toBeUndefined();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    const again = sounds.run('lists');
    workers[1].answer('all');
    expect(await again).toBe('all');
  });
});
