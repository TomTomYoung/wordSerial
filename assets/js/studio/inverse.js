import { extraContracts, Rejected } from './primitives.js';
import { Network, Limit, smallest } from './finite.js';
import { evaluateNode, operations, ports, portNames } from './graph.js';
import { lines, clean, InvalidInput } from './text.js';
import { must } from './search.js';

// forward, backward support, information omitted, reversibility on the stated domain
export const contracts = {
    ...extraContracts,
    source: [
        '入力した語を順に渡す',
        '候補の行番号または組番号と照合',
        '正規化前の表記、空行',
        '元番号を記録すれば識別可',
    ],
    eraseby: [
        '第2入力の1行に含まれる単位を第1入力の各行からすべて消す',
        '削除前後と各位置を同時に満たす素材と削除する文字を残す',
        '消した単位と未使用の削除指定',
        '元の語は保持。未使用の指定は特定できない',
    ],
    erase: [
        '指定単位をすべて除く',
        '残り・削除位置・削除文字・個数を同じ入力で照合',
        '消した単位と位置',
        '元の語の出力で復元可',
    ],
    take: ['指定順に拾う', '同じ番号は同じ単位で埋める', '未参照の位置', '全位置と境界が既知なら可'],
    read: [
        '第2入力の番号で拾う',
        '語と位置列の組を両側へ投影',
        '未参照位置と読み順',
        '全位置・向き・境界が既知なら可',
    ],
    reverse: ['各行を逆順にする', '逆順の像と照合', '再分割で変わる境界', '単位境界を保てば可'],
    rotate: ['各行を左へ循環移動', '移動量を固定して照合', '元の起点', '移動量と単位境界が既知なら可'],
    split: ['単位ごとに行に分ける', '分割後の行列全体と照合', '元の行境界', '行長が既知なら可'],
    join: ['区切りを挟み一行にする', '連結前の行列候補と照合', '行境界', '区切りが一意なら可'],
    zip: ['同じ行番号をつなぐ', '分割可能な左右の組を残す', '左右の境界', '境界が既知なら可'],
    map: [
        '一致する対応先を順にすべて並べる',
        '対応先の列が一致する元をすべて残す',
        '未登録語と対応元の区別',
        '一対一で全行が登録済みなら可',
    ],
    include: [
        '第2入力に含まれる行を残す',
        '共通行と順序が一致する左右を残す',
        '除いた行と照合側の順序',
        '一般に不可',
    ],
    keep: ['指定印の行を残す', '印列と残った行を同時照合', '除いた行と印', '一般に不可'],
    measure: ['行ごとの長さを返す', '指定長の行に絞る', '単位の内容', '一般に不可'],
    shift: [
        '順序表で一つ進める',
        '表の前の単位を照合。表外は不変',
        '再分割で変わる境界',
        '重複のない表で境界を保てば可',
    ],
    grid: [
        '長方形を右へ90度回す',
        '逆回転に対応する矩形だけを残す',
        '空の幅や単位境界',
        '正の幅と境界が既知なら可',
    ],
};
export const portLabel = (ref) => {
    const [i, port] = ref.split('.');
    return '工程' + (+i + 1) + 'の' + ports[port];
};
export const choices = (n) =>
    n.mode === 'line'
        ? lines(n.value).map((w) => [w])
        : n.mode === 'group'
          ? n.value
                .split(/\r?\n[ \t]*\r?\n/)
                .map(lines)
                .filter((a) => a.length)
          : [lines(n.value)];
