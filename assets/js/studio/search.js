import { findPairs } from '../../../src/pairs.js';
import { clean, units, lines, erase, pick } from './text.js';

export function must(ok, message) {
    if (!ok) throw Error(message);
}
export const choice = (answer, path, facts = {}) => ({ answer, path, facts });
export const clue = (key, value, label) => ({ key, value, label });
export function integer(v, min, max, name = '数') {
    const n = Number(v);
    must(
        Number.isInteger(n) && n >= min && n <= max,
        name + 'は' + min + '〜' + max + 'の整数で指定してください。',
    );
    return n;
}

// Sparse posting lists. Build only the position / unit pairs requested by this search.
export function postings(words, queries, unit) {
    const index = new Map();
    for (const { n, v } of queries.flat()) {
        if (!index.has(n)) index.set(n, new Map());
        index.get(n).set(v, []);
    }
    const seen = new Set();
    for (const value of words) {
        const word = clean(value);
        if (!word || seen.has(word)) continue;
        seen.add(word);
        const a = units(word, unit);
        for (const [n, list] of index) list.get(a.at(n > 0 ? n - 1 : n))?.push(word);
    }
    return queries.map((group) => {
        const lists = group.map(({ n, v }) => index.get(n).get(v)).sort((a, b) => a.length - b.length);
        let matches = lists[0];
        for (const list of lists.slice(1)) {
            const set = new Set(list);
            matches = matches.filter((w) => set.has(w));
        }
        return matches;
    });
}

// A capped search is never a uniqueness proof. Test the smallest domains first.
export function assignments(pools, cap = 250) {
    const order = pools.map((_, i) => i).sort((a, b) => pools[a].length - pools[b].length);
    const output = [],
        chosen = [],
        used = new Set();
    let visits = 0,
        stopped = false;
    function visit(i) {
        if (i === order.length) {
            if (output.length >= cap) stopped = true;
            else output.push(chosen.slice());
            return;
        }
        for (const word of pools[order[i]]) {
            if (++visits > 150000) {
                stopped = true;
                return;
            }
            if (used.has(word)) continue;
            used.add(word);
            chosen[order[i]] = word;
            visit(i + 1);
            used.delete(word);
            if (stopped) return;
        }
    }
    visit(0);
    return { output, stopped, visits };
}

export function prepareTrace(d) {
    const { unit } = d;
    const goal = units(d.target, unit),
        other = units(d.other, unit);
    const seeds = lines(d.seeds),
        key = units(d.key, unit);
    must(goal.length >= 1 && goal.length <= 16, '目標は1〜16単位にしてください。');
    must(!other.length || goal.length === other.length, '逆側の語と目標の長さをそろえてください。');
    must(key.length === 1, '消す文字を一つ指定してください。');
    const suffix = key[0] === 'ね' ? 'こ' : 'ね';
    const sample = [key[0] + suffix, suffix, 'はこ', 'は'];
    const cues = [clue('example', sample, '見本　「' + sample[0] + '」が「' + sample[1] + '」になったら、「はこ」から「は」を拾います。')];
    return { unit, goal, other, seeds, key, cues };
}
export function backwards(d) {
    const { unit, goal, other, seeds, key, cues } = prepareTrace(d);
    if (!seeds.length) {
        const { output, stopped, counts, visits } = findPairs(lines(d.pool), key[0], goal, other, unit);
        return {
            items: output.map((rows) => ({ kind: 'trace', unit, rows, clues: cues })),
            stopped,
            visits,
            note: '左右を自動探索 ・ 行ごとの組数 ' + counts.join(' × ') + ' ・ 削除後も候補にある語',
        };
    }
    must(seeds.length === goal.length, '「消す前の語」は答えの長さと同じ行数にします。全行を空にすると自動で探します。');
    const cuts = seeds.map((w, i) => erase(w, d.key, unit, i + 1));
    must(
        cuts.every((t) => t.gone.length === 1),
        '「消す前の語」の各行に「消す文字」を一つずつ入れてください。',
    );
    const queries = cuts.map(({ gone: [n] }, i) => [
        { n, v: goal[i] },
        ...(other.length ? [{ n: -n, v: other[i] }] : []),
    ]);
    const left = new Set(seeds);
    const pools = postings(
        lines(d.pool).filter((w) => !left.has(w)),
        queries,
        unit,
    );
    const missing = pools.findIndex((a) => !a.length);
    if (missing >= 0) throw Error(
        '「' + seeds[missing] + '」で消す位置は' + cuts[missing].gone[0] + '番目です。「読む語の候補」に左からその位置が「' + goal[missing] + '」' +
            (other.length ? '、右からその位置が「' + other[missing] + '」' : '') + 'になる語を追加してください。',
    );
    const { output, stopped, visits } = assignments(pools);
    must(
        output.length,
        stopped
            ? '探索上限に達しました。条件を絞ってください。'
            : '行ごとの候補はありますが、同じ語を使わずには並べられません。',
    );
    // Publish neither the goal nor the direction. The worked example is public evidence.
    return {
        items: output.map((words) => ({
            kind: 'trace',
            unit,
            rows: cuts.map((t, i) => [t.input, t.output, words[i]]),
            clues: cues,
        })),
        stopped,
        visits,
        note:
            '各行の候補 ' +
            pools.map((a) => a.length.toLocaleString()).join(' × ') +
            ' 語 ・ 消す前の語を除外・読む語の重複なし',
    };
}
export function traceSolutions(p) {
    const { unit, rows } = p;
    const keys = new Set(units(rows[0][0], unit));
    const result = [];
    for (const key of keys) {
        const cuts = rows.map(([a], i) => erase(a, key, unit, i + 1));
        if (cuts.some((t, i) => t.gone.length !== 1 || t.output !== rows[i][1])) continue;
        for (const mirror of [false, true]) {
            const picked = rows.map((r, i) => pick(r[2], cuts[i].gone, mirror, unit));
            const positions = cuts.map((r) => r.gone[0]);
            const side = mirror ? '右' : '左';
            const direction = side + 'から ' + positions.join('・');
            result.push({
                ...choice(
                    picked.join(''),
                    '「' + key + '」を除外。「読む語」の' + direction + ' → ' + picked.join('・'),
                ),
                cuts,
                mirror,
                picked,
                key,
            });
        }
    }
    return result;
}

