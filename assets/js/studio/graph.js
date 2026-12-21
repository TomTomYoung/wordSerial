import { primitives, extraOperations, extraPorts } from './primitives.js';
import { Limit } from './finite.js';
import { units, clean, erase, pick, InvalidInput } from './text.js';
import { integer, must } from './search.js';

// Port values carry ordered occurrences. They must not pass through a Set.
export const operations = {
    source: ['素材', 0, '一行に一語（同じ語も保持）'],
    erase: ['文字を消す', 1, '消す文字'],
    eraseby: ['指定した語の文字を消す', 2],
    read: ['位置を読む', 2, '左 または 右（第2入力は位置列）'],
    take: ['順番を指定', 1, '例　3,1,2'],
    reverse: ['逆順', 1],
    rotate: ['循環移動', 1, '左へ動かす単位数'],
    split: ['一単位ずつ分ける', 1],
    join: ['行をつなぐ', 1, '区切り（空欄可）'],
    zip: ['左右をつなぐ', 2, '区切り（空欄可）'],
    map: ['対応表を引く', 1, '元=先　を一行ずつ。複数の対応も可'],
    include: ['共通する行を選ぶ', 2],
    keep: ['印を選ぶ', 2, '第2入力で一致させる印'],
    measure: ['長さを数える', 1],
    shift: ['順序表で一つ進める', 1, '例　あいうえお'],
    grid: ['盤面を右へ90°回転', 1],
    ...extraOperations,
};
export const usesUnit = (op) => [
    'erase', 'eraseby', 'take', 'read', 'reverse', 'rotate', 'split', 'shift', 'measure', 'grid', 'transpose', 'cycle',
].includes(op);
const erasePorts = {
    out: '結果',
    removed: '消えた文字',
    gone: '消えた位置',
    kept: '残った位置',
    count: '削除数',
    original: '元の語',
};
export const ports = { ...erasePorts, ...extraPorts };
export const starter = () => [
    { op: 'source', value: 'たまご\nはたけ\nあした' },
    { op: 'erase', a: '0.out', value: 'た' },
    { op: 'source', value: 'ほうこ\nふたば\nつくる' },
    { op: 'read', a: '2.out', b: '1.gone', value: '左' },
    { op: 'join', a: '3.out', value: '' },
    { op: 'erase', a: '4.out', value: 'た' },
];
export const portNames = (op) =>
    ['erase', 'eraseby'].includes(op) ? Object.keys(erasePorts) : ['out', ...Object.keys(primitives[op]?.outputs ?? {})];
export function runGraph(nodes, unit = '字') {
    const results = [];
    let size = 0;
    function resolve(id) {
        const [i, port] = String(id).split('.');
        const value = results[Number(i)]?.[port];
        must(Array.isArray(value), '接続元を選び直してください。');
        return value;
    }
    for (const node of nodes) {
        try {
            const { op } = node;
            const [, arity] = operations[op];
            const a = arity ? resolve(node.a) : [],
                b = arity === 2 ? resolve(node.b) : [];
            const result = evaluateNode(node, a, b, unit);
            for (const rows of Object.values(result)) size += rows.reduce((n, v) => n + v.length, 0);
            if (size > 1500000) throw new Limit('素材を絞ってください。設計は全体150万文字までです。');
            results.push(result);
        } catch (error) {
            results.push({ error: error.message });
        }
    }
    return results;
}

