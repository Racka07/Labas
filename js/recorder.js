// Record yourself and play it back next to the native audio (works on iPhone Safari 14.3+).
let current = null;   // { url, audio }

export const recordingSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

function pickType() {
  for (const t of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t;
  }
  return '';
}

/** Start recording. Returns { stop(): Promise<{url}> } or throws (permission denied etc). */
export async function startRecording({ maxMs = 6000 } = {}) {
  discardRecording();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = pickType();
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  let resolveStop;
  const stopped = new Promise((r) => (resolveStop = r));
  rec.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());     // release the mic (removes the red indicator on iPhone)
    const blob = new Blob(chunks, { type: rec.mimeType || type || 'audio/mp4' });
    const url = URL.createObjectURL(blob);
    current = { url, audio: null };
    resolveStop({ url, size: blob.size });
  };
  rec.start();
  const timer = setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, maxMs);
  return {
    stop() { clearTimeout(timer); if (rec.state === 'recording') rec.stop(); return stopped; },
    stopped,
  };
}

export function playRecording() {
  if (!current) return Promise.resolve();
  return new Promise((resolve) => {
    if (current.audio) current.audio.pause();
    const a = new Audio(current.url);
    current.audio = a;
    a.onended = a.onerror = () => resolve();
    a.play().catch(() => resolve());
  });
}

export function discardRecording() {
  if (!current) return;
  try { current.audio && current.audio.pause(); } catch {}
  URL.revokeObjectURL(current.url);
  current = null;
}
