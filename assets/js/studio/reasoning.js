// A bounded paper-and-pencil model. An observation may inspect only its
// upstream cards, never a solver witness, an author goal or a private clue.
import { choices, contracts, portLabel, rowText, solveGraph } from './inverse.js';
import { evaluateNode, operations, usesUnit } from './graph.js';
import { expandPuzzle, exampleOf } from './composition.js';
import { InvalidInput, units } from './text.js';
import { Limit } from './finite.js';

export const techniques = {
    sound: ['字と拍の区切り', '小さい「ゃ・ゅ・ょ」などを、直前のかなとまとめる読み方も試します。'],
    shape: ['回転と反転', '左上の角を目印にします。裏なら先に左右を返してから回します。'],
    layer: ['重なりと表裏', '元のマスに番号を書き、重ねた後も番号を残します。'],
    memory: ['再訪と状態の更新', '場所ごとに正の字をつけるか、出来事の前後の状態を二列に書きます。'],
    table: ['表と条件の照合', '候補を行に並べ、各条件と合うところに丸を付けます。'],
    rule: ['複数の規則の比較', 'それぞれの規則で見本を変換し、実際の出力と違う規則を消します。'],
};
const skills = {
    nth: 'sound', transform: 'shape', grid: 'shape', fold: 'layer', overlay: 'layer',
    state: 'memory', visits: 'memory', cycle: 'memory', rule: 'rule',
    field: 'table', compare: 'table', include: 'table', delta: 'table', transpose: 'table',
};
const unique = (xs) => [...new Set(xs)];
const flat = (s) => s.length > 62 ? s.slice(0, 61) + '…' : s;
const show = (rows) => flat(rowText(rows.slice(0, 6)) + (rows.length > 6 ? '…' : ''));
const quote = (rows) => '「' + show(rows) + '」';
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const decode = (ref) => {
    const [id, port] = ref.split('.');
    return [+id, port];
};
const read = (values, ref) => {
    const [id, port] = decode(ref);
    return values[id][port];
};
const opTitle = (n, i) => '工程' + (i + 1) + '　' + operations[n.op][0];
const partial = new Set(['read', 'take', 'zip', 'keep', 'grid', 'eraseby', 'gate', 'append',
    'observe', 'select', 'field', 'transpose', 'locate', 'coords', 'transform', 'overlay',
    'fold', 'step', 'cycle', 'state', 'rule', 'nth']);
const DEFAULT_WORK = 80000;

