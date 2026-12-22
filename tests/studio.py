"""End-to-end tests against the static app; no CDN, build step or live site needed."""
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

root = Path(__file__).resolve().parents[1]
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(root)))
Thread(target=http.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{http.server_port}/'
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport={'width':1280,'height':840})
    page.set_default_timeout(5000)
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('dialog',lambda dialog:dialog.accept())
    def click(q):
        page.click(q)
    def text(q, phrase):
        page.wait_for_function("([q,s])=>document.querySelector(q)?.innerText.includes(s)",arg=[q,phrase])
    def check_help():
        summary = page.inner_text('#kindHelp')
        assert summary.index('用意') < summary.index('決めて') < summary.index('作成します')
        assert page.inner_text('.format-usage summary') == '操作方法'
        assert page.inner_text('.format-example summary') == '作問のメカニズム'
        click('.format-usage summary')
        assert page.locator('.format-usage li b').all_inner_texts() == ['用意する','決める','作成する']
        assert '「候補を探す」ボタン' in page.inner_text('.format-usage')
        assert 'ほうこ' not in page.inner_text('.format-usage')
        click('.format-usage summary')
        click('.format-example summary')
        assert '工房は' in page.inner_text('.format-example')
        assert not page.locator('.format-example :is(button,select,input,textarea)').count()
        if page.input_value('#kind')=='trace':
            for word in ['ほたる','ほうこ','ふたば','つくる','こたつ']:
                assert word in page.inner_text('.format-example')
        click('.format-example summary')
    def download(q):
        with page.expect_download() as saved:
            click(q)
        return saved.value.path().read_text()
    if os.getenv('STANDALONE'):
        page.goto((root/'dist/WordSerial-Workshop.html').as_uri())
    else:
        page.goto(url)
    page.wait_for_selector('#studio-nav [data-page=build][aria-pressed=true]')
    assert page.is_hidden('.app') and not page.url.endswith('#studio')
    text('.answer-bar','ほたる')
    # First-time users should find the controls themselves, in reading order.
    assert page.get_by_role('combobox',name='仕掛けを選ぶ',exact=True).count()==1
    panel = page.get_by_role('region',name='作問候補',exact=True)
    assert panel.get_by_role('button',name='別解・手がかりを検査',exact=True).count()==1
    assert page.get_by_role('button',name='候補を探す',exact=True).count()==1
    assert not page.locator('#workGuide [data-locate]').count()
    assert '検査ボタン' not in page.inner_text('#candidatePanel')
    assert page.is_visible('#modelInfo') and not page.locator('.format-example[open]').count()
    text('#modelInfo','Lv.1–6・11・19')
    text('#candidateScore','/ 8 点')
    check_help()
    page.evaluate('scrollTo(0,0)')
    for w in [1280,1046,820,768,390,375,320]:
        page.set_viewport_size({'width':w,'height':800})
        assert page.evaluate("""() => {
            const boxes = ['#cond-seeds','#cond-pool','.from-bank','#cond-key','#cond-target']
                .map(q=>document.querySelector(q).getBoundingClientRect())
            return boxes.every((box,i)=>!i || boxes[i-1].bottom <= box.top)
        }"""),w
        assert page.evaluate("""() => {
            const rect = q => document.querySelector(q).getBoundingClientRect()
            const kind = rect('#kind'), panel = rect('#candidatePanel')
            const model = rect('#modelInfo'), score = rect('#candidateScore'), report = rect('#openReasoning')
            const answer = rect('.answer-bar'), inspect = rect('#inspect'), search = rect('#search')
            const ordered = innerWidth > 800 ? kind.right <= panel.left : kind.bottom <= panel.top
            return ordered && kind.top >= 0 && panel.bottom <= search.top && search.bottom <= innerHeight
                && kind.bottom <= model.top && model.top < kind.bottom + 18 && model.bottom <= innerHeight
                && score.top >= inspect.bottom && score.bottom <= panel.bottom && report.bottom <= panel.bottom
                && inspect.top >= panel.top && inspect.bottom <= panel.bottom
                && inspect.top <= answer.bottom + 16 && document.documentElement.scrollWidth <= innerWidth
        }"""), w
    for width in [1046,375]:
        page.set_viewport_size({'width':width,'height':800})
        score = page.inner_text('#candidateScore')
        click('#openReasoning')
        text('#reportScore',score)
        assert page.evaluate("document.activeElement.id === 'reasoning'")
        assert 0 <= page.locator('#reasoning').bounding_box()['y'] < 40
        click('#backToCandidate')
        text('#candidateScore',score)
        click('#workGuide summary')
        text('#guideModel','Lv.1–6・11・19')
        click('#guideReady [data-focus="#reasoning"]')
        text('#reportScore',score)
        click('#backToCandidate')
        for target in ['#words','#template','#paper','#cluePanel','#kind','.file-menu summary']:
            click('#workGuide summary')
            click(f'#workGuide [data-focus="{target}"]')
            assert page.evaluate('s=>document.activeElement===document.querySelector(s)',target),target
            assert 0 <= page.locator(target).bounding_box()['y'] < 800
        assert page.is_visible('#saveLocal')
        click('.file-menu summary')
    page.set_viewport_size({'width':375,'height':800})
    click('.format-usage summary')
    for name in ['cond-seeds','cond-pool']:
        click(f'.format-usage [data-locate="{name}"]')
        assert page.evaluate('document.activeElement.id')==name
    click('.format-usage summary')
    click('#candidateHelp [data-locate=results]')
    assert 0 <= page.locator('#results h2').first.bounding_box()['y'] < 100
    click('.word-source [data-word="ほうこ"]')
    assert page.evaluate("""() => {
        const el = document.activeElement
        return el.id === 'cond-pool' && el.value.slice(el.selectionStart,el.selectionEnd) === 'ほうこ'
    }""")
    page.fill('#cond-other','')
    assert page.is_disabled('#inspect') and not page.locator('.answer-bar').count()
    assert not page.locator('#candidateScore, #openReasoning').count()
    click('#workGuide summary')
    assert page.is_hidden('#guideReady') and page.is_visible('#guidePending')
    click('#guidePending button')
    assert not page.locator('#issue').count()
    click('#search')
    text('.answer-bar','ほたる')
    assert page.is_enabled('#inspect') and page.locator('#inspect').bounding_box()['y'] >= 0
    page.fill('#cond-target','')
    click('#search')
    page.wait_for_selector('#flash.bad')
    assert page.is_disabled('#inspect') and not page.locator('#results .trace-board').count()
    page.fill('#cond-target','ほたる')
    assert page.is_hidden('#flash')
    click('#resetKind')
    text('.answer-bar','ほたる')
    assert page.input_value('#cond-other')=='こたつ'
    page.set_viewport_size({'width':1280,'height':840})
    print('Workshop control order, placement, source selection and candidate refresh OK',flush=True)
    click('#studio-nav a[href="#controls"]')
    page.wait_for_selector('.app')
    page.fill('#pasteArea','テスト')
    page.go_back()
    page.wait_for_selector('#studio:visible')
    page.go_forward()
    page.wait_for_selector('.app')
    assert page.input_value('#pasteArea') == 'テスト'
    click('.to-studio')
    page.wait_for_selector('#studio:visible')
    assert page.url.endswith('#studio')
    text('#results','こたつ')
    click('#next')
    text('.trace-board','わ')
    click('#openReasoning')
    assert page.input_value('#candidate')=='2'
    click('#backToCandidate')
    assert page.input_value('#candidate')=='2'
    click('#inspect')
    assert page.input_value('#candidate')=='2'
    assert page.locator('#studio-nav [data-page=check]').get_attribute('aria-pressed')=='true'
    click('[data-clue="0"]')
    text('.paths','こたつ')
    text('#reportScore','保留')
    click('#backToCandidate')
    text('#candidateScore','保留')
    click('#inspect')
    click('#toPlay')
    assert page.is_disabled('#htmlOut')
    click('#backCheck')
    click('#all')
    click('#toPlay')
    page.fill('#cond-next','た')
    page.fill('#cond-title','帰り道 <script>bad()</script>')
    text('#second','ほる')
    for q in ['#publicOut','#svgOut']:
        out=download(q)
        assert 'ほたる' not in out and '<script>' not in (json.loads(out)['svg'] if q=='#publicOut' else out)
    data=json.loads(download('#gameOut'))
    assert data['answers']==[['ほたる'],['ほる']]
    html=download('#htmlOut')
    other=browser.new_page()
    other.set_default_timeout(4000)
    other.on('pageerror',lambda e:errors.append(str(e)))
    other.set_content(html)
    other.click('[type=button]')
    assert other.inner_text('.hint')
    for word,msg in [('こたつ','もう一度'),('ほたる','第1問'),('ほる','解答 3 回')]:
        other.fill('input',word)
        other.press('input','Enter')
        assert msg in other.inner_text('[role=status]')
    other.close()
    click('.file-menu summary')
    project=download('#saveWork')
    assert json.loads(project)['chosen']==1
    click('.file-menu summary')
    click('#saveLocal')
    text('#flash','端末に保存')
    for name in ['bank','graph','check','play','build']:
        click('[data-page='+name+']')
        for w in [320,375,820,1280]:
            page.set_viewport_size({'width':w,'height':800})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(w,name)
    click('#toGraph')
    text('.canvas','ほたる')
    page.locator('[data-idx="3"] textarea').fill('右')
    text('[data-idx="4"] .outputs','こたつ')
    click('[data-page=build]')
    for k,answer in [('window','はるかぜ'),('square','つきみ'),('fold','おかえり'),
                     ('route','あさがお'),('ledger','ひかり'),('sound','さくら'),
                     ('sticks','2'),('rules','かたたき')]:
        page.select_option('#kind',k)
        page.wait_for_selector('.answer-bar')
        print(k,page.inner_text('.answer-bar'),flush=True)
        text('.answer-bar',answer)
        check_help()
        if k=='window':
            text('#modelInfo','Lv.12・13・23')
            click('#workGuide summary')
            text('#guideModel','四季の回転窓')
            click('#workGuide summary')
            text('.pager','896')
            click('#inspect')
            click('[data-clue="0"]')
            text('.paths','はるかぜ')
            assert page.locator('[data-path]').count()==2
            click('[data-page=build]')
        if k=='rules':
            click('[data-testword="0,1"]')
            text('.answer-bar','かき')
        click('#issue')
        assert '<svg' in download('#svgOut')
        click('[data-page=build]')
    click('.file-menu summary')
    click('#openLocal')
    text('.trace-board','わ')
    click('#issue')
    text('#second','ほる')
    click('#pin')
    click('[data-page=build]')
    page.select_option('#kind','window')
    click('#issue')
    click('#test')
    page.click('#try button:has-text("右へ90度")')
    page.click('#try button:has-text("左右に返す")')
    click('#pin')
    click('#compose')
    text('#combined','ほは')
    sequence=download('#chainOut')
    series=browser.new_page()
    series.on('pageerror',lambda e:errors.append(str(e)))
    series.set_default_timeout(4000)
    series.set_content(sequence)
    for a in ('ほたる','はるかぜ','ほは'):
        series.fill('input',a)
        series.press('input','Enter')
        if a!='ほは':series.get_by_text('次へ',exact=True).click()
    assert '全問正解' in series.inner_text('body')
    series.close()
    click('.file-menu summary')
    with page.expect_file_chooser() as event:
        click('#openWork')
    event.value.set_files({'name':'sample.json','mimeType':'application/json','buffer':project.encode()})
    text('.answer-bar','ほたる')
    click('#studio-nav a')
    page.fill('#pasteArea','けいと\nいけと\nいとけ\nけけ\nけいと')
    click('#btnMakeBagFromText')
    click('[data-tab=operations]')
    page.select_option('#operation','selSrcDel')
    page.fill('#delChars','け')
    click('#btnDel')
    page.locator('.bag-card').last.locator('[data-k=studio]').click()
    text('#recordCount','5 件')
    text('.records','3')
    text('.records','∅')
    page.set_input_files('#bankFile',{'name':'word.json','mimeType':'application/json','buffer':json.dumps([{'lemmas':['夜','夜間'],'glosses':['日没のあと'],'id':'id1'}]).encode()})
    text('.records','日没のあと')
    page.fill('#needle','日没')
    text('#hits','1 件')
    click('#filterList')
    text('#bagsArea','検索結果')
    assert not errors,errors
    print('Workshop, 9 generators, projections, verification, offline game, both saves, source bridge OK')
    browser.close()
http.shutdown()
