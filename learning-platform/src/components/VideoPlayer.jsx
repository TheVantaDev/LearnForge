// src/components/VideoPlayer.jsx
// Phase 3: Adaptive Bitrate (HLS) player powered by hls.js with a YouTube
// fallback so legacy seeded courses keep working unchanged.
import React, { useRef, useState, useEffect, useCallback } from 'react';
import Hls from 'hls.js';
import YouTube from 'react-youtube';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Gauge
} from 'lucide-react';
import ApiService from '../services/api';

const TEMP_USER_ID = 'temp-user-123';

/* ------------------------------------------------------------------ */
/* Source detection                                                    */
/* ------------------------------------------------------------------ */

/**
 * Classifies a lesson video URL:
 *  - 'youtube' -> legacy react-youtube embed
 *  - 'hls'     -> adaptive stream (.m3u8 / cloud S3 hls/* master playlist)
 *  - 'file'    -> progressive mp4/webm (raw upload preview)
 *  - 'none'    -> nothing to play
 */
export function detectSourceType(url) {
  if (!url || typeof url !== 'string') return 'none';

  const lower = url.toLowerCase();

  if (/youtube\.com|youtu\.be/.test(lower)) return 'youtube';

  // Adaptive playlists: explicit extension or our MinIO hls/<course>/<lesson> prefix
  if (lower.includes('.m3u8') || lower.includes('/hls/')) return 'hls';

  if (/\.(mp4|webm|ogg|ogv|mov|m4v)(\?|$)/.test(lower)) return 'file';

  // Any other http(s) media URL - attempt progressive playback
  if (/^https?:\/\//.test(lower)) return 'file';

  // Bare YouTube IDs (11 chars) from seeded data
  if (/^[a-zA-Z0-9_-]{11}$/.test(url)) return 'youtube';

  return 'none';
}

const formatClock = (seconds) => {
  if (!seconds || isNaN(seconds)) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export default function VideoPlayer({
  videoUrl,
  lessonId,
  startTime = 0,
  onPlay,
  onPause,
  onEnd,
  onStateChange
}) {
  /* ---------------- YouTube path (legacy) ---------------- */
  const ytPlayerRef = useRef(null);

  const extractVideoId = (url) => {
    if (!url) return '';
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
      /^([a-zA-Z0-9_-]{11})$/
    ];
    for (let pattern of patterns) {
      const match = url.match(pattern);
      if (match) return match[1];
    }
    return url;
  };

  /* ---------------- Shared state / refs ---------------- */
  const sourceType = detectSourceType(videoUrl);
  const ytVideoId = sourceType === 'youtube' ? extractVideoId(videoUrl) : '';

  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const seekedOnceRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackError, setPlaybackError] = useState(null);

  // ABR ladder state (hls.js)
  const [levels, setLevels] = useState([]);           // [{index,height,bitrate}]
  const [selectedLevel, setSelectedLevel] = useState(-1); // -1 = Auto (ABR)
  const [autoLevel, setAutoLevel] = useState(-1);     // level hls.js picked

  /* ---------------- Telemetry (shared with YouTube path) ---------------- */
  const reportWatchTime = useCallback(() => {
    const t = videoRef.current?.currentTime;
    if (t != null && lessonId != null) {
      ApiService.updateWatchTime(TEMP_USER_ID, lessonId, Math.floor(t));
    }
  }, [lessonId]);

  // Heartbeat: progress event every 5 seconds while playing
  useEffect(() => {
    if (!isPlaying || lessonId == null) return undefined;
    const id = setInterval(reportWatchTime, 5000);
    return () => clearInterval(id);
  }, [isPlaying, lessonId, reportWatchTime]);

  const handleMediaPlay = async () => {
    setIsPlaying(true);
    console.log(`Lesson ${lessonId} started playing`);
    await ApiService.recordVideoPlay(TEMP_USER_ID, lessonId);
    onPlay?.(lessonId);
    onStateChange?.(lessonId, 1); // mirror YouTube PlayerState.PLAYING
  };

  const handleMediaPause = async () => {
    setIsPlaying(false);
    const position = formatClock(videoRef.current?.currentTime);
    console.log(`Lesson ${lessonId} paused`);
    await ApiService.recordVideoPause(TEMP_USER_ID, lessonId, position);
    onPause?.(lessonId);
    onStateChange?.(lessonId, 2); // PAUSED
  };

  const handleMediaEnded = async () => {
    setIsPlaying(false);
    console.log(`Lesson ${lessonId} completed`);
    await ApiService.markLessonComplete(TEMP_USER_ID, lessonId);
    onEnd?.(lessonId);
    onStateChange?.(lessonId, 0); // ENDED
  };

  /* ---------------- HLS engine lifecycle ---------------- */
  useEffect(() => {
    if (sourceType !== 'hls' || !videoUrl) return undefined;

    const video = videoRef.current;
    if (!video) return undefined;

    seekedOnceRef.current = false;
    setPlaybackError(null);
    setLevels([]);
    setSelectedLevel(-1);
    setAutoLevel(-1);

    let hls = null;

    if (Hls.isSupported()) {
      hls = new Hls({
        capLevelToPlayerSize: true,   // don't waste bandwidth above viewport
        startLevel: -1,               // begin in Auto (ABR)
        abrEwmaDefaultEstimate: 1000000
      });
      hlsRef.current = hls;

      hls.loadSource(videoUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        setLevels(
          data.levels.map((lvl, index) => ({
            index,
            height: lvl.height || 0,
            bitrate: lvl.bitrate || 0
          }))
        );
        console.log(`🎬 HLS manifest loaded with ${data.levels.length} qualities`);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        setAutoLevel(data.level);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        console.error('HLS fatal error:', data.type, data.details);
        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            hls.startLoad(); // transient network hiccup - retry loading
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            hls.recoverMediaError();
            break;
          default:
            hls.destroy();
            hlsRef.current = null;
            setPlaybackError('This video stream could not be loaded.');
            break;
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Safari / iOS: native HLS support
      video.src = videoUrl;
    } else {
      setPlaybackError('HLS playback is not supported in this browser.');
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [videoUrl, sourceType]);

  /* ---------------- Player actions ---------------- */
  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };

  const handleSeek = (e) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    video.currentTime = ratio * duration;
    setCurrentTime(video.currentTime);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  };

  const handleVolume = (e) => {
    const video = videoRef.current;
    if (!video) return;
    const v = parseFloat(e.target.value);
    video.volume = v;
    setVolume(v);
    setMuted(v === 0);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen?.();
  };

  /**
   * Quality selection: -1 re-enables automatic bitrate adaptation (ABR),
   * any other value pins hls.js to that rung of the ladder.
   */
  const changeQuality = (levelIndex) => {
    setSelectedLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const sortedLevels = [...levels].sort((a, b) => b.height - a.height);

  const qualityBadge = () => {
    if (!levels.length) return null;
    const active =
      selectedLevel === -1
        ? levels.find((l) => l.index === autoLevel)
        : levels.find((l) => l.index === selectedLevel);
    return active?.height ? (
      <span className="ml-2 text-[10px] text-neon-cyan font-semibold">
        {selectedLevel === -1 ? 'AUTO' : ''} {active.height}p
      </span>
    ) : null;
  };

  /* ---------------- YouTube callbacks (unchanged behaviour) ---------------- */
  const opts = {
    width: '100%',
    height: '100%',
    playerVars: {
      autoplay: 0,
      modestbranding: 1,
      rel: 0,
      controls: 1,
      enablejsapi: 1,
      origin: window.location.origin,
      playsinline: 1,
      iv_load_policy: 3,
      cc_load_policy: 0,
      disablekb: 0,
      fs: 1,
      hl: 'en'
    }
  };

  const handleYtReady = (event) => {
    ytPlayerRef.current = event.target;
    console.log('YouTube player ready for lesson:', lessonId);
  };

  const handleYtStateChange = async (event) => {
    const state = event.data;
    console.log(`Lesson ${lessonId} state changed:`, state);

    try {
      if (state === YouTube.PlayerState.PLAYING) {
        console.log(`Lesson ${lessonId} started playing`);
        await ApiService.recordVideoPlay(TEMP_USER_ID, lessonId);
        setIsPlaying(true);
        onPlay?.(lessonId);
      }

      if (state === YouTube.PlayerState.PAUSED) {
        console.log(`Lesson ${lessonId} paused`);
        const currentTimeYt = ytPlayerRef.current?.getCurrentTime();
        const position = formatTimeYt(currentTimeYt);
        await ApiService.recordVideoPause(TEMP_USER_ID, lessonId, position);
        setIsPlaying(false);
        onPause?.(lessonId);
      }

      if (state === YouTube.PlayerState.ENDED) {
        console.log(`Lesson ${lessonId} completed`);
        await ApiService.markLessonComplete(TEMP_USER_ID, lessonId);
        setIsPlaying(false);
        onEnd?.(lessonId);
      }

      onStateChange?.(lessonId, state);
    } catch (error) {
      console.error('Error tracking video progress:', error);
    }
  };

  const formatTimeYt = (seconds) => {
    if (!seconds || isNaN(seconds)) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleYtError = (event) => {
    console.error('YouTube Player Error:', event.data);
    const errorMessages = {
      2: 'Invalid video ID',
      5: 'HTML5 player error',
      100: 'Video not found or private',
      101: 'Video owner does not allow embedding',
      150: 'Video owner does not allow embedding'
    };
    console.error(
      `YouTube Error ${event.data}: ${errorMessages[event.data] || 'Unknown error'}`
    );
  };

  /* ---------------- Render guards ---------------- */
  if (sourceType === 'none' || (sourceType === 'youtube' && !ytVideoId)) {
    return (
      <div className="aspect-video w-full bg-gray-800 rounded-xl flex items-center justify-center">
        <p className="text-gray-400">No video available</p>
      </div>
    );
  }

  /* ---------------- Legacy YouTube embed ---------------- */
  if (sourceType === 'youtube') {
    return (
      <div
        className="relative w-full bg-black rounded-xl shadow-2xl overflow-hidden"
        data-lenis-prevent
        style={{
          paddingBottom: '56.25%', // 16:9 aspect ratio
          height: 0,
          isolation: 'isolate',
          transform: 'translateZ(0)'
        }}
      >
        {/* Loading overlay */}
        <div className="absolute inset-0 bg-gray-900 flex items-center justify-center z-0">
          <div className="flex items-center space-x-3">
            <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-gray-300">Loading video...</span>
          </div>
        </div>

        {/* YouTube Player */}
        <div className="absolute top-0 left-0 w-full h-full z-10">
          <YouTube
            videoId={ytVideoId}
            opts={opts}
            onReady={handleYtReady}
            onStateChange={handleYtStateChange}
            onError={handleYtError}
            className="w-full h-full"
            iframeClassName="w-full h-full border-0"
            style={{
              pointerEvents: 'auto',
              userSelect: 'auto'
            }}
          />
        </div>

        {process.env.NODE_ENV === 'development' && (
          <div className="absolute top-2 left-2 bg-black/70 text-white text-xs p-2 rounded z-20">
            YouTube ID: {ytVideoId}
          </div>
        )}
      </div>
    );
  }

  /* ---------------- Adaptive HLS / progressive HTML5 player ---------------- */
  return (
    <div className="relative w-full bg-black rounded-xl shadow-2xl overflow-hidden select-none">
      <div ref={containerRef} className="relative w-full" style={{ paddingBottom: '56.25%' }}>
        <video
          ref={videoRef}
          className="absolute top-0 left-0 w-full h-full"
          playsInline
          onClick={togglePlay}
          onLoadedMetadata={(e) => {
            setDuration(e.target.duration || 0);
            // Resume where the learner left off (once per load)
            if (startTime > 5 && !seekedOnceRef.current) {
              e.target.currentTime = Math.min(startTime, (e.target.duration || startTime) - 1);
              seekedOnceRef.current = true;
            }
          }}
          onTimeUpdate={(e) => setCurrentTime(e.target.currentTime)}
          onDurationChange={(e) => setDuration(e.target.duration || 0)}
          onPlay={handleMediaPlay}
          onPause={handleMediaPause}
          onEnded={handleMediaEnded}
          onError={() =>
            setPlaybackError('This video could not be played. It may still be processing.')
          }
        />

        {/* Buffering / error overlays */}
        {playbackError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-20 px-6 text-center">
            <p className="text-red-400 font-semibold mb-1">⚠️ Playback problem</p>
            <p className="text-gray-300 text-sm">{playbackError}</p>
          </div>
        )}
        {!isPlaying && !playbackError && currentTime === 0 && (
          <button
            type="button"
            aria-label="Play video"
            onClick={togglePlay}
            className="absolute inset-0 flex items-center justify-center z-10 group"
          >
            <span className="w-16 h-16 rounded-full bg-neon-cyan/90 group-hover:bg-neon-cyan flex items-center justify-center shadow-xl transition-all group-hover:scale-110">
              <Play size={30} className="text-black ml-1 fill-current" />
            </span>
          </button>
        )}

        {process.env.NODE_ENV === 'development' && (
          <div className="absolute top-2 left-2 bg-black/70 text-white text-xs p-2 rounded z-20 pointer-events-none">
            {sourceType.toUpperCase()} · {qualityBadge() ? qualityBadge().props.children : 'ready'}
          </div>
        )}
      </div>

      {/* Custom control bar */}
      <div className="bg-gradient-to-t from-black via-black/95 to-black/80 px-4 pt-2 pb-3 space-y-2">
        {/* Seek bar */}
        <div
          onClick={handleSeek}
          className="relative h-1.5 w-full bg-white/15 rounded-full cursor-pointer group"
        >
          <div
            className="absolute left-0 top-0 h-full bg-neon-cyan rounded-full"
            style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
          />
          <div
            className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow"
            style={{ left: `calc(${duration ? (currentTime / duration) * 100 : 0}% - 6px)` }}
          />
        </div>

        <div className="flex items-center gap-3 text-white text-sm">
          <button type="button" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'} className="hover:text-neon-cyan transition-colors">
            {isPlaying ? <Pause size={20} /> : <Play size={20} />}
          </button>

          <button type="button" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} className="hover:text-neon-cyan transition-colors">
            {muted || volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>

          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={muted ? 0 : volume}
            onChange={handleVolume}
            aria-label="Volume"
            className="w-20 accent-cyan-400"
          />

          <span className="text-xs text-gray-300 tabular-nums">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>

          {qualityBadge()}

          {/* ABR quality selector */}
          <div className="ml-auto flex items-center gap-1.5">
            <Gauge size={16} className="text-gray-400" />
            <select
              value={selectedLevel}
              onChange={(e) => changeQuality(parseInt(e.target.value, 10))}
              disabled={!levels.length}
              aria-label="Stream quality"
              className="bg-white/10 border border-white/20 rounded-lg text-xs text-white px-2 py-1 focus:outline-none focus:border-neon-cyan cursor-pointer disabled:opacity-50"
            >
              <option value={-1}>
                Auto{autoLevel >= 0 && levels[autoLevel]?.height ? ` (${levels[autoLevel].height}p)` : ''}
              </option>
              {sortedLevels.map((lvl) => (
                <option key={lvl.index} value={lvl.index}>
                  {lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)}kbps`}
                </option>
              ))}
            </select>
          </div>

          <button type="button" onClick={toggleFullscreen} aria-label="Fullscreen" className="hover:text-neon-cyan transition-colors">
            <Maximize size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
