const router = require('express').Router();
const {
  requestUploadUrl,
  notifyUploadComplete,
  getVideoStatus,
  getStreamUrl,
  streamHlsFile,
} = require('../controllers/videoController');

router.post('/upload-url', requestUploadUrl);
router.post('/upload-complete', notifyUploadComplete);

// Static segments first, dynamic :videoId patterns after
router.get('/stream/:videoId', getStreamUrl);

// HLS streaming proxy - CORS-free playback path with correct MIME types
router.get('/hls/:courseId/:lessonId/:file', streamHlsFile);

router.get('/:videoId/status', getVideoStatus);

module.exports = router;
