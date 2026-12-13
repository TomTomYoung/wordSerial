import { convertInWorker } from '../../infra/hiragana-worker-client.js';
import { runProgressiveOp } from './base.js';
import { toHiragana, toKatakana } from '../../core/text.js';

// Kana-only input does not need the morphological dictionary.
export async function convertWords(items, target, hooks = {}) {
    if (target !== 'romaji' && !Array.from(items).some(word => /[\p{Script=Han}々]/u.test(word))) {
        const convert = target === 'hiragana' ? toHiragana : toKatakana;
        return convert(items, null, hooks);
    }
    const output = new Set();
    await convertInWorker(items, target, {
        onChunk(chunk) {
            for (const word of chunk) output.add(word);
            hooks.onChunk?.(chunk);
        }
    });
    return output;
}

function conversion(target, label) {
    return (source, { hooks } = {}) => runProgressiveOp(
        source.name + ' → ' + label,
        { op: 'normalize_' + target, src: source.id, normalized: target },
        h => convertWords(source.items, target, h), hooks
    );
}

export const op_normalize_hiragana = conversion('hiragana', 'ひらがな');
export const op_normalize_katakana = conversion('katakana', 'カタカナ');
export const op_normalize_romaji = conversion('romaji', 'ローマ字');
