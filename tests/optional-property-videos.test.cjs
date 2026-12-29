
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function harness(duration = 30, unreadable = false) {
  const filename = path.resolve(
    __dirname,
    '../src/lib/verificationMedia.ts'
  );

  const compiled = ts.transpileModule(
    fs.readFileSync(filename, 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022
      }
    }
  ).outputText;

  const module = { exports: {} };

  const document = {
    createElement() {
      return {
        duration,
        removeAttribute() {},
        load() {},
        set src(value) {
          queueMicrotask(() => {
            if (unreadable) {
              this.onerror?.();
            } else {
              this.onloadedmetadata?.();
            }
          });
        }
      };
    }
  };

  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    document,
    URL: {
      createObjectURL: () => 'blob:test',
      revokeObjectURL() {}
    },
    window: { setTimeout, clearTimeout },
    Error
  });

  return module.exports.validateVerificationMedia;
}

const photo = {
  type: 'image/jpeg',
  size: 1000
};

const video = {
  type: 'video/mp4',
  size: 1000
};

const photos = [photo, null, null];
const noVideos = [null, null, null];

test('new property accepts zero videos', async () => {
  await harness()(photos, noVideos, {}, true);
});

test('new property accepts one video', async () => {
  await harness()(
    photos,
    [video, null, null],
    {},
    true
  );
});

test('new property accepts two videos', async () => {
  await harness()(
    photos,
    [video, video, null],
    {},
    true
  );
});

test('new property accepts three videos', async () => {
  await harness()(
    photos,
    [video, video, video],
    {},
    true
  );
});

test('new property still requires a photo', async () => {
  await assert.rejects(
    () => harness()(
      [null, null, null],
      noVideos,
      {},
      true
    ),
    /at least one property photo/
  );
});

test('changing photos does not require videos', async () => {
  await harness()(photos, noVideos, {}, false);
});

test('existing videos remain valid without replacements', async () => {
  await harness()(
    photos,
    noVideos,
    { video1: 'existing-video' },
    false
  );
});

test('invalid video formats are rejected', async () => {
  await assert.rejects(
    () => harness()(
      photos,
      [{type:'application/pdf'}, null, null],
      {},
      true
    ),
    /MP4 or WebM/
  );
});

test('videos over 90 seconds are rejected', async () => {
  await assert.rejects(
    () => harness(91)(
      photos,
      [video, null, null],
      {},
      true
    ),
    /90 seconds/
  );
});

test('90-second video is accepted', async () => {
  await harness(90)(
    photos,
    [video, null, null],
    {},
    true
  );
});

test('unreadable videos are rejected', async () => {
  await assert.rejects(
    () => harness(30, true)(
      photos,
      [video, null, null],
      {},
      true
    ),
    /Cannot read this video/
  );
});
