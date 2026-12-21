// Workshop adapters. Model-specific geometry, language and validation are shared;
// candidate identity, joins, propagation, branching and stopping are common.
import { Network, Limit } from './finite.js';
import { evaluateNode } from './graph.js';
import { clean, lines, units, erase } from './text.js';
import {
    choice,
    clue,
    must,
    integer,
    prepareTrace,
    prepareWindows,
    prepareFold,
    poses,
    spins,
    folded,
} from './search.js';
import {
    prepareSquares,
    prepareRoutes,
    prepareLedger,
    segments,
    sound,
    machine,
    ruleBook,
} from './models.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);
const digits = range(10);
const join = (words) => evaluateNode({ op: 'join' }, words).out[0];
const numberOrder = (a, b) => a - b;

// Authoring-only target constraints never enter a puzzle.
function traceMaterials(d) {
    const { unit, goal, other, seeds, key, cues } = prepareTrace(d);
    const words = new Set(lines(d.pool)),
        fixed = !!seeds.length;
    must(!fixed || seeds.length === goal.length, '「消す前の語」を答えの長さと同じ行数にしてください。');
    const cuts = [];
    for (const w of fixed ? seeds : words) {
        const { input, output, gone } = erase(w, key[0], unit);
        if (fixed) must(gone.length === 1, '「消す前の語」の各行に「消す文字」を一つずつ入れてください。');
        if (gone.length === 1 && (fixed || words.has(output))) cuts.push({ input, output, gone });
    }
    if (!cuts.length) throw Error('「消す前の語」の候補がありません。削除前と削除後の語を加えてください。');
    const positions = new Set(cuts.map((r) => r.gone[0]));
    const pools = goal.map(() => []);
    const reserved = new Set(seeds);
    let probes = 0,
        size = fixed ? cuts.length : cuts.length * goal.length;
    // Index matching right cards by position. Never join every left/right pair.
    for (const w of words) {
        if (reserved.has(w)) continue;
        const chars = units(w, unit);
        for (let j = 0; j < chars.length; j++) {
            if (!positions.has(j + 1)) continue;
            for (let i = 0; i < goal.length; i++) {
                if (++probes > 12000000) throw new Limit('辞書の照合上限です。素材を絞ってください。');
                if (
                    (!fixed || cuts[i].gone[0] === j + 1) &&
                    chars[j] === goal[i] &&
                    (!other.length || chars.at(-j - 1) === other[i])
                ) {
                    if (++size > 1000000)
                        throw new Limit('辞書の候補上限です。逆側の語を指定して絞ってください。');
                    pools[i].push({ input: w, pos: j + 1 });
                }
            }
        }
    }
    const net = new Network();
    const pairs = pools.map((pool, i) => {
        const a = net.variable(fixed ? [cuts[i]] : cuts),
            b = net.variable(pool);
        net.equal(
            a,
            (r) => r.gone[0],
            b,
            (r) => r.pos,
        );
        return [a, b];
    });
    net.different(fixed ? pairs.map((r) => r[1]) : pairs.flat(), (r) => r.input);
    const res = net.solve(
        (v) => ({
            kind: 'trace',
            unit,
            rows: pairs.map(([a, b]) => [v[a].input, v[a].output, v[b].input]),
            clues: cues,
        }),
        { cap: 250 },
    );
    res.stats.probes = probes;
    return res;
}

function squareSpace(p, target) {
    const { n, bank } = p,
        net = new Network();
    const words = bank.map((w) => units(w));
    const rows = range(n).map(() => net.variable(words)),
        cols = range(n).map(() => net.variable(words));
    for (const [i, r] of rows.entries())
        for (const [j, c] of cols.entries())
            net.equal(
                r,
                (w) => w[j],
                c,
                (w) => w[i],
            );
    net.different(rows, (w) => w.join(''));
    const tests = target ? [[cols[n - 1], (w) => w.join('') === target.join('')]] : [];
    return net.solve(
        (v) => {
            const a = rows.map((r) => v[r]),
                facts = Object.fromEntries(a.map((w, i) => ['row' + i, w[0]]));
            return {
                ...choice(join(v[cols[n - 1]]), a.map((w) => join(w)).join(' ／ '), facts),
                grid: a.flat(),
            };
        },
        { tests, cap: target ? 150 : 20000 },
    );
}

