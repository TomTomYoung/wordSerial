/**
 * @fileoverview Item generators and combinatorics.
 * @summary Provides functions to generate new items or combinations from existing ones.
 * @description
 * Contains logic for N-grams, sampling, cartesian products, and anagrams.
 * These operations typically produce a different set of items than the input.
 *
 * @module core/generators
 * @requires core/utils
 * @requires core/text
 * @exports ngrams, sample, cartesian, anagram
 */

import { processWithBatching, makeSeedFromString, mulberry32 } from './utils.js';
import { normNFKC } from './text.js';


/**
 * Generates N-grams from valid items.
 * @param {Iterable} items - Input items
 * @param {object} params - { n }
 * @param {object} hooks 
 */
export async function ngrams(items, { n }, hooks) {
    const size = Number.isFinite(n) ? Math.max(1, n) : 1;
    return processWithBatching(items, w => {
        const norm = [...normNFKC(w)];
        const res = [];
        if (norm && norm.length >= size) {
            for (let i = 0; i <= norm.length - size; i += 1) {
                res.push(norm.slice(i, i + size).join(''));
            }
        }
        return res;
    }, hooks);
}


/**
 * Randomly samples a specified count of items from the input.
 * Supports seeding for reproducibility.
 * @param {Iterable} items 
 * @param {object} params - { count, seed }
 */
export async function sample(items, { count, seed }) {
    const arr = Array.from(items);
    const safeCount = Number.isFinite(count) ? count : 0;
    const need = Math.min(Math.max(0, safeCount), arr.length);
    if (need === arr.length) return new Set(arr);

    let rand = Math.random;
    if (seed) rand = mulberry32(makeSeedFromString(seed));

    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return new Set(arr.slice(0, need));
}


/**
 * Generates the Cartesian product of two sets of items (A x B).
 * Joiner is 'sep'. Respects a limit to avoid explosions.
 * @param {Iterable} itemsA 
 * @param {object} params - { itemsB, sep, limit }
 * @param {object} hooks - { yielder, batchSize }
 */
export async function cartesian(itemsA, { itemsB, sep = '', limit = 10000 }, { yielder, batchSize = 200 } = {}) {
    const out = new Set();
    const arrA = Array.from(itemsA);
    const arrB = Array.from(itemsB);
    let count = 0;

    outer: for (let i = 0; i < arrA.length; i++) {
        const wa = arrA[i];
        for (const wb of arrB) {
            if (out.size >= limit) break outer;
            out.add(wa + sep + wb);
        }
        if (++count % batchSize === 0 && yielder) await yielder();
    }
    return out;
}


/**
 * Randomly shuffles the characters within each word (Anagram).
 * @param {Iterable} items 
 * @param {object} _ - Unused
 * @param {object} hooks 
 */
export async function anagram(items, params, hooks) {
    const rand = params?.seed ? mulberry32(makeSeedFromString(params.seed)) : Math.random;
    return processWithBatching(items, w => {
        const chars = Array.from(normNFKC(w));
        for (let k = chars.length - 1; k > 0; k--) {
            const j = Math.floor(rand() * (k + 1));
            [chars[k], chars[j]] = [chars[j], chars[k]];
        }
        return chars.join('');
    }, hooks);
}
