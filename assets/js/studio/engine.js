import {
    backwards,
    windows,
    fold,
    traceSolutions,
    windowSolutions,
    foldSolutions,
    satisfies,
    must,
} from './search.js';
import {
    machine,
    squares,
    sticks,
    sound,
    routes,
    ledger,
    machineSolutions,
    fillSquare,
    stickSolutions,
    soundSolutions,
    walk,
    entries,
} from './models.js';
import { generateNodes, enumerateNodes } from './recipes.js';
import { smallest } from './finite.js';
import { erase } from './text.js';
const generators = {
    trace: backwards,
    window: windows,
    fold,
    square: squares,
    rules: machine,
    sticks,
    sound,
    route: routes,
    ledger,
};
export function generate(d) {
    must(Object.hasOwn(generators, d.kind), '形式を選んでください。');
    return d.byNodes ? generateNodes(d) : generators[d.kind](d);
}

// This function receives only the material shown on the puzzle sheet.
export function enumerate(p) {
    if (p.byNodes) return enumerateNodes(p);
    switch (p.kind) {
        case 'square':
            return fillSquare(p);
        case 'ledger':
            return entries(p);
        case 'route':
            return walk(p);
        default: {
            const solve = {
                trace: traceSolutions,
                window: windowSolutions,
                fold: foldSolutions,
                rules: machineSolutions,
                sticks: stickSolutions,
                sound: soundSolutions,
            }[p.kind];
            return { matches: solve(p), stopped: false };
        }
    }
}
export function verify(p, enabled = p.clues.map((_, i) => i), space = enumerate(p)) {
    const filter = (ids) => space.matches.filter((m) => ids.every((i) => satisfies(p, m, p.clues[i])));
    const count = (rows) => new Set(rows.map((x) => x.answer)).size;
    const matches = filter(enabled);
    const answers = [...new Set(matches.map((m) => m.answer))];
    const effects = enabled.map((i) => {
        const rest = filter(enabled.filter((j) => j !== i));
        return {
            i,
            ways: rest.length,
            count: count(rest),
            example: rest.find((m) => !answers.includes(m.answer))?.answer,
        };
    });
    return {
        matches,
        answers,
        effects,
        stopped: space.stopped,
        unique: !space.stopped && answers.length === 1,
    };
}
export function reduceClues(p, enabled, space = enumerate(p)) {
    const start = verify(p, enabled, space);
    must(start.unique, '解が一つに絞れたときに使えます。');
    let keep = enabled.slice();
    for (const i of enabled) {
        const next = keep.filter((j) => j !== i);
        if (verify(p, next, space).unique) keep = next;
    }
    return keep;
}
export function minimumClues(p, enabled, space = enumerate(p), budget) {
    const proof = verify(p, enabled, space);
    must(proof.unique, '答えを一つに絞り、検証を完了してください。');
    const conflicts = space.matches
        .filter((m) => m.answer !== proof.answers[0])
        .map((m) => enabled.filter((i) => !satisfies(p, m, p.clues[i])));
    return smallest(enabled, conflicts, budget);
}
export function publish(p, ids) {
    const clues = ids.map((i) => p.clues[i]);
    if (p.kind === 'rules')
        return {
            ...p,
            inputs: ids.map((i) => p.inputs[i]),
            clues: clues.map((c, i) => ({ ...c, key: 'r' + i })),
        };
    return { ...p, clues };
}
export function follow(answer, keys) {
    const r = erase(answer, keys);
    must(r.gone.length && r.output, '第2問は第1問の答えから一部の文字だけを消す設定にしてください。');
    return { kind: 'next', key: keys, answer: r.output };
}

// Store recipes rather than HTML, including in shared projects. Re-solve each stage at export.
export function rebuildSequence(stages) {
    must(stages.length >= 2, '先に小問を二つ以上登録してください。');
    return stages.map((s, i) => {
        const q = generate(s.draft).items[s.chosen];
        must(q, '第' + (i + 1) + '問を再生成できません。');
        const pub = publish(q, s.active);
        const proof = verify(pub);
        must(proof.unique, '第' + (i + 1) + '問の答えを確定できません。');
        const answer = proof.answers[0],
            letter = Array.from(answer)[s.index - 1];
        must(letter, '第' + (i + 1) + '問の文字位置が範囲外です。');
        return { q: pub, answer, letter };
    });
}
