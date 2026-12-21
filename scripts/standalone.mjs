// Run from the repository root with esbuild installed as a development tool.
// Does not publish, modify the Pages site or redistribute the dictionary corpus.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const read = (path) => readFile(path, 'utf8');
async function bundle(file, plugins = []) {
    const b = await build({
        entryPoints: [file],
        bundle: true,
        format: 'esm',
        target: 'es2022',
        charset: 'utf8',
        write: false,
        plugins,
        legalComments: 'none',
    });
    return b.outputFiles[0].text;
}
const workshop = await bundle('assets/js/studio/worker.js');
const kana = await read('assets/js/workers/hiragana-worker.js');
const blob = (s) => 'URL.createObjectURL(new Blob([' + JSON.stringify(s) + "],{type:'text/javascript'}))";
const demo = [
    [
        'たまご',
        'はたけ',
        'あした',
        'まご',
        'はけ',
        'あし',
        'ほうこ',
        'つくる',
        'ふたば',
        'わたし',
        'ほのお',
        'うさぎ',
    ],
    [
        'こたつ',
        'たぬき',
        'つきみ',
        'こねこ',
        'ねずみ',
        'こけし',
        'きつね',
        'みずき',
        'たから',
        'らくだ',
        'すだち',
        'からす',
    ],
];
const code = await bundle('assets/js/app.js', [
    {
        name: 'portable',
        setup(b) {
            b.onLoad({ filter: /[/]studio[/]worker-client[.]js$/ }, () => ({
                contents:
                    'const embeddedWorker=' +
                    blob(workshop) +
                    '; export function createSearchWorker(){return new Worker(embeddedWorker)}',
            }));
            b.onLoad({ filter: /hiragana-worker-client[.]js$/ }, async ({ path }) => ({
                contents: (await read(path)).replace(
                    "new URL('../workers/hiragana-worker.js', import.meta.url)",
                    () => blob(kana),
                ),
            }));
            b.onLoad({ filter: /file-loader[.]js$/ }, async ({ path }) => ({
                contents:
                    (await read(path))
                        .replace('export async function listJsonFiles()', 'async function serverFiles()')
                        .replace(
                            'export async function fetchJson(filename)',
                            'async function serverFetch(filename)',
                        ) +
                    '\nconst demos=' +
                    JSON.stringify(demo) +
                    '; export async function listJsonFiles(){return ["作例・消えた位置.json","作例・正方形.json"]} export async function fetchJson(filename){return {words:demos[filename.includes("正方形")?1:0]}}',
            }));
        },
    },
]);
let html = await read('index.html');
for (const css of ['style', 'studio']) {
    const text = await read('assets/css/' + css + '.css');
    html = html.replace(
        '<link rel="stylesheet" href="assets/css/' + css + '.css">',
        () => '<style>' + text + '</style>',
    );
}
html = html
    .replace('収録辞書', '単体版の作例（辞書はファイルから追加）')
    .replace(
        '<script src="assets/js/app.js" type="module"></script>',
        () =>
            '<script type="module">\nif(!location.hash) history.replaceState(null,"","#studio");\n' +
            code.replace(/<\/script/gi, '<\\/script') +
            '\n</script>',
    );
await mkdir('dist', { recursive: true });
await writeFile('dist/WordSerial-Workshop.html', html);
if (process.argv.includes('--inverse')) {
    const demo = html.replace('<html ', '<html data-example="inverse" ');
    if (demo === html) throw Error('html element missing');
    await writeFile('dist/WordSerial-Inverse.html', demo);
}
if (process.argv.includes('--nodes')) {
    const demo = html.replace('<html ', '<html data-example="nodes" ');
    if (demo === html) throw Error('html element missing');
    await writeFile('dist/WordSerial-Nodes.html', demo);
}
if (process.argv.includes('--reasoning')) {
    const demo = html.replace('<html ', '<html data-example="reasoning" ');
    if (demo === html) throw Error('html element missing');
    await writeFile('dist/WordSerial-Reasoning.html', demo);
}