export const graphDemo = () => ({
    unit: '字',
    nodes: [
        { op: 'source', mode: 'line', value: 'ほたる\nあひる\nわたし\nほのお' },
        { op: 'source', mode: 'line', value: 'しずく\nみるく\nかずら\nしらす' },
        { op: 'zip', a: '0.out', b: '1.out', value: '' },
        { op: 'take', a: '2.out', value: '2,5' },
        { op: 'take', a: '2.out', value: '3,6' },
        { op: 'take', a: '2.out', value: '1,4' },
    ],
    inverse: { query: '5.out', goal: 'ほし', clues: ['3.out', '4.out'], index: 0 },
});
const decode = (ref) => {
    const [i, k] = ref.split('.');
    return [+i, k];
};
const get = (values, ref) => {
    const [i, k] = decode(ref);
    return values[i][k];
};
export function validPort(nodes, ref, before = nodes.length) {
    if (typeof ref !== 'string' || !/^(0|[1-9]\d*)\.[a-z]+$/.test(ref)) return false;
    const [i, k] = decode(ref);
    return i < before && portNames(nodes[i].op).includes(k);
}
// Invert a requested zip before building its local table. Exact row arrays
// distinguish repeated separators and empty rows. Never collapse equal sources.
function* zipPairs(net, edges, separator, target, charge) {
    const [[x, a], [y, b]] = edges;
    const suffixes = new Map();
    for (const [j, record] of net.values[y].entries()) {
        const key = JSON.stringify(record[b]);
        if (!suffixes.has(key)) suffixes.set(key, []);
        suffixes.get(key).push(j);
    }
    for (const [i, record] of net.values[x].entries()) {
        const left = record[a];
        if (left.length !== target.length || !left.every((v, k) => target[k].startsWith(v + separator)))
            continue;
        const key = JSON.stringify(target.map((v, k) => v.slice(left[k].length + separator.length)));
        charge(key.length);
        for (const j of suffixes.get(key) || []) yield [i, j];
    }
}
// A candidate is one ordered array of rows. A node variable holds ALL its ports.
// Equal intermediate images may share a value, while source ids are never merged.
function compile({ nodes, unit, query, clues }, limits) {
    must(nodes.length <= 48 && validPort(nodes, query), '答えにする出力を選んでください。');
    const net = new Network(limits);
    let volume = 0;
    function charge(n) {
        if ((volume += n) > 10000000) throw new Limit('候補の総量が上限です。素材を絞ってください。');
    }
    for (const [i, n] of nodes.entries()) {
        must(Object.hasOwn(operations, n.op), '操作を確認してください。');
        if (n.op === 'source') {
            const rows = choices(n);
            if (rows.length > 50000 || rows.some((r) => r.length > 50000))
                throw new Limit('素材は5万行までです。');
            charge(n.value.length);
            net.variable(rows.map((out) => ({ out })));
            continue;
        }
        const refs = [n.a, n.b].slice(0, operations[n.op][1]);
        must(
            refs.every((r) => validPort(nodes, r, i)),
            '工程' + (i + 1) + 'の接続を選び直してください。',
        );
        const edges = refs.map(decode);
        const target = clues.find((c) => c.ref === i + '.out');
        const candidates =
            n.op === 'zip' && target && edges[0][0] !== edges[1][0]
                ? zipPairs(net, edges, n.value || '', target.rows, charge)
                : null;
        let failure;
        const id = net.derive(
            edges.map(([k]) => k),
            (...records) => {
                const [a, b] = records.map((r, j) => r[edges[j][1]]);
                try {
                    charge((n.value?.length || 0) + a.length + (b?.length || 0));
                    return evaluateNode(n, a, b, unit);
                } catch (e) {
                    if (!(e instanceof InvalidInput)) throw e;
                    failure = e;
                    return null; // e.g. a word too short for this position
                }
            },
            (result) => {
                const key = JSON.stringify(result);
                charge(key.length);
                return key;
            },
            candidates,
        );
        if (!net.values[id].length && failure && !(failure instanceof Rejected))
            throw Error('工程' + (i + 1) + 'の候補がありません。' + failure.message);
    }
    return net;
}

