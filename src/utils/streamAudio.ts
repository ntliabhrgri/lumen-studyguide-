// Progressive Web Audio PCM streamer + prefetcher for ultra-low-latency TTS

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctx({ sampleRate: 24000 });
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function warmUpAudioContext() {
  getAudioContext();
}

export interface ActiveSpeechController {
  stop: () => void;
}

// Small in-memory cache of raw 24kHz Int16 PCM buffers so upcoming steps start with zero gap
const pcmCache = new Map<string, Uint8Array>();
const inFlightPrefetches = new Map<string, Promise<Uint8Array | null>>();

function pcmBytesToAudioBuffer(
  ctx: AudioContext,
  pcmBytes: Uint8Array
): AudioBuffer | null {
  const sampleCount = Math.floor(pcmBytes.byteLength / 2);
  if (sampleCount <= 0) return null;
  const view = new DataView(
    pcmBytes.buffer,
    pcmBytes.byteOffset,
    sampleCount * 2
  );
  const floatData = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floatData[i] = view.getInt16(i * 2, true) / 32768;
  }
  const buffer = ctx.createBuffer(1, sampleCount, 24000);
  buffer.getChannelData(0).set(floatData);
  return buffer;
}

export async function prefetchTtsStream(text: string): Promise<void> {
  const clean = text.trim();
  if (!clean || pcmCache.has(clean) || inFlightPrefetches.has(clean)) return;

  const p = (async () => {
    try {
      const resp = await fetch("/api/audio/tts-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean }),
      });
      if (!resp.ok || !resp.body) return null;
      const reader = resp.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(value);
          total += value.byteLength;
        }
      }
      if (total < 4) return null;
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      if (pcmCache.size > 24) {
        const firstKey = pcmCache.keys().next().value;
        if (firstKey) pcmCache.delete(firstKey);
      }
      pcmCache.set(clean, merged);
      return merged;
    } catch {
      return null;
    } finally {
      inFlightPrefetches.delete(clean);
    }
  })();

  inFlightPrefetches.set(clean, p);
  await p;
}

export function playStreamingTts(
  text: string,
  playbackRate: number,
  onDone: () => void,
  onFallback: () => void
): ActiveSpeechController {
  const ctx = getAudioContext();
  if (!ctx) {
    onFallback();
    return { stop: () => {} };
  }

  const abortController = new AbortController();
  const activeSources = new Set<AudioBufferSourceNode>();
  let stopped = false;
  let streamFinished = false;
  let nextStartTime = ctx.currentTime + 0.015;
  let hasScheduledAnyAudio = false;

  const cleanupAndFinish = () => {
    if (stopped) return;
    stopped = true;
    onDone();
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    abortController.abort();
    for (const src of activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    activeSources.clear();
  };

  const schedulePcmChunk = (bytes: Uint8Array) => {
    if (stopped) return;
    const audioBuffer = pcmBytesToAudioBuffer(ctx, bytes);
    if (!audioBuffer) return;

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = Math.min(1.45, Math.max(0.75, playbackRate));
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.01, nextStartTime);
    nextStartTime = startAt + audioBuffer.duration / source.playbackRate.value;
    hasScheduledAnyAudio = true;

    activeSources.add(source);
    source.onended = () => {
      activeSources.delete(source);
      try {
        source.disconnect();
      } catch {
        // ignore
      }
      if (!stopped && streamFinished && activeSources.size === 0) {
        cleanupAndFinish();
      }
    };
    source.start(startAt);
  };

  (async () => {
    const clean = text.trim();
    try {
      // Instant playback if already prefetched!
      const cached = pcmCache.get(clean);
      if (cached) {
        streamFinished = true;
        schedulePcmChunk(cached);
        if (!hasScheduledAnyAudio) onFallback();
        return;
      }

      // If prefetch is already in progress, wait for it rather than opening a duplicate request
      const inflight = inFlightPrefetches.get(clean);
      if (inflight) {
        const result = await inflight;
        if (stopped) return;
        if (result && result.byteLength >= 4) {
          streamFinished = true;
          schedulePcmChunk(result);
          if (!hasScheduledAnyAudio) onFallback();
          return;
        }
      }

      const resp = await fetch("/api/audio/tts-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean }),
        signal: abortController.signal,
      });

      if (stopped) return;
      if (!resp.ok || !resp.body) {
        onFallback();
        return;
      }

      const reader = resp.body.getReader();
      let leftoverByte: number | null = null;
      const collectedChunks: Uint8Array[] = [];
      let collectedLen = 0;

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        let combined: Uint8Array;
        if (leftoverByte !== null) {
          combined = new Uint8Array(1 + value.byteLength);
          combined[0] = leftoverByte;
          combined.set(value, 1);
          leftoverByte = null;
        } else {
          combined = value;
        }

        const usableLen = combined.byteLength - (combined.byteLength % 2);
        if (combined.byteLength % 2 === 1) {
          leftoverByte = combined[combined.byteLength - 1];
        }

        if (usableLen >= 2) {
          const slice = combined.subarray(0, usableLen);
          schedulePcmChunk(slice);
          collectedChunks.push(slice);
          collectedLen += slice.byteLength;
        }
      }

      if (stopped) return;
      streamFinished = true;

      if (collectedLen >= 4) {
        const merged = new Uint8Array(collectedLen);
        let off = 0;
        for (const c of collectedChunks) {
          merged.set(c, off);
          off += c.byteLength;
        }
        if (pcmCache.size > 24) {
          const firstKey = pcmCache.keys().next().value;
          if (firstKey) pcmCache.delete(firstKey);
        }
        pcmCache.set(clean, merged);
      }

      if (!hasScheduledAnyAudio) {
        onFallback();
      } else if (activeSources.size === 0) {
        cleanupAndFinish();
      }
    } catch (err) {
      if (stopped) return;
      if (err instanceof DOMException && err.name === "AbortError") return;
      onFallback();
    }
  })();

  return { stop };
}
