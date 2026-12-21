import { units, clean, lines, pick } from './text.js';
import { choice, clue, integer, must } from './search.js';

// Each rule is a testable hypothesis. The player sees only input/output examples.
export const ruleBook = {
    先頭を一つ取る: (w) => [...w].slice(1).join(''),
    たをすべて消す: (w) => w.replaceAll('た', ''),
    最初のたを消す: (w) => w.replace('た', ''),
    先頭と同じ字を全削除: (w) => w.replaceAll([...w][0], ''),
    先頭の連続部分を消す: (w) => {
        const a = [...w];
        const i = a.findIndex((v) => v !== a[0]);
        return i < 0 ? '' : a.slice(i).join('');
    },
    末尾を一つ取る: (w) => [...w].slice(0, -1).join(''),
    逆順: (w) => [...w].reverse().join(''),
    左へ一つ回す: (w) => [...w].slice(1).join('') + [...w][0],
    一拍目を取る: (w) => units(w, '拍').slice(1).join(''),
    奇数位置を残す: (w) => [...w].filter((_, i) => i % 2 === 0).join(''),
};
export function examples(text) {
    return lines(text).map((s) => {
        const [from, to, ...extra] = s.split(/→|=>|=/).map(clean);
        must(
            from && to !== undefined && !extra.length,
            '見本は「入力→出力」を一行ずつ。空の出力は「∅」にします。',
        );
        return [from, to === '∅' ? '' : to];
    });
}
export function infer(pairs, names = Object.keys(ruleBook)) {
    return names.filter((n) => pairs.every(([a, b]) => ruleBook[n](a) === b));
}
export function recommend(words, names) {
    return words
        .map((word) => {
            const bins = new Map();
            for (const n of names) {
                const y = ruleBook[n](word);
                if (!bins.has(y)) bins.set(y, []);
                bins.get(y).push(n);
            }
            const ns = Array.from(bins.values(), (a) => a.length);
            return {
                word,
                groups: [...bins],
                worst: Math.max(...ns),
                expected: ns.reduce((s, n) => s + n * n, 0) / names.length,
            };
        })
        .sort((a, b) => a.worst - b.worst || a.expected - b.expected || a.word.length - b.word.length);
}
export function machine(d) {
    const pairs = examples(d.examples),
        names = Object.keys(ruleBook).slice(0, Number(d.ruleCount));
    const query = clean(d.query);
    must(pairs.length && query, '見本と本番の入力を指定してください。');
    must(
        pairs.length <= 40 &&
            pairs.every(([a, b]) => a.length <= 100 && b.length <= 100) &&
            query.length <= 100,
        '見本は40行まで、各入出力は100文字以内で試してください。',
    );
    const remaining = infer(pairs, names);
    must(remaining.length, 'すべての見本に合う規則がありません。候補範囲と見本を確認してください。');
    const words = [...new Set(lines(d.trials))].filter((w) => !pairs.some(([a]) => a === w) && w !== query);
    const ranking = recommend(words, remaining).filter((t) => t.worst < remaining.length);
    const items = [
        {
            kind: 'rules',
            names,
            query,
            clues: pairs.map(([a, b], i) => clue('r' + i, b, a + ' → ' + (b || '∅'))),
            inputs: pairs.map(([a]) => a),
        },
    ];
    return {
        items,
        ranking: ranking.slice(0, 12),
        visits: names.length,
        note: remaining.length + ' 規則が見本と一致 ・ 追加で試せる語 ' + words.length + ' 語を比較',
    };
}
export function machineSolutions(p) {
    return p.names.map((name) => {
        const f = ruleBook[name];
        return choice(
            f(p.query) || '∅',
            name + '　' + p.inputs.map((w) => f(w) || '∅').join(' ／ '),
            Object.fromEntries(p.inputs.map((a, i) => ['r' + i, f(a)])),
        );
    });
}

// Row and column constraints. Generate from a target and publish a word bank with distractors.

