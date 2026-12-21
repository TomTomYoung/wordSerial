import { pairInfo } from './pair-design.js';
import { exampleOf, mixed } from './composition.js';
import { operations } from './graph.js';
import { choices, portLabel, rowText, contracts } from './inverse.js';
import { segments } from './models.js';

export const esc = (s) =>
    String(s).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const ink = '#173938',
    teal = '#08786b',
    pale = '#e4f3eb',
    orange = '#f9ca65',
    muted = '#456560';
export function describe(p) {
    const pair = pairInfo(p);
    if (pair) return ['消した位置で読む2文字',
        'AとBから1語ずつ選び、「'+pair.d.key+'」を消します。左から何番目で消したかを数え、その番号を下の「読む語」に使います。A、Bの順で1文字ずつ取ると何になりますか。',
        ['消す前の語に左から番号を書いてみよう。','手がかりに合う組だけを残し、それぞれの読む語に番号を当てはめよう。']];
    const example = mixed[exampleOf(p)];
    if (example) return [example.title, example.question, example.hints];
    switch (p.kind) {
        case 'graph':
            return [
                '候補から合言葉を探す',
                '各素材の候補から一組ずつ選ぶ。すべての工程が成立し、手がかりと一致するとき、' +
                    portLabel(p.query) +
                    ' は何になる？　数え方は「' +
                    p.unit +
                    '」。位置は1から。行の区切りは ／ 、空の行は ∅ 。',
                ['同じ素材を指す工程では同じ候補を使う。', '手がかりと矛盾する候補を順に外そう。'],
            ];
        case 'trace':
            return [
                '消えた場所に残るもの',
                '「消す前の語」から、どの行も同じ一' +
                    p.unit +
                    'が一つ消えた。消えた場所が左から何番目か数えよう。「読む語」の左端か右端から同じ番号の一' +
                    p.unit +
                    'ずつ拾おう。全行を同じ規則で上から読む。' +
                    (p.unit === '拍' ? ' 小さい「ゃゅょ」などは直前のかなとまとめる。' : ''),
                [
                    '消える前と後を比べてみよう。',
                    '「消す前の語」と「残った語」を比べよう。見本で「読む語」をどちらから数えるか確かめよう。',
                ],
            ];
        case 'window':
            return [
                '四つの小窓',
                '窓紙を表裏のどちらかにして90度ずつ回し、すべての証言に合う向きを探そう。台紙は動かさず、穴の下を番号順に読む。',
                ['左上から1〜16と数える。', '左右に返してから回す四通りも試そう。'],
            ];
        case 'fold':
            return [
                '二つの声',
                '白い帯の右半分を左半分の上に折る。これを計' +
                    p.times +
                    '回。残った左右どちらかの束に針を通す。開いた帯を下の表に重ね、穴から見える文字を左から読もう。',
                ['一度折ると、最初と最後のマスが重なる。', '針が通った順と、開いた後の読み順を分けよう。'],
            ];
        case 'square':
            return [
                '言葉の織物',
                '各行に別々の候補を入れよう。縦も上から同じ候補一覧にある語になる。縦と横で同じ語を使ってよい。いちばん右の列は何と読める？',
                [
                    '最初の列も一つの言葉になる。',
                    'ある段まで書き込んだら、どの列にも続きがあるか確かめよう。',
                ],
            ];
        case 'ledger':
            return [
                '声だけの配達票',
                '聞こえた順に、台帳から読みが一致する行を一つずつ選び、印をつなげよう。同じ行は何度使ってもよい。',
                ['一つの読みで複数の見出しが見つかる。', '別の見出しに同じ印が付いていることもある。'],
            ];
        case 'route':
            return [
                '夜の巡回線',
                '最上段の駅から順に、到着した駅の文字を計' +
                    p.len +
                    '文字読む。出発駅も一文字目。再訪するとその駅の次の文字に進み、末尾の次は先頭に戻る。',
                ['同じ駅を何度通ったか記録しよう。', '次に行ける駅は行き先の欄だけ。'],
            ];
        case 'sound':
            return [
                '弁士の拍子木',
                '文字または拍で左から同じ番号（1〜12）の一単位を、全行と見本から取る。小さい「ゃゅょ」などは拍で数えるときだけ前のかなと一緒。「っ」「ん」「ー」は各一拍。上から読もう。',
                ['文字数と拍数を比べよう。', '見本で同じ位置から取れる文字に注目。'],
            ];
        case 'sticks':
            return [
                '引っ越した一本',
                '左の数字から一本を取り、元は空いていた場所に移す。回してもよい。下の点灯表にあるどの数字になる？',
                ['点灯する本数は変わらない。', '消える場所が一つ、増える場所も一つの候補を探そう。'],
            ];
        case 'rules':
            return [
                '見えない機械',
                '機械は候補のうち一つの規則で動く。「取る」は取り除くこと。見本の入出力を手がかりに本番の出力を答えよう。空の答えは ∅ と書く。',
                ['すべての見本で同じ規則を使おう。', '規則が複数残っても、本番の出力が同じことがある。'],
            ];
    }
}
export function sheet(p, custom = {}, solution = null) {
    const [title, question] = describe(p);
    const example = exampleOf(p);
    const pair = pairInfo(p);
    const w = 536,
        x = 22,
        width = w - x * 2;
    let y = 25,
        body = '';
    function rect(a, b, u, v, fill, r = 6, stroke = 'none') {
        body +=
            '<rect x="' +
            a +
            '" y="' +
            b +
            '" width="' +
            u +
            '" height="' +
            v +
            '" rx="' +
            r +
            '" fill="' +
            fill +
            '" stroke="' +
            stroke +
            '"/>';
    }
    function text(a, b, s, size = 16, color = ink, bold = 500, align = 'start') {
        body +=
            '<text x="' +
            a +
            '" y="' +
            b +
            '" font-size="' +
            size +
            '" text-anchor="' +
            align +
            '" font-weight="' +
            bold +
            '" fill="' +
            color +
            '">' +
            esc(s) +
            '</text>';
    }
    function wrap(s, span, size) {
        const rows = [];
        for (const line of String(s).split('\n')) {
            let row = '',
                len = 0;
            for (const c of line) {
                const add = /^[ -~]$/.test(c) ? 0.67 : 1.05;
                if ((len + add) * size > span) {
                    rows.push(row);
                    row = '';
                    len = 0;
                }
                row += c;
                len += add;
            }
            rows.push(row);
        }
        return rows;
    }
    function para(s, size = 16, color = ink, bold = 500) {
        for (const row of wrap(s, width, size)) {
            text(x, y + size, row, size, color, bold);
            y += size * 1.6;
        }
        y += 8;
    }
    const tag = (s) => {
        text(x, y + 12, s, 13, teal, 700);
        y += 23;
    };
    function table(labels, rows) {
        const dx = width / labels.length;
        labels.forEach((v, i) => text(x + dx * (i + 0.5), y + 16, v, 14, muted, 600, 'middle'));
        y += 26;
        for (const [i, row] of rows.entries()) {
            const cols = row.map((v) => wrap(v, dx - 15, 18));
            const h = Math.max(...cols.map((c) => c.length)) * 24 + 18;
            cols.forEach((col, j) => {
                const left = x + dx * j;
                rect(left, y, dx - 4, h, j === cols.length - 1 ? pale : '#f3f4ee');
                col.forEach((s, k) =>
                    text(left + (dx - 4) * 0.5, y + 27 + k * 24, s, 18, ink, 600, 'middle'),
                );
            });
            y += h + 5;
        }
        y += 12;
    }
    function grid(a, n, size, mark = [], numbers = true) {
        const left = (w - n * size) / 2;
        a.forEach((s, i) => {
            const xx = left + (i % n) * size,
                yy = y + Math.floor(i / n) * size;
            const lit = mark.includes(i);
            rect(xx, yy, size - 4, size - 4, lit ? orange : '#f2f4ee', 5);
            if (numbers) text(xx + 5, yy + 13, i + 1, 11, muted);
            text(xx + size * 0.5 - 2, yy + size * 0.64, s, Math.min(25, size * 0.48), ink, 650, 'middle');
        });
        y += size * Math.ceil(a.length / n) + 15;
    }
    text(x, y, 'WORD SERIAL    /    PUZZLE', 12, teal, 700);
    if (solution) text(w - x, y, '解 説', 14, teal, 700, 'end');
    y += 15;
    para(custom.title || title, 25, ink, 750);
    if (custom.intro) para(custom.intro, 16, teal, 600);
    para(question, 16, muted);
    y += 6;
    switch (p.kind) {
        case 'graph':
            if (pair) {
                for (const [i,k] of ['left','right'].entries()) {
                    tag((i ? 'B' : 'A') + '　次から1語選ぶ');
                    para(pair.d[k].split('\n').join('　／　'), 20, ink, 650);
                    para('読む語　「'+(i ? pair.d.second : pair.d.first)+'」の'+pair.directions[i]+'から数える',17,teal);
                }
                if (pair.clues.length) tag('手がかり');
                pair.clues.forEach(c=>para('●  '+c,16,ink,650));
                break;
            }
            if (example === 'tide') {
                tag('浜辺で見つけた言葉　／　上から順に');
                for (const row of ['あ※さひ', '※いるか', 'なぎ※さ']) {
                    for (const [j, c] of [...row].entries()) {
                        const left = 80 + j * 96;
                        rect(left, y, 88, 54, c === '※' ? orange : pale);
                        text(left + 44, y + 36, c, 24, ink, 650, 'middle');
                    }
                    y += 60;
                }
                y += 10;
                tag('必ず見える2マス　／　残りの穴はどこ？');
                for (let i = 0; i < 9; i++) {
                    const visible = i === 1 || i === 5;
                    const left = 172 + i % 3 * 66, top = y + Math.floor(i / 3) * 54;
                    rect(left, top, 60, 48, visible ? teal : pale);
                    text(left + 30, top + 32, visible ? '○' : '·', 22, visible ? '#fff' : muted, 650, 'middle');
                }
                y += 174;
                break;
            }
            if (example === 'lantern') {
                tag('駅名と文字');
                table(['駅', '初回', '2回目'], [['港', 'あ', 'か'], ['灯', 'た', '—'], ['森', 'り', '—']]);
                tag('機械の見本');
                para('たたみ　→　み', 23, teal, 700);
                tag('機械の候補　／　使うのは一つだけ');
                para('① 先頭の1字を消す　　②「た」をすべて消す');
                para('③ 最初の「た」を消す　④ 逆順にする');
                break;
            }
            for (const [i, n] of p.nodes.entries()) {
                tag('工程' + (i + 1) + '　' + operations[n.op][0]);
                if (n.op === 'source') {
                    para(
                        choices(n)
                            .map((a, k) => '候補' + (k + 1) + '「' + rowText(a) + '」')
                            .join('　'),
                    );
                } else {
                    const refs = [n.a, n.b].slice(0, operations[n.op][1]);
                    para(
                        refs.map(portLabel).join(' と ') +
                            '　→　' +
                            contracts[n.op][0] +
                            (n.unit ? '　この工程は「' + n.unit + '」' : '') +
                            (n.value ? '　指定「' + n.value + '」' : ''),
                        15,
                    );
                }
            }
            break;
        case 'trace':
            table(
                ['消す前の語', '残った語', '読む語'],
                p.rows.map(([a, b, c]) => [a, b || '∅', c]),
            );
            if (solution)
                para(
                    solution.cuts
                        .map((t, i) => t.input + ' の ' + t.gone[0] + ' 番 → ' + solution.picked[i])
                        .join('　'),
                    15,
                    teal,
                );
            break;
        case 'window': {
            const h = solution?.facts.holes || p.holes;
            const marked = p.clues.map((c) => c.value);
            text(135, y + 12, '台紙', 15, muted, 600, 'middle');
            text(401, y + 12, solution ? '正しい向き' : '受け取った窓紙', 15, muted, 600, 'middle');
            y += 24;
            for (let i = 0; i < 16; i++) {
                const xx = 25 + (i % 4) * 56,
                    yy = y + Math.floor(i / 4) * 56;
                rect(xx, yy, 53, 53, marked.includes(i) ? orange : '#f3f4ee');
                text(xx + 5, yy + 13, i + 1, 11, muted);
                text(xx + 27, yy + 36, p.board[i], 22, ink, 700, 'middle');
                rect(xx + 266, yy, 53, 53, h.includes(i) ? '#fff' : teal, 6, teal);
                if (h.includes(i)) text(xx + 293, yy + 33, '穴', 15, teal, 600, 'middle');
            }
            y += 242;
            break;
        }
        case 'fold':
            grid(
                p.strip,
                Math.min(8, p.strip.length),
                Math.min(62, 490 / p.strip.length + 20),
                solution?.facts.positions.map((n) => n - 1),
            );
            break;
        case 'square':
            grid(
                solution?.grid ?? Array(p.n * p.n).fill(''),
                p.n,
                55,
                Array.from({ length: p.n }, (_, i) => (i + 1) * p.n - 1),
                false,
            );
            para(p.bank.join('　／　'));
            break;
        case 'ledger':
            tag('届いた声');
            para(p.keys.join(' ・ '), 21);
            table(['見出し', '読み', '所属', '印'], p.facts);
            break;
        case 'route':
            table(
                ['駅名', '文字列', '行き先'],
                p.graph.map((v) => [v.name, v.letters.join(''), v.next.join('・') || '終点']),
            );
            break;
        case 'sound':
            table(
                ['見本', '本番（上から）'],
                p.rows.map((r, i) => [i ? '' : p.example, r]),
            );
            break;
        case 'rules':
            tag('候補の規則');
            para(p.names.join(' ／ '));
            tag('本番の入力');
            para(p.query, 24);
            break;
        case 'sticks': {
            const lines = [
                [1, 0, 3, 0],
                [4, 1, 4, 3],
                [4, 5, 4, 7],
                [1, 8, 3, 8],
                [0, 5, 0, 7],
                [0, 1, 0, 3],
                [1, 4, 3, 4],
            ];
            for (const [j, [a, b, c, d]] of lines.entries()) {
                const l = 'abcdefg'[j];
                for (const [xx, on] of [
                    [120, segments[p.digit].includes(l)],
                    [344, true],
                ]) {
                    body +=
                        '<line x1="' +
                        (xx + 18 * a) +
                        '" x2="' +
                        (xx + 18 * c) +
                        '" y1="' +
                        (y + 18 * b) +
                        '" y2="' +
                        (y + 18 * d) +
                        '" stroke-width="12" stroke-linecap="round" stroke="' +
                        (on ? teal : '#e1e6df') +
                        '"/>';
                }
                text(
                    344 + 9 * (a + c) + (a === 0 ? -18 : a === 4 ? 18 : 0),
                    y + 9 * (b + d) + (a === c ? 5 : 22),
                    l,
                    15,
                    ink,
                    700,
                    'middle',
                );
            }
            y += 193;
            para(segments.map((s, i) => i + ' = ' + s).join('　 '), 15);
            break;
        }
    }
    if (!pair && !example && p.clues.length) {
        tag('手がかり');
        for (const c of p.clues) {
            const label = c.label ?? (portLabel(c.ref) + ' は「' + rowText(c.rows) + '」');
            para('●  ' + label, 16, ink, 650);
        }
    }
    if (solution) {
        tag('答え　／　読み方');
        para(solution.answer, 24, teal, 700);
        para(solution.path);
    }
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' +
        esc(title) +
        '" viewBox="0 0 ' +
        w +
        ' ' +
        (y + 16) +
        '" font-family="system-ui, sans-serif" width="' +
        w +
        '" height="' +
        (y + 16) +
        '"><rect width="100%" height="100%" rx="8" fill="#fffefa"/>' +
        body +
        '</svg>'
    );
}

