"""Check the inverse editor in both the HTTP and embedded-worker builds."""
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

root = Path(__file__).resolve().parents[1]
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(root)))
Thread(target=http.serve_forever, daemon=True).start()
urls = [f'http://127.0.0.1:{http.server_port}/#studio', (root/'dist/WordSerial-Workshop.html').as_uri()]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    for url in urls:
        page = browser.new_page(viewport={'width':1280,'height':940})
        page.set_default_timeout(8000)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.on('dialog', lambda dialog: dialog.accept())
        page.goto(url)
        def text(q, s):
            page.wait_for_function("([q,s])=>document.querySelector(q)?.innerText.includes(s)",arg=[q,s])
        def download(q):
            with page.expect_download() as event:
                page.click(q)
            return event.value.path().read_text()
        def widths():
            for w in [320,375,820,1280]:
                page.set_viewport_size({'width':w,'height':940})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
        text('.answer-bar','ほたる')
        for kind,expected in [('trace','ほたる'),('square','つきみ'),('route','あさがお'),('window','はるかぜ'),
                              ('fold','おかえり'),('sticks','2'),('sound','さくら'),('rules','かき'),('ledger','ひかり')]:
            page.select_option('#kind',kind)
            page.locator('#byNodes').check()
            text('#results','汎用ノード')
            text('.answer-bar',expected)
        # Exercise the new graph UI against both module and inline-worker builds.
        page.click('#expandGraph')
        text('#design','ひかり')
        text('#previewMode','逆算で選んだ素材案')
        assert page.locator('#flowSteps button').count()==14
        page.click('#releaseValues')
        page.fill('#graphGoal','こかげ')
        page.click('#invert')
        text('#design','こかげ')
        for name,answer in [('tide','さかな'),('lantern','あかり')]:
            page.select_option('#template',name)
            page.click('#playTemplate')
            page.fill('#try input',answer)
            page.press('#try input','Enter')
            text('#try [role=status]','正解')
            page.click('#tryTemplate form[method=dialog] button')
            page.click('#loadTemplate')
            text('#design','答えは1つ')
            text('#flowSteps .chosen',answer)
            page.click('#minGraph')
            text('#design','最小 2 枚')
            assert answer not in download('#graphSvg')
            widths()
        page.select_option('#template','tide')
        page.click('#appendTemplate')
        assert page.locator('.graph-node').count()==28
        page.select_option('#newOp','zip')
        page.click('#insertNode')
        page.select_option('[data-idx="28"] [data-field=a]','17.out')
        page.select_option('[data-idx="28"] [data-field=b]','27.out')
        page.select_option('#goalPort','28.out')
        page.fill('#graphGoal','あかりさかな')
        page.click('#minGraph')
        text('#design','最小 4 枚')
        text('#flowSteps .chosen','あかりさかな')
        page.click('[data-page=build]')
        page.fill('#cond-nodeGoal','こかげ')
        page.click('#search')
        text('.answer-bar','こかげ')
        page.click('#inspect')
        page.click('#minimum')
        text('#flash','最小 2 枚')
        page.click('[data-page=graph]')
        page.click('#graphDemo')
        text('#design','素材案　4 件')
        text('#design','答えは1つ')
        page.click('#materialize')
        text('#materialPreview','ほたるしずく')
        page.click('#minGraph')
        text('#design','最小 2 枚')
        widths()
        if os.getenv('INVERSE_SCREEN'):
            page.screenshot(path=os.environ['INVERSE_SCREEN'])
        q=json.loads(download('#graphJson'))['puzzle']
        assert len(q['clues'])==2 and 'ほし' not in json.dumps(q,ensure_ascii=False)
        assert 'ほし' not in download('#graphSvg')
        game=browser.new_page()
        game.set_content(download('#graphHtml'))
        game.fill('input','ほし')
        game.press('input','Enter')
        assert '正解' in game.inner_text('[role=status]')
        game.close()
        page.click('#evidence summary')
        page.uncheck('#evidence input[value="3.out"]')
        page.click('#invert')
        text('#design','4 通りの答え')
        assert page.is_disabled('#graphHtml')
        widths()
        page.select_option('#witness',index=1)
        text('#design','素材案　4 件')
        page.click('.file-menu summary')
        project=json.loads(download('#saveWork'))
        assert project['inverse']['index']==1 and project['inverse']['clues']==['4.out'],project['inverse']
        assert project['draft']['nodeGoal']=='こかげ'
        page.fill('#graphGoal','むり')
        assert not page.locator('#graphHtml').count()
        page.click('#invert')
        text('#design','素材がありません')
        page.click('.file-menu summary')
        with page.expect_file_chooser() as event:
            page.click('#openWork')
        event.value.set_files({'name':'graph.json','mimeType':'application/json','buffer':json.dumps(project).encode()})
        text('.answer-bar','こかげ')
        page.click('[data-page=graph]')
        page.click('#invert')
        text('#design','素材案　4 件')
        assert page.input_value('#witness')=='1'
        page.fill('[data-idx="0"] textarea','ほたる\nほのお')
        assert not page.locator('#graphJson').count()
        page.select_option('[data-idx="0"] [data-field=mode]','fixed')
        page.click('#invert')
        text('#design','行数')
        assert not errors,errors
        print(url.split(':')[0], '9 presets, graph, public projection, clue minimum, counterexamples, game, save and reload OK')
        page.close()
    for demo in [urls[0].replace('#studio','?example=inverse#studio'), (root/'dist/WordSerial-Inverse.html').as_uri()]:
        page = browser.new_page()
        page.set_default_timeout(8000)
        page.goto(demo)
        text('#design','素材案　4 件')
        text('#design','ほし')
        page.click('[data-page=build]')
        text('#results','汎用ノード')
        page.close()
    browser.close()
http.shutdown()