export function prepareSquares(d) {
    const target = units(d.square),
        n = target.length;
    must(n >= 2 && n <= 5, '一番右の列は2〜5文字です。');
    const words = [...new Set(lines(d.squareWords))].filter((w) => units(w).length === n);
    must(words.length <= 1000, '同じ長さの候補を1,000語以内にしてください。');
    const bank = words.sort();
    const p = { kind: 'square', bank, n, clues: [] };
    return { p, target, n };
}
export function squares(d) {
    const { p, target, n } = prepareSquares(d);
    const { matches, stopped, visits } = fillSquare(p, target);
    must(
        matches.length,
        stopped
            ? '探索を打ち切りました。候補を減らしてください。'
            : '縦横がすべて語になる配置がありません。右端の語も候補に加えてください。',
    );
    const items = matches.map(({ facts }) => ({
        ...p,
        clues: Array.from({ length: n }, (_, i) =>
            clue('row' + i, facts['row' + i], i + 1 + ' 行目の先頭は「' + facts['row' + i] + '」'),
        ),
    }));
    return { items, stopped, visits, note: '行の重複なし ・ 縦横とも候補から選択' };
}
export function fillSquare(p, goal = null) {
    const { n, bank } = p,
        prefix = new Set();
    for (const w of bank) for (let i = 1; i <= n; i++) prefix.add(units(w).slice(0, i).join(''));
    const matches = [],
        used = new Set(),
        rows = [],
        cols = Array(n).fill('');
    let visits = 0,
        stopped = false;
    function step(i) {
        if (i === n) {
            if (matches.length >= (goal ? 150 : 20000)) {
                stopped = true;
                return;
            }
            const facts = Object.fromEntries(rows.map((r, k) => ['row' + k, r[0]]));
            matches.push({
                ...choice(cols[n - 1], rows.map((r) => r.join('')).join(' ／ '), facts),
                grid: rows.flat(),
            });
            return;
        }
        for (const w of bank) {
            if (++visits > 300000) {
                stopped = true;
                return;
            }
            if (used.has(w)) continue;
            const r = units(w);
            if (goal && r[n - 1] !== goal[i]) continue;
            const next = cols.map((s, k) => s + r[k]);
            if (!next.every((s) => prefix.has(s))) continue;
            const before = cols.slice();
            used.add(w);
            rows.push(r);
            cols.splice(0, n, ...next);
            step(i + 1);
            cols.splice(0, n, ...before);
            rows.pop();
            used.delete(w);
            if (stopped) return;
        }
    }
    step(0);
    return { matches, stopped, visits };
}

export const segments = [
    'abcdef',
    'bc',
    'abdeg',
    'abcdg',
    'bcfg',
    'acdfg',
    'acdefg',
    'abc',
    'abcdefg',
    'abcdfg',
];
const difference = (a, b) => [...a].filter((x) => !b.includes(x)).join('');
export function sticks(d) {
    const goal = integer(d.digit, 0, 9, '数字');
    const items = [];
    for (let i = 0; i < 10; i++) {
        const remove = difference(segments[i], segments[goal]),
            add = difference(segments[goal], segments[i]);
        if (remove.length === 1 && add.length === 1)
            items.push({
                kind: 'sticks',
                digit: i,
                clues: [
                    clue('remove', remove, '移したのは ' + remove + ' の棒'),
                    clue('add', add, '置いた先は ' + add),
                ],
            });
    }
    must(
        items.length,
        'その数字へ一本の移動で変えられる数字はありません。例として 2 や 3 を試してください。',
    );
    return { items, visits: segments.length, note: '七本の配置から、一度の移動で届く数字を逆算' };
}
export function stickSolutions(p) {
    const a = segments[p.digit];
    return segments.flatMap((b, i) => {
        const remove = difference(a, b),
            add = difference(b, a);
        return remove.length === 1 && add.length === 1
            ? [choice(String(i), p.digit + ' の ' + remove + ' → ' + add, { remove, add })]
            : [];
    });
}

export function sound(d) {
    const rows = lines(d.sounds),
        nth = integer(d.ordinal, 1, 12, '番号');
    must(rows.length && rows.every((r) => units(r, '拍').length >= nth), '全行に指定された拍が必要です。');
    const example = clean(d.soundTest);
    must(
        rows.length <= 50 && [...rows, example].every((w) => /^[ぁ-ゖァ-ヶー]+$/u.test(w)),
        '拍の読みはひらがな・カタカナで50行まで指定してください。',
    );
    must(units(example, '拍').length >= nth, '見本にも指定された拍が必要です。');
    const y = pick(example, [nth], false, '拍');
    return {
        items: [
            {
                kind: 'sound',
                rows,
                example,
                clues: [clue('sample', y, example + ' → ' + y), clue('nth', nth, '左から ' + nth + ' 番目')],
            },
        ],
        note: '文字と拍、二つの数え方を比較',
    };
}
export function soundSolutions(p) {
    const out = [];
    for (const mode of ['字', '拍']) {
        const limit = Math.min(12, ...[...p.rows, p.example].map((r) => units(r, mode).length));
        for (let n = 1; n <= limit; n++) {
            const get = (w) => pick(w, [n], false, mode);
            out.push(
                choice(
                    p.rows.map(get).join(''),
                    n + mode + '目　' + p.rows.map((w) => units(w, mode).join('・')).join(' ／ '),
                    { nth: n, sample: get(p.example) },
                ),
            );
        }
    }
    return out;
}