// Self-contained session for offline handouts. Contains answers for local grading.
export function play(root, game, onWin, record) {
    let stage = 0,
        level = 0,
        tries = 0,
        start = Date.now();
    const q = (s) => root.querySelector(s);
    root.innerHTML =
        '<div class="game-sheet"></div><p class="extra"></p><form><label>答え<input autocomplete="off" required maxlength="512"></label><button>答え合わせ</button><button type="button">ヒント</button></form><p class="hint"></p><p role="status"></p>';
    q('.game-sheet').innerHTML = game.svg;
    const form = q('form'),
        input = q('input'),
        msg = q('[role=status]'),
        help = q('[type=button]');
    if (game.puzzle.kind === 'window') {
        const p = game.puzzle;
        const controls = document.createElement('div');
        controls.innerHTML =
            '<button type="button">右へ90度</button> <button type="button">左右に返す</button><p aria-live="polite"></p>';
        root.insertBefore(controls, form);
        const rects = [...q('svg').querySelectorAll('rect')].slice(1);
        const labels = [...q('svg').querySelectorAll('text')]
            .filter((t) => t.textContent === '穴' && +t.getAttribute('x') > 265)
            .slice(-4);
        let holes = p.holes.slice();
        function draw() {
            holes.sort((a, b) => a - b);
            rects.forEach((r, i) => {
                const pos = Math.floor(i / 2);
                if (i % 2 === 1) r.setAttribute('fill', holes.includes(pos) ? '#fff' : '#08786b');
                else r.setAttribute('stroke', holes.includes(pos) ? '#08786b' : 'none');
            });
            labels.forEach((l, i) => {
                const rect = rects[holes[i] * 2 + 1];
                l.setAttribute('x', +rect.getAttribute('x') + 27);
                l.setAttribute('y', +rect.getAttribute('y') + 33);
            });
            controls.querySelector('p').textContent =
                holes.map((i) => i + 1).join('・') + '　' + holes.map((i) => p.board[i]).join('');
        }
        const [turn, flip] = controls.querySelectorAll('button');
        turn.onclick = () => {
            record?.('turn');
            holes = holes.map((i) => 4 * (i % 4) + 3 - Math.floor(i / 4));
            draw();
        };
        flip.onclick = () => {
            record?.('flip');
            holes = holes.map((i) => i ^ 3);
            draw();
        };
        draw();
    }
    const canon = (s) => s.normalize('NFKC').trim();
    help.onclick = () => {
        record?.('hint', String(level + 1));
        q('.hint').textContent = game.hints[level++] || '';
        help.disabled = level >= game.hints.length;
    };
    form.onsubmit = (e) => {
        e.preventDefault();
        tries++;
        if (!game.answers[stage].some((a) => canon(input.value) === canon(a))) {
            record?.('miss');
            msg.textContent = 'もう一度、手がかりを確かめよう。';
            return;
        }
        if (++stage < game.answers.length) {
            q('.extra').textContent =
                '第2問　「' + canon(input.value) + '」から「' + game.key + '」をすべて消そう。';
            q('.hint').textContent = '';
            help.hidden = true;
            input.value = '';
            input.focus();
            msg.textContent = '第1問 正解！';
            return;
        }
        form.hidden = true;
        record?.('correct');
        if (onWin) {
            const advance = document.createElement('button');
            advance.textContent = '次へ';
            advance.onclick = onWin;
            root.append(advance);
        }
        msg.textContent =
            '正解！　' +
            Math.round((Date.now() - start) / 1000) +
            ' 秒 ／ 解答 ' +
            tries +
            ' 回 ／ ヒント ' +
            level +
            ' 回';
    };
}
export function standalone(game) {
    const run = game.stages
        ? '(' +
          sequencePlayer.toString() +
          ')(document.querySelector("main"),' +
          JSON.stringify(game.stages).replaceAll('<', '\\u003c') +
          ',(' +
          play.toString() +
          '));'
        : '(' +
          play.toString() +
          ')(document.querySelector("main"),' +
          JSON.stringify(game).replaceAll('<', '\\u003c') +
          ');';
    return (
        '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Word Serial｜謎解き</title><style>body{font:16px/1.6 system-ui;background:#e9efec;color:#163735;padding:12px;margin:0 auto;max-width:600px}svg{width:100%;height:auto}input,button{font:inherit;border:1px solid #b6ccc7;border-radius:8px;padding:10px;max-width:100%;box-sizing:border-box}button{background:#10655a;color:white;margin:6px 4px}input{width:100%}p{overflow-wrap:anywhere}svg text{line-height:1}</style><main></main><script>' +
        run +
        '</script></html>'
    );
}

