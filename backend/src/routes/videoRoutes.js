const router = require('express').Router();
const {
  requestUploadUrl,
  notifyUploadComplete,
  getVideoStatus,
  getStreamUrl,
  streamHlsFile,
} = require('../controllers/videoController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

router.post('/upload-url', requireAuth, requireAdmin, requestUploadUrl);
router.post('/upload-complete', requireAuth, requireAdmin, notifyUploadComplete);

// Static segments first, dynamic :videoId patterns after
router.get('/stream/:videoId', getStreamUrl);

// HLS streaming proxy - CORS-free playback path with correct MIME types
router.get('/hls/:courseId/:lessonId/:file', streamHlsFile);

router.get('/:videoId/status', getVideoStatus);

module.exports = router;
