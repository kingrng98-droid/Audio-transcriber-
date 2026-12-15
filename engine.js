// One file, two jobs: offline cache (service worker) and speech engine (worker)
if ('ServiceWorkerGlobalScope' in self) {
  const CACHE = 'transcriber-v1';
  self.oninstall = e => e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'engine.js'])).then(() => skipWaiting()));
  self.onactivate = e => e.waitUntil(clients.claim());
  self.onfetch = e => {
    const u = new URL(e.request.url);
    // model files are cached by the speech library itself
    if (e.request.method !== 'GET' || (u.origin !== location.origin && u.hostname !== 'cdn.jsdelivr.net')) return;
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) await c.put(e.request, res.clone());
      return res;
    }));
  };
} else {
  let pipe, loaded;
  self.onmessage = async ({data}) => {
    const {id, audio, model, lang} = data;
    try {
      if (loaded !== model) {
        const {pipeline} = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5');
        await pipe?.dispose(); loaded = null;
        pipe = await pipeline('automatic-speech-recognition', model, {
          dtype: 'q8', device: 'wasm',
          progress_callback: p => p.status === 'progress' &&
            postMessage({type:'progress', file:p.file, value:p.progress/100})
        });
        loaded = model;
      }
      const text = audio ? (await pipe(audio, {language:lang, task:'transcribe'})).text : '';
      postMessage({id, text});
    } catch (e) { postMessage({id, error:String(e.message || e)}); }
  };
}
