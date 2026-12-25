// Mikrofon kaydı. Ses düzeyi, kayıt bitince dosyanın kendisinden ölçülür.

const FRAME_MS = 50;
const BITS_PER_SECOND = 48_000; // konuşma için yeter; bir dakika yaklaşık 360 KB
const SAMPLE_RATE = 16_000;
const SILENCE_DB = -100;

/** Reddedilirse ya da mikrofon yoksa hata verir. @returns {Promise<MediaStream>} */
export const openMicrophone = () => navigator.mediaDevices.getUserMedia({ audio: true });

/** @param {MediaStream} stream */
export const closeMicrophone = (stream) => stream.getTracks().forEach((track) => track.stop());

/** @param {MediaStream} stream @returns {{stop(): Promise<{blob: Blob, db: number[]|null, frameMs: number}>}} ses okunamadıysa `db` null */
export function startRecording(stream) {
  const recorder = new MediaRecorder(stream, { audioBitsPerSecond: BITS_PER_SECOND });
  const parts = [];
  recorder.ondataavailable = ({ data }) => parts.push(data);
  const over = new Promise((resolve) => { recorder.onstop = resolve; });
  recorder.start();
  return {
    async stop() {
      recorder.stop(); // mikrofon çekildiği için kendiliğinden durmuşsa bir şey yapmaz
      await over;
      const blob = new Blob(parts, { type: recorder.mimeType });
      return { blob, db: await volumes(blob).catch(() => null), frameMs: FRAME_MS };
    },
  };
}

async function volumes(blob) {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const sound = await context.decodeAudioData(await blob.arrayBuffer());
  const samples = sound.getChannelData(0);
  const size = (SAMPLE_RATE * FRAME_MS) / 1000;
  return Array.from({ length: Math.floor(samples.length / size) }, (_, i) => volume(samples.subarray(i * size, (i + 1) * size)));
}

/** @param {Float32Array} frame @returns {number} dB */
export function volume(frame) {
  const power = frame.reduce((sum, x) => sum + x * x, 0) / frame.length;
  return Math.max(SILENCE_DB, 10 * Math.log10(power));
}
