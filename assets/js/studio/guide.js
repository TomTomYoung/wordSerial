import { catalog } from './catalog.js';

// Each shortcut identifies the visible control it focuses. No action is run on arrival.
const pages = {
    bank: ['自分の単語を作問に使う',
        '下の「素材を取り込む」パネルで、リストを選ぶか、ファイルを開くか、1行に1語ずつ入力します。作問に用意された例は素材庫に入りません。',
        [['bankSource','「開いているリスト」選択欄'],['words','「直接入力」欄'],['toSearch','『作問の「読む語の候補」に入れる』ボタン'],['recordCount','取り込んだ件数']]],
    graph: ['文字を消す、拾うなどの工程を組み合わせる',
        '1つの工程をノードと呼びます。初めてなら、下の「作例を分解して使う」パネルで作例を選び、「試しに解く」ボタンで遊べます。',
        [['autoPairs','「2文字の問題を自動で作る」欄'],['seriesCheck','「連作を検査する」欄'],['template','作例の選択欄'],['graphGoal','「作りたい答え」欄'],['invert','「逆算して検証」ボタン'],['flow','「接続と出力」パネル']]],
    check: ['手がかりを外して、別の答えが出るか試します',
        '下の「公開する手がかり」パネルでチェックを外すと、「解き直した結果」パネルに残った答えが出ます。読み方が複数あっても、答えが同じなら唯一解です。',
        [['cluePanel','「公開する手がかり」パネル'],['answerPanel','「解き直した結果」パネル'],['reasoning','「推論と難度」パネル']]],
    play: ['解く人に見せる内容を確認します',
        '下の「問題を仕上げる」パネルで題名やヒントを編集できます。「試しに解く」ボタンを押すと、解く人と同じ画面で答えを入力できます。',
        [['test','「試しに解く」ボタン'],['htmlOut','「遊べる HTML」ボタン'],['pin','「小問を追加」ボタン'],['paper','「公開面」パネル']]],
};
export const examples = {
    trace: '例の1行目は「たまご」。先頭の「た」を消すと「まご」が残ります。消したのは1番目なので、「読む語の候補」から1番目が「ほ」の「ほうこ」を選びます。2行目では2番目、3行目では3番目を拾い、「ほたる」になります。',
    square: '例では3行に「こたつ」「たぬき」「つきみ」を並べます。各行の最後を上から読むと「つきみ」。縦に読んでも候補語になる並びを探します。',
    route: '例の「港 あさ 灯,森」は港で最初に「あ」、戻ったら「さ」を拾い、次は灯か森へ進めるという意味です。1行目が出発点です。',
    window: '先頭の「はるかぜ」が答えです。残り3行は紙を90度ずつ回したときの語です。別の語にする場合も4文字の語を4行入れます。',
    fold: '例では穴の位置を順に読むと「おかえり」、残った部分は「ただいま」です。両方の語を指定して配置を探します。',
    sticks: '「移動後の数字」に完成させたい数字を1桁入れます。例では「2」にするために、元のどの線をどこへ動かすかを探します。',
    sound: '「しゃしん」は字で区切ると「し・ゃ・し・ん」、拍では「しゃ・し・ん」です。3拍目の「ん」を見本にし、出題する各語の3拍目を拾います。',
    ledger: '「雨｜あめ｜東｜ひ」の場合、「あめ」と聞いて所属が東なら「雨」を選び、最後の「ひ」を読みます。「飴」と区別する条件を検証します。',
    rules: '「たまご→まご」を説明できる規則を残し、「かたたたき」に適用します。答えが複数なら「次に試すと規則を絞れる語」で返答を選んで見本を増やします。',
};
export function updateGuide($, p, available) {
    const [name, level] = catalog[p.draft.kind];
    $('#guideModel').textContent = '「' + name + '」の対応モデルは ' + level + ' です。Lv. は仕掛けの分類番号です。';
    $('#guideReady').hidden = !available;
    $('#guidePending').hidden = available;
}

export function showGuide({ $, p, openSection }, page, available) {
    const root = $('#workGuide');
    const build = page === 'build';
    root.classList.toggle('build-intro', build);
    const [heading, body, links] = !available && ['check','play'].includes(page)
        ? ['まず作問画面で問題を選びます','ノード設計で作った問題は、ノード設計画面で検証・配布できます。',[]]
        : pages[page] ?? [];
    root.innerHTML = (build
        ? '<h1>作問</h1><p>9種類の作例つき。単語の登録は不要です。</p>'
        : '<strong>' + heading + '</strong><p>' + body + '</p>' +
          (links.length ? '<div class="guide-links">' +
              links.map(([id,title]) => '<button class="jump" data-locate="' + id + '">' + title + 'へ移動 ↓</button>').join('') +
              '</div>' : '')) +
        '<details><summary>画面の使い分けと保存方法</summary>' +
        '<div class="guide-tasks">' +
        '<div><p id="guideModel"></p><button data-dest="build" data-focus="#kind">作問の選択欄を確認する</button></div>' +
        '<div id="guideReady"><p>作問中の候補を調べる</p>' +
        '<button data-dest="check" data-focus="#cluePanel">別解・手がかりを検査</button>' +
        '<button data-dest="check" data-focus="#reasoning">推論と難度を見る</button>' +
        '<button data-dest="play" data-focus="#paper">出題する問題を見る</button></div>' +
        '<div id="guidePending"><p>候補が出ると、別解や難度を調べられます。</p>' +
        '<button data-dest="build" data-focus="#conditions">作問の条件を確認する</button></div>' +
        '<div><p>自分の単語で作る</p>' +
        '<button data-dest="bank" data-focus="#words">素材庫で単語を入力する</button>' +
        '<a href="#controls">単語加工でリストを作る</a></div>' +
        '<div><p>解き方を組み替える</p>' +
        '<button data-dest="graph" data-focus="#template">ノード設計で作例を選ぶ</button></div>' +
        '<div><p>工房の作業は、このブラウザーに1件保存できます。複数残すにはファイルに書き出します。単語のリストは単語加工画面の上部にある「保存」タブで保存します。</p>' +
        '<button data-focus=".file-menu summary">工房の保存メニューを開く</button></div>' +
        '</div></details>';
    updateGuide($, p, available);
    root.onclick = e => {
        const { dest, focus } = e.target.dataset;
        if (focus) openSection(dest || page, focus);
    };
}
export function pointTo(el) {
    if (!el) return;
    for (let a = el; a; a = a.parentElement) if (a.tagName === 'DETAILS') a.open = true;
    if (el.tabIndex < 0) el.tabIndex = -1;
    el.focus({preventScroll:true});
    el.scrollIntoView({block: el.offsetHeight > innerHeight / 2 ? 'start' : 'center'});
    el.classList.add('located');
    setTimeout(() => el.classList.remove('located'), 3200);
}