function plan(puzzle) {
    const g = puzzle.kind === 'graph' ? puzzle : expandPuzzle(puzzle);
    const inputs = [], upstream = [], domains = [], sources = [];
    const names = [];
    const skillOf = (n) => usesUnit(n.op) && (n.unit ?? g.unit) === '拍' ? 'sound' : skills[n.op];
    for (const [id, n] of g.nodes.entries()) {
        inputs[id] = [n.a, n.b].slice(0, operations[n.op][1]);
        upstream[id] = unique(inputs[id].flatMap((ref) => upstream[decode(ref)[0]]).concat(id)).sort((a,b) => a-b);
        if (n.op !== 'source') continue;
        // Equal printed cards are one visible hypothesis. The exact verifier
        // separately keeps occurrence multiplicity and distinct paths.
        const rows = choices(n);
        domains[id] = [...new Map(rows.map((a) => [JSON.stringify(a), a])).values()];
        names[id] = '素材' + (id + 1);
        sources.push(id);
    }
    const changing = sources.filter((i) => g.nodes[i].mode === 'line');
    for (const [j, id] of changing.entries()) {
        names[id] = ({
            trace: ['消す文字', '読む方向'][j],
            square: (j + 1) + '行目', route: (j + 2) + '駅目', sound: '数え方と番号',
            window: '窓の向き', fold: '束の番号', sticks: '移動後の数字',
            ledger: '「' + puzzle.keys?.[j] + '」の台帳番号', rules: '機械の規則',
        })[puzzle.kind] ?? names[id];
    }
    const example = exampleOf(g);
    for (const i of changing) {
        const consumer = g.nodes.find((n) => n.b === i + '.out');
        const role = { rule: '規則', transform: '向き', step: '行き先', nth: '数え方', fold: '束番号' }[consumer?.op];
        if (puzzle.kind === 'graph' && role) names[i] = role + '（素材' + (i + 1) + '）';
    }
    if (example === 'lantern') {
        names[changing[0]] = '2駅目';
        names[changing[2]] = '4駅目';
        names[changing[3]] = '機械の規則';
    }
    function name(i, rows) {
        if (puzzle.kind === 'trace' && i === changing[1]) return rows[0] === '1' ? '左から' : '右から';
        if (puzzle.kind === 'fold' && i === changing[0]) return rows[0] === '1' ? '左の束' : '右の束';
        if (puzzle.kind === 'ledger' && changing.includes(i)) {
            const [word, , group] = puzzle.facts[+rows[0] - 1];
            return flat(word + '（' + group + '）');
        }
        return show(rows);
    }
    function task(ref, title, expected, project) {
        const [id] = decode(ref);
        const chain = upstream[id];
        const vars = chain.filter((i) => domains[i]?.length > 1);
        const needs = unique(chain.flatMap((i) => {
            const n = g.nodes[i];
            return [skillOf(n), skills[n.op]];
        }).filter(Boolean));
        return { id, ref, title, expected, chain, vars, needs, project };
    }
    const tests = g.clues.map((c, k) => {
        const orig = puzzle.clues[k];
        const n = g.nodes[decode(c.ref)[0]];
        let title = puzzle.kind !== 'graph' ? orig.label : portLabel(c.ref) + 'が' + quote(c.rows) + 'になる';
        if (puzzle.kind === 'graph' && n.op === 'observe' && n.a.endsWith('.mask'))
            title = n.value + '番のマスの印が' + quote(c.rows) + 'になる';
        if (example === 'lantern') title = n.op === 'state' ? '下車時に車内灯が消えている' : '見本の「たたみ」が「み」になる';
        // A printed initial or station name can be read directly without
        // first filling an entire square or constructing the preceding route.
        if (puzzle.kind === 'square') {
            const i = changing[+orig.key.slice(3)];
            return task(i + '.out', title, c.rows, (a) => [units(a[0])[0]]);
        }
        if (puzzle.kind === 'ledger' && orig.key === 'first') {
            const test = task(changing[0] + '.out', title, c.rows, (a) => [puzzle.facts[+a[0] - 1][2]]);
            return { ...test, needs: ['table'] };
        }
        if (puzzle.kind === 'route') {
            const i = +orig.key.slice(1);
            return task((i ? changing[i-1] : sources[0]) + '.out', title, c.rows);
        }
        return task(c.ref, title, c.rows);
    });
    for (const [i, n] of g.nodes.entries()) {
        if (!partial.has(n.op) || (n.op === 'append' && !n.value)) continue;
        let title = n.op === 'gate' ? portLabel(n.b) + 'が' + quote(n.value.split(/\r?\n/)) + 'になる'
            : opTitle(n, i) + 'が成立する';
        if (n.op === 'gate' && puzzle.kind === 'square') {
            title = g.nodes[decode(n.b)[0]].value === '接頭' ?
                '縦に読んだとき、どの列にも続きがある' : '縦の全列が候補の単語になる';
        }
        if (n.op === 'gate' && puzzle.kind === 'trace')
            title = n.b.endsWith('.count') ? '消える文字は各行で一つ' : '「消す前の語」を消した後の語がすべて一致する';
        if (n.op === 'gate' && puzzle.kind === 'sticks') title = '消える棒と増える棒が各1本';
        tests.push(task(i + '.out', title));
    }
    const query = task(g.query, '問われた出力を読む');
    return { g, inputs, sources, domains, names, name, tests, query, puzzle, kind: puzzle.kind, example };
}

