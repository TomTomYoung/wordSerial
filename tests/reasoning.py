"""Run the real offline workshop and the separate handout, with no network."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    context = browser.new_context(offline=True)
    errors = []
    context.on('page', lambda page: page.on('pageerror', lambda e: errors.append(str(e))))
    context.set_default_timeout(7000)
    p = context.new_page()
    p.on('dialog', lambda d: d.accept())
    p.goto((root / 'dist/WordSerial-Reasoning.html').as_uri())

    def get(page, selector, name):
        with page.expect_download() as ev:
            page.click(selector)
        dest = Path(tmp) / name
        ev.value.save_as(dest)
        return dest

    def widths():
        for w in [320, 375, 820, 1280]:
            p.set_viewport_size({'width': w, 'height': 900})
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), w

    expect(p.locator('.replay')).to_contain_text('ほうこ → ほ')
    expect(p.locator('.trial-results')).to_contain_text('未実測')
    p.click('#toReasoning')
    p.locator('.evidence summary').first.click()
    widths()
    p.locator('[data-clue]').first.uncheck()
    expect(p.locator('.replay')).to_contain_text('別の答え')
    assert not p.locator('#localTrial').count()
    p.click('#all')
    report = json.loads(get(p, '#reportJson', 'report.json').read_text())
    assert report['report']['model']['answer'] == ['ほたる']
    assert 'trials' not in report and 'goal' not in report['puzzle']
    p.click('#localTrial')
    p.click('.session .start')
    p.select_option('.session .notes select', 'guess')
    p.fill('.session .notes textarea', '右から読む？')
    p.click('.session .note')
    p.click('.session .quit')
    p.click('.session .saveTrial')
    p.click('.dismiss')
    expect(p.locator('.trial-results')).to_contain_text('途中終了')
    handout = get(p, '#exportTrial', 'trial.html')
    assert '右から読む？' not in handout.read_text()
    player = context.new_page()
    player.goto(handout.as_uri())
    player.click('.start')
    player.fill('input', '記録に残さない誤答')
    player.press('input', 'Enter')
    player.click('form [type=button]')
    player.select_option('.notes select', 'rule')
    player.fill('.notes textarea', '左から消えた位置を拾う')
    player.click('.note')
    player.fill('input', 'ほたる')
    player.press('input', 'Enter')
    player.select_option('.difficulty', '4')
    player.select_option('.clarity', '3')
    player.fill('.review textarea', '<img src=x onerror=alert(1)>')
    record = get(player, '.saveTrial', 'trial.json')
    assert '記録に残さない誤答' not in record.read_text()
    assert [e['type'] for e in json.loads(record.read_text())['events']] == ['miss', 'hint', 'rule', 'correct']
    player.close()
    p.set_input_files('.trials [type=file]', record)
    expect(p.locator('.trial-results')).to_contain_text('試遊 2')
    p.locator('.trial-results details:has([data-rule="1"]) summary').click()
    assert not p.locator('.trial-results img').count()
    p.select_option('[data-rule]', '2')
    expect(p.locator('.trial-results')).to_contain_text('確認済み1件')
    p.fill('[data-interpret="1"]', '位置の図を添える')
    p.set_input_files('.trials [type=file]', record)
    expect(p.locator('.trials > [role=status]')).to_contain_text('すでに登録')
    p.click('.file-menu summary')
    project = get(p, '#saveWork', 'project.json')
    assert len(json.loads(project.read_text())['trials']) == 2
    p.set_input_files('#workFile', project)
    p.click('[data-page=check]')
    expect(p.locator('.trial-results')).to_contain_text('確認済み1件')
    expect(p.locator('[data-interpret="1"]')).to_have_value('位置の図を添える')
    p.locator('.trial-results summary').first.click()
    p.click('[data-remove-trial="0"]')
    expect(p.locator('.trial-results [data-remove-trial]')).to_have_count(1)
    p.click('[data-page=play]')
    puzzle = get(p, '#publicOut', 'public.json').read_text()
    assert '位置の図を添える' not in puzzle and 'trials' not in puzzle
    p.click('[data-page=build]')
    p.select_option('#kind', 'window')
    expect(p.locator('.answer-bar')).to_contain_text('はるかぜ')
    p.click('#inspect')
    expect(p.locator('.replay')).to_contain_text('窓の向き')
    expect(p.locator('.trial-results')).to_contain_text('未実測')
    p.set_input_files('.trials [type=file]', record)
    expect(p.locator('.trials > [role=status]')).to_contain_text('ヒントが違う')
    p.uncheck('.techniques [value=shape]')
    expect(p.locator('.replay')).to_contain_text('行き詰まり')
    p.click('#all')
    expect(p.locator('.replay')).to_contain_text('行き詰まり')
    assert not p.is_checked('.techniques [value=shape]')
    p.check('.techniques [value=shape]')
    expect(p.locator('.replay')).to_contain_text('はるかぜ')
    p.click('#localTrial')
    p.click('.session .start')
    p.click('.session button:has-text("右へ90度")')
    p.click('.session button:has-text("左右に返す")')
    p.click('.session .quit')
    expect(p.locator('.review ol')).to_contain_text('左右反転')
    p.click('.dismiss')
    p.click('[data-page=graph]')
    p.select_option('#template', 'lantern')
    p.click('#loadTemplate')
    expect(p.locator('.replay')).to_contain_text('あたかり')
    p.select_option('#compareWidth', '8')
    p.uncheck('#assume')
    p.uncheck('.techniques [value=memory]')
    expect(p.locator('.replay')).to_contain_text('行き詰まり')
    widths()
    p.fill('#graphGoal', '別の目標')
    assert p.locator('#reasoning').count() == 0
    assert not errors, errors
    browser.close()
    print('Offline workshop, trial HTML, private project, public export and graph controls passed.')