export function satisfies(p, solution, c) {
    if (c.key === 'example') {
        const [a, b, w, v] = c.value;
        const change = erase(a, solution.key, p.unit);
        return (
            change.output === b &&
            change.gone.length === 1 &&
            pick(w, change.gone, solution.mirror, p.unit) === v
        );
    }
    if (c.key === 'hole') return solution.facts.holes.includes(c.value);
    return solution.facts[c.key] === c.value;
}

const sorted = (a) => a.slice().sort((x, y) => x - y);
const turn = (p) => sorted(p.map((i) => 4 * (i % 4) + 3 - Math.floor(i / 4)));
const flip = (p) => sorted(p.map((i) => i ^ 3));
export function spins(p) {
    const all = [sorted(p)];
    for (let i = 1; i < 4; i++) all.push(turn(all[i - 1]));
    return all;
}
export const poses = (p) => spins(p).concat(spins(flip(p)));
export function prepareWindows(d) {
    const words = lines(d.seasons).map((w) => units(w));
    must(words.length === 4 && words.every((w) => w.length === 4), '窓には四文字の語を四行入れてください。');
    const masks = [0, 1, 2, 5]
        .map((x) => spins([x]).flat())
        .reduce((a, orbit) => a.flatMap((p) => orbit.map((x) => sorted([...p, x]))), [[]]);
    return { words, masks };
}
export function windows(d) {
    const { words, masks } = prepareWindows(d);
    let visits = 0;
    const items = [];
    for (const m of masks) {
        const board = [];
        spins(m).forEach((s, i) => s.forEach((j, k) => (board[j] = words[i][k])));
        const views = poses(m);
        const options = (n) => views.filter((s) => s.includes(n));
        const reads = (n) => new Set(options(n).map((v) => v.map((x) => board[x]).join('')));
        for (const a of m)
            for (const b of m) {
                if (a >= b) continue;
                visits++;
                if (
                    options(a).filter((v) => v.includes(b)).length !== 1 ||
                    reads(a).size < 2 ||
                    reads(b).size < 2
                )
                    continue;
                const holes = views[1 + ((items.length + 5) % 7)];
                items.push({
                    kind: 'window',
                    board,
                    holes,
                    clues: [a, b].map((n) => clue('hole', n, n + 1 + ' 番が見えた')),
                });
            }
    }
    must(items.length, '片方の証言だけでも別の読みが残るよう、四語の文字を変えてください。');
    return { items, visits, note: '256配置 × 6組を検査 ・ 二つの証言がともに必要' };
}
export function windowSolutions(p) {
    return poses(p.holes).map((holes, i) =>
        choice(
            holes.map((x) => p.board[x]).join(''),
            (i < 4 ? '表' : '裏') + ' ' + 90 * (i % 4) + '°　' + holes.map((x) => x + 1).join('・'),
            { holes },
        ),
    );
}

export function folded(width, turns) {
    let stacks = Array.from({ length: width }, (_, i) => [i + 1]);
    for (let i = 0; i < turns; i++) {
        const right = stacks.splice(stacks.length / 2).reverse();
        stacks = stacks.map((s, k) => [...right[k].reverse().map((x) => -x), ...s]);
    }
    return stacks;
}
export function prepareFold(d) {
    const a = units(d.light),
        b = units(d.shade);
    must(
        a.length === b.length && [2, 4, 8, 16].includes(a.length),
        '二語を同じ長さの2、4、8、16文字のどれかにしてください。',
    );
    const times = Math.log2(a.length),
        n = 2 * a.length;
    const [left, right] = folded(n, times).map((s) => sorted(s.map(Math.abs)));
    return { a, b, times, left, right };
}
export function fold(d) {
    const { a, b, times, left, right } = prepareFold(d);
    const items = [0, 1].map((i) => {
        const strip = [];
        [left, right].forEach((s, j) => s.forEach((c, k) => (strip[c - 1] = (i === j ? a : b)[k])));
        return {
            kind: 'fold',
            times,
            strip,
            clues: [clue('side', i, '針を通すのは' + (i ? '右' : '左') + 'の束')],
        };
    });
    return { items, visits: items.length, note: '元位置と紙の表裏を追跡 ・ 二つの束を復元' };
}
export function foldSolutions(p) {
    return folded(p.strip.length, p.times).map((s, i) => {
        const pos = sorted(s.map(Math.abs));
        const rest = p.strip.filter((_, j) => !pos.includes(j + 1));
        return choice(
            pos.map((x) => p.strip[x - 1]).join(''),
            (i ? '右' : '左') +
                'の束　上から ' +
                s.map((n) => Math.abs(n) + (n > 0 ? '表' : '裏')).join(' → ') +
                '　開くと ' +
                pos.join('・') +
                ' ／ 残り「' +
                rest.join('') +
                '」',
            { side: i, positions: pos },
        );
    });
}