// Only compare the cards needed by ONE printed fact or mandatory operation.
// A small domain is projected back to each card, not treated as a full solution.
function inspect(ctx, task, domains, spend, pairs) {
    const { g, inputs, names, name } = ctx;
    const values = [], support = new Map(task.vars.map((i) => [i, new Set()]));
    const focus = task.vars.filter((i) => domains[i].length > 1);
    const result = { tried: 0, kept: 0, outputs: new Map(), changes: [], examples: [] };
    function tryOne() {
        spend(task.chain.length);
        result.tried++;
        let failed, at;
        for (const i of task.chain) {
            const n = g.nodes[i];
            if (n.op === 'source') {
                if (!values[i]) values[i] = { out: domains[i][0] };
                continue;
            }
            const [a,b] = inputs[i].map((r) => read(values, r));
            try {
                values[i] = evaluateNode(n, a, b, g.unit);
            } catch (e) {
                if (!(e instanceof InvalidInput)) throw e;
                failed = n.op === 'gate' ? '結果が' + quote(b) + 'になり、必要な' +
                    quote(n.value.split(/\r?\n/)) + 'と一致しません。' : flat(e.message);
                at = i;
                break;
            }
        }
        let prediction;
        if (!failed) {
            const raw = read(values, task.ref);
            prediction = task.project ? task.project(raw) : raw;
        }
        const ok = !failed && (!task.expected || same(prediction, task.expected));
        if (ok) {
            result.kept++;
            if (pairs) pairs.add(focus.map(i=>domains[i].indexOf(values[i].out)).join(','));
            for (const i of task.vars) support.get(i).add(values[i].out);
            result.outputs.set(JSON.stringify(prediction), prediction);
            if (!result.values) result.values = values.slice();
        }
        if (result.examples.length < 32 || (!ok && !result.rejection)) {
            const selection = (focus.length ? focus : task.vars).map((i) => names[i] + '「' + name(i, values[i].out) + '」').join('、');
            const context = [];
            for (const i of task.chain) {
                if (at !== undefined && i >= at) break;
                const n = g.nodes[i], v = values[i];
                if (n.op === 'state') context.push([v.before[0], ...v.out].join(' → '));
                if (n.op === 'overlay') context.push('穴 ' + v.positions.join('・'));
                if (n.op === 'compare') context.push('照合 ' + show(read(values, n.a)));
                if (n.op === 'delta') context.push('外す ' + show(v.lost) + '、置く ' + show(v.added));
            }
            let display = failed || show(prediction);
            if (!failed && ctx.kind === 'trace' && task.expected) display = display.replace('|', ' ／ ');
            if (!failed && ctx.kind === 'fold' && task.expected) display = name(task.id, prediction);
            const entry = { choice: flat(selection), prediction: display,
                detail: flat(context.join(' ／ ')), ok };
            if (!ok && (!result.rejection || (!failed && result.rejection.invalid)))
                result.rejection = { ...entry, invalid: !!failed };
            if (result.examples.length < 32) result.examples.push(entry);
        }
    }
    function visit(j) {
        if (j === task.vars.length) return tryOne();
        const i = task.vars[j];
        for (const out of domains[i]) {
            values[i] = { out };
            visit(j + 1);
        }
    }
    visit(0);
    for (const i of task.vars) {
        const after = domains[i].filter((a) => support.get(i).has(a));
        if (after.length === domains[i].length) continue;
        result.changes.push({ id: i, label: names[i], before: domains[i].length, after: after.length,
            remaining: after.slice(0, 6).map((v) => name(i, v)), domain: after });
    }
    return result;
}

