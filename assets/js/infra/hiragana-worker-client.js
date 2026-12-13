const url = new URL('../workers/hiragana-worker.js', import.meta.url);
let worker;
let serial = 0;

// The workspace serializes commands. Reuse the initialized dictionary on
// success but allow a fresh load after an unavailable CDN or network timeout.
export function convertInWorker(items, target, { onChunk, chunkSize = 500 } = {}) {
    return new Promise((resolve, reject) => {
        worker ??= new Worker(url);
        const id = ++serial;
        let timeout;
        function finish(error) {
            clearTimeout(timeout);
            worker.onmessage = worker.onerror = null;
            if (error) {
                worker.terminate();
                worker = null;
                reject(new Error('読み変換用の辞書を読み込めません。通信環境を確認して再実行してください。'));
            } else resolve();
        }
        function watch() {
            clearTimeout(timeout);
            timeout = setTimeout(() => finish(true), 60000);
        }
        worker.onerror = event => { event.preventDefault(); finish(true); };
        worker.onmessage = ({ data }) => {
            if (data.id !== id) return;
            if (data.type === 'chunk') {
                watch();
                onChunk(data.chunk);
            } else finish(data.type !== 'done');
        };
        watch();
        worker.postMessage({ id, target, chunkSize, items: Array.from(items) });
    });
}
