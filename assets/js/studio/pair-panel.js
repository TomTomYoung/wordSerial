import { pairDesign, pairInfo, pairTable, sample } from './pair-design.js';
import { esc } from './sheet.js';
import { pointTo } from './guide.js';
import { createSearchWorker } from './worker-client.js';

const inputs = new WeakMap();
export function pairPanel({p,$,go,safe}) {
    const root = $('#autoPairs');
    const state = inputs.get(p) ?? {...sample};
    inputs.set(p,state);
    const field = (k,label,rows) => '<label>'+label + (rows ?
        '<textarea rows="'+rows+'" maxlength="500" data-pair="'+k+'">'+esc(state[k])+'</textarea>' :
        '<input data-pair="'+k+'" maxlength="32" value="'+esc(state[k])+'">') + '</label>';
    root.innerHTML = '<summary>2文字の問題を自動で作る</summary>' +
        '<p>語群AとBから1語ずつ選び、指定した文字を消します。その位置を使って、AとBの「読む語」から1文字ずつ拾います。</p>' +
        '<div class="field-example">例　Aで「はたけ」を選ぶと、「た」は2番目。「こはく」の左から2番目は「は」です。Bで「はたき」を選ぶと、「まなつ」の2番目は「な」。続けて読むと「はな」です。</div>' +
        '<div class="hstack"><button id="pairHana">「はな」の例を開く</button><button id="pairKoma">「こま」の別解を調べる</button></div>' +
        '<p class="sub">例を開くと、今のノード設計を置き換えて検証します。下の入力を使う場合は「組み合わせを探す」を押します。設計を開くとプロジェクトに保存できます。入力途中の内容と案の一覧は保存されません。</p>' +
        '<div class="inverse-grid">'+field('goal','作りたい2文字')+field('key','消す文字') +
        field('left','語群A（1行に1語）',3)+field('right','語群B（1行に1語）',3)+
        field('first','Aの読む語')+field('second','Bの読む語')+'</div>' +
        '<p class="sub">各群2〜10語。各語に消す文字を1つ入れます。消した位置が同じか、残った文字が同じかを手がかりにします。比べる文字の位置と、読む語を左右どちらから数えるかを変え、両方の手がかりが必要な案を探します。</p>' +
        '<button id="findPairs" class="major">組み合わせを探す</button><div id="pairResults" role="status"></div>';
    let worker;
    const stop = () => {
        worker?.terminate();
        worker = null;
        $('#findPairs').textContent = '組み合わせを探す';
    };
    const install = (design) => {
        if (p.nodes.length && !confirm('ノード設計を「'+design.inverse.goal+'」の問題に置き換えますか？ 作問の内容は残ります。')) return;
        Object.assign(p,design);
        go('graph');
        $('#invert').click();
        pointTo($('#design'));
    };
    $('#pairHana').onclick = () => install(pairDesign());
    $('#pairKoma').onclick = () => install(pairDesign({...sample,goal:'こま'}));
    const result = $('#pairResults');
    root.oninput = e => {
        stop();
        state[e.target.dataset.pair] = e.target.value;
        result.replaceChildren();
    };
    $('#findPairs').onclick = safe(() => {
        if (worker) { stop(); result.textContent = '中止しました。'; return; }
        const thread = worker = createSearchWorker();
        $('#findPairs').textContent = '探索を中止';
        result.textContent = '読み方と手がかりを組み替えて検査中…';
        thread.onerror = () => {
            if (worker !== thread) return;
            stop(); result.textContent = '探索できません。語の数を減らしてもう一度試してください。';
        };
        thread.onmessage = ({data}) => {
            if (worker !== thread) return;
            stop();
            if (data.error) { result.textContent = data.error; return; }
            const r = data.pairs;
            result.innerHTML = '<p><b>' + r.tested + '案を検査し、' + r.items.length + '案を採用</b>　' +
                (r.stopped ? esc(r.reason)+'。未検査の案があります。' : '') + '</p>' +
                '<p class="sub">指定した答えを作れない '+r.absent+'案 ／ 別解あり '+r.multiple+'案 ／ 手がかりが余る '+r.redundant+'案 ／ 判定保留 '+r.limited+'案</p>' +
                (r.items.length ? r.items.map((m,i)=>'<p>案'+(i+1)+'　残ったAの'+m.i+'文字目とBの'+m.j+
                    '文字目を比較。Aは'+m.dirA+'、Bは'+m.dirB+'から読みます。'+m.paths+'組で同じ答えになります。 '+
                    '<button data-open-pair="'+i+'">案'+(i+1)+'を開いて検証</button></p>').join('') :
                    '<p>語群や読む語を変えてください。「こま」の例では、手がかりを1つ入れ替える修正を試せます。</p>');
            result.onclick = e => {
                if (e.target.dataset.openPair != null) install(r.items[+e.target.dataset.openPair].draft);
            };
        };
        thread.postMessage({pairs:{...state}});
    });
    return stop;
}

export function renderPairs(q) {
    const info = pairInfo(q);
    if (!info) return '';
    const rows = pairTable(q);
    if (!rows) return '';
    const keep = r=>r.hits.every(Boolean);
    const cell = v=>'<td>'+esc(String(v))+'</td>';
    return '<section class="pair-proof"><h3>どの組から何が読めるか</h3><p>Aは工程1、Bは工程2で選ぶ語です。位置は消す前の語の左端を1番とします。Aは「'+
        esc(info.d.first)+'」の'+info.directions[0]+'から、Bは「'+esc(info.d.second)+'」の'+info.directions[1]+'から同じ番号を読みます。</p>' +
        info.clues.map((c,i)=>'<p>条件'+(i+1)+'　'+esc(c)+'　<b>'+rows.filter(r=>r.hits[i]).length+'組</b></p>').join('')+
        '<p><b>'+rows.length+'組中、残るのは'+rows.filter(keep).length+'組</b>　○ は条件に合う組、× は合わない組です。</p>' +
        '<div class="pair-scroll" tabindex="0"><table><thead><tr><th>A</th><th>B</th><th>位置 A・B</th><th>残る語 A・B</th>' +
        info.clues.map((_,i)=>'<th>条件'+(i+1)+'</th>').join('')+'<th>読み</th></tr></thead><tbody>' +
        rows.map(r=>'<tr class="'+(keep(r)?'survives':'')+'">'+cell(r.a)+cell(r.b)+cell(r.at.join('・'))+
            cell(r.rest.join('・')) + r.hits.map(t=>cell(t?'○':'×')).join('')+cell(r.answer+(keep(r)?' ✓':''))+'</tr>').join('')+
        '</tbody></table></div></section>';
}

export function renderAdvice(s) {
    if (!s) return '';
    if (s.message) return '<p class="sub">'+esc(s.message)+'</p>';
    return '<div class="field-example"><b>手がかりの修正案</b>' +
        s.added.map(c=>'<p>'+esc(c.label)+'を公開します。「'+esc(s.answer)+'」のときは「'+esc(c.correct)+
            '」、別解「'+esc(s.alternate)+'」のときは「'+esc(c.alternate)+'」です。この条件で別解の'+c.excluded+'経路を除けます。</p>').join('') +
        (s.removed.length ? '<p>'+esc(s.removed.join('、'))+'は公開せずに済みます。</p>' : '') +
        '<p>公開する手がかりを'+s.observations.length+'件にすると、答えは「'+esc(s.answer)+'」だけです。適用すると条件の値を固定します。</p>' +
        '<button id="applyEvidence">修正案を適用して再検証</button></div>';
}
