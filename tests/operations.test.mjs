import test from 'node:test';
import assert from 'node:assert/strict';
import { REG } from '../assets/js/domain/models/registry.js';
import { Bag } from '../assets/js/domain/models/bag.js';
import { execute, reapplySeries } from '../assets/js/domain/ops/runner.js';
import { toCsv, parseBagData } from '../assets/js/infra/file-loader.js';
import { initHistory, captureState, undo, redo } from '../assets/js/store/history.js';

const input = (name, items) => REG.add(new Bag(name, items));
const run = (op, sources, args = [], normalize = [], hooks = {}) =>
    execute({ op, sources, args, normalize }, hooks);

test('saved JSON, WordNet entries, plain arrays and malformed input', () => {
    assert.deepEqual(parseBagData('{"name":"空","items":["空","雲"]}'), {name:'空',words:['空','雲'],saved:true});
    assert.deepEqual(parseBagData('[{"lemmas":["空","雲"]}]').words,['空','雲']);
    assert.deepEqual(parseBagData('["空","雲"]').words,['空','雲']);
    for (const input of ['{}', '{"items":[2]}','[{"other":5}]']) assert.throws(() => parseBagData(input));
    assert.equal(toCsv(['a,b','x"y']), '"a,b"\r\n"x""y"');
});
test('set outputs include both sides in source order', async () => {
    const ids = [input('A',['z','a']), input('B',['a','b'])];
    for (const [op, expected] of Object.entries({
        union:'zab', difference:'z', intersection:'a', symmetric_difference:'zb', filter_in:'a'
    })) assert.deepEqual([...(await run(op,ids)).items], [...expected]);
});
test('kana preprocessing applies to each selected input without modifying sources', async () => {
    const a = input('A',['ネコ','イヌ']), b = input('B',['いぬ']);
    assert.deepEqual([...(await run('intersection',[a,b],[],[true,true])).items],['いぬ']);
    assert.deepEqual([...(await run('delete_chars',[a],['ネ',true],[true])).items],['こ','いぬ']);
    assert.deepEqual([...REG.get(a).items],['ネコ','イヌ']);
});
test('zero distance and supplementary-plane text', async () => {
    const a = input('A',['𠮷野','吉野','吉野家']);
    for (const [op,args,result] of [
        ['filter_similarity',['吉野',0],['吉野']], ['filter_length',[2,2],['𠮷野','吉野']],
        ['ngrams',[2],['𠮷野','吉野','野家']], ['filter_char_at',[1,'野'],['𠮷野','吉野','吉野家']]
    ]) assert.deepEqual([...(await run(op,[a],args)).items],result);
});
test('replay resolves both inputs independent of display order, failure leaves prior results intact', async () => {
    REG.restore([]);
    const a = input('A',['aa']), b = input('B',['bb']);
    const upper = await run('to_upper',[a]);
    const pair = await run('cartesian',[upper.id,b],[':',10]);
    REG.moveRelative(pair.id,a,true);
    REG.get(a).items = new Set(['cc']);
    assert.equal(await reapplySeries(),2);
    assert.deepEqual([...pair.items],['CC:bb']);
    REG.get(a).items = new Set(['dd']);
    REG.remove(b);
    await assert.rejects(reapplySeries());
    assert.deepEqual([...upper.items],['CC']);
    assert.deepEqual([...pair.items],['CC:bb']);
});
test('asynchronous history never restores an unfinished operation or a failed result',async()=>{
    REG.restore([]);
    initHistory();
    const a = input('A',['aa','bb']);
    captureState();
    const output = await run('to_upper',[a],[],[],{batchSize:1,yielder:async()=>{
        assert.equal(REG.serialize().bags.length,1);
    }});
    captureState();
    undo();
    assert.equal(REG.get(output.id),undefined);
    redo();
    assert.equal(REG.get(output.id).status,'ready');
    assert.deepEqual([...REG.get(output.id).items],['AA','BB']);
    await assert.rejects(run('filter_regex',[a],['[',false]));
    assert.equal(REG.all().length,2);
});
