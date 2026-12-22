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
// Keep author actions separate from the generator's worked examples.
export const workflow = {
    trace: '消す前の語と読む語の候補を用意し、消す文字・数え方・答えを決めて、消した位置と同じ位置の文字を拾う問題を作成します。',
    square: '同じ長さの候補語を用意し、右端に出したい答えを決めて、縦も横も単語になる正方形の問題を作成します。',
    route: '駅ごとの文字と行き先を用意し、作りたい答えを決めて、駅を巡りながら文字を読む問題を作成します。',
    window: '4文字の語を4つ用意し、答えにする語と並び順を決めて、窓紙の向きを当てる問題を作成します。',
    fold: '同じ長さの語を2つ用意し、穴から読む語と残す語を決めて、折った帯に穴を開けて読む問題を作成します。',
    sticks: '工房に用意された数字の図を使い、移動後の数字を決めて、棒を1本動かす問題を作成します。',
    sound: '出題する語と見本の語を用意し、何拍目を取るか決めて、音をつないで答える問題を作成します。',
    ledger: '表記・読み・所属・印を記した台帳を用意し、聞こえた言葉の順番を決めて、同じ所属の印をつなぐ問題を作成します。',
    rules: '変化の見本と試せる語を用意し、調べる規則の数と本番の入力を決めて、語の変化の規則を見破る問題を作成します。',
};
export const instructions = {
    trace: [
        '「消す前の語」と「読む語の候補」に、使いたい語を1行に1語ずつ入力します。',
        '「消す文字」と「数え方」を決め、「作りたい答え」を入力します。「右から数えたときの答え（任意）」は空欄でも構いません。',
    ],
    square: [
        '「候補語（2〜5文字）」に同じ長さの語を1行に1語ずつ入力します。',
        '「右端の答え」に、その中の1語を入力します。',
    ],
    route: [
        '駅名・文字列・次駅を空白で区切り、出発駅から1行に1駅ずつ書きます。行き先が複数なら「港 あさ 灯,森」のようにカンマで区切ります。',
        '「作りたい答え」に、駅を巡って読めるようにしたい語を入力します。',
    ],
    window: [
        '4文字の語を4つ用意します。',
        '「目標語から時計回りに四語」欄の1行目に答え、残りの3行にほかの語を時計回りの順で入力します。',
    ],
    fold: [
        '同じ長さの語を2つ用意します。長さは2、4、8、16文字から選べます。',
        'どちらを穴から読むか決めて、「穴から読む語」と「残す語」に1つずつ入力します。',
    ],
    sticks: [
        '数字の図は工房に用意されています。自分で図を描く必要はありません。',
        '「移動後の数字」に完成させたい数字を1桁入力します。初めてなら「2」か「3」で試せます。',
    ],
    sound: [
        '「出題する語」に、かなで1行に1語ずつ入力します。「見本に使う語」にも1語入力します。',
        '「取りたい拍の番号」に、すべての語に共通して使える番号を入力します。',
    ],
    ledger: [
        '「表記｜読み｜所属｜印」に「雨｜あめ｜東｜ひ」のように1行に1件ずつ入力します。',
        '「聞こえた言葉」に読みを1行ずつ、問題で聞かせたい順番で入力します。',
    ],
    rules: [
        '「見本」には「たまご→まご」のように変化の前後を1行に1組ずつ、「次に試せる語」には1行に1語ずつ入力します。',
        '「調べる規則数」を選び、「本番の入力」に語を入れます。',
    ],
};

// Each example describes the initial preset, even when the author edits the fields.
export const examples = {
    trace: [
        '工房は、先に決めた答え「ほたる」を1文字ずつ作れるように、各行で使う語を自動で選びます。',
        '1行目は「たまご」から「た」を消すと「まご」が残ります。消えたのは1番目の文字です。そこで工房は、左から1番目が「ほ」の語を探します。右から読む答えも「こたつ」と指定されているため、右から1番目が「こ」になる「ほうこ」が条件に合います。',
        '2行目は「はたけ」の2番目、3行目は「あした」の3番目が「た」です。最初の候補では、工房が「ふたば」の2番目から「た」、「つくる」の3番目から「る」を取り、3行で「ほたる」ができることを確かめます。',
    ],
    square: ['工房は、縦も横も候補語になり、右端を上から読むと「つきみ」になる配置を探します。上から「こたつ」「たぬき」「つきみ」と並べると、縦にもこの3語が現れます。'],
    route: ['工房は、駅を訪れるたびにその駅の次の文字を使い、「あさがお」になる経路を探します。「港 → 灯 → 森 → 灯」では、灯の1回目は「さ」、2回目は「お」です。'],
    window: ['工房は、窓紙を90度ずつ回すと4つの語が順に見えるように、文字と穴を配置します。さらに、2つの目印を両方使うと「はるかぜ」に絞れる組み合わせを探します。'],
    fold: ['工房は、帯を2回折って針を通したとき、どこに穴が開くかを計算します。最初の候補では1・4・5・8番目に「おかえり」、残りの位置に「ただいま」の文字を順に配置します。'],
    sticks: ['工房は、棒を1本だけ動かすと「2」になる元の数字を探します。「3」の右下の棒を左下へ移すと「2」になるため、出題する数字は「3」です。'],
    sound: ['工房は「しゃしん」を「しゃ・し・ん」と区切り、3拍目の「ん」を見本にします。「ちょうさ」「しゅやく」「くじら」からも3拍目を取ると「さくら」になります。'],
    ledger: ['工房は「あめ」「はし」「くも」の読みが一致し、所属もそろう組み合わせを探します。最初の候補では東の「雨」「橋」「雲」が選ばれ、それぞれの印をつなぐと「ひかり」になります。'],
    rules: ['工房は「たまご→まご」を再現できる規則をすべて「かたたたき」に適用します。「た」をすべて消す規則なら「かき」、最初の「た」だけを消す規則なら「かたたき」です。答えが複数残ると、規則を絞り込める語を探します。'],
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
