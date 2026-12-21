import { play } from './sheet.js';

// Also embedded into a portable, offline HTML file. Keep this function
// self-contained and pass the same player used by the ordinary handout.
export function mountTrial(root, game, draw, onSave) {
    const q = (s) => root.querySelector(s);
    root.innerHTML = '<h2>謎の試遊</h2><p>開始から正解または途中終了までの時間、誤答の回数、ヒントや窓の操作、任意のメモと感想を記録します。名前と解答の入力内容は記録しません。個人情報はメモに書かないでください。</p>' +
        '<p>記録は外部に送信されません。終了後に保存するか選べます。</p><button class="start">試遊を始める</button>';
    q('.start').onclick = () => {
        root.innerHTML = '<div class="exercise"></div><section class="notes"><h3>途中のメモ（任意）</h3>' +
            '<label>記録の種類<select><option value="seen">見たもの</option><option value="know">使った知識</option>' +
            '<option value="guess">仮説</option><option value="reject">棄却した仮説と根拠</option>' +
            '<option value="next">次に試す操作</option><option value="stuck">迷った所</option><option value="rule">規則の説明</option></select></label>' +
            '<textarea aria-label="推論メモ" maxlength="400" rows="2"></textarea>' +
            '<button class="note">メモを残す</button><span class="notice" aria-live="polite"></span>' +
            '<button class="quit">途中で終了する</button></section><section class="review"></section>';
        const events = [], start = performance.now();
        let ended = false;
        const elapsed = () => Math.min(86400000, Math.round(performance.now() - start));
        const note = () => {
            const field = q('.notes textarea');
            const text = field.value.trim();
            if (!text || ended) return;
            record(q('.notes select').value, text);
            field.value = '';
            q('.notice').textContent = 'メモを記録しました。';
        };
        function record(type, text = '') {
            if (ended) return;
            const end = type === 'correct' || type === 'quit';
            if (end && events.length < 199) note();
            const full = events.length >= 200 && !end;
            const event = { type: full ? 'quit' : type, ms: elapsed(), text };
            events.push(event);
            if (!full && !end) return;
            ended = true;
            q('.notes').hidden = true;
            q('.exercise').inert = true;
            if (event.type === 'quit') q('.exercise').hidden = true;
            const rating = (key, title) => '<label>' + title + '<select class="' + key +
                '"><option value="">未回答</option>' + [1,2,3,4,5].map((i) => '<option>' + i + '</option>').join('') + '</select></label>';
            q('.review').innerHTML = '<h3>' + (full ? '記録上限で終了しました' : event.type === 'correct' ? '試遊完了' : '途中終了') +
                '　' + Math.round(event.ms / 1000) + '秒</h3>' +
                rating('difficulty', '体感難度　1 やさしい ～ 5 難しい') +
                rating('clarity', '問題文の自然さ　1 不自然 ～ 5 自然') +
                '<label>迷った表現・きっかけ（任意）<textarea rows="2" maxlength="400"></textarea></label>' +
                '<details><summary>記録を確認</summary><ol></ol></details><button class="saveTrial">' +
                (onSave ? '工房に記録する' : '試遊記録 JSON を保存') + '</button><p role="status"></p>';
            const labels = { correct: '正解', quit: '途中終了', miss: '誤答', hint: 'ヒント', turn: '右へ90度', flip: '左右反転' };
            for (const e of events) {
                const li = document.createElement('li');
                const label = labels[e.type] || q('.notes option[value="' + e.type + '"]').textContent;
                li.textContent = Math.round(e.ms / 1000) + '秒　' + label + '　' + e.text;
                q('.review ol').append(li);
            }
            q('.review').scrollIntoView({ block: 'nearest' });
            const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
            q('.saveTrial').onclick = () => {
                const result = {
                    format: 'wordserial-trial/1', id, sheet: JSON.stringify([game.svg, game.hints]), events,
                    difficulty: Number(q('.difficulty').value) || null, clarity: Number(q('.clarity').value) || null,
                    feedback: q('.review textarea').value.trim(),
                };
                const msg = q('.review [role=status]');
                if (onSave) {
                    try {
                        onSave(result);
                        q('.saveTrial').disabled = true;
                        msg.textContent = '記録しました。閉じて集計を確認できます。';
                    } catch (e) { msg.textContent = e.message; }
                } else {
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(new Blob([JSON.stringify(result)], { type: 'application/json' }));
                    a.download = 'WordSerial-Trial-' + id + '.json';
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
                    msg.textContent = '保存した JSON を作問者に渡してください。';
                }
            };
        }
        draw(q('.exercise'), game, undefined, record);
        q('.note').onclick = note;
        q('.quit').onclick = () => record('quit');
    };
}

export function trialHTML(game) {
    const data = JSON.stringify(game).replaceAll('<', '\\u003c');
    return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Word Serial｜謎の試遊</title><style>body{max-width:620px;margin:auto;padding:20px;font:16px/1.65 system-ui;color:#143d38;background:#f4f8f5}svg{width:100%;height:auto}input,textarea,select,button{font:inherit;box-sizing:border-box;padding:9px;border:1px solid #bfcec8;border-radius:9px;max-width:100%;background:white;color:inherit}label{display:block;margin:10px 0}input,textarea,select{display:block;width:100%;margin-top:4px}button{background:#096353;color:white;margin:6px;cursor:pointer}.quit{background:white;color:#823c2a}.notes,.review{margin:16px 0;border-top:1px solid #c4d6cc}li{overflow-wrap:anywhere}</style><main></main>' +
        '<script>(' + mountTrial.toString() + ')(document.querySelector("main"),' + data + ',(' + play.toString() + '));</script></html>';
}
