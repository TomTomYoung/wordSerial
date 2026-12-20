// @ts-check
// A value outside a partial operation’s domain is not a failed search.
export class InvalidInput extends Error {}
/** @param {string} s */
export const clean = (s) => s.normalize('NFKC').trim();
/** @param {string} s */
export const lines = (s) => s.split(/\r?\n/).map(clean).filter(Boolean);
/** @param {string} s @param {string} [unit] */
export function units(s, unit = '字') {
    const chars = Array.from(clean(s));
    if (unit !== '拍') return chars;
    /** @type {string[]} */
    const parts = [];
    for (const c of chars) {
        const prev = parts.at(-1);
        if (
            prev &&
            /^[ぁ-んァ-ン]$/u.test(prev) &&
            !/[んンっッ]/.test(prev) &&
            /[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]/u.test(c)
        )
            parts[parts.length - 1] += c;
        else parts.push(c);
    }
    return parts;
}

/** All positions are 1-based relative to the immediate input, including empty outputs.
 * @param {string} input @param {string} keys @param {string} [unit] @param {number} [id] */
export function erase(input, keys, unit = '字', id = 0) {
    const omit = new Set(units(keys, unit));
    const parts = units(input, unit);
    const kept = [],
        gone = [],
        output = [],
        removed = [];
    for (const [i, v] of parts.entries()) {
        if (omit.has(v)) {
            gone.push(i + 1);
            removed.push(v);
        } else {
            kept.push(i + 1);
            output.push(v);
        }
    }
    return { id, input, unit, kept, gone, output: output.join(''), removed: removed.join('') };
}

/** @param {string} word @param {number[]} positions @param {boolean} [mirror] @param {string} [unit] */
export function pick(word, positions, mirror = false, unit = '字') {
    const a = units(word, unit);
    return positions
        .map((n) => {
            if (!Number.isInteger(n) || n < 1 || n > a.length)
                throw new InvalidInput(word + ' の ' + n + unit + '目は範囲外です。');
            return a[mirror ? a.length - n : n - 1];
        })
        .join('');
}

/** @param {unknown} entry */
export function isEntry(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const x = /** @type {Record<string, unknown>} */ (entry);
    return (
        Array.isArray(x.lemmas) &&
        x.lemmas.every((s) => typeof s === 'string' && !/[\r\n]/.test(s)) &&
        [x.id, x.pos, x.reading].every((v) => v == null || typeof v === 'string') &&
        (x.glosses == null || (Array.isArray(x.glosses) && x.glosses.every((g) => typeof g === 'string')))
    );
}
