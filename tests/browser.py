"""Run with Playwright, Chromium and Python 3."""
import json
import os
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

http = ThreadingHTTPServer(('127.0.0.1',0), partial(Quiet,directory=str(root)))
Thread(target=http.serve_forever,daemon=True).start()
url = 'http://127.0.0.1:'+str(http.server_port)+'/'
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    for width in [320,375,820,1280]:
        page=b.new_page(viewport={'width':width,'height':780},has_touch=True,device_scale_factor=2)
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.set_default_timeout(3500)
        page.goto(url+'#controls')
        page.wait_for_selector('#btnLoad:enabled')
        click, fill, select = page.click, page.fill, page.select_option
        def add(name, words):
            fill('#bagNameInput', name)
            fill('#pasteArea', words)
            click('#btnMakeBagFromText')
        def result(text):
            page.wait_for_function("""text => document.querySelector('.bag-card:last-child textarea')?.value === text
                                   && !document.querySelector('.sidebar').inert""", arg=text)
        def fits():
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        fits()
        add('A <em>名前</em>', 'アオ\n星空\n星空\n夕空')
        assert page.locator('.bag-title em').count() == 0
        result('アオ\n星空\n夕空')
        add('B','星空\n夜空')
        click('[data-tab=operations]')
        assert page.input_value('#selSrcUnionA') != page.input_value('#selSrcUnionB')
        for value in page.locator('#operation option').evaluate_all('opts=>opts.map(o=>o.value)'):
            select('#operation',value)
            fits()
        select('#operation','selSrcUnionA')
        click('#btnSymDiff')
        result('アオ\n夕空\n夜空')
        click('#btnUndo')
        assert page.locator('.bag-card').count()==2
        click('#btnRedo')
        page.locator('.bag-card').last.locator('summary').click()
        result('アオ\n夕空\n夜空')
        select('#operation','selSrcFormat')
        select('#selSrcFormat','3')
        click('#btnSortDesc')
        result('夕空\n夜空\nアオ')
        root_card=page.locator('.bag-card').first
        if not root_card.evaluate('e=>e.open'):
            root_card.locator('summary').click()
        root_card.locator('[data-k=edit]').click()
        root_card.locator('textarea').fill('青空\n星空')
        for _ in range(2):
            root_card.locator('summary').click()
        assert root_card.locator('textarea').input_value()=='青空\n星空'
        root_card.locator('[data-k=apply]').click()
        click('#btnApplyAll')
        result('夜空\n青空')
        assert page.locator('.bag-card').count()==4
        click('#btnUndo')
        result('夕空\n夜空\nアオ')
        click('#btnRedo')
        result('夜空\n青空')
        select('#operation','selSrcRegex')
        fill('#regexPattern','[')
        click('#btnRegex')
        page.wait_for_selector('#notice.error')
        assert page.locator('.bag-card').count()==4
        select('#operation','selSrcAdv')
        select('#selSrcAdv','4')
        select('#selPreset','kanji')
        click('#btnPreset')
        page.wait_for_selector('.bag-card:nth-child(5)')
        select('#operation','selSrcDel')
        fill('#delChars','空')
        click('#btnDel')
        result('夜\n青')
        fits()
        click('[data-tab=export]')
        with page.expect_download() as saved:
            click('[data-format=json]')
        path=saved.value.path()
        data=json.loads(path.read_text())
        assert data['items']==['夜','青']
        click('[data-tab=import]')
        with page.expect_file_chooser() as chosen:
            click('#btnFileSelect')
        chosen.value.set_files({'name':'list.json','mimeType':'application/json','buffer':path.read_bytes()})
        page.wait_for_selector('.bag-card:nth-child(7)')
        result('夜\n青')
        assert data['name'] in page.locator('.bag-title').last.inner_text()
        select('#selFile','kuromoji_その他_2.json')
        assert page.locator('.bag-card').count()==7
        click('#btnLoad')
        result('よ\nァ')
        fits()
        print(width, 'import, operations, replay, undo/redo, export and reload OK', flush=True)
        page.close()
    b.close()
http.shutdown()
assert not errors,errors