// States with the same next station and visit counters have the same future.
// Keep transition identity in each layer, even when two paths later converge.
function routeSpace(p, target) {
    const net = new Network(),
        steps = [],
        byName = new Map(p.graph.map((s, i) => [s.name, i]));
    let frontier = new Map([['start', [0, p.graph.map(() => 0)]]]),
        built = 0;
    for (let t = 0; t < p.len; t++) {
        const edges = [],
            next = new Map();
        for (const [before, [station, count]] of frontier) {
            const node = p.graph[station],
                letter = node.letters[count[station]];
            if (target && target[t] !== letter) continue;
            const updated = count.slice();
            updated[station] = (updated[station] + 1) % node.letters.length;
            for (const name of t === p.len - 1 ? [null] : node.next) {
                if (++built > 100000) throw new Limit('駅の状態数が上限です。');
                const after = JSON.stringify([name, updated]);
                edges.push({ before, after, letter, name: node.name });
                if (name !== null) next.set(after, [byName.get(name), updated]);
            }
        }
        const step = net.variable(edges);
        if (t)
            net.equal(
                steps[t - 1],
                (e) => e.after,
                step,
                (e) => e.before,
            );
        steps.push(step);
        frontier = next;
    }
    const out = net.solve(
        (v) => {
            const path = steps.map((i) => v[i]);
            return choice(
                join(path.map((e) => e.letter)),
                path.map((e) => e.name).join(' → '),
                Object.fromEntries(path.map((e, i) => ['s' + i, e.name])),
            );
        },
        { cap: target ? 200 : 15000 },
    );
    out.stats.transitions = built;
    return out;
}

function ledgerSpace(p, author = false, goal = '') {
    const net = new Network(),
        rows = p.keys.map((k) => net.variable(p.facts.filter((r) => r[1] === k)));
    if (author)
        for (const id of rows.slice(1))
            net.equal(
                rows[0],
                (r) => r[2],
                id,
                (r) => r[2],
            );
    return net.solve(
        (v) => {
            const a = rows.map((i) => v[i]);
            return choice(join(a.map((r) => r[3])), a.map((r) => r[0] + '（' + r[2] + '）').join(' → '), {
                first: a[0][2],
                shared: a.every((r) => r[2] === a[0][2]),
            });
        },
        {
            tests:
                goal && rows.every((i) => net.values[i].every((r) => units(r[3]).length === 1))
                    ? rows.map((id, i) => [id, (r) => r[3] === units(goal)[i]])
                    : [],
        },
    );
}

function sticksSpace(from, to) {
    const net = new Network(),
        a = net.variable(digits),
        b = net.variable(digits);
    const diff = (x, y) => [...segments[x]].filter((c) => !segments[y].includes(c)).join('');
    const change = net.derive([a, b], (x, y) => {
        const remove = diff(x, y),
            add = diff(y, x);
        return remove.length === 1 && add.length === 1 ? { remove, add } : null;
    });
    return net.solve(
        (v) => ({
            ...choice(String(v[b]), v[a] + ' の ' + v[change].remove + ' → ' + v[change].add, v[change]),
            digit: v[a],
        }),
        { tests: from == null ? [[b, (n) => n === to]] : [[a, (n) => n === from]] },
    );
}

function soundMaterials(d, goal) {
    if (!goal) return { matches: sound(d).items, stats: { branches: 0 } };
    const pool = lines(d.sounds),
        nth = integer(d.ordinal, 1, 12, '番号');
    const target = units(goal, '拍');
    must(target.length <= 50 && pool.length <= 10000, '答えは50拍、素材は1万行までです。');
    const net = new Network(),
        rows = target.map((c) =>
            net.variable(
                [...new Set(pool)].filter(
                    (w) => /^[ぁ-ゖァ-ヶー]+$/u.test(w) && units(w, '拍')[nth - 1] === c,
                ),
            ),
        );
    net.different(rows);
    return net.solve((v) => sound({ ...d, sounds: rows.map((i) => v[i]).join('\n') }).items[0], { cap: 250 });
}
function soundSpace(p) {
    const net = new Network(),
        mode = net.variable(['字', '拍']),
        nth = net.variable(range(12).map((i) => i + 1));
    const parts = net.derive([mode, nth], (u, n) => {
        const words = [...p.rows, p.example];
        if (words.some((w) => units(w, u).length < n)) return null;
        return evaluateNode({ op: 'take', value: String(n) }, words, [], u).out;
    });
    return net.solve((v) =>
        choice(
            join(v[parts].slice(0, -1)),
            v[nth] + v[mode] + '目　' + p.rows.map((w) => units(w, v[mode]).join('・')).join(' ／ '),
            { nth: v[nth], sample: v[parts].at(-1) },
        ),
    );
}
function ruleSpace(p, queries = [p.query], goal = '') {
    const net = new Network(),
        rule = net.variable(p.names),
        query = net.variable(queries);
    const samples = net.derive([rule], (name) => p.inputs.map((w) => ruleBook[name](w)));
    const output = net.derive([rule, query], (name, w) => ruleBook[name](w) || '∅');
    const tests = goal
        ? [
              [output, (v) => v === goal],
              [samples, (a) => p.clues.every((c, i) => a[i] === c.value)],
          ]
        : [];
    return net.solve(
        (v) => ({
            ...choice(
                v[output],
                v[rule] + '　' + v[samples].map((w) => w || '∅').join(' ／ '),
                Object.fromEntries(v[samples].map((w, i) => ['r' + i, w])),
            ),
            query: v[query],
        }),
        { tests },
    );
}