function workingStep(ctx, task, result, history, type = 'compare') {
    const { g } = ctx;
    const links = unique(task.vars.map((i) => history[i]).filter(Boolean));
    const { tried, kept, changes, examples, rejection } = result;
    const summary = changes.map((c) => c.label + 'は' + (c.after === 1 ? '「' + c.remaining[0] + '」' : c.after + '候補')).join('、');
    const reason = rejection ? (rejection.choice || 'この組') + 'では、' +
        (rejection.detail ? rejection.detail + '。' : '') +
        (rejection.invalid ? rejection.prediction : '予測は「' + rejection.prediction + '」です。') : '';
    const node = g.nodes[task.id];
    let action = task.project ? '指定された位置を直接確かめます。' :
        opTitle(node, task.id) + '　' + contracts[node.op][0];
    if (ctx.kind === 'trace') action = node.op === 'gate' ? '1行目の「消す前の語」から一字ずつ試しに消し、ほかの行でも同じ文字を消して確かめます。' :
        '見本の「読む語」で、消えた位置を左と右の両側から数えます。';
    if (ctx.kind === 'window' || ctx.example === 'tide')
        action = '向きごとに穴の番号を書き出し、指定のマスが見えるか確かめます。';
    if (ctx.kind === 'square' && node.op === 'gate') action = '残った行を上下に並べ、一列ずつ候補一覧と照合します。';
    if (ctx.kind === 'route') action = node.op === 'source' ? '駅名の手がかりを旅程の同じ番号に書き込みます。' :
        '直前の駅から移動できる行き先を路線図で確かめます。';
    if (ctx.kind === 'fold') action = '針を通す束を、折り終わった帯の左右から選びます。';
    if (ctx.kind === 'sound') action = '同じ語を字と拍の両方に区切って、左から同じ番号を読みます。';
    if (ctx.kind === 'sticks') action = '今の数字と移動後の数字で使う棒を比べ、消える棒と増える棒を分けます。';
    if (ctx.kind === 'ledger') action = '同じ読みの台帳を並べ、所属の列を比べます。';
    if (ctx.kind === 'rules' || node.op === 'rule') action = '各規則を見本に当て、予測した文字列を見本の出力と比べます。';
    if (ctx.example === 'lantern' && node.op === 'state') action = '灯と森を一度ずつ訪ねる2通りについて、車内灯の変化を追います。';
    return {
        type, title: task.title, ref: task.ref, links, skills: task.needs, tried, kept,
        action, reason, conclusion: summary, changes: changes.map(({domain, ...c}) => c), examples,
    };
}

// Translate the actual intermediate values back to the reader's paper.
// Only use a concrete path when there is one surviving local assignment.
function reading(ctx, values) {
    const { g, query, kind, example, puzzle } = ctx;
    const last = (op) => query.chain.findLast((i) => g.nodes[i].op === op);
    const at = (op) => values[last(op)];
    const input = (op, slot = 'a') => read(values, g.nodes[last(op)][slot]);
    const list = (rows) => flat(rows.join('・'));
    const pairs = (rows, out) => flat(rows.map((v, i) => v + ' → ' + (out[i] || '∅')).join('、'));
    if (kind === 'trace') {
        const side = input('select', 'b')[0] === '1' ? '左' : '右';
        const pos = at('eraseby').gone;
        const picked = query.chain.filter((i) => g.nodes[i].op === 'read').map((i) => values[i].out);
        return ['消えた場所は上から' + list(pos) + '番目です。「読む語」を' + side + 'から数えます。',
            pairs(puzzle.rows.map((r) => r[2]), picked[side === '左' ? 0 : 1]) + '。上から順につなぎます。'];
    }
    if (kind === 'square') return ['上から' + list(input('transpose')) + 'と並べます。',
        '縦の列も' + list(at('transpose').out) + 'とすべて候補にあります。右端の列を読みます。'];
    if (kind === 'route' || example === 'lantern') {
        const path = input('visits'), visits = at('visits').out;
        const from = path.map((s, i) => s + '（' + visits[i] + '回目）');
        return ['駅ごとに何度目の到着かを書き込み、その回数に対応する字を読みます。',
            pairs(from, at('cycle').out) + (example === 'lantern' ?
                '。集めた「' + list(input('rule')) + '」に「' + list(input('rule','b')) + '」を適用します。' : '。')];
    }
    if (kind === 'fold' || kind === 'window' || example === 'tide') {
        const view = at('overlay');
        const action = kind === 'fold' ? '針が上から通る順は' + list(at('fold').stack) + '番です。開いた後の順に並べます。' :
            (example === 'tide' ? '※の位置は各行の' + list(at('erase').gone) + '番目です。' : '') +
            '窓を「' + input('transform', 'b')[0] + '」に合わせ、上の行から順に、各行を左から読みます。';
        return [action, pairs(view.positions.map((x) => x + '番'), view.out)];
    }
    if (kind === 'sticks') return ['移動前の「' + puzzle.digit + '」と残った数字を見比べます。',
        '棒' + list(at('delta').lost) + 'を外して' + list(at('delta').added) + 'へ置けば、ほかの棒はそのままです。'];
    if (kind === 'sound') {
        const v = at('nth');
        return ['各語を「' + v.unit[0] + '」で区切り、左から' + v.ordinal[0] + '番目を読みます。',
            pairs(input('nth').map((s) => units(s, v.unit[0]).join('・')), v.out)];
    }
    if (kind === 'ledger') return ['同じ読みの中で所属の条件を満たす行を選び、最後の欄の文字を順に拾います。',
        pairs(input('field').map((r) => r.split('|')[0]), at('field').out)];
    if (kind === 'rules') return ['見本と同じ規則を本番の「' + puzzle.query + '」に当てます。',
        '使う規則は「' + list(input('rule','b')) + '」です。'];
    return [portLabel(query.ref) + 'を確認します。', ''];
}

