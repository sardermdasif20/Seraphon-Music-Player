import { player } from '@/core/player';

// The visualizer borrows the existing analyser and owns every connection it adds.
export function visualizerAnalyser(): AnalyserNode | undefined {
  const graph: unknown = Reflect.get(player, 'graph');
  const node: unknown = graph && typeof graph === 'object' ? Reflect.get(graph, 'analyser') : undefined;
  return typeof AnalyserNode !== 'undefined' && node instanceof AnalyserNode ? node : undefined;
}

export function createStereoMeter(source: AnalyserNode) {
  const splitter = source.context.createChannelSplitter(2);
  const left = source.context.createAnalyser();
  const right = source.context.createAnalyser();
  left.fftSize = right.fftSize = 512;
  source.connect(splitter);
  splitter.connect(left, 0);
  splitter.connect(right, 1);
  const samples = new Float32Array(left.fftSize);
  const channels = new Float32Array(2);

  function rms(analyser: AnalyserNode) {
    analyser.getFloatTimeDomainData(samples);
    let total = 0;
    for (let index = 0; index < samples.length; index++) total += samples[index] * samples[index];
    return Math.sqrt(total / samples.length);
  }

  return {
    read() {
      channels[0] = rms(left);
      channels[1] = rms(right);
      return channels;
    },
    dispose() {
      source.disconnect(splitter);
      splitter.disconnect();
    },
  };
}
