import { erase } from '../../studio/text.js';
import { REG } from '../models/registry.js';
import { nowISO, processWithBatching } from '../../core/utils.js';
import { runProgressiveOp } from './base.js';
import * as kana from './normalize.js';
import * as transform from './transform.js';
import * as sets from './sets.js';
import * as filter from './filters.js';
import * as generate from './generators.js';

async function op_delete_chars(source, chars, normalizeInput, { hooks }) {
    if (normalizeInput) {
        const words = await kana.convertWords([chars], 'hiragana', hooks);
        chars = [...words].join('');
    }
    const traces = [];
    const inputs = source.meta.occurrences ?? source.meta.traces?.map(row=>row.output) ?? source.items;
    return runProgressiveOp(source.name + ' → 文字削除', { op:'delete_chars', src:source.id, chars, traces },
        h => processWithBatching(inputs, word => {
            const trace = erase(word, chars, '字', traces.length+1);
            traces.push(trace);
            return trace.output || null;
        }, h), hooks);
}

const commands = { ...kana, ...transform, ...sets, ...filter, ...generate, op_delete_chars };

// Keep the exact arguments, including zeroes, flags and both input IDs.
// Never build an operation by parsing its display name.
export async function execute(recipe, hooks = {}, resolve = id => REG.get(id)) {
    const { op, sources, args, normalize, options } = recipe;
    if ((op === 'anagram' || op === 'sample') && !args[op === 'sample' ? 1 : 0]) {
        const seed = String(crypto.getRandomValues(new Uint32Array(2)));
        recipe = { ...recipe, args: op === 'sample' ? [args[0], seed] : [seed] };
    }
    const run = commands['op_' + op];
    if (!run) throw new Error('未対応の操作です');
    const inputs = [];
    for (const [i, id] of sources.entries()) {
        const bag = resolve(id);
        if (!bag || bag.status !== 'ready') throw new Error('入力リスト [' + id + '] がありません');
        inputs.push(normalize[i]
            ? { ...bag, meta: {}, items: await kana.convertWords(bag.items, 'hiragana', hooks) }
            : bag);
    }
    const result = await run(...inputs, ...recipe.args, {
        ...options, normalizeBefore: normalize[0], normalizeSrc: normalize[0],
        normalizeLookup: normalize[1], hooks
    });
    result.meta.recipe = recipe;
    return result;
}

// Recalculate the requested dependency graph off-screen, then commit once.
// Manual edits, imports and copies are independent roots. Display order is irrelevant.
export async function reapplySeries(targetId = null, hooks = {}) {
    const staged = new Map();
    const visiting = new Set();
    const resolve = id => staged.get(id) ?? REG.get(id);
    async function visit(id) {
        const bag = REG.get(id);
        const recipe = bag?.meta.recipe;
        if (!recipe || staged.has(id)) return;
        if (visiting.has(id)) throw new Error('入力リストの参照が循環しています');
        visiting.add(id);
        for (const src of recipe.sources) await visit(src);
        staged.set(id, await execute(recipe, { ...hooks, replayId: id }, resolve));
        visiting.delete(id);
    }
    if (targetId != null) await visit(targetId);
    else for (const bag of REG.all()) await visit(bag.id);
    for (const [id, next] of staged) {
        const bag = REG.get(id);
        bag.items = next.items;
        bag.meta = { ...next.meta, created_at: bag.meta.created_at, reapplied_at: nowISO() };
    }
    if (staged.size) REG.notify();
    return staged.size;
}