function forwardSteps(ctx, result, history) {
    const { g, query, inputs } = ctx;
    const answer = [...result.outputs.values()][0];
    const links = unique(query.vars.map((i) => history[i]).filter(Boolean));
    const steps = [];
    // A single history may be shown concretely only if there is just one
    // surviving combination. Never present an arbitrary path as necessary.
    if (result.kept === 1) {
        for (const i of query.chain) {
            const node = g.nodes[i];
            if (node.op === 'source') continue;
            const refs = inputs[i];
            const from = refs.map((ref) => quote(read(result.values, ref))).join(' と ');
            const ports = unique(query.chain.flatMap((k) => inputs[k]).concat(query.ref)
                .filter((r) => decode(r)[0] === i).map((r) => decode(r)[1]));
            const to = ports.map((k) => portLabel(i + '.' + k) + 'は' + quote(result.values[i][k])).join('、');
            steps.push({ type: 'read', title: opTitle(node, i), action: contracts[node.op][0] +
                (node.value ? '（' + flat(node.value.replaceAll('\n', ' ／ ')) + '）' : ''),
                reason: from, conclusion: to, links: [], skills: [], changes: [], examples: [], tried: 1, kept: 1 });
        }
    }
    const [action, reason] = result.kept > 1 ? ['残った読み方を一つずつ試します。',
        '候補から作れる' + result.kept + '組で同じ読みになりました。'] : reading(ctx, result.values);
    steps.push({ type: 'answer', title: result.kept > 1 ? '読み方が違っても出力は同じ' : '答えを読み取る',
        ref: query.ref, links, skills: query.needs, tried: result.tried, kept: result.kept,
        action, reason,
        conclusion: quote(answer), changes: [], examples: result.kept > 1 ? result.examples : [] });
    return { answer, steps };
}

