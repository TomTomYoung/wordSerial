// Only started for readings that need the dictionary. Do not silently
// pass through unconverted kanji if the dictionary cannot be downloaded.
importScripts(
    'https://cdn.jsdelivr.net/npm/kuroshiro@1.2.0/dist/kuroshiro.min.js',
    'https://cdn.jsdelivr.net/npm/kuroshiro-analyzer-kuromoji@1.1.0/dist/kuroshiro-analyzer-kuromoji.min.js'
);

const Kuro = self.Kuroshiro.default || self.Kuroshiro;
const kuro = new Kuro();
const ready = kuro.init(new self.KuromojiAnalyzer({
    dictPath: 'https://cdn.jsdelivr.net/npm/kuromoji@0.1.2/dict/'
}));

self.onmessage = async ({ data: { id, items, target, chunkSize } }) => {
    try {
        await ready;
        let chunk = [];
        for (const word of items) {
            const result = await kuro.convert(word, { to: target, mode: 'spaced' });
            if (!result) continue;
            // Kuroshiro can preserve katakana when a reading is already supplied.
            let wordForm = result.replace(/\s+/g, '');
            if (target === 'hiragana') wordForm = wordForm.replace(/[ァ-ヶヽヾ]/g, c => String.fromCodePoint(c.codePointAt(0) - 96));
            if (target === 'katakana') wordForm = wordForm.replace(/[ぁ-ゖゝゞ]/g, c => String.fromCodePoint(c.codePointAt(0) + 96));
            chunk.push(wordForm);
            if (chunk.length >= chunkSize) {
                self.postMessage({ id, type: 'chunk', chunk });
                chunk = [];
            }
        }
        if (chunk.length) self.postMessage({ id, type: 'chunk', chunk });
        self.postMessage({ id, type: 'done' });
    } catch (error) {
        self.postMessage({ id, type: 'error', message: error.message });
    }
};
