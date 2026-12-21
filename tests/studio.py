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
    click('#inspect')
    click('[data-clue="0"]')
    text('.paths','こたつ')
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
        if k=='window':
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