// Keep exact pairs, including pairs that cannot eliminate an individual
// source by themselves. Keys are indices into a single, unchanged pool.
function intersect(ctx, tables, pool, log, previous, spend) {
    for (const group of tables.values()) {
        if (group.length < 2) continue;
        const {ids:[a,b]} = group[0];
        const common = new Set(group[0].pairs);
        for (const r of group.slice(1)) {
            spend(common.size);
            for (const key of common) if (!r.pairs.has(key)) common.delete(key);
        }
        const needs = unique(group.flatMap(r=>r.task.needs));
        if (!common.size) return {conflict:'すべての手がかりに合う組がありません。',skills:needs,tried:group[0].tried};
        const entries = [...common].map(key=>key.split(',').map(Number));
        const changes = [];
        for (const [j,id] of [a,b].entries()) {
            const support = new Set(entries.map(v=>v[j]));
            const domain = pool[id].filter((_,i)=>support.has(i));
            if (domain.length < pool[id].length) changes.push({id,label:ctx.names[id],before:pool[id].length,
                after:domain.length,domain,remaining:domain.slice(0,6).map(v=>ctx.name(id,v))});
        }
        if (!changes.length) continue;
        const showPair = key => {
            const [i,j] = key.split(',').map(Number);
            return ctx.name(a,pool[a][i]) + '・' + ctx.name(b,pool[b][j]);
        };
        const describe = set => [...set].slice(0,5).map(showPair).join(' ／ ') + (set.size > 5 ? ' ほか' : '');
        log.push({type:'compare',method:'pairs',title:'複数の手がかりに共通する組を残す',
            links:unique(group.flatMap(r=>r.task.vars.map(i=>previous[i])).filter(Boolean)),skills:needs,
            action:group.map(r=>r.task.title+'のは'+r.pairs.size+'組（'+describe(r.pairs)+'）。').join(' '),
            reason:ctx.names[a]+'と'+ctx.names[b]+'を組にしたまま照合します。',
            conclusion:'共通するのは'+common.size+'組（'+describe(common)+'）。',
            tried:group[0].tried, kept:common.size, counts:group.map(r=>r.pairs.size),
            changes:changes.map(({domain,...c})=>c), examples:[]});
        for (const c of changes) { pool[c.id]=c.domain; previous[c.id]=log.length; }
        return {progress:true};
    }
}
function reason(ctx, options) {
    const { sources, tests, query, names, name } = ctx;
    const width = Number.isInteger(options.width) ? Math.max(1, Math.min(options.width, 128)) : 32;
    const blocked = new Set(options.unavailable ?? []);
    let work = 0;
    const spend = (n) => {
        work += n;
        if (work > (options.work ?? DEFAULT_WORK)) throw new Limit('推論手順の検査上限');
    };
    const size = (task, domains) => task.vars.reduce((v, i) => v * domains[i].length, 1);
    const missing = (task) => task.needs.find((k) => blocked.has(k));
    const steps = [], domains = ctx.domains.slice(), history = [];
    const trialNotes = [];
    function deduce(pool, log, previous) {
        const inspected = new Map();
        const observations = new Map();
        const tables = new Map();
        while (true) {
            const queue = tests.filter((t) => !missing(t) && size(t, pool) <= width &&
                inspected.get(t) !== size(t, pool)).sort((a,b) => size(a, pool) - size(b, pool));
            let progress = false;
            for (const task of queue) {
                inspected.set(task, size(task, pool));
                const ids = task.vars.filter(i=>pool[i].length > 1);
                const pairs = options.pairs && task.expected && ids.length === 2 ? new Set() : null;
                const r = inspect(ctx, task, pool, spend, pairs);
                if (pairs) {
                    const key = ids.join(',');
                    if (!tables.has(key)) tables.set(key,[]);
                    tables.get(key).push({task,pairs,ids,tried:r.tried});
                }
                if (!r.kept) return { conflict: task.title, rejection: r.rejection, skills: task.needs, tried: r.tried };
                if (task.expected && !observations.has(task)) observations.set(task, {
                    title: task.title, tried: r.tried, kept: r.kept, examples: r.examples,
                });
                if (!r.changes.length) continue;
                log.push(workingStep(ctx, task, r, previous));
                for (const c of r.changes) {
                    pool[c.id] = c.domain;
                    previous[c.id] = log.length;
                }
                progress = true;
                break;
            }
            if (!progress && options.pairs) {
                const combined = intersect(ctx,tables,pool,log,previous,spend);
                if (combined?.conflict) return combined;
                progress = combined?.progress;
            }
            if (progress && options.pairs) {
                tables.clear();
                inspected.clear();
            }
            if (!progress) return { observations: [...observations.values()] };
        }
    }
    const finish = (status, data) => ({ status, steps, trialNotes, ...data });
    try {
        let observations = [], alternatives;
        while (true) {
            const round = deduce(domains, steps, history);
            if (round.conflict) return finish('contradiction', round);
            if (!observations.length) observations = round.observations;
            if (!missing(query) && size(query, domains) <= width) {
                const r = inspect(ctx, query, domains, spend);
                if (!r.kept) return finish('contradiction', { conflict: query.title });
                alternatives = { tried: r.tried, kept: r.kept, examples: r.examples };
                if (r.outputs.size === 1) {
                    const end = forwardSteps(ctx, r, history);
                    steps.push(...end.steps);
                    return finish('reached', { answer: end.answer, observations });
                }
            }
            // One provisional card at a time. A failed branch requires a
            // specific contradiction. Failure to finish never rejects a card.
            let pruned = false;
            const unknown = sources.filter((i) => domains[i].length > 1 && domains[i].length <= width)
                .sort((a,b) => domains[a].length - domains[b].length);
            if (options.assume !== false && !missing(query)) {
                outer: for (const i of unknown) {
                    for (const value of domains[i]) {
                        if (trialNotes.length >= Math.min(width, 32)) break outer;
                        const copy = domains.slice(), trace = [];
                        copy[i] = [value];
                        const outcome = deduce(copy, trace, []);
                        const what = names[i] + 'を「' + name(i, value) + '」と仮定';
                        trialNotes.push({ what, conflict: outcome.conflict, deductions: trace.length });
                        if (!outcome.conflict) continue;
                        const after = domains[i].filter((x) => x !== value);
                        const chain = trace.map((s) => s.title + ' → ' + s.conclusion);
                        const detail = outcome.rejection;
                        const reason = chain.concat('「' + outcome.conflict + '」に反します。' +
                            (detail ? '予測は「' + detail.prediction + '」です。' : '')).join(' ／ ');
                        steps.push({ type: 'assume', title: what, reason, links: unique(history.filter(Boolean)),
                            skills: unique([...outcome.skills, ...trace.flatMap((s) => s.skills)]), action: '他の条件を順に当てはめ、矛盾するか調べます。',
                            conclusion: 'この候補を外します。', tried: Math.max(domains[i].length, outcome.tried, ...trace.map((s) => s.tried)), kept: after.length,
                            changes: [{ id: i, label: names[i], before: domains[i].length, after: after.length,
                                remaining: after.slice(0, 6).map((v) => name(i, v)) }], examples: [] });
                        domains[i] = after;
                        history[i] = steps.length;
                        pruned = true;
                        break outer;
                    }
                }
            }
            if (pruned) continue;
            const pending = tests.filter((t) => t.vars.some((i) => domains[i].length > 1) &&
                (missing(t) || size(t, domains) > width));
            const obstacle = missing(query) || pending.map(missing).find(Boolean);
            const hard = [...pending, query].filter((t) => size(t, domains) > width)
                .sort((a,b) => size(a,domains) - size(b,domains))[0];
            const message = obstacle ? techniques[obstacle][0] + 'を使えない設定です。' :
                hard ? hard.title + 'には一度に' + size(hard, domains).toLocaleString('ja-JP') +
                    '組の照合が必要です。設定は' + width + '組までです。' :
                    '一つの条件ずつでは候補を絞り切れません。';
            const hint = obstacle ? techniques[obstacle][1] :
                hard ? '先に一部の語や位置を確定できる見本を追加します。' :
                    options.assume === false ? '仮定を一つ許し、矛盾が出るか試します。' :
                        '残った候補で予測が異なる見本を用意します。';
            return finish('stalled', { message, hint, observations, obstacle, alternatives,
                remaining: sources.filter((i) => domains[i].length > 1).map((i) =>
                    ({ label: names[i], count: domains[i].length, examples: domains[i].slice(0,4).map((r) => name(i,r)) })) });
        }
    } catch (e) {
        if (!(e instanceof Limit)) throw e;
        return finish('limited', { message: e.message });
    }
}

