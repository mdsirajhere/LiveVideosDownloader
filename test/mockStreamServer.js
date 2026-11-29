const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../src/config');

const MOCK_DIR = path.resolve(__dirname, 'mock_hls');

class MockStreamServer {
  constructor(port = 8999) {
    this.port = port;
    this.server = null;
    this.ffmpegProc = null;
  }

  start({ durationSeconds = null } = {}) {
    if (fs.existsSync(MOCK_DIR)) {
      fs.rmSync(MOCK_DIR, { recursive: true, force: true });
    }
    fs.mkdirSync(MOCK_DIR, { recursive: true });

    // Generate a live rolling HLS stream using FFmpeg with 1-second GOP / keyframes and 440Hz sine audio
    const ffmpegArgs = [
      '-re',
      '-f', 'lavfi',
      '-i', 'testsrc=size=640x360:rate=25',
      '-f', 'lavfi',
      '-i', 'sine=frequency=440:sample_rate=44100',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-g', '25',
      '-keyint_min', '25',
      '-sc_threshold', '0',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-f', 'hls',
      '-hls_time', '1',
      '-hls_list_size', '30'
    ];

    if (durationSeconds) {
      ffmpegArgs.push('-t', String(durationSeconds));
    }

    ffmpegArgs.push(path.join(MOCK_DIR, 'live.m3u8'));

    this.ffmpegProc = spawn(config.ffmpegPath, ffmpegArgs);
    this.ffmpegProc.stderr.on('data', () => {}); // silence

    // Start static HTTP server to serve HLS chunks
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        const cleanPath = req.url.split('?')[0].replace(/^\//, '');
        const filePath = path.join(MOCK_DIR, cleanPath);

        if (!fs.existsSync(filePath)) {
          res.writeHead(404);
          return res.end('Not found: ' + cleanPath);
        }

        const ext = path.extname(filePath);
        if (ext === '.m3u8') {
          res.writeHead(200, {
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Access-Control-Allow-Origin': '*'
          });
        } else if (ext === '.ts') {
          res.writeHead(200, {
            'Content-Type': 'video/mp2t',
            'Access-Control-Allow-Origin': '*'
          });
        } else {
          res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        }

        fs.createReadStream(filePath).pipe(res);
      });

      this.server.listen(this.port, '127.0.0.1', () => {
        // Poll until live.m3u8 exists and has at least one segment
        const checkInterval = setInterval(() => {
          const m3u8Path = path.join(MOCK_DIR, 'live.m3u8');
          if (fs.existsSync(m3u8Path)) {
            const content = fs.readFileSync(m3u8Path, 'utf8');
            if (content.includes('.ts')) {
              clearInterval(checkInterval);
              console.log(`[MockServer] Live HLS stream active at http://127.0.0.1:${this.port}/live.m3u8`);
              resolve(`http://127.0.0.1:${this.port}/live.m3u8`);
            }
          }
        }, 200);

        setTimeout(() => {
          clearInterval(checkInterval);
          resolve(`http://127.0.0.1:${this.port}/live.m3u8`);
        }, 8000);
      });

      this.server.on('error', reject);
    });
  }

  stop() {
    if (this.ffmpegProc && !this.ffmpegProc.killed) {
      this.ffmpegProc.kill('SIGKILL');
    }
    if (this.server) {
      this.server.close();
    }
    try {
      if (fs.existsSync(MOCK_DIR)) {
        fs.rmSync(MOCK_DIR, { recursive: true, force: true });
      }
    } catch {}
  }
}

module.exports = MockStreamServer;
