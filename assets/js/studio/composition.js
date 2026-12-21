// Translate a public sheet into ordinary, editable graph data. Never call
// a solver here or turn its answers/paths into a precomputed source list.
import { usesUnit } from './graph.js';
import { units } from './text.js';
import { ruleBook, segments } from './models.js';
import { must } from './search.js';

function builder(unit = '字') {
    const nodes = [], clues = [];
    function add(op, a, b, value = '') {
        const n = { op, value };
        if (a) n.a = a;
        if (b) n.b = b;
        return (nodes.push(n) - 1) + '.out';
    }
    function source(rows, mode = 'fixed') {
        const ref = add('source', null, null, rows.join('\n'));
        nodes.at(-1).mode = mode;
        return ref;
    }
    const choose = (rows) => source(rows, 'line');
    const unary = (op, a, param = '') => add(op, a, null, String(param));
    const clue = (ref, value) => clues.push({ ref, rows: [String(value)] });
    const finish = (query) => ({ kind: 'graph', nodes, unit, query, clues });
    return { add, unary, choose, source, clue, finish };
}
const port = (ref, name) => ref.split('.')[0] + '.' + name;
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const poses = ['表', '裏'].flatMap((face) => [0, 90, 180, 270].map((n) => face + n));
const table = (pairs) => pairs.map(([key, value]) => key + '=' + value).join('\n');

export function expandPuzzle(p) {
    const { add, unary, choose, source, clue, finish } = builder(p.unit);
    const join = (ref) => unary('join', ref);
    const observe = (ref, n) => unary('observe', ref, n);
    const column = (j) => p.rows.map((r) => r[j]);
    switch (p.kind) {
        case 'trace': {
            const key = choose([...new Set(units(p.rows[0][0], p.unit))]);
            const cut = add('eraseby', source(column(0)), key);
            const remaining = column(1).map((v) => v || '∅').join('\n');
            const positions = add('gate', port(cut, 'gone'), cut, remaining);
            const single = add('gate', positions, port(cut, 'count'), p.rows.map(() => '1').join('\n'));
            const right = source(column(2));
            const side = choose(['1', '2']);
            const read = (words, ids) => {
                const left = join(add('read', words, ids, '左'));
                const right = join(add('read', words, ids, '右'));
                return add('select', add('append', left, right), side);
            };
            const answer = read(right, single);
            for (const { value: [x, after, y, letter] } of p.clues) {
                const sample = add('eraseby', source([x]), key);
                const picked = read(source([y]), port(sample, 'gone'));
                clue(add('zip', sample, picked, '|'), after + '|' + letter);
            }
            return finish(answer);
        }
        case 'square': {
            const bank = source(p.bank);
            let rows = choose(p.bank);
            for (let i = 1; i < p.n; i++) {
                const extended = add('append', rows, choose(p.bank), '重複禁止');
                const cols = unary('transpose', extended);
                const match = add('compare', cols, bank, i + 1 === p.n ? '含む' : '接頭');
                rows = add('gate', extended, match, '○');
            }
            const heads = unary('take', rows, 1);
            for (const c of p.clues) clue(observe(heads, +c.key.slice(3) + 1), c.value);
            return finish(observe(unary('transpose', rows), p.n));
        }
        case 'route': {
            const edges = table(p.graph.filter((s) => s.next.length).map((s) => [s.name, s.next.join(',')]));
            let path = source([p.graph[0].name]);
            const stops = [path];
            for (let i = 1; i < p.len; i++) {
                path = add('step', path, choose(p.graph.map((s) => s.name)), edges);
                stops.push(port(path, 'last'));
            }
            const visits = unary('visits', path);
            const cards = unary('map', path, table(p.graph.map((s) => [s.name, s.letters.join('')])));
            for (const c of p.clues) clue(stops[+c.key.slice(1)], c.value);
            return finish(join(add('cycle', cards, visits)));
        }
        case 'window': {
            const cells = source(p.board);
            const holes = unary('coords', source(p.holes.map((i) => i + 1)), '4,4');
            const moved = add('transform', holes, choose(poses), '4,4');
            const view = add('overlay', cells, port(moved, 'positions'));
            for (const c of p.clues) clue(observe(port(view, 'mask'), c.value + 1), '○');
            return finish(join(view));
        }
        case 'fold': {
            const strip = source(p.strip), side = choose(['1', '2']);
            const holes = add('fold', strip, side, String(p.times));
            const view = add('overlay', strip, holes);
            for (const c of p.clues) clue(side, c.value + 1);
            unary('join', port(view, 'rest'));
            return finish(join(view));
        }
        case 'sticks': {
            const letters = table(segments.map((s, i) => [i, s]));
            const parts = (digit) => unary('split', unary('map', digit, letters));
            const from = parts(source([p.digit]));
            const to = choose(segments.map((_, i) => i));
            const change = add('delta', from, parts(to));
            for (const c of p.clues) clue(port(change, c.key === 'remove' ? 'lost' : 'added'), c.value);
            return finish(add('gate', to, change, '1\n1'));
        }
        case 'sound': {
            const mode = choose(['字', '拍'].flatMap((u) => range(12).map((i) => u + i)));
            const example = add('nth', source([p.example]), mode);
            const words = add('nth', source(p.rows), mode);
            for (const c of p.clues) clue(c.key === 'nth' ? port(words, 'ordinal') : example, c.value);
            return finish(join(words));
        }
        case 'ledger': {
            const facts = source(p.facts.map((r) => r.join('|')));
            const picks = p.keys.map((key) => choose(
                p.facts.flatMap((row, i) => row[1] === key ? [i + 1] : []),
            ));
            const records = add('select', facts, picks.reduce((a, b) => add('append', a, b)));
            const readings = unary('field', records, 2);
            const valid = add('gate', records, readings, p.keys.join('\n'));
            const groups = unary('field', valid, 3);
            const first = observe(groups, 1);
            const shared = add('compare', groups, first, '含む');
            for (const c of p.clues) {
                if (c.key === 'shared') clue(shared, c.value ? '○' : '×');
                else clue(first, c.value);
            }
            return finish(join(unary('field', valid, 4)));
        }
        case 'rules': {
            const rule = choose(p.names);
            if (p.inputs.length) {
                const examples = add('rule', source(p.inputs), rule);
                for (const c of p.clues) clue(observe(examples, +c.key.slice(1) + 1), c.value);
            }
            return finish(add('rule', source([p.query]), rule));
        }
        default:
            throw Error('展開する形式を選んでください。');
    }
}