const same = (a, b) => a === b || (a.length === b.length && a.every((v, i) => v === b[i]));
export function solveGraph(p, limits = {}) {
    try {
        const net = compile(p, limits);
        const tests = p.clues.map(({ ref, rows }) => {
            must(validPort(p.nodes, ref), '条件の出力を選び直してください。');
            const [i, k] = decode(ref);
            return [i, (r) => same(r[k], rows)];
        });
        let samples;
        function onDomains(domains) {
            samples = domains.map((set, k) => {
                const list = [];
                for (const id of set) {
                    const r = net.values[k][id].out;
                    list.push(rowText(r.slice(0, 3)).slice(0, 50) + (r.length > 3 ? '…' : ''));
                    if (list.length === 3) break;
                }
                return list;
            });
        }
        const result = net.solve(
            (values, ids) => ({
                rows: get(values, p.query),
                values,
                sources: p.nodes.flatMap((n, i) =>
                    n.op === 'source' ? [{ i, index: ids[i], rows: values[i].out }] : [],
                ),
            }),
            { ...limits, tests, onDomains },
        );
        result.stats.samples = samples;
        result.stats.initial = net.values.map((a) => a.length);
        const uniqueRows = new Set(result.matches.map((m) => m.rows));
        result.answers = [...new Map([...uniqueRows].map((a) => [JSON.stringify(a), a])).values()];
        result.unique = !result.stopped && result.answers.length === 1;
        return result;
    } catch (e) {
        if (!(e instanceof Limit)) throw e;
        return { stopped: true, reason: e.message, matches: [], answers: [], unique: false, stats: {} };
    }
}

export const rowText = (rows) => (rows.length ? rows.map((v) => v || '∅').join(' ／ ') : '行なし');
export function designGraph({ nodes, unit, inverse }, minimize = false, limits = {}) {
    const { query, goal, clues, index } = inverse;
    must(
        clues.every((r) => validPort(nodes, r) && r !== query),
        '答え以外の出力を手がかりに選んでください。',
    );
    const base = { kind: 'graph', nodes, unit, query };
    const target = goal.split(/\r?\n/).map((s) => (s === '∅' ? '' : clean(s)));
    const observations = (inverse.observations ?? []).filter((c) => clues.includes(c.ref));
    const generation = solveGraph(
        { ...base, clues: [...observations, { ref: query, rows: target }] },
        { cap: 250, ...limits },
    );
    const summary = (r) => ({
        count: r.matches.length,
        stopped: r.stopped,
        reason: r.reason,
        stats: r.stats,
    });
    const generated = summary(generation);
    if (!generation.matches.length) return { generated };
    const selected = Math.min(index, generation.matches.length - 1);
    const witness = generation.matches[selected];
    let puzzle = {
        ...base,
        clues: clues.map((ref) => {
            const rows = get(witness.values, ref);
            return { ref, rows, label: portLabel(ref) + ' は「' + rowText(rows) + '」' };
        }),
    };
    // Never pass goal, chosen source ids or generation domains to the public solve.
    let proof = solveGraph(puzzle, limits);
    let minimum;
    if (minimize && proof.unique) {
        const all = solveGraph({ ...base, clues: [] }, limits);
        if (all.stopped) minimum = { exact: false, reason: all.reason };
        else {
            const ids = clues.map((_, i) => i);
            const conflicts = all.matches
                .filter((m) => !same(m.rows, target))
                .map((m) => ids.filter((i) => !same(get(m.values, clues[i]), puzzle.clues[i].rows)));
            minimum = smallest(ids, conflicts, limits.budget);
            if (minimum.exact) {
                puzzle = { ...base, clues: minimum.ids.map((i) => puzzle.clues[i]) };
                proof = solveGraph(puzzle, limits);
            }
        }
    }
    return {
        generated,
        selected,
        puzzle,
        minimum,
        sources: witness.sources,
        proof: {
            ...summary(proof),
            unique: proof.unique,
            answers: proof.answers.slice(0, 8),
            countAnswers: proof.answers.length,
            example: proof.matches.find((m) => !same(m.rows, target))?.sources,
        },
    };
}
