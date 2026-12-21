import { seriesExample, parseSeries, inspectSeries, auditCans } from './series.js';
import { esc } from './sheet.js';
import { pointTo } from './guide.js';

export function seriesPanel({p,$,go,safe}) {
    const root = $('#seriesCheck');
    let s = p.series ?? seriesExample();
    function draw() {
        const {labels,rows} = parseSeries(s);
        root.innerHTML = '<summary>連作を検査する　2問目の答えが先に分かってしまうとき</summary>'+
            '<p>一つの候補表を使って2問作ります。例では「丸」を見せると色が赤に決まり、「星」を追加すると動物がねこに決まります。動物の印を「第1問」に変えると、答えが早く分かることを確認できます。</p>' +
            '<div class="hstack"><button id="wordsSeries">色と動物の例</button><button id="canSeries">三つの缶の例</button></div>' +
            '<details><summary>候補表を編集　'+esc(s.version)+'　'+ rows.length +'行</summary>' +
            '<p class="sub">見出しを除いて上から1行目、2行目と数えます。1列目が第1問の答え、2列目が第2問の答え、残りが手がかりです。見出しは1行目に入れます。編集後は「表を反映」を押してください。</p>'+
            '<label>資料名と版<input id="seriesVersion" maxlength="64" value="'+esc(s.version)+'"></label>'+
            '<label>候補表<textarea id="seriesText" rows="6" maxlength="24000">'+esc(s.text)+'</textarea></label>'+
            '<button id="setSeries">表を反映</button></details>'+
            '<label>作者が正解にする行<select id="historyChoice">'+rows.map((r,i)=>'<option value="'+i+'" '+(s.index===i?'selected':'')+'>'+
                (i+1)+'　'+esc(r.join('・'))+'</option>').join('')+'</select></label>'+
            '<p class="sub">この行のどの手がかりをいつ見せるか選びます。見せた情報は第2問でも使えます。</p>'+
            '<div class="inverse-grid">'+s.times.map((t,i)=>'<label>'+esc(labels[i+2])+'「'+esc(rows[s.index][i+2])+'」<select data-time="'+i+'">'+
                ['見せない','第1問','第2問'].map((v,j)=>'<option value="'+j+'" '+(t===j?'selected':'')+'>'+v+'</option>').join('')+'</select></label>').join('')+'</div>'+
            '<label><input type="checkbox" id="carry" '+(s.carry?'checked':'')+'>第1問で確定した答えを第2問の手がかりにも加える</label>' +
            '<div role="status" id="seriesReport"></div><details><summary>三つの缶のルールと全件検査</summary>'+
            '<p>1〜3番の缶に本物が1つ。空の缶を1つ開けます。残り2缶の写真を千帆が矢印ごとに用意します。独立なら両方とも小さい番号、共謀実行なら → に外れ、← に本物。裏切りと先読みでは → に本物、← に外れを置きます。裏切りは約束を破り、先読みは少年の変更を見越して約束どおりに動きます。</p>'+
            '<p>律は少年が写真どおり選ぶなら →、反対なら ← を送ります。中継で反転する場合があり、届いた向きの写真を見せます。少年は最初の読み方を保つか、逆に変えて缶を選びます。</p>'+
            '<button id="auditCans">9件の記録で全192通りを検査</button><p id="canTotals"></p></details>';
        const change = next => { s = p.series = next; draw(); };
        const use = k => {
            if (!p.series || confirm('連作の候補表と公開する時点を作例で置き換えますか？')) change(seriesExample(k));
        };
        $('#wordsSeries').onclick = ()=>use('words');
        $('#canSeries').onclick = ()=>use('cans');
        $('#auditCans').onclick = ()=>{
            const r = auditCans();
            $('#canTotals').textContent = '本物の番号が決まるのは'+r.unique[0]+'件、方針まで決まるのは'+r.unique[1]+'件。残る'+(r.total-r.unique[1])+'件では裏切りと先読みが同じ記録を残します。';
        };
        $('#setSeries').onclick = safe(()=>{
            const next = {...s,text:$('#seriesText').value,version:$('#seriesVersion').value};
            const parsed = parseSeries(next);
            next.index = Math.min(s.index,parsed.rows.length-1);
            next.times = parsed.labels.slice(2).map((_,i)=>s.times[i] ?? 0);
            change(next);
        });
        function update() {
            const {stages,first} = inspectSeries(s);
            $('#seriesReport').innerHTML = stages.map(r=>'<p><b>第'+r.stage+'問の時点　'+r.paths+'通り</b>　'+
                r.answers.map((v,i)=>esc(labels[i])+' は '+esc(v.slice(0,8).join(' ／ '))+(v.length>8?' ほか':'')+'（'+v.length+'候補）').join('　')+
                (r.answers[1].length > 1 ? '　異なる例は表の'+r.alternatives.map(i=>i+1).join('行目と')+'行目。':'')+
                ' <button data-stage="'+r.stage+'">第'+r.stage+'問をノード設計に展開</button></p>').join('')+
                '<div class="field-example">'+(stages[0].answers[0].length!==1?'第1問の答えが複数残ります。':'')+
                (first===1?'第1問の時点で第2問の答えまで確定します。手がかりを後に回してください。':
                    first===2?'第2問で初めて第2問の答えが決まります。':'第2問でも答えが複数残ります。区別できる手がかりが必要です。')+'</div>';
            for (const btn of root.querySelectorAll('[data-stage]')) btn.onclick = ()=>{
                if (p.nodes.length && !confirm('今のノード設計をこの問で置き換えますか？')) return;
                p.series = s;
                Object.assign(p,stages[+btn.dataset.stage-1].draft);
                go('graph');
                $('#invert').click();
                pointTo($('#design'));
            };
        }
        $('#historyChoice').onchange = e=>change({...s,index:+e.target.value});
        $('#carry').onchange = e=>{s.carry=e.target.checked;p.series=s;update();};
        for (const el of root.querySelectorAll('[data-time]')) el.onchange = ()=>{
            s.times[+el.dataset.time]=+el.value;
            p.series=s;
            update();
        };
        update();
    }
    draw();
}