// Single forward definition shared by the editor and inverse relations.
export function evaluateNode(node, a = [], b = [], unit = '字') {
    const { op, value: param = '' } = node;
    unit = node.unit ?? unit;
    const parts = (s) => units(s, unit);
    const max = 50000;
    if (['read', 'zip', 'keep'].includes(op) && a.length !== b.length)
        throw new InvalidInput('左右の行数をそろえてください。');
    if (['join', 'zip'].includes(op)) must(param.length <= 100, '区切りは100文字以内です。');
    if (op === 'take' && a.length * param.length > 3000000)
        throw new Limit('位置指定と行数を絞ってください。');
    let out = [],
        result = {};
    if (Object.hasOwn(primitives, op)) {
        const record = primitives[op].run(a, b, param, unit);
        if (Object.values(record).some((rows) => rows.length > max)) throw new Limit('各出力は5万行までです。');
        return record;
    }
    switch (op) {
        case 'source':
            out = param.split(/\r?\n/).map(clean).filter(Boolean);
            break;
        case 'eraseby':
        case 'erase': {
            if (op === 'eraseby' && b.length !== 1) throw new InvalidInput('消す文字を1行で渡してください。');
            const keys = op === 'eraseby' ? b[0] : param;
            if (keys.length * a.length > 3000000) throw new Limit('消す文字と行数を絞ってください。');
            const rows = a.map((s, i) => erase(s, keys, unit, i + 1));
            result = {
                original: a,
                kept: rows.map((t) => t.kept.join(',')),
                gone: rows.map((t) => t.gone.join(',')),
                removed: rows.map((t) => t.removed),
                count: rows.map((t) => String(t.gone.length)),
            };
            out = rows.map((t) => t.output);
            break;
        }
        case 'take':
        case 'read': {
            if (op === 'read') must(['', '左', '右'].includes(param), '左 または 右 を指定してください。');
            for (const [i, s] of a.entries()) {
                const raw = op === 'take' ? param : b[i];
                const pos = raw.trim()
                    ? raw
                          .trim()
                          .split(/[,、\s]+/)
                          .map(Number)
                    : [];
                if (pos.length > 1000) throw new Limit('一行の位置指定は1,000個以内です。');
                out.push(pick(s, pos, param === '右', unit));
            }
            break;
        }
        case 'reverse':
            out = a.map((s) => parts(s).reverse().join(''));
            break;
        case 'rotate': {
            const n = integer(param || '1', -100000, 100000, '移動数');
            out = a.map((s) => {
                const v = parts(s);
                return [...v.slice(n % v.length), ...v.slice(0, n % v.length)].join('');
            });
            break;
        }
        case 'split':
            out = a.flatMap(parts);
            break;
        case 'join':
            out = [a.join(param)];
            break;
        case 'zip':
            out = a.map((w, i) => w + param + b[i]);
            break;
        case 'keep':
            out = a.filter((w, i) => b[i] === param);
            break;
        case 'include': {
            const set = new Set(b);
            out = a.filter((v) => set.has(v));
            break;
        }
        case 'measure':
            out = a.map((s) => String(parts(s).length));
            break;
        case 'map': {
            const map = new Map();
            for (const line of param.split(/\r?\n/).filter(Boolean)) {
                const [k, v] = line.split('=');
                must(k && v !== undefined, '対応表は 元=先 です。');
                if (!map.has(k)) map.set(k, []);
                map.get(k).push(v);
            }
            for (const word of a) {
                const matches = map.get(word) ?? [];
                if (out.length + matches.length > max) throw new Limit('対応する組が多すぎます。');
                out.push(...matches);
            }
            break;
        }
        case 'shift': {
            const table = parts(param);
            const lookup = new Map(table.map((c, i) => [c, table[(i + 1) % table.length]]));
            must(lookup.size && lookup.size === table.length, '順序表の文字を重複なく指定してください。');
            out = a.map((w) =>
                parts(w)
                    .map((c) => lookup.get(c) ?? c)
                    .join(''),
            );
            break;
        }
        case 'grid': {
            const m = a.map(parts).reverse();
            if (!m.length || !m.every((r) => r.length === m[0].length))
                throw new InvalidInput('盤の横幅が一定になるようにしてください。');
            out = m[0].map((_, i) => m.map((r) => r[i]).join(''));
            break;
        }
    }
    if (out.length > max) throw new Limit('各工程は5万行までです。');
    return { ...result, out };
}
export function removeNode(nodes, i) {
    return nodes
        .filter((_, j) => j !== i)
        .map((n) => {
            const copy = { ...n };
            for (const key of ['a', 'b']) {
                if (!copy[key]) continue;
                const [id, port] = copy[key].split('.');
                if (+id === i) copy[key] = '';
                if (+id > i) copy[key] = +id - 1 + '.' + port;
            }
            return copy;
        });
}

// Semantic checks for automatically constructed wires. A manual graph can also
// carry data from a custom source, whose meaning is unknown until evaluation.
export function portShape(node, port, rows, unit = '字') {
    const op = node.op;
    const meaning = ['erase', 'eraseby'].includes(op) && ['gone','kept'].includes(port)
        ? '行ごとの位置' : op === 'locate' || op === 'coords' ? '行と列'
        : port === 'positions' && ['transform','overlay'].includes(op) ? '通し番号'
        : op === 'compare' ? '判定' : '文字列';
    return { meaning, rows, unit: node.unit ?? unit };
}

export function checkWire(op, a, b) {
    if (op === 'overlay' && b.meaning !== '通し番号')
        return '穴には盤全体で数えた通し番号が必要です。「各行の位置を座標にする」→「座標を回転・反転する」の位置番号を使います。';
    if (op === 'read' && (b.meaning !== '行ごとの位置' || a.unit !== b.unit))
        return '読む語と消えた位置は、同じ数え方（字または拍）でそろえます。';
    if (['read','zip','compare'].includes(op) && a.rows !== b.rows) return '二つの入力の行数をそろえます。';
    if (op === 'compare' && a.meaning !== b.meaning) return '位置どうし、または文字どうしを比べます。';
    return '';
}
