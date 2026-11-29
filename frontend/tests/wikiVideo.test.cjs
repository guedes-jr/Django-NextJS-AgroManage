const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const exportsForTest = {};
const source = fs.readFileSync(path.join(__dirname, '../src/lib/wikiVideo.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exportsForTest, URL });
const { parseWikiVideo, wikiVideoUrl, isWikiVideo } = exportsForTest;

test('accepts supported video links and creates fixed provider URLs', () => {
  for (const url of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ']) {
    const video = parseWikiVideo(url, 'Apresentação');
    assert.equal(wikiVideoUrl(video), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  }
  assert.equal(wikiVideoUrl(parseWikiVideo('https://vimeo.com/123456', 'Tutorial')), 'https://player.vimeo.com/video/123456');
});

test('rejects spoofed domains, unsupported URLs and missing titles', () => {
  for (const url of ['https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://vimeo.com/123456?h=private', 'https://youtube.com/watch?v=bad', 'https://user@youtube.com/watch?v=dQw4w9WgXcQ']) {
    assert.equal(parseWikiVideo(url, 'Vídeo'), null);
  }
  assert.equal(parseWikiVideo('https://youtu.be/dQw4w9WgXcQ', ' '), null);
  assert.equal(isWikiVideo({ provider: 'youtube', videoId: 'invalid', title: 'Vídeo' }), false);
});