// A public observation keeps its original value until explicitly released.
// It can still be deselected for a counterexample or a minimum-clue search.
export function asDesign({ nodes, unit, query, clues }, goal) {
    return {
        nodes, unit,
        inverse: { query, goal, clues: clues.map((c) => c.ref), observations: clues, index: 0 },
    };
}

// Offset both wires and evidence. Nothing in the first graph is silently
// reinterpreted by a unit change, and a failed append does not mutate it.
export function combine(current, extra) {
    const offset = current.nodes.length;
    const unit = offset ? current.unit : extra.unit;
    must(offset + extra.nodes.length <= 48, '合計48工程までです。不要な工程を削除してください。');
    const shift = (ref) => {
        const [i, k] = ref.split('.');
        return (+i + offset) + '.' + k;
    };
    const next = extra.nodes.map((n) => {
        const copy = { ...n };
        if (unit !== extra.unit && !copy.unit && usesUnit(copy.op)) copy.unit = extra.unit;
        for (const slot of ['a', 'b']) if (copy[slot]) copy[slot] = shift(copy[slot]);
        return copy;
    });
    return {
        nodes: current.nodes.concat(next), unit,
        inverse: {
            ...extra.inverse, query: shift(extra.inverse.query), index: 0,
            clues: current.inverse.clues.concat(extra.inverse.clues.map(shift)),
            observations: [
                ...(current.inverse.observations || []),
                ...(extra.inverse.observations || []).map((c) => ({ ...c, ref: shift(c.ref) })),
            ],
        },
    };
}

