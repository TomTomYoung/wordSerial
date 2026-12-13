/**
 * @fileoverview Transformation operations.
 * @summary Operations that transform items (case, reverse, replace, sort).
 * @description
 * Bridges the Core text transformations with the Domain Bag model.
 *
 * @module domain/ops/transform
 * @requires domain/ops/base
 * @requires core/text
 * @requires domain/models/bag
 * @exports op_to_upper, op_to_lower, op_reverse, op_dedupe_chars, op_replace, op_sort
 */

import { runProgressiveOp } from './base.js';
import { toUpper, toLower, reverse, dedupeChars, replace, sort, normNFKC } from '../../core/text.js';

export async function op_to_upper(srcBag, { normalizeBefore = false, hooks = {} } = {}) {
    return runProgressiveOp(
        `${srcBag.name} → upper`,
        { op: 'to_upper', src: srcBag.id, case: 'upper', normalize_before: normalizeBefore },
        async (h) => {
            await toUpper(srcBag.items, null, h);
        },
        hooks
    );
}

export async function op_to_lower(srcBag, { normalizeBefore = false, hooks = {} } = {}) {
    return runProgressiveOp(
        `${srcBag.name} → lower`,
        { op: 'to_lower', src: srcBag.id, case: 'lower', normalize_before: normalizeBefore },
        async (h) => {
            await toLower(srcBag.items, null, h);
        },
        hooks
    );
}

export async function op_reverse(srcBag, { normalizeBefore = false, hooks = {} } = {}) {
    return runProgressiveOp(
        `${srcBag.name} → reverse`,
        { op: 'reverse', src: srcBag.id, normalize_before: normalizeBefore },
        async (h) => {
            await reverse(srcBag.items, null, h);
        },
        hooks
    );
}

export async function op_dedupe_chars(srcBag, { normalizeBefore = false, hooks = {} } = {}) {
    return runProgressiveOp(
        `${srcBag.name} → dedupe_chars`,
        { op: 'dedupe_chars', src: srcBag.id, normalize_before: normalizeBefore },
        async (h) => {
            await dedupeChars(srcBag.items, null, h);
        },
        hooks
    );
}

export async function op_replace(srcBag, fromValue, toValue, { normalizeBefore = false, hooks = {} } = {}) {
    const needle = normNFKC(fromValue);
    const replacement = normNFKC(toValue ?? '');
    return runProgressiveOp(
        `${srcBag.name} → replace("${needle}"→"${replacement}")`,
        { op: 'replace', src: srcBag.id, from: needle, to: replacement, normalize_before: normalizeBefore },
        async (h) => {
            await replace(srcBag.items, { from: needle, to: replacement }, h);
        },
        hooks
    );
}

export async function op_sort(srcBag, order = 'asc', { locale = 'ja', normalizeBefore = false, hooks = {} } = {}) {
    return runProgressiveOp(
        `${srcBag.name} → sort(${order})`,
        { op: 'sort', src: srcBag.id, order, locale, normalize_before: normalizeBefore },
        async (h) => {
            const result = await sort(srcBag.items, { order, locale });
            if (h.onChunk) h.onChunk(Array.from(result));
        },
        hooks
    );
}
