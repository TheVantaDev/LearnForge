/**
 * transcoder.js - FFmpeg HLS adaptive-bitrate transcoding
 *
 * Takes a local input video and produces a multi-bitrate HLS ladder:
 *
 *   360p  ->  640x360,  video 800k,  audio 96k   -> 360p.m3u8 + 360p_*.ts
 *   720p  -> 1280x720,  video 2500k, audio 128k  -> 720p.m3u8 + 720p_*.ts
 *   1080p -> 1920x1080, video 5000k, audio 192k  -> 1080p.m3u8 + 1080p_*.ts
 *   master.m3u8 linking all variants (BANDWIDTH + RESOLUTION descriptors)
 *
 * Segments use the .ts container with a target duration of 4 seconds.
 */

const fs = require('fs');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');

const RENDITIONS = [
  {
    name: '360p',
    width: 640,
    height: 360,
    videoBitrate: '800k',
    maxVideoBitrate: '856k',
    videoBufferSize: '1200k',
    audioBitrate: '96k',
    bandwidth: 900000, // video + audio headroom advertised in master.m3u8
    codecs: 'avc1.64001f,mp4a.40.2',
  },
  {
    name: '720p',
    width: 1280,
    height: 720,
    videoBitrate: '2500k',
    maxVideoBitrate: '2675k',
    videoBufferSize: '3750k',
    audioBitrate: '128k',
    bandwidth: 2700000,
    codecs: 'avc1.64001f,mp4a.40.2',
  },
  {
    name: '1080p',
    width: 1920,
    height: 1080,
    videoBitrate: '5000k',
    maxVideoBitrate: '5350k',
    videoBufferSize: '7500k',
    audioBitrate: '192k',
    bandwidth: 5300000,
    codecs: 'avc1.640028,mp4a.40.2',
  },
];

const SEGMENT_TARGET_SECONDS = 4;

/**
 * Run one ffmpeg rendition pass as a promise.
 * Scale keeps aspect ratio and pads to the exact WxH canvas so odd-shaped
 * inputs still land on the standard ladder resolution.
 */
function runRendition({ inputPath, outputDir, rendition, onProgress }) {
  const playlistPath = path.join(outputDir, `${rendition.name}.m3u8`);
  const segmentPattern = path.join(outputDir, `${rendition.name}_%05d.ts`);

  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions([
        // Video encoding
        '-preset veryfast',
        `-vf scale=${rendition.width}:${rendition.height}:force_original_aspect_ratio=decrease,pad=${rendition.width}:${rendition.height}:(ow-iw)/2:(oh-ih)/2`,
        `-b:v ${rendition.videoBitrate}`,
        `-maxrate ${rendition.maxVideoBitrate}`,
        `-bufsize ${rendition.videoBufferSize}`,
        // Keyframes aligned with the 4s segment boundary for clean switching
        `-force_key_frames expr:gte(t,n_forced*${SEGMENT_TARGET_SECONDS})`,
        '-sc_threshold 0',
        // Audio encoding
        `-b:a ${rendition.audioBitrate}`,
        '-ac 2',
        '-ar 48000',
        // HLS packaging
        '-f hls',
        `-hls_time ${SEGMENT_TARGET_SECONDS}`,
        '-hls_playlist_type vod',
        '-hls_list_size 0',
        '-hls_segment_type mpegts',
        '-hls_segment_filename',
        segmentPattern,
      ])
      .output(playlistPath)
      .on('start', (cmdLine) => {
        console.log(`   ▶ [${rendition.name}] ffmpeg started`);
        console.log(`     $ ${cmdLine}`);
      })
      .on('progress', (progress) => {
        if (onProgress) onProgress(progress);
      })
      .on('stderr', (line) => {
        if (/error|invalid|failed/i.test(line)) {
          console.warn(`   ⚠️  [${rendition.name}] ${line}`);
        }
      })
      .on('end', () => resolve(playlistPath))
      .on('error', (err, _stdout, stderr) => {
        console.error(`   ❌ [${rendition.name}] ffmpeg failed:`, err.message);
        if (stderr) console.error(stderr.split('\n').slice(-15).join('\n'));
        reject(err);
      })
      .run();
  });
}

/** Build the multi-variant master playlist from the produced renditions */
function buildMasterPlaylist(renditions) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3'];
  for (const r of renditions) {
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${r.bandwidth},RESOLUTION=${r.width}x${r.height},CODECS="${r.codecs}"`,
      `${r.name}.m3u8`
    );
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Transcode `inputPath` into an HLS ladder inside `outputDir`.
 *
 * @returns {Promise<{masterPlaylist: string, renditions: string[]}>}
 *          absolute paths of master.m3u8 and each variant playlist
 */
async function transcodeToHls(inputPath, outputDir, { onProgress } = {}) {
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Input file not found: ${inputPath}`);
  }

  fs.mkdirSync(outputDir, { recursive: true });

  console.log(
    `🎬 Transcoding "${path.basename(inputPath)}" → HLS (${RENDITIONS.map(
      (r) => r.name
    ).join(', ')})`
  );

  const produced = [];
  const lastLogged = {};
  for (const rendition of RENDITIONS) {
    console.log(
      `   🎥 Rendering ${rendition.name} (${rendition.width}x${
        rendition.height
      }, ${rendition.videoBitrate} video / ${rendition.audioBitrate} audio)...`
    );
    await runRendition({
      inputPath,
      outputDir,
      rendition,
      onProgress: (progress) => {
        if (!onProgress || progress.percent === undefined) return;
        const pct = Math.max(0, Math.min(100, progress.percent));
        // Throttle to one log line per ~10% so container logs stay readable
        const bucket = Math.floor(pct / 10);
        if (bucket > (lastLogged[rendition.name] ?? -1)) {
          lastLogged[rendition.name] = bucket;
          onProgress(rendition.name, pct);
        }
      },
    });
    produced.push(rendition);
    console.log(`   ✅ ${rendition.name} complete`);
  }

  const masterPlaylist = path.join(outputDir, 'master.m3u8');
  fs.writeFileSync(masterPlaylist, buildMasterPlaylist(produced), 'utf8');
  console.log(`   📜 master.m3u8 written (${produced.length} variants)`);

  return {
    masterPlaylist,
    variantPlaylists: produced.map((r) => path.join(outputDir, `${r.name}.m3u8`)),
  };
}

module.exports = { transcodeToHls, RENDITIONS };
