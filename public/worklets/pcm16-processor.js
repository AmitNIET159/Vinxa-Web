class Pcm16DownsampleProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 16000;
    // 1280 samples @ 16 kHz = 80 ms per binary WebSocket frame (within 50-100 ms target)
    this.chunkSize = 1280;
    this.buffer = new Int16Array(this.chunkSize);
    this.bufferIndex = 0;
    this.prevSample = 0;
    this.hasPrevSample = false;
    this.sourceOffset = 0;
    this.stopped = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "flush") {
        if (this.bufferIndex > 0) {
          const partial = this.buffer.slice(0, this.bufferIndex);
          this.bufferIndex = 0;
          this.port.postMessage(partial.buffer, [partial.buffer]);
        }
      } else if (msg.type === "stop") {
        this.stopped = true;
      }
    };
  }

  process(inputs) {
    if (this.stopped) {
      return false;
    }

    const inputChannels = inputs[0];
    if (!inputChannels || inputChannels.length === 0) {
      return true;
    }

    const frameCount = inputChannels[0]?.length ?? 0;
    if (frameCount === 0) {
      return true;
    }

    // Mix all channels down to mono.
    const mono = new Float32Array(frameCount);
    const channelCount = inputChannels.length;
    if (channelCount === 1) {
      mono.set(inputChannels[0]);
    } else {
      for (let i = 0; i < frameCount; i++) {
        let sum = 0;
        for (let ch = 0; ch < channelCount; ch++) {
          sum += inputChannels[ch][i] ?? 0;
        }
        mono[i] = sum / channelCount;
      }
    }

    if (!this.hasPrevSample) {
      this.prevSample = mono[0];
      this.hasPrevSample = true;
    }

    const ratio = sampleRate / this.targetSampleRate;

    // Resample from AudioContext sampleRate to 16 kHz via linear interpolation
    // over virtual block [prevSample, mono[0], ..., mono[frameCount - 1]].
    while (this.sourceOffset < frameCount) {
      const idx = Math.floor(this.sourceOffset);
      const frac = this.sourceOffset - idx;

      const s0 = idx === 0 ? this.prevSample : mono[idx - 1];
      const s1 = mono[idx];
      const interpolated = s0 + (s1 - s0) * frac;

      const clamped = Math.max(-1, Math.min(1, interpolated));
      this.buffer[this.bufferIndex++] =
        clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);

      if (this.bufferIndex === this.chunkSize) {
        const completedChunk = this.buffer;
        this.buffer = new Int16Array(this.chunkSize);
        this.bufferIndex = 0;
        this.port.postMessage(completedChunk.buffer, [completedChunk.buffer]);
      }

      this.sourceOffset += ratio;
    }

    this.sourceOffset -= frameCount;
    this.prevSample = mono[frameCount - 1];

    return true;
  }
}

registerProcessor("pcm16-downsample-processor", Pcm16DownsampleProcessor);