function traceSpace(p) {
    const net = new Network(),
        { rows, unit } = p;
    const key = net.variable([...new Set(units(rows[0][0], unit))]),
        side = net.variable(['左', '右']);
    const cuts = net.derive([key], (k) => {
        const c = rows.map(([w], i) => erase(w, k, unit, i + 1));
        return c.every((t, i) => t.gone.length === 1 && t.output === rows[i][1]) ? c : null;
    });
    const picks = net.derive(
        [cuts, side],
        (c, s) =>
            evaluateNode(
                { op: 'read', value: s },
                rows.map((r) => r[2]),
                c.map((t) => String(t.gone[0])),
                unit,
            ).out,
    );
    return net.solve((v) => {
        const picked = v[picks],
            positions = v[cuts].map((t) => t.gone[0]);
        return {
            ...choice(
                join(picked),
                '「' +
                    v[key] +
                    '」を除外。「読む語」の' +
                    v[side] +
                    'から ' +
                    positions.join('・') +
                    ' → ' +
                    picked.join('・'),
            ),
            cuts: v[cuts],
            mirror: v[side] === '右',
            picked,
            key: v[key],
        };
    });
}

function windowMaterials(d) {
    const { words, masks } = prepareWindows(d);
    const net = new Network(),
        mask = net.variable(masks),
        pair = net.variable([
            [0, 1],
            [0, 2],
            [0, 3],
            [1, 2],
            [1, 3],
            [2, 3],
        ]);
    const layouts = (m) => {
        const positions = spins(m).flat();
        const chars = words.flat();
        return positions.map((_, k) => chars[positions.indexOf(k)]);
    };
    const board = net.derive([mask], layouts);
    // Derive visibility from the mask, not the intended orientation on the handout.
    const views = net.derive([mask], (m) => poses(m));
    const valid = net.derive([mask, pair], (m, [x, y]) => {
        const a = m[x],
            b = m[y];
        const variants = poses(m);
        if (variants.filter((h) => h.includes(a) && h.includes(b)).length !== 1) return null;
        const chars = layouts(m);
        const count = (n) =>
            new Set(variants.filter((h) => h.includes(n)).map((h) => h.map((j) => chars[j]).join(''))).size;
        return count(a) > 1 && count(b) > 1 ? [a, b] : null;
    });
    const result = net.solve((v, ids) => ({
        order: ids[mask] * 6 + ids[pair],
        board: v[board],
        views: v[views],
        marks: v[valid],
    }));
    result.matches.sort((a, b) => a.order - b.order);
    result.matches = result.matches.map(({ board, views, marks }, i) => ({
        kind: 'window',
        board,
        holes: views[1 + ((i + 5) % 7)],
        clues: marks.map((n) => clue('hole', n, n + 1 + ' 番が見えた')),
    }));
    return result;
}
function foldMaterials(d) {
    const { a, b, times, left, right } = prepareFold(d),
        net = new Network();
    const side = net.variable([0, 1]);
    const strip = net.derive([side], (s) => {
        const order = s ? [...right, ...left] : [...left, ...right];
        return order.map((_, i) => [...a, ...b][order.indexOf(i + 1)]);
    });
    return net.solve((v) => ({
        kind: 'fold',
        times,
        strip: v[strip],
        clues: [clue('side', v[side], '針を通すのは' + (v[side] ? '右' : '左') + 'の束')],
    }));
}
function maskSpace(p) {
    const window = p.kind === 'window',
        net = new Network();
    const layout = net.variable(window ? poses(p.holes) : folded(p.strip.length, p.times));
    const positions = net.derive([layout], (h) =>
        window ? h.map((i) => i + 1) : h.map(Math.abs).sort(numberOrder),
    );
    const answer = net.derive([positions], (pos) =>
        join(pos.map((i) => (window ? p.board : p.strip)[i - 1])),
    );
    return net.solve((v, ids) => {
        const i = ids[layout],
            pos = v[positions];
        if (window)
            return choice(v[answer], (i < 4 ? '表' : '裏') + ' ' + 90 * (i % 4) + '°　' + pos.join('・'), {
                holes: v[layout],
            });
        const rest = p.strip.filter((_, j) => !pos.includes(j + 1));
        return choice(
            v[answer],
            (i ? '右' : '左') +
                'の束　上から ' +
                v[layout].map((n) => Math.abs(n) + (n > 0 ? '表' : '裏')).join(' → ') +
                '　開くと ' +
                pos.join('・') +
                ' ／ 残り「' +
                join(rest) +
                '」',
            { side: i, positions: pos },
        );
    });
}
export function enumerateNodes(p) {
    try {
        switch (p.kind) {
            case 'trace':
                return traceSpace(p);
            case 'window':
            case 'fold':
                return maskSpace(p);
            case 'route':
                return routeSpace(p);
            case 'square':
                return squareSpace(p);
            case 'ledger':
                return ledgerSpace(p);
            case 'sound':
                return soundSpace(p);
            case 'rules':
                return ruleSpace(p);
            case 'sticks':
                return sticksSpace(p.digit);
            default:
                throw Error('形式を選んでください。');
        }
    } catch (e) {
        if (!(e instanceof Limit)) throw e;
        return { matches: [], stopped: true, reason: e.message };
    }
}
export function generateNodes(d) {
    let res, ranking;
    const goal = clean(d.nodeGoal || '');
    switch (d.kind) {
        case 'trace':
            res = traceMaterials(d);
            break;
        case 'window':
            res = windowMaterials(d);
            break;
        case 'fold':
            res = foldMaterials(d);
            break;
        case 'square': {
            const { p, target, n } = prepareSquares(d);
            res = squareSpace(p, target);
            res.matches = res.matches.map(({ facts }) => ({
                ...p,
                clues: range(n).map((i) =>
                    clue('row' + i, facts['row' + i], i + 1 + ' 行目の先頭は「' + facts['row' + i] + '」'),
                ),
            }));
            break;
        }
        case 'route': {
            const { p, target } = prepareRoutes(d);
            res = routeSpace(p, target);
            res.matches = res.matches.map(({ facts }) => ({
                ...p,
                clues: Object.entries(facts).map(([k, v]) =>
                    clue(k, v, +k.slice(1) + 1 + ' 文字目は ' + v + ' 駅'),
                ),
            }));
            break;
        }
        case 'ledger': {
            const { p } = prepareLedger(d);
            res = ledgerSpace(p, true, goal);
            const groups = new Set(
                res.matches.filter((m) => !goal || m.answer === goal).map((m) => m.facts.first),
            );
            res.matches = [...groups].map((group) => ({
                ...p,
                clues: [
                    clue('shared', true, '所属はすべて同じ'),
                    clue('first', group, '最初の所属は ' + group),
                ],
            }));
            break;
        }
        case 'sticks':
            res = sticksSpace(null, integer(d.digit, 0, 9, '数字'));
            res.matches = res.matches.map(({ digit, facts: { remove, add } }) => ({
                kind: 'sticks',
                digit,
                clues: [
                    clue('remove', remove, '移したのは ' + remove + ' の棒'),
                    clue('add', add, '置いた先は ' + add),
                ],
            }));
            break;
        case 'sound':
            res = soundMaterials(d, goal);
            break;
        case 'rules': {
            const initial = machine(d),
                p = initial.items[0];
            const queries = goal
                ? [
                      ...new Set([
                          p.query,
                          ...lines(d.trials).filter((w) => w.length <= 100 && !p.inputs.includes(w)),
                      ]),
                  ]
                : [p.query];
            res = ruleSpace(p, queries, goal);
            res.matches = [...new Set(res.matches.map((m) => m.query))].map((query) => ({ ...p, query }));
            if (!goal) ranking = initial.ranking;
            break;
        }
        default:
            throw Error('形式を選んでください。');
    }
    must(
        res.matches.length,
        res.stopped
            ? '探索上限です。素材を絞ってください。'
            : '条件を満たす素材がありません。目標か候補を変えてください。',
    );
    return {
        items: res.matches.map((p) => ({ ...p, byNodes: true })),
        stopped: !!res.stopped,
        stats: res.stats,
        ranking,
        note:
            '汎用ノード ・ 作問の分岐 ' +
            res.stats.branches +
            ' 回' +
            (goal ? ' ・ 目標「' + goal + '」を含む候補' : ''),
    };
}
