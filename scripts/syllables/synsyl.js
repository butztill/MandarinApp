const sherpa = require('sherpa-onnx-node'); const fs = require('fs');
const d = (p) => `./matcha-icefall-zh-baker/${p}`;
const tts = new sherpa.OfflineTts({ model: { matcha: { acousticModel: d('model-steps-3.onnx'), vocoder: './vocos-22khz-univ.onnx', lexicon: d('lexicon.txt'), tokens: d('tokens.txt'), dictDir: d('dict') }, numThreads: 4 } });
const map = JSON.parse(fs.readFileSync('sylmap.json', 'utf8'));
fs.mkdirSync('raw', { recursive: true });
for (const [k, ch] of Object.entries(map)) {
  const a = tts.generate({ text: ch, sid: 0, speed: 0.85, enableExternalBuffer: false });
  sherpa.writeWave(`raw/${k}.wav`, { samples: a.samples, sampleRate: a.sampleRate });
}
console.log('fertig', Object.keys(map).length);