// The same station can emit different letters on subsequent visits.
export function prepareRoutes(d) {
    const route = lines(d.route).map((row) => row.split(/\s+/));
    must(
        route.length && route.length <= 30 && route.every((a) => a.length === 3),
        '各行は「駅名 文字列 次駅,次駅」。終点は - を指定します。',
    );
    const graph = route.map(([name, s, next]) => ({
        name,
        letters: units(s),
        next: next === '-' ? [] : [...new Set(next.split(/[,、]/))],
    }));
    const ids = new Set(graph.map((n) => n.name));
    must(
        ids.size === graph.length && graph.every((n) => n.next.every((v) => ids.has(v))),
        '駅名の重複やリンク先を確認してください。',
    );
    const target = units(d.routeTarget);
    must(target.length && target.length <= 14, '答えは1〜14字にしてください。');
    const p = { kind: 'route', graph, len: target.length };
    return { p, target };
}
export function routes(d) {
    const { p, target } = prepareRoutes(d);
    const { matches, stopped, visits } = walk(p, target);
    must(
        matches.length,
        stopped ? '経路の探索上限です。候補を絞ってください。' : '指定した答えに届く経路がありません。',
    );
    const items = matches.map(({ facts }) => ({
        ...p,
        clues: Object.entries(facts).map(([k, v]) => clue(k, v, +k.slice(1) + 1 + ' 文字目は ' + v + ' 駅')),
    }));
    return { items, stopped, visits, note: '先頭の駅から開始 ・ 再訪ごとに読む文字を更新' };
}
export function walk(p, goal = null) {
    const nodes = new Map(p.graph.map((n) => [n.name, n])),
        counts = new Map(),
        matches = [],
        path = [];
    let stopped = false,
        visits = 0;
    function visit(node, i, s) {
        if (++visits > 100000 || matches.length >= (goal ? 200 : 15000)) {
            stopped = true;
            return;
        }
        const k = counts.get(node.name) || 0,
            letter = node.letters[k % node.letters.length];
        if (goal && letter !== goal[i]) return;
        path.push(node.name);
        counts.set(node.name, k + 1);
        if (i === p.len - 1) {
            matches.push(
                choice(s + letter, path.join(' → '), Object.fromEntries(path.map((v, i) => ['s' + i, v]))),
            );
        } else
            for (const v of node.next) {
                visit(nodes.get(v), i + 1, s + letter);
                if (stopped) break;
            }
        path.pop();
        counts.set(node.name, k);
    }
    visit(p.graph[0], 0, '');
    return { matches, stopped, visits };
}

// Closed, editable facts. One reading can denote multiple entities.
export function prepareLedger(d) {
    const facts = lines(d.table).map((row) => row.split(/[|｜\t]/).map(clean));
    must(
        facts.length && facts.length <= 500 && facts.every((a) => a.length === 4 && a.every(Boolean)),
        '一行に「表記｜読み｜所属｜印」の四項目を指定してください。',
    );
    const keys = lines(d.keys);
    must(keys.length && keys.length <= 12, '読みを1〜12行指定してください。');
    const p = { kind: 'ledger', keys, facts };
    return { p };
}
export function ledger(d) {
    const { p } = prepareLedger(d);
    const { matches, stopped, visits } = entries(p);
    const groups = new Set(matches.filter((r) => r.facts.shared).map((r) => r.facts.first));
    must(
        groups.size,
        stopped ? '組み合わせが多すぎます。台帳を絞ってください。' : '同じ所属ですべての読みを満たせません。',
    );
    return {
        items: [...groups].map((group) => ({
            ...p,
            clues: [clue('shared', true, '所属はすべて同じ'), clue('first', group, '最初の所属は ' + group)],
        })),
        stopped,
        visits,
        note: '同音の別表記と、印の一致を別々に検査',
    };
}
export function entries(p) {
    const cols = p.keys.map((k) => p.facts.filter((r) => r[1] === k));
    const matches = [],
        rows = [];
    let visits = 0;
    let stopped = false;
    if (cols.every((c) => c.length))
        (function next(i) {
            if (i === cols.length) {
                if (matches.length === 10000) {
                    stopped = true;
                    return;
                }
                matches.push(
                    choice(
                        rows.map((r) => r[3]).join(''),
                        rows.map((r) => r[0] + '（' + r[2] + '）').join(' → '),
                        { first: rows[0][2], shared: rows.every((r) => r[2] === rows[0][2]) },
                    ),
                );
            } else
                for (const r of cols[i]) {
                    visits++;
                    rows.push(r);
                    next(i + 1);
                    rows.pop();
                    if (stopped) return;
                }
        })(0);
    return { matches, stopped, visits };
}