function tide() {
    const { source, unary, add, choose, clue, finish } = builder();
    const cards = source(['あ※さひ', '※いるか', 'なぎ※さ']);
    const words = unary('erase', cards, '※');
    const board = unary('split', words);
    const holes = unary('locate', port(words, 'gone'));
    const turned = add('transform', holes, choose(poses.slice(0, 4)), '3,3');
    const visible = add('overlay', board, port(turned, 'positions'));
    for (const pos of [2, 6]) clue(unary('observe', port(visible, 'mask'), pos), '○');
    return finish(unary('join', visible));
}

function lantern() {
    const { source, unary, add, choose, clue, finish } = builder();
    const edges = '港=灯,森\n灯=港\n森=港';
    let path = source(['港']);
    for (const stops of [['灯', '森'], ['港'], ['灯', '森']]) path = add('step', path, choose(stops), edges);
    const visits = unary('visits', path);
    const valid = add('gate', path, visits, '1\n1\n2\n1');
    const events = unary('observe', valid, '2,4');
    const lamp = unary('state', events, '消灯\n消灯,灯=点灯\n点灯,灯=点灯\n点灯,森=消灯\n消灯,森=点灯');
    clue(port(lamp, 'final'), '消灯');
    const cards = unary('map', valid, '港=あか\n灯=た\n森=り');
    const message = unary('join', add('cycle', cards, visits));
    const rule = choose(Object.keys(ruleBook).slice(0, 3).concat('逆順'));
    clue(add('rule', source(['たたみ']), rule), 'み');
    return finish(add('rule', message, rule));
}

export const mixed = {
    tide: {
        title: '渚の切り抜き', subtitle: '文字の削除 × 窓の回転',
        puzzle: tide, goal: 'さかな',
        question: '3枚の札から※を消し、残った3文字をそのまま横に並べて、上から順に正方形を作ります。別の透明な紙には、各行で※が左から何番目にあったかを数え、その列に穴を開けます。紙を裏返さず、中心のまわりに90度ずつ回して盤に重ねます。上の段の中央と、中の段の右端が見えました。穴から見える3文字を、上の段から、同じ段では左から読むと何でしょう。',
        hints: ['※も1文字として数えます。透明な紙の穴は、上から2列目、1列目、3列目です。', '上の中央と中の右端を同時に通る向きを探してください。'],
    },
    lantern: {
        title: '消えた灯の終電', subtitle: '経路 × 状態遷移 × 規則の推定',
        puzzle: lantern, goal: 'あかり',
        question: '港から出発して灯と森を一度ずつ訪ねます。灯と森の間では必ず港に戻り、4駅目で下車します。車内灯は初め消灯。灯駅に着くと点灯し、森駅では点灯と消灯が切り替わります。港では変わりません。下車時は消灯していました。出発駅から1字ずつ集め、港だけは2回目に次の字を使います。最後に、見本と同じ機械に通すと何になるでしょう。',
        hints: ['最初に森を通ったとき、最後の灯駅で車内灯はどうなるでしょう。', '「たたみ」を「み」にできる操作は、どれでしょう。'],
    },
};

// Only an unmodified example may use its hand-written puzzle sheet. A
// changed wire or clue must be shown with the actual operations instead.
export function exampleOf(p) {
    if (p.kind !== 'graph' || p.unit !== '字') return;
    for (const [key, example] of Object.entries(mixed)) {
        const q = example.puzzle();
        if (p.query !== q.query || p.nodes.length !== q.nodes.length || p.clues.length !== q.clues.length) continue;
        if (!q.nodes.every((n, i) => ['op', 'a', 'b', 'mode', 'value', 'unit'].every((k) => n[k] === p.nodes[i][k]))) continue;
        if (q.clues.every((c) => p.clues.some((d) => c.ref === d.ref && JSON.stringify(c.rows) === JSON.stringify(d.rows)))) {
            return key;
        }
    }
}