// Ordinal authoring rubric. These are visible comparisons, dependencies and
// operations used in this replay, never the verifier's branch or node counts.
function rate(model, ctx) {
    const decisions = model.steps.filter((s) => s.type !== 'read');
    const width = Math.max(...decisions.map((s) => s.tried));
    const depths = [];
    for (const s of model.steps) {
        const earlier = s.links.map((id) => depths[id - 1] || 0);
        depths.push((s.type === 'compare' || s.type === 'assume' ? 1 : 0) + Math.max(0, ...earlier));
    }
    const depth = Math.max(0, ...depths);
    const skills = unique(decisions.flatMap((s) => s.skills));
    const cases = model.steps.filter((s) => s.type === 'assume').length;
    const axes = [
        { label: '一度に比べる組', detail: '最大' + width + '組', value: width > 8 ? 2 : width > 2 ? 1 : 0 },
        { label: '推論のつながり', detail: '最長' + depth + '段', value: depth >= 3 ? 2 : depth >= 2 ? 1 : 0 },
        { label: '使う知識・操作', detail: skills.map((k) => techniques[k][0]).join('、') || '基本操作のみ',
            value: Math.min(2, skills.length) },
        { label: '仮定からの棄却', detail: cases + '回', value: cases ? 2 : 0 },
    ];
    const score = axes.reduce((n, a) => n + a.value, 0);
    const band = ['軽い', '標準', 'やや重い', '重い'][score <= 1 ? 0 : score <= 3 ? 1 : score <= 5 ? 2 : 3];
    const hardest = model.steps.findIndex((s) => s.type === 'assume');
    const focus = hardest >= 0 ? hardest : model.steps.findIndex((s) => s.tried === width && s.type !== 'read');
    const step = model.steps[focus];
    const help = step.skills.map((k) => techniques[k][1]);
    const suggestion = hardest >= 0 ? '仮に選んだ語をほかの条件にも当てはめるよう促します。' :
        ctx.kind === 'trace' ? '「消す前の語」と残った語を上下にそろえ、抜けた位置に丸をつけます。' :
        ctx.kind === 'square' ? '上から二行だけ書き、縦にできた二文字から始まる単語を探します。' :
        help[0] ?? '候補を一行に一つ書き、条件に合わない行を消します。';
    const guidance = [
        ['見る場所', step.title],
        ['比べるもの', step.changes.length ?
            step.changes.map((c) => c.label + 'の' + c.before + '候補').join('、') : axes[2].detail],
        ['試す操作', step.action],
    ];
    if (step.type !== 'answer') guidance.push(['ここまでの結論', step.conclusion]);
    return { band, axes, score, focus, suggestion, guidance };
}

export function analyzeReasoning(publicPuzzle, options = {}) {
    const ctx = plan(publicPuzzle);
    const available = unique(ctx.tests.concat(ctx.query).flatMap((t) => t.needs));
    // The two calculations share only the printed problem. A successful
    // candidate trace cannot certify existence, let alone uniqueness.
    const exact = solveGraph(ctx.g, options.limits);
    const status = exact.stopped ? 'limited' : !exact.matches.length ? 'none' : exact.unique ? 'unique' : 'multiple';
    const proof = { status, reason: exact.reason, paths: exact.matches.length, answers: exact.answers.length };
    const out = { proof, available, rating: null, version:options.pairs ? 'pairs/1' : 'single/1' };
    if (status === 'limited' || status === 'none') return out;
    const model = reason(ctx, options);
    if (model.status === 'reached' && (status !== 'unique' || !same(model.answer, exact.answers[0])))
        throw Error('推論の結果を公開条件で再現できませんでした。');
    if (status === 'multiple') {
        model.hint = '別々の答えを生む候補を見比べ、予測が分かれる見本や条件を追加します。';
    }
    if (status === 'unique' && model.status === 'reached') out.rating = rate(model, ctx);
    return { ...out, model };
}