export function sequencePlayer(root, stages, draw) {
    const start = Date.now(),
        answers = [];
    let i = 0;
    function next() {
        root.replaceChildren();
        const heading = document.createElement('h3');
        heading.textContent = i < stages.length ? '第 ' + (i + 1) + ' 問 ／ ' + stages.length : '最後の扉';
        const spot = document.createElement('div');
        root.append(heading, spot);
        if (i < stages.length) {
            const stage = stages[i];
            draw(spot, stage.game, () => {
                answers.push(stage.game.answers[0][0]);
                i++;
                next();
                window.scrollTo(0, 0);
            });
            return;
        }
        const intro = document.createElement('p');
        intro.textContent = '各答えの指定の文字を左から数え、出題順につなげよう。小さい文字も一文字です。';
        spot.append(intro);
        for (const [j, answer] of answers.entries()) {
            const row = document.createElement('p');
            row.textContent = '第' + (j + 1) + '問　' + answer + '　／　' + stages[j].index + ' 文字目';
            spot.append(row);
        }
        const form = document.createElement('form');
        form.innerHTML = '<label>最後の答え<input required></label><button>扉を開ける</button>';
        const msg = document.createElement('p');
        msg.setAttribute('role', 'status');
        spot.append(form, msg);
        form.onsubmit = (e) => {
            e.preventDefault();
            const key = stages.map((stage, j) => Array.from(answers[j])[stage.index - 1]).join('');
            if (form.querySelector('input').value.normalize('NFKC').trim() !== key) {
                msg.textContent = '数え方を確かめよう。';
                return;
            }
            form.hidden = true;
            msg.textContent =
                '全問正解！　' + key + '　／　' + Math.round((Date.now() - start) / 1000) + ' 秒';
        };
    }
    next();
}
