const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const config = require('../src/config');
const UnsupportedAdapter = require('../src/adapters/unsupportedAdapter');
const TwitchAdapter = require('../src/adapters/twitchAdapter');
const {
  isDrmSubscriptionUrl,
  inferPlatformName,
  hasPlayableVideoStream,
  runYtdlpJson
} = require('../src/adapters/ytdlpHelper');

async function run() {
  console.log('--- Running Adapter Helper & Fallback Unit Tests ---');

  // 1. DRM & Platform Name Mapping
  assert.strictEqual(isDrmSubscriptionUrl('https://www.netflix.com/watch/123'), true);
  assert.strictEqual(isDrmSubscriptionUrl('https://www.primevideo.com/detail/abc'), true);
  assert.strictEqual(isDrmSubscriptionUrl('https://open.spotify.com/episode/abc'), true);
  assert.strictEqual(isDrmSubscriptionUrl('https://www.reddit.com/r/videos/comments/123/'), false);
  assert.strictEqual(isDrmSubscriptionUrl('https://vimeo.com/76979871'), false);

  assert.strictEqual(inferPlatformName('https://v.redd.it/xyz123'), 'Reddit');
  assert.strictEqual(inferPlatformName('https://pin.it/abcde'), 'Pinterest');
  assert.strictEqual(inferPlatformName('https://www.threads.net/@user/post/1'), 'Threads');
  assert.strictEqual(inferPlatformName('https://vimeo.com/76979871'), 'Vimeo');
  assert.strictEqual(inferPlatformName('https://dai.ly/x8abc'), 'Dailymotion');
  assert.strictEqual(inferPlatformName('https://sharechat.com/post/123'), 'ShareChat');
  assert.strictEqual(inferPlatformName('https://unknown-example-site.test/watch'), 'Unknown Platform');
  console.log('  ✓ DRM blocklist and platform inference verified.');

  // 2. hasPlayableVideoStream guards against audio-only / storyboard items
  assert.strictEqual(hasPlayableVideoStream({
    formats: [{ url: 'https://cdn.example/audio.m4a', vcodec: 'none', acodec: 'aac' }]
  }), false);
  assert.strictEqual(hasPlayableVideoStream({
    formats: [{ url: 'https://cdn.example/story.mhtml', protocol: 'mhtml', ext: 'mhtml', vcodec: 'images' }]
  }), false);
  assert.strictEqual(hasPlayableVideoStream({
    formats: [{ url: 'https://cdn.example/video.mp4', vcodec: 'h264', acodec: 'aac' }]
  }), true);
  console.log('  ✓ Playable video stream filter verified.');

  // 3. runYtdlpJson cleanly handles missing binaries and timeouts
  const missingRes = await runYtdlpJson(['--version'], { ytdlpPath: '/nonexistent/binary/yt-dlp-missing', timeoutMs: 2000 });
  assert.strictEqual(missingRes.code, 1);
  assert.ok(missingRes.stderr.length > 0);

  const origYtdlp = config.ytdlpPath;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lvd-adapter-test-'));
  const fakeScript = path.join(tmpDir, 'fake-ytdlp.js');

  try {
    // Verify TwitchAdapter spawn error does not crash (fixed resolveProc -> runYtdlpJson)
    config.ytdlpPath = '/nonexistent/binary/yt-dlp-missing';
    const twitch = new TwitchAdapter();
    const twitchErr = await twitch.inspect('https://www.twitch.tv/demo');
    assert.strictEqual(twitchErr.status, 'error');
    console.log('  ✓ TwitchAdapter spawn-error path handled cleanly without ReferenceError.');

    // Verify UnsupportedAdapter DRM fast-path skips yt-dlp
    const fallback = new UnsupportedAdapter();
    const netflixRes = await fallback.inspect('https://www.netflix.com/watch/80057281');
    assert.strictEqual(netflixRes.platform, 'Subscription Streaming');
    assert.strictEqual(netflixRes.status, 'unsupported');
    assert.strictEqual(netflixRes.officialAppOnly, true);

    // Verify UnsupportedAdapter fallback succeeds on fake Reddit JSON and rejects audio-only pages
    fs.writeFileSync(fakeScript, `#!/usr/bin/env node
const url = process.argv[process.argv.length - 1] || '';
if (url.includes('reddit.com')) {
  console.log(JSON.stringify({
    id: 'red123',
    title: 'Reddit Demo Video',
    uploader: 'r/demos',
    extractor_key: 'Reddit',
    duration: 18,
    formats: [
      { format_id: '720p', url: 'https://v.redd.it/red123/DASH_720.mp4', width: 1280, height: 720, vcodec: 'avc1', acodec: 'none', ext: 'mp4' },
      { format_id: 'audio', url: 'https://v.redd.it/red123/DASH_audio.mp4', vcodec: 'none', acodec: 'mp4a', ext: 'm4a' }
    ]
  }));
  process.exit(0);
}
if (url.includes('audioonly.test')) {
  console.log(JSON.stringify({
    id: 'aud123',
    title: 'Audio Track',
    extractor_key: 'Generic',
    formats: [{ format_id: 'mp3', url: 'https://cdn.example/a.mp3', vcodec: 'none', acodec: 'mp3', ext: 'mp3' }]
  }));
  process.exit(0);
}
console.error('ERROR: Unsupported URL: ' + url);
process.exit(1);
`, { mode: 0o755 });

    config.ytdlpPath = fakeScript;

    const redditRes = await fallback.inspect('https://www.reddit.com/r/videos/comments/red123/demo/');
    assert.strictEqual(redditRes.status, 'replay');
    assert.strictEqual(redditRes.platform, 'Reddit');
    assert.strictEqual(redditRes.verified, true);
    assert.strictEqual(redditRes.hasAudio, true);
    assert.ok(redditRes.formats.length >= 2);
    console.log('  ✓ Generic fallback inspected non-DRM Reddit video cleanly.');

    const audioOnlyRes = await fallback.inspect('https://audioonly.test/podcast');
    assert.strictEqual(audioOnlyRes.status, 'unsupported');
    console.log('  ✓ Audio-only page safely rejected rather than faking an MP4.');

    const threadsRes = await fallback.inspect('https://www.threads.net/@demo/post/abc');
    assert.strictEqual(threadsRes.status, 'unsupported');
    assert.strictEqual(threadsRes.platform, 'Threads');
    console.log('  ✓ Unsupported Threads link preserves normalized platform name (not lumped as Unknown Platform).');
  } finally {
    config.ytdlpPath = origYtdlp;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('✓ All Adapter Helper & Fallback Unit Tests passed!');
}

run().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
