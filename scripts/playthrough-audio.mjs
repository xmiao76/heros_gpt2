import assert from 'node:assert/strict';
import { open } from 'node:fs/promises';

// Evidence harness only. Fan out the production mix to an analyser and recorder while
// leaving the real speaker connected. Do not start or resume any AudioContext here.
export const installAudioTap = page => page.addInitScript(() => {
  const Native = globalThis.AudioContext;
  const tap = { contexts: [], recording: null };
  Object.defineProperty(window, '__playthroughCapture', { value: tap });
  if (!Native) return;
  const relay = new WeakMap();
  globalThis.AudioContext = class extends Native {
    constructor(...args) {
      super(...args);
      const input = this.createGain();
      const analyser = this.createAnalyser();
      const output = this.createMediaStreamDestination();
      input.connect(super.destination);
      input.connect(analyser);
      input.connect(output);
      relay.set(this, input);
      tap.contexts.push({ context: this, analyser, output,
        createdAt: performance.now(), userActivation: navigator.userActivation.isActive });
    }
    get destination() { return relay.get(this) ?? super.destination; }
  };
});

export const audioInfo = page => page.evaluate(() => window.__playthroughCapture.contexts.map(c => ({
  userActivation: c.userActivation, state: c.context.state, sampleRate: c.context.sampleRate,
  createdAt: c.createdAt, tracks: c.output.stream.getAudioTracks().map(t => t.readyState),
})));

export const armAudioRecorder = page => page.evaluate(() => {
  const tap = window.__playthroughCapture;
  const canvas = document.querySelector('canvas');
  if (!canvas) throw new Error('Missing game canvas');
  // This window listener is registered after the game's listener, so it sees
  // the AudioContext just constructed by the game's accepted Enter gesture.
  window.addEventListener('keydown', function start(event) {
    if (event.code !== 'Enter' || !event.isTrusted || event.repeat) return;
    window.removeEventListener('keydown', start);
    startRecording();
  });
  function startRecording() {
    try {
      const [audio] = tap.contexts;
      if (!audio) throw new Error('Trusted Enter did not create a production AudioContext');
      const [track] = audio.output.stream.getAudioTracks();
      if (!track || track.readyState !== 'live') throw new Error('Post-mix audio track unavailable');
      const stream = canvas.captureStream(30);
      if (!stream.getVideoTracks().length) throw new Error('Canvas video track unavailable');
      stream.addTrack(track);
      const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus']
        .find(t => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw new Error('A/V WebM MediaRecorder unsupported');
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128000, videoBitsPerSecond: 2400000 });
      const recording = tap.recording = { recorder, stream, chunks: [], startedAt: performance.now() };
      recorder.ondataavailable = ({ data }) => { if (data.size) recording.chunks.push(data); };
      recorder.onerror = ({ error }) => { recording.error = String(error); };
      recorder.start(1000);
    } catch (error) { tap.startError = String(error); }
  }
});

export const audioRecorderInfo = page => page.evaluate(() => {
  const { recording, startError } = window.__playthroughCapture;
  if (startError || !recording) throw new Error(startError ?? 'A/V recorder did not start');
  const { stream, recorder, startedAt } = recording;
  return { mimeType: recorder.mimeType, browserStartMs: startedAt, recorderState: recorder.state,
    video: stream.getVideoTracks().map(t => t.getSettings()), audio: stream.getAudioTracks().map(t => t.getSettings()) };
});

// Sample the actual summed PCM after the production compressor/volume, not game calls.
export const measureAudio = (page, ms) => page.evaluate(async ms => {
  const { analyser, context } = window.__playthroughCapture.contexts[0];
  const values = new Float32Array(analyser.fftSize);
  let peak = 0, squareSum = 0, n = 0, windows = 0;
  const began = performance.now();
  do {
    analyser.getFloatTimeDomainData(values);
    for (const value of values) {
      peak = Math.max(peak, Math.abs(value));
      squareSum += value * value;
    }
    n += values.length;
    windows++;
    await new Promise(done => setTimeout(done, 35));
  } while (performance.now() - began < ms);
  return { context: context.state, browserStartMs: began, browserEndMs: performance.now(), peak,
    rms: Math.sqrt(squareSum / n), windows };
}, ms);

export async function saveAudioRecorder(page, path) {
  const info = await page.evaluate(async () => {
    const { recording } = window.__playthroughCapture;
    if (!recording) return null;
    const { recorder, stream, chunks } = recording;
    if (recorder.state !== 'inactive') await new Promise((done, reject) => {
      const timeout = setTimeout(() => reject(new Error('A/V recorder stop timed out')), 5000);
      recorder.addEventListener('stop', () => { clearTimeout(timeout); done(); }, { once: true });
      recorder.stop();
    });
    if (recording.error) throw new Error(recording.error);
    stream.getVideoTracks().forEach(t => t.stop());
    recording.blob = new Blob(chunks, { type: recorder.mimeType });
    return { mimeType: recorder.mimeType, bytes: recording.blob.size, browserEndMs: performance.now() };
  });
  if (!info) return null;
  assert.ok(info.bytes > 0, 'A/V WebM capture is empty');
  // Keep protocol messages bounded rather than returning a whole recording in one message.
  const file = await open(path, 'w');
  try {
    const step = 512 * 1024;
    for (let offset = 0; offset < info.bytes; offset += step) {
      const dataUrl = await page.evaluate(([offset, step]) => new Promise((done, reject) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(window.__playthroughCapture.recording.blob.slice(offset, offset + step));
      }), [offset, step]);
      await file.writeFile(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
    }
  } finally { await file.close(); }
  return info;
}
