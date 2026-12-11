class GranularPitch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = [new Float32Array(16384), new Float32Array(16384)];
    this.write = 0;
    this.phase = 0;
    this.rate = 1;
    this.target = 1;
    this.wet = 0;
    this.port.onmessage = ({ data }) => {
      if (typeof data === 'number' && Number.isFinite(data)) this.target = 2 ** (Math.max(-12, Math.min(12, data)) / 12);
    };
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    const windowLength = 2048;
    const mask = this.ring[0].length - 1;
    for (let frame = 0; frame < output[0].length; frame++) {
      this.rate += (this.target - this.rate) * .002;
      this.wet += ((this.target === 1 ? 0 : 1) - this.wet) * .002;
      this.phase = (this.phase + (1 - this.rate) / windowLength + 1) % 1;
      for (let channel = 0; channel < output.length; channel++) {
        const ring = this.ring[channel];
        const dry = input[channel]?.[frame] ?? input[0]?.[frame] ?? 0;
        ring[this.write & mask] = dry;
        if (this.wet < .0001) {
          output[channel][frame] = dry;
          continue;
        }
        let wet = 0;
        for (let grain = 0; grain < 4; grain++) {
          const phase = (this.phase + grain / 4) % 1;
          const index = this.write - 115 - phase * windowLength;
          const low = Math.floor(index);
          const sample = ring[low & mask] + (ring[(low + 1) & mask] - ring[low & mask]) * (index - low);
          wet += sample * (.5 - .5 * Math.cos(phase * 2 * Math.PI)) * .5;
        }
        output[channel][frame] = dry * (1 - this.wet) + wet * this.wet;
      }
      this.write = (this.write + 1) & mask;
    }
    return true;
  }
}
registerProcessor('seraphon-granular-pitch', GranularPitch);
