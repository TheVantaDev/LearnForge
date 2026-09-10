import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
    Plus, Edit, Trash2, Save, X,
    Code, Github, BookOpen, ExternalLink,
    ChevronUp, ChevronDown, Eye, Settings,
    AlertCircle, Activity, Cpu, Layers, Zap,
    RefreshCw, Brain
} from 'lucide-react';
import ApiService from '../services/api';
import { useAuth } from '../context/AuthContext';

/* ------------------------------------------------------------------ */
/* Phase 4: Cloud Metrics & Autoscaler dashboard tab                   */
/* ------------------------------------------------------------------ */

const CloudMetricsPanel = () => {
    const [metrics, setMetrics] = useState(null);
    const [spiking, setSpiking] = useState(false);
    const [spikeMsg, setSpikeMsg] = useState(null);
    const [live, setLive] = useState(true);

    const fetchMetrics = async () => {
        const data = await ApiService.getAutoscalerMetrics();
        if (data) setMetrics(data);
    };

    useEffect(() => {
        fetchMetrics();
        if (!live) return undefined;
        const id = setInterval(fetchMetrics, 3000);
        return () => clearInterval(id);
    }, [live]);

    const handleSimulateSpike = async () => {
        setSpiking(true);
        setSpikeMsg(null);
        const res = await ApiService.simulateTrafficSpike();
        if (res?.success) {
            setSpikeMsg(`🚦 ${res.queuedJobs} jobs queued (${res.batchId}) - watch workers scale up!`);
            fetchMetrics();
        } else {
            setSpikeMsg('❌ Could not queue spike jobs - is RabbitMQ running?');
        }
        setSpiking(false);
    };

    const queueDepth = metrics?.queue?.depth;
    const workers = metrics?.workers || {};
    const history = metrics?.history || [];

    return (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-bold text-white">Cloud Metrics - Elastic Compute</h2>
                <button
                    onClick={() => setLive((v) => !v)}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-all ${
                        live ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                             : 'bg-white/10 text-gray-300 border border-white/20'
                    }`}
                >
                    <Activity size={16} />
                    {live ? 'Live (3s)' : 'Paused'}
                </button>
            </div>

            {/* Live counters */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-6 border border-white/10">
                    <p className="text-gray-400 text-sm mb-1">RabbitMQ Queue Depth</p>
                    <motion.p
                        key={queueDepth}
                        initial={{ scale: 1.25 }}
                        animate={{ scale: 1 }}
                        className="text-5xl font-bold text-neon-cyan"
                    >
                        {queueDepth ?? '—'}
                    </motion.p>
                    <p className="text-xs text-gray-500 mt-2">
                        video_transcode_queue · consumers: {metrics?.queue?.consumers ?? '—'}
                    </p>
                </div>

                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-6 border border-white/10">
                    <p className="text-gray-400 text-sm mb-1">Active FFmpeg Workers</p>
                    <p className="text-5xl font-bold text-neon-purple">{workers.active ?? '—'}</p>
                    <div className="flex gap-1 mt-3">
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                            <span
                                key={n}
                                className={`h-2 flex-1 rounded-full transition-colors ${
                                    n <= (workers.active || 0)
                                        ? 'bg-gradient-to-r from-neon-purple to-neon-cyan'
                                        : 'bg-white/10'
                                }`}
                                title={`${n} worker${n > 1 ? 's' : ''}`}
                            />
                        ))}
                    </div>
                    <p className="text-xs text-gray-500 mt-2">
                        target: {workers.target ?? '—'} · range 1-{workers.max ?? 6}
                    </p>
                </div>

                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-6 border border-white/10 flex flex-col">
                    <p className="text-gray-400 text-sm mb-1">Traffic Spike Simulator</p>
                    <button
                        onClick={handleSimulateSpike}
                        disabled={spiking}
                        className={`mt-2 px-5 py-3 rounded-xl font-semibold text-white transition-all flex items-center justify-center gap-2 ${
                            spiking
                                ? 'bg-white/20 cursor-wait'
                                : 'bg-gradient-to-r from-orange-500 to-red-500 hover:shadow-lg hover:shadow-orange-500/30'
                        }`}
                    >
                        <Zap size={18} />
                        {spiking ? 'Queueing…' : '⚡ Simulate Traffic Spike'}
                    </button>
                    <p className="text-xs text-gray-500 mt-2">
                        Queues 10 synthetic transcode jobs and streams the scale-out live.
                    </p>
                    {spikeMsg && <p className="text-xs text-neon-cyan mt-2">{spikeMsg}</p>}
                </div>
            </div>

            {/* Scaling policy */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                {(metrics?.policy || []).map((p) => {
                    const isActive =
                        workers.active === p.workers ||
                        (workers.active != null &&
                         ((p.minQueueDepth <= (queueDepth ?? -1)) &&
                          (p.maxQueueDepth == null || (queueDepth ?? -1) <= p.maxQueueDepth)));
                    return (
                        <div
                            key={p.label}
                            className={`rounded-xl p-4 border transition-all ${
                                isActive
                                    ? 'border-neon-cyan bg-neon-cyan/10'
                                    : 'border-white/10 bg-white/5'
                            }`}
                        >
                            <Cpu size={16} className={isActive ? 'text-neon-cyan' : 'text-gray-500'} />
                            <p className="text-xl font-bold text-white mt-1">{p.workers} worker{p.workers > 1 ? 's' : ''}</p>
                            <p className="text-xs text-gray-400">
                                queue {p.minQueueDepth}
                                {p.maxQueueDepth == null ? '+' : `-${p.maxQueueDepth}`}
                            </p>
                            <p className="text-[11px] text-gray-500">{p.label}</p>
                        </div>
                    );
                })}
            </div>

            {/* Autoscaling in Action time-series table */}
            <div className="bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 overflow-hidden">
                <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
                    <h3 className="font-bold text-white flex items-center gap-2">
                        <Layers size={18} className="text-neon-purple" />
                        Autoscaling in Action - Live Time Series
                    </h3>
                    <button
                        onClick={fetchMetrics}
                        className="text-gray-400 hover:text-white transition-colors"
                        title="Refresh now"
                    >
                        <RefreshCw size={16} />
                    </button>
                </div>
                <div className="overflow-x-auto max-h-[380px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-sm">
                        <thead className="bg-white/5 sticky top-0 backdrop-blur-sm">
                            <tr className="text-left text-gray-400">
                                <th className="px-6 py-3 font-medium">Timestamp</th>
                                <th className="px-6 py-3 font-medium">Queue Depth</th>
                                <th className="px-6 py-3 font-medium">Workers</th>
                                <th className="px-6 py-3 font-medium">Scale Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {history.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                                        Waiting for autoscaler telemetry…
                                    </td>
                                </tr>
                            )}
                            {[...history].reverse().map((row, i) => (
                                <tr key={`${row.ts}-${i}`} className="border-t border-white/5 text-gray-300">
                                    <td className="px-6 py-2.5 font-mono text-xs">
                                        {row.ts ? new Date(row.ts).toLocaleTimeString() : '—'}
                                    </td>
                                    <td className="px-6 py-2.5">
                                        <span className="font-bold text-neon-cyan">{row.queueDepth}</span>
                                    </td>
                                    <td className="px-6 py-2.5">
                                        <span className="font-bold text-neon-purple">{row.activeWorkers}</span>
                                        <span className="text-gray-500 text-xs"> / {row.targetWorkers}</span>
                                    </td>
                                    <td className="px-6 py-2.5 text-xs">
                                        {String(row.action || '').startsWith('SCALE UP') && (
                                            <span className="text-green-400">📈 {row.action}</span>
                                        )}
                                        {String(row.action || '').startsWith('SCALE DOWN') && (
                                            <span className="text-yellow-400">📉 {row.action}</span>
                                        )}
                                        {!/^SCALE/.test(String(row.action || '')) && (
                                            <span className="text-gray-500">{row.action}</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </motion.div>
    );
};

// Node.js (Express) backend - Phase 1 cloud migration
const API_BASE_URL =
    process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

const AdminPageNew = ({ setCurrentPage }) => {
    const { user } = useAuth();
    const [activeTab, setActiveTab] = useState('courses'); // 'courses', 'lessons', 'resources'
    const [courses, setCourses] = useState([]);
    const [lessons, setLessons] = useState([]);
    const [selectedCourse, setSelectedCourse] = useState(null);
    const [selectedLesson, setSelectedLesson] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showCourseModal, setShowCourseModal] = useState(false);
    const [showLessonModal, setShowLessonModal] = useState(false);
    const [showResourceModal, setShowResourceModal] = useState(false);
    const [editingCourse, setEditingCourse] = useState(null);
    const [editingLesson, setEditingLesson] = useState(null);

    // Course form state
    const [courseForm, setCourseForm] = useState({
        courseTitle: '',
        courseDescription: '',
        category: '',
        difficulty: 'Beginner',
        instructor: '',
        duration: '',
        students: 0,
        rating: 4.0
    });

    // Lesson form state
    const [lessonForm, setLessonForm] = useState({
        lessonName: '',
        videoUrl: '',
        duration: '',
        courseId: null
    });

    // Phase 2: selected video file + upload progress state
    const [videoUploadState, setVideoUploadState] = useState({
        uploading: false,
        percent: 0,
        videoId: null,
        error: null
    });

    // Resource form state
    const [resourceForm, setResourceForm] = useState({
        resourceType: 'LEETCODE',
        resourceUrl: '',
        resourceTitle: '',
        displayOrder: 1
    });

    // Resources for selected lesson
    const [lessonResources, setLessonResources] = useState([]);

    // Quiz form state & list
    const [showQuizModal, setShowQuizModal] = useState(false);
    const [lessonQuizzes, setLessonQuizzes] = useState([]);
    const [quizForm, setQuizForm] = useState({
        question: '',
        optionA: '',
        optionB: '',
        optionC: '',
        optionD: '',
        correctOption: 0,
        explanation: ''
    });

    // Global "saving" flag -> disables submit buttons during API calls
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setCurrentPage('admin');
        fetchCourses();
    }, []);

    const fetchCourses = async () => {
        try {
            setLoading(true);
            const data = await ApiService.getAllCourses();
            setCourses(data);
        } catch (error) {
            console.error('Error fetching courses:', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchLessonsForCourse = async (courseId) => {
        try {
            const data = await ApiService.getLessonsByCourse(courseId);
            console.log('📚 Lessons fetched:', data);
            setLessons(data);
        } catch (error) {
            console.error('Error fetching lessons:', error);
        }
    };

    const fetchResourcesForLesson = async (courseId, lessonId) => {
        try {
            const data = await ApiService.getResourcesByLesson(courseId, lessonId);
            console.log('🔗 Resources fetched:', data);
            setLessonResources(data);
        } catch (error) {
            console.error('Error fetching resources:', error);
        }
    };

    const fetchQuizzesForLesson = async (lessonId) => {
        try {
            const data = await ApiService.getQuizzesForLesson(lessonId);
            console.log('🧠 Quizzes fetched:', data);
            setLessonQuizzes(data.quizzes || []);
        } catch (error) {
            console.error('Error fetching quizzes:', error);
        }
    };

    const openQuizModal = (lesson) => {
        setSelectedLesson(lesson);
        fetchQuizzesForLesson(lesson.lessonId);
        setQuizForm({
            question: '',
            optionA: '',
            optionB: '',
            optionC: '',
            optionD: '',
            correctOption: 0,
            explanation: ''
        });
        setShowQuizModal(true);
    };

    const handleCreateQuiz = async () => {
        if (!selectedLesson) return;
        if (!quizForm.question.trim() || !quizForm.optionA.trim() || !quizForm.optionB.trim()) {
            alert('Please fill in the question and at least 2 options (Option A and Option B)');
            return;
        }

        const options = [
            quizForm.optionA.trim(),
            quizForm.optionB.trim(),
            quizForm.optionC.trim(),
            quizForm.optionD.trim()
        ].filter(Boolean);

        setSaving(true);
        try {
            await ApiService.createQuiz({
                lessonId: selectedLesson.lessonId,
                question: quizForm.question.trim(),
                options,
                correctOption: parseInt(quizForm.correctOption, 10),
                explanation: quizForm.explanation.trim()
            });

            alert('✅ Quiz question added successfully!');
            await fetchQuizzesForLesson(selectedLesson.lessonId);
            setQuizForm({
                question: '',
                optionA: '',
                optionB: '',
                optionC: '',
                optionD: '',
                correctOption: 0,
                explanation: ''
            });
        } catch (error) {
            console.error('Error creating quiz:', error);
            alert('❌ Failed to add quiz question: ' + error.message);
        } finally {
            setSaving(false);
        }
    };

    // ========================================
    // COURSE CRUD OPERATIONS
    // ========================================

    const handleCreateCourse = async () => {
        // Client-side validation
        if (!courseForm.courseTitle || !courseForm.courseTitle.trim()) {
            alert('Please enter a course title');
            return;
        }

        setSaving(true);
        try {
            const response = await fetch(`${API_BASE_URL}/courses`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(courseForm)
            });

            if (!response.ok) {
                let err = {};
                try { err = await response.json(); } catch (_) {}
                alert('❌ Error: ' + (err.error || response.statusText));
                return;
            }

            alert('✅ Course created successfully!');
            await fetchCourses();
            setShowCourseModal(false);
            setEditingCourse(null);
            resetCourseForm();
        } catch (error) {
            console.error('Error creating course:', error);
            alert('❌ Failed to create course: ' + error.message);
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateCourse = async () => {
        if (!editingCourse) return;

        // Client-side validation
        if (!courseForm.courseTitle || !courseForm.courseTitle.trim()) {
            alert('Please enter a course title');
            return;
        }

        setSaving(true);
        try {
            const response = await fetch(`${API_BASE_URL}/courses/${editingCourse.courseId}`, {
                method: 'PUT',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(courseForm)
            });

            if (!response.ok) {
                let err = {};
                try { err = await response.json(); } catch (_) {}
                alert('❌ Error: ' + (err.error || response.statusText));
                return;
            }

            alert('✅ Course updated successfully!');
            await fetchCourses();
            setShowCourseModal(false);
            setEditingCourse(null);
            resetCourseForm();
        } catch (error) {
            console.error('Error updating course:', error);
            alert('❌ Failed to update course: ' + error.message);
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteCourse = async (courseId) => {
        if (!window.confirm('Are you sure you want to delete this course?')) return;

        try {
            const response = await fetch(`${API_BASE_URL}/courses/${courseId}`, {
                method: 'DELETE',
                credentials: 'include'
            });

            if (!response.ok) {
                let err = {};
                try { err = await response.json(); } catch (_) {}
                alert('❌ Error deleting course: ' + (err.error || response.statusText));
                return;
            }

            alert('✅ Course deleted successfully!');
            await fetchCourses();
        } catch (error) {
            console.error('Error deleting course:', error);
            alert('❌ Failed to delete course: ' + error.message);
        }
    };

    // ========================================
    // LESSON CRUD OPERATIONS
    // ========================================

    // Phase 2: direct-to-MinIO upload pipeline
    // presigned URL -> S3 PUT with progress -> enqueue RabbitMQ job
    const processVideoUpload = async (lessonId, file) => {
        if (!file || !selectedCourse) return;

        setVideoUploadState({ uploading: true, percent: 0, videoId: null, error: null });

        try {
            // 1. Presigned PUT URL from backend
            const { uploadUrl, s3Key, videoId } = await ApiService.getUploadUrl({
                filename: file.name,
                fileType: file.type,
                lessonId,
                courseId: selectedCourse.courseId
            });
            console.log('📤 Presigned URL obtained for video:', videoId);

            setVideoUploadState(prev => ({ ...prev, videoId }));

            // 2. Direct browser -> MinIO/S3 PUT with live progress
            await ApiService.uploadToS3(uploadUrl, file, (percent) => {
                setVideoUploadState(prev => ({ ...prev, percent: percent ?? prev.percent }));
            });

            // 3. Notify backend -> status QUEUED + RabbitMQ message
            await ApiService.notifyUploadComplete({
                videoId,
                lessonId,
                s3Key,
                fileSize: file.size
            });

            console.log('📨 Video queued for transcoding:', videoId);
            setVideoUploadState(prev => ({ ...prev, uploading: false, percent: 100 }));
        } catch (error) {
            console.error('❌ Video upload failed:', error);
            setVideoUploadState(prev => ({
                ...prev,
                uploading: false,
                error: 'Upload failed - please retry'
            }));
        }
    };

    const handleCreateLesson = async () => {
        // Client-side validation
        if (!selectedCourse) {
            alert('Please select a course first');
            return;
        }
        if (!lessonForm.lessonName || !lessonForm.lessonName.trim()) {
            alert('Please enter a lesson name');
            return;
        }

        setSaving(true);
        try {
            const response = await fetch(`${API_BASE_URL}/courses/${selectedCourse.courseId}/lessons`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(lessonForm)
            });

            if (!response.ok) {
                let err = {};
                try { err = await response.json(); } catch (_) {}
                alert('❌ Error: ' + (err.error || response.statusText));
                return;
            }

            alert('✅ Lesson created successfully!');
            const savedLesson = await response.json();

            setShowLessonModal(false);

            // Phase 2: kick off the video upload after the lesson exists
            if (lessonForm.videoFile) {
                const file = lessonForm.videoFile;
                setShowLessonModal(true);
                await processVideoUpload(savedLesson.lessonId, file);
                await fetchLessonsForCourse(selectedCourse.courseId); // refresh status badges
                // Clear form fields but keep upload status visible
                setLessonForm({ lessonName: '', videoUrl: '', duration: '', courseId: null });
                setVideoUploadState(prev => ({ ...prev, uploading: false, percent: 100 }));
            } else {
                await fetchLessonsForCourse(selectedCourse.courseId);
                resetLessonForm();
            }
        } catch (error) {
            console.error('Error creating lesson:', error);
            alert('❌ Failed to create lesson: ' + error.message);
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateLesson = async () => {
        if (!selectedCourse || !editingLesson) return;

        // Client-side validation
        if (!lessonForm.lessonName || !lessonForm.lessonName.trim()) {
            alert('Please enter a lesson name');
            return;
        }

        setSaving(true);
        try {
            const response = await fetch(
                `${API_BASE_URL}/courses/${selectedCourse.courseId}/lessons/${editingLesson.lessonId}`,
                {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(lessonForm)
                }
            );

            if (!response.ok) {
                let err = {};
                try { err = await response.json(); } catch (_) {}
                alert('❌ Error: ' + (err.error || response.statusText));
                return;
            }

            alert('✅ Lesson updated successfully!');
            setShowLessonModal(false);

            // Phase 2: replace the video when a new file was picked
            if (lessonForm.videoFile) {
                const file = lessonForm.videoFile;
                setShowLessonModal(true);
                await processVideoUpload(editingLesson.lessonId, file);
                await fetchLessonsForCourse(selectedCourse.courseId); // refresh status badges
                setEditingLesson(null);
                // Clear form fields but keep upload status visible
                setLessonForm({ lessonName: '', videoUrl: '', duration: '', courseId: null });
                setVideoUploadState(prev => ({ ...prev, uploading: false, percent: 100 }));
            } else {
                await fetchLessonsForCourse(selectedCourse.courseId);
                setEditingLesson(null);
                resetLessonForm();
            }
        } catch (error) {
            console.error('Error updating lesson:', error);
            alert('❌ Failed to update lesson: ' + error.message);
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteLesson = async (lessonId) => {
        if (!window.confirm('Are you sure you want to delete this lesson?')) return;

        try {
            const response = await fetch(
                `${API_BASE_URL}/courses/${selectedCourse.courseId}/lessons/${lessonId}`,
                {
                    method: 'DELETE',
                    credentials: 'include'
                }
            );

            if (!response.ok) {
                let err = {};
                try { err = await response.json(); } catch (_) {}
                alert('❌ Error deleting lesson: ' + (err.error || response.statusText));
                return;
            }

            alert('✅ Lesson deleted successfully!');
            await fetchLessonsForCourse(selectedCourse.courseId);
        } catch (error) {
            console.error('Error deleting lesson:', error);
            alert('❌ Failed to delete lesson: ' + error.message);
        }
    };

    // ========================================
    // RESOURCE CRUD OPERATIONS
    // ========================================

    const handleCreateResource = async () => {
        if (!selectedCourse || !selectedLesson) {
            alert('Please select a lesson first');
            return;
        }
        if (!resourceForm.resourceUrl || !resourceForm.resourceUrl.trim()) {
            alert('Please enter a resource URL');
            return;
        }

        // Validate resource limits
        const leetcodeCount = lessonResources.filter(r => r.resourceType === 'LEETCODE').length;
        const githubCount = lessonResources.filter(r => r.resourceType === 'GITHUB').length;
        const gfgCount = lessonResources.filter(r => r.resourceType === 'GFG').length;

        if (resourceForm.resourceType === 'LEETCODE' && leetcodeCount >= 3) {
            alert('⚠️ Maximum 3 LeetCode links allowed per lesson');
            return;
        }
        if (resourceForm.resourceType === 'GITHUB' && githubCount >= 1) {
            alert('⚠️ Maximum 1 GitHub link allowed per lesson');
            return;
        }
        if (resourceForm.resourceType === 'GFG' && gfgCount >= 1) {
            alert('⚠️ Maximum 1 GFG link allowed per lesson');
            return;
        }

        setSaving(true);
        try {
            const resource = await ApiService.addResourceToLesson(
                selectedCourse.courseId,
                selectedLesson.lessonId,
                resourceForm
            );

            console.log('✅ Resource created:', resource);
            alert('✅ Resource added successfully!');
            await fetchResourcesForLesson(selectedCourse.courseId, selectedLesson.lessonId);
            setShowResourceModal(false);
            resetResourceForm();
        } catch (error) {
            console.error('Error creating resource:', error);
            alert('❌ Failed to add resource: ' + error.message);
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteResource = async (resourceId) => {
        if (!window.confirm('Are you sure you want to delete this resource?')) return;

        try {
            const ok = await ApiService.deleteResource(
                selectedCourse.courseId,
                selectedLesson.lessonId,
                resourceId
            );

            if (ok === false) {
                alert('❌ Error deleting resource: request failed');
                return;
            }

            alert('✅ Resource deleted successfully!');
            await fetchResourcesForLesson(selectedCourse.courseId, selectedLesson.lessonId);
        } catch (error) {
            console.error('Error deleting resource:', error);
            alert('❌ Failed to delete resource: ' + error.message);
        }
    };

    // ========================================
    // FORM RESET HELPERS
    // ========================================

    const resetCourseForm = () => {
        setCourseForm({
            courseTitle: '',
            courseDescription: '',
            category: '',
            difficulty: 'Beginner',
            instructor: '',
            duration: '',
            students: 0,
            rating: 4.0
        });
    };

    const resetLessonForm = () => {
        setLessonForm({
            lessonName: '',
            videoUrl: '',
            duration: '',
            courseId: null
        });
        setVideoUploadState({ uploading: false, percent: 0, videoId: null, error: null });
    };

    const resetResourceForm = () => {
        setResourceForm({
            resourceType: 'LEETCODE',
            resourceUrl: '',
            resourceTitle: '',
            displayOrder: lessonResources.length + 1
        });
    };

    // ========================================
    // MODAL HANDLERS
    // ========================================

    const openCreateCourseModal = () => {
        resetCourseForm();
        setEditingCourse(null);
        setShowCourseModal(true);
    };

    const openEditCourseModal = (course) => {
        setCourseForm({
            courseTitle: course.courseTitle,
            courseDescription: course.courseDescription,
            category: course.category,
            difficulty: course.difficulty,
            instructor: course.instructor,
            duration: course.duration,
            students: course.students,
            rating: course.rating
        });
        setEditingCourse(course);
        setShowCourseModal(true);
    };

    const openCreateLessonModal = () => {
        if (!selectedCourse) {
            alert('Please select a course first');
            return;
        }
        resetLessonForm();
        setEditingLesson(null);
        setShowLessonModal(true);
    };

    const openEditLessonModal = (lesson) => {
        setLessonForm({
            lessonName: lesson.lessonName,
            videoUrl: lesson.videoUrl,
            duration: lesson.duration,
            courseId: selectedCourse.courseId
        });
        setEditingLesson(lesson);
        setShowLessonModal(true);
    };

    const openResourceModal = (lesson) => {
        setSelectedLesson(lesson);
        fetchResourcesForLesson(selectedCourse.courseId, lesson.lessonId);
        resetResourceForm();
        setShowResourceModal(true);
    };

    const getResourceIcon = (type) => {
        switch(type) {
            case 'LEETCODE': return <Code className="text-orange-400" size={20} />;
            case 'GITHUB': return <Github className="text-white" size={20} />;
            case 'GFG': return <BookOpen className="text-green-400" size={20} />;
            default: return <ExternalLink size={20} />;
        }
    };

    const getResourceColor = (type) => {
        switch(type) {
            case 'LEETCODE': return 'bg-orange-500/10 border-orange-500/30 text-orange-400';
            case 'GITHUB': return 'bg-gray-700/50 border-gray-600 text-white';
            case 'GFG': return 'bg-green-500/10 border-green-500/30 text-green-400';
            default: return 'bg-blue-500/10 border-blue-500/30 text-blue-400';
        }
    };

    // Phase 2: transcoding pipeline status badge
    const getVideoStatusBadge = (status) => {
        switch (status) {
            case 'READY': return { label: '✅ Ready', cls: 'bg-green-500/20 border-green-500/30 text-green-400' };
            case 'PROCESSING': return { label: '⚙️ Transcoding', cls: 'bg-blue-500/20 border-blue-500/30 text-blue-400' };
            case 'QUEUED': return { label: '⏳ Processing in Cloud Queue', cls: 'bg-yellow-500/20 border-yellow-500/30 text-yellow-300' };
            case 'UPLOADING': return { label: '📤 Uploading', cls: 'bg-purple-500/20 border-purple-500/30 text-purple-300' };
            case 'FAILED': return { label: '❌ Failed', cls: 'bg-red-500/20 border-red-500/30 text-red-400' };
            default: return { label: '⌛ Pending', cls: 'bg-gray-600/20 border-gray-500/30 text-gray-300' };
        }
    };

    const formatFileSize = (bytes) => {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    if (loading) {
        return (
            <div className="min-h-screen pt-24 flex items-center justify-center">
                <div className="text-center">
                    <div className="w-16 h-16 border-4 border-neon-cyan border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-white text-xl">Loading Admin Panel...</p>
                </div>
            </div>
        );
    }
    return (
        <div className="min-h-screen pt-20 pb-12">
            <div className="container mx-auto px-4 max-w-[1400px]">
                {/* Header */}
                <motion.div
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mb-8"
                >
                    <h1 className="text-4xl md:text-5xl font-bold text-white mb-2">
                        Admin Panel
                    </h1>
                    <p className="text-gray-400">
                        Welcome back, <span className="text-neon-cyan font-semibold">{user?.username}</span>!
                    </p>
                </motion.div>

                {/* Tabs */}
                <div className="flex gap-4 mb-8">
                    <button
                        onClick={() => setActiveTab('courses')}
                        className={`px-6 py-3 rounded-xl font-semibold transition-all ${
                            activeTab === 'courses'
                                ? 'bg-neon-purple text-white'
                                : 'bg-white/5 text-gray-400 hover:bg-white/10'
                        }`}
                    >
                        Courses ({courses.length})
                    </button>
                    <button
                        onClick={() => {
                            if (!selectedCourse) {
                                alert('Select a course first');
                                return;
                            }
                            setActiveTab('lessons');
                            fetchLessonsForCourse(selectedCourse.courseId);
                        }}
                        className={`px-6 py-3 rounded-xl font-semibold transition-all ${
                            activeTab === 'lessons'
                                ? 'bg-neon-purple text-white'
                                : 'bg-white/5 text-gray-400 hover:bg-white/10'
                        }`}
                    >
                        Lessons {selectedCourse && `(${lessons.length})`}
                    </button>
                    <button
                        onClick={() => setActiveTab('metrics')}
                        className={`px-6 py-3 rounded-xl font-semibold transition-all flex items-center gap-2 ${
                            activeTab === 'metrics'
                                ? 'bg-neon-cyan text-black'
                                : 'bg-white/5 text-gray-400 hover:bg-white/10'
                        }`}
                    >
                        <Activity size={18} />
                        Cloud Metrics
                    </button>
                </div>

                {/* CLOUD METRICS TAB (Phase 4: live autoscaler dashboard) */}
                {activeTab === 'metrics' && <CloudMetricsPanel />}

                {/* COURSES TAB */}
                {activeTab === 'courses' && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                    >
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-2xl font-bold text-white">Manage Courses</h2>
                            <button
                                onClick={openCreateCourseModal}
                                className="px-6 py-3 bg-neon-cyan text-white rounded-xl font-semibold hover:bg-neon-cyan/80 transition-all flex items-center gap-2"
                            >
                                <Plus size={20} />
                                Create Course
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {courses.map((course) => (
                                <div
                                    key={course.courseId}
                                    className={`bg-white/5 backdrop-blur-sm rounded-2xl p-6 border transition-all cursor-pointer ${
                                        selectedCourse?.courseId === course.courseId
                                            ? 'border-neon-cyan'
                                            : 'border-white/10 hover:border-white/20'
                                    }`}
                                    onClick={() => setSelectedCourse(course)}
                                >
                                    <h3 className="text-xl font-bold text-white mb-2">{course.courseTitle}</h3>
                                    <p className="text-gray-400 text-sm mb-4 line-clamp-2">{course.courseDescription}</p>

                                    <div className="flex items-center gap-2 mb-4">
                    <span className="px-3 py-1 bg-neon-purple/20 text-neon-purple text-xs font-semibold rounded-full">
                      {course.category}
                    </span>
                                        <span className="px-3 py-1 bg-neon-cyan/20 text-neon-cyan text-xs font-semibold rounded-full">
                      {course.difficulty}
                    </span>
                                    </div>

                                    <div className="flex gap-2">
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                openEditCourseModal(course);
                                            }}
                                            className="flex-1 px-4 py-2 bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-all flex items-center justify-center gap-2"
                                        >
                                            <Edit size={16} />
                                            Edit
                                        </button>
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleDeleteCourse(course.courseId);
                                            }}
                                            className="flex-1 px-4 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-all flex items-center justify-center gap-2"
                                        >
                                            <Trash2 size={16} />
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </motion.div>
                )}

                {/* LESSONS TAB */}
                {activeTab === 'lessons' && selectedCourse && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                    >
                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h2 className="text-2xl font-bold text-white">Manage Lessons</h2>
                                <p className="text-gray-400">Course: {selectedCourse.courseTitle}</p>
                            </div>
                            <button
                                onClick={openCreateLessonModal}
                                className="px-6 py-3 bg-neon-cyan text-white rounded-xl font-semibold hover:bg-neon-cyan/80 transition-all flex items-center gap-2"
                            >
                                <Plus size={20} />
                                Create Lesson
                            </button>
                        </div>

                        <div className="space-y-4">
                            {lessons.map((lesson, index) => (
                                <div
                                    key={lesson.lessonId}
                                    className="bg-white/5 backdrop-blur-sm rounded-2xl p-6 border border-white/10 hover:border-white/20 transition-all"
                                >
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-3 mb-2">
                        <span className="px-3 py-1 bg-white/10 rounded-lg text-sm font-bold text-gray-400">
                          #{index + 1}
                        </span>
                                                <h3 className="text-xl font-bold text-white">{lesson.lessonName}</h3>
                                            </div>

                                            <p className="text-gray-400 text-sm mb-3">
                                                📹 Video: {lesson.videoUrl || 'No video URL'}
                                            </p>
                                            <p className="text-gray-400 text-sm mb-4">
                                                ⏱️ Duration: {lesson.duration}
                                            </p>

                                            {/* Phase 2: video upload/transcode status */}
                                            {lesson.video && (
                                                <div className="flex items-center gap-2 mb-4">
                                                    <span className={`px-3 py-1 rounded-lg text-xs font-semibold border ${getVideoStatusBadge(lesson.video.status).cls}`}>
                                                        🎬 {getVideoStatusBadge(lesson.video.status).label}
                                                    </span>
                                                    {lesson.video.fileSize && (
                                                        <span className="text-xs text-gray-500">
                                                            {formatFileSize(lesson.video.fileSize)}
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {/* Resources Display */}
                                            {lesson.resources && lesson.resources.length > 0 && (
                                                <div className="mb-4">
                                                    <p className="text-sm text-gray-400 mb-2">
                                                        📎 Resources: {lesson.resources.length}
                                                    </p>
                                                    <div className="flex flex-wrap gap-2">
                                                        {lesson.resources.map((resource) => (
                                                            <span
                                                                key={resource.id}
                                                                className={`px-3 py-1 rounded-lg text-xs font-semibold border ${getResourceColor(resource.resourceType)}`}
                                                            >
                                {resource.resourceType}
                              </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex flex-col gap-2">
                                            <button
                                                onClick={() => openQuizModal(lesson)}
                                                className="px-4 py-2 bg-yellow-500/20 text-yellow-300 rounded-lg hover:bg-yellow-500/30 transition-all flex items-center gap-2 text-sm font-semibold"
                                            >
                                                <Brain size={16} />
                                                Quiz MCQs
                                            </button>
                                            <button
                                                onClick={() => openResourceModal(lesson)}
                                                className="px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg hover:bg-purple-500/30 transition-all flex items-center gap-2 text-sm font-semibold"
                                            >
                                                <Settings size={16} />
                                                Resources
                                            </button>
                                            <button
                                                onClick={() => openEditLessonModal(lesson)}
                                                className="px-4 py-2 bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-all flex items-center gap-2 text-sm font-semibold"
                                            >
                                                <Edit size={16} />
                                                Edit
                                            </button>
                                            <button
                                                onClick={() => handleDeleteLesson(lesson.lessonId)}
                                                className="px-4 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-all flex items-center gap-2"
                                            >
                                                <Trash2 size={16} />
                                                Delete
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </motion.div>
                )}

                {/* COURSE MODAL */}
                {showCourseModal && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-dark-800 rounded-2xl p-8 max-w-2xl w-full border border-white/10 max-h-[90vh] overflow-y-auto"
                        >
                            <div className="flex justify-between items-center mb-6">
                                <h2 className="text-2xl font-bold text-white">
                                    {editingCourse ? 'Edit Course' : 'Create New Course'}
                                </h2>
                                <button
                                    onClick={() => {
                                        setShowCourseModal(false);
                                        setEditingCourse(null);
                                    }}
                                    className="text-gray-400 hover:text-white"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-semibold text-gray-300 mb-2">Course Title</label>
                                    <input
                                        type="text"
                                        value={courseForm.courseTitle}
                                        onChange={(e) => setCourseForm({...courseForm, courseTitle: e.target.value})}
                                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                        placeholder="e.g., Complete Web Development Bootcamp"
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-semibold text-gray-300 mb-2">Description</label>
                                    <textarea
                                        value={courseForm.courseDescription}
                                        onChange={(e) => setCourseForm({...courseForm, courseDescription: e.target.value})}
                                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan h-32 resize-none"
                                        placeholder="Course description..."
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Category</label>
                                        <input
                                            type="text"
                                            value={courseForm.category}
                                            onChange={(e) => setCourseForm({...courseForm, category: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                            placeholder="e.g., Web Development"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Difficulty</label>
                                        <select
                                            value={courseForm.difficulty}
                                            onChange={(e) => setCourseForm({...courseForm, difficulty: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                        >
                                            <option value="Beginner">Beginner</option>
                                            <option value="Intermediate">Intermediate</option>
                                            <option value="Advanced">Advanced</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Instructor</label>
                                        <input
                                            type="text"
                                            value={courseForm.instructor}
                                            onChange={(e) => setCourseForm({...courseForm, instructor: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                            placeholder="Instructor name"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Duration</label>
                                        <input
                                            type="text"
                                            value={courseForm.duration}
                                            onChange={(e) => setCourseForm({...courseForm, duration: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                            placeholder="e.g., 12 weeks"
                                        />
                                    </div>
                                </div>

                                <div className="flex gap-4 pt-4">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowCourseModal(false);
                                            setEditingCourse(null);
                                        }}
                                        className="flex-1 px-6 py-3 bg-white/5 text-white rounded-xl hover:bg-white/10 transition-all"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={editingCourse ? handleUpdateCourse : handleCreateCourse}
                                        disabled={saving}
                                        className="flex-1 px-6 py-3 bg-neon-cyan text-white rounded-xl hover:bg-neon-cyan/80 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Save size={20} />
                                        {saving ? 'Saving...' : editingCourse ? 'Update' : 'Create'}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}

                {/* LESSON MODAL */}
                {showLessonModal && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-dark-800 rounded-2xl p-8 max-w-2xl w-full border border-white/10"
                        >
                            <div className="flex justify-between items-center mb-6">
                                <h2 className="text-2xl font-bold text-white">
                                    {editingLesson ? 'Edit Lesson' : 'Create New Lesson'}
                                </h2>
                                <button
                                    onClick={() => {
                                        setShowLessonModal(false);
                                        setEditingLesson(null);
                                    }}
                                    className="text-gray-400 hover:text-white"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-semibold text-gray-300 mb-2">Lesson Name</label>
                                    <input
                                        type="text"
                                        value={lessonForm.lessonName}
                                        onChange={(e) => setLessonForm({...lessonForm, lessonName: e.target.value})}
                                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                        placeholder="e.g., Introduction to React"
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-semibold text-gray-300 mb-2">YouTube Video URL</label>
                                    <input
                                        type="text"
                                        value={lessonForm.videoUrl}
                                        onChange={(e) => setLessonForm({...lessonForm, videoUrl: e.target.value})}
                                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                        placeholder="https://youtu.be/..."
                                    />
                                </div>

                                {/* Phase 2: direct-to-MinIO video upload */}
                                <div>
                                    <label className="block text-sm font-semibold text-gray-300 mb-2">
                                        Or upload a video file (MP4, MOV, MKV)
                                    </label>
                                    <input
                                        type="file"
                                        accept=".mp4,.mov,.mkv,video/mp4,video/quicktime,video/x-matroska"
                                        disabled={videoUploadState.uploading}
                                        onChange={(e) => setLessonForm({ ...lessonForm, videoFile: e.target.files[0] || null })}
                                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-gray-300 focus:outline-none focus:border-neon-cyan file:mr-4 file:px-4 file:py-2 file:rounded-lg file:border-0 file:bg-neon-cyan/20 file:text-neon-cyan file:font-semibold hover:file:bg-neon-cyan/30"
                                    />

                                    {/* Upload progress bar (0-100%) */}
                                    {videoUploadState.uploading && (
                                        <div className="mt-4">
                                            <div className="flex justify-between text-xs text-gray-400 mb-1">
                                                <span>Upload Progress:</span>
                                                <span className="text-neon-cyan font-bold">
                                                    {videoUploadState.percent
                                                        ? `Upload Progress: ${videoUploadState.percent}%`
                                                        : 'Uploading...'}
                                                </span>
                                            </div>
                                            <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-gradient-to-r from-neon-purple to-neon-cyan transition-all duration-200"
                                                    style={{ width: `${videoUploadState.percent}%` }}
                                                ></div>
                                            </div>
                                        </div>
                                    )}

                                    {/* Queued-for-transcoding badge */}
                                    {!videoUploadState.uploading && videoUploadState.videoId && videoUploadState.percent === 100 && (
                                        <div className="mt-4 px-3 py-2 rounded-lg text-xs font-semibold border bg-yellow-500/20 border-yellow-500/30 text-yellow-300 inline-block">
                                            ⏳ Processing in Cloud Queue
                                        </div>
                                    )}
                                    {videoUploadState.error && (
                                        <div className="mt-4 px-3 py-2 rounded-lg text-xs font-semibold border bg-red-500/20 border-red-500/30 text-red-400 inline-block">
                                            ❌ {videoUploadState.error}
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-sm font-semibold text-gray-300 mb-2">Duration</label>
                                    <input
                                        type="text"
                                        value={lessonForm.duration}
                                        onChange={(e) => setLessonForm({...lessonForm, duration: e.target.value})}
                                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                        placeholder="e.g., 15 min"
                                    />
                                </div>

                                <div className="flex gap-4 pt-4">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowLessonModal(false);
                                            setEditingLesson(null);
                                        }}
                                        className="flex-1 px-6 py-3 bg-white/5 text-white rounded-xl hover:bg-white/10 transition-all"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={editingLesson ? handleUpdateLesson : handleCreateLesson}
                                        disabled={saving || videoUploadState.uploading}
                                        className="flex-1 px-6 py-3 bg-neon-cyan text-white rounded-xl hover:bg-neon-cyan/80 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Save size={20} />
                                        {videoUploadState.uploading
                                            ? `Uploading... ${videoUploadState.percent || 0}%`
                                            : saving ? 'Saving...'
                                            : editingLesson ? 'Update' : 'Create'}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}

                {/* RESOURCE MODAL */}
                {showResourceModal && selectedLesson && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-dark-800 rounded-2xl p-8 max-w-4xl w-full border border-white/10 max-h-[90vh] overflow-y-auto"
                        >
                            <div className="flex justify-between items-center mb-6">
                                <div>
                                    <h2 className="text-2xl font-bold text-white mb-1">Manage Resources</h2>
                                    <p className="text-gray-400 text-sm">Lesson: {selectedLesson.lessonName}</p>
                                </div>
                                <button
                                    onClick={() => {
                                        setShowResourceModal(false);
                                        setSelectedLesson(null);
                                        setLessonResources([]);
                                    }}
                                    className="text-gray-400 hover:text-white"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            {/* Resource Limits Info */}
                            <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 mb-6">
                                <div className="flex items-start gap-3">
                                    <AlertCircle size={20} className="text-blue-400 flex-shrink-0 mt-0.5" />
                                    <div className="text-sm text-blue-300">
                                        <p className="font-semibold mb-1">Resource Limits:</p>
                                        <ul className="space-y-1 text-blue-400">
                                            <li>• Maximum 3 LeetCode problems</li>
                                            <li>• Maximum 1 GitHub repository</li>
                                            <li>• Maximum 1 GeeksforGeeks article</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            {/* Add Resource Form */}
                            <div className="bg-white/5 rounded-xl p-6 mb-6 border border-white/10">
                                <h3 className="text-lg font-bold text-white mb-4">Add New Resource</h3>

                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Resource Type</label>
                                        <select
                                            value={resourceForm.resourceType}
                                            onChange={(e) => setResourceForm({...resourceForm, resourceType: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                        >
                                            <option value="LEETCODE">LeetCode Problem</option>
                                            <option value="GITHUB">GitHub Repository</option>
                                            <option value="GFG">GeeksforGeeks Article</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Resource Title</label>
                                        <input
                                            type="text"
                                            value={resourceForm.resourceTitle}
                                            onChange={(e) => setResourceForm({...resourceForm, resourceTitle: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                            placeholder="e.g., Two Sum Problem"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Resource URL</label>
                                        <input
                                            type="text"
                                            value={resourceForm.resourceUrl}
                                            onChange={(e) => setResourceForm({...resourceForm, resourceUrl: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                            placeholder="https://..."
                                        />
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleCreateResource}
                                        disabled={saving}
                                        className="w-full px-6 py-3 bg-neon-cyan text-white rounded-xl hover:bg-neon-cyan/80 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Plus size={20} />
                                        {saving ? 'Adding...' : 'Add Resource'}
                                    </button>
                                </div>
                            </div>

                            {/* Existing Resources */}
                            <div>
                                <h3 className="text-lg font-bold text-white mb-4">
                                    Existing Resources ({lessonResources.length})
                                </h3>

                                {lessonResources.length === 0 ? (
                                    <div className="text-center py-8 text-gray-400">
                                        <p>No resources added yet</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {lessonResources.map((resource) => (
                                            <div
                                                key={resource.id}
                                                className={`p-4 rounded-xl border flex items-center justify-between ${getResourceColor(resource.resourceType)}`}
                                            >
                                                <div className="flex items-center gap-3 flex-1">
                                                    {getResourceIcon(resource.resourceType)}
                                                    <div>
                                                        <p className="font-semibold">{resource.resourceTitle}</p>
                                                        <p className="text-xs opacity-70 truncate max-w-md">{resource.resourceUrl}</p>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2">
                                                    <a
                                                        href={resource.resourceUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="p-2 hover:bg-white/10 rounded-lg transition-all"
                                                    >
                                                        <ExternalLink size={16} />
                                                    </a>
                                                    <button
                                                        onClick={() => handleDeleteResource(resource.id)}
                                                        className="p-2 hover:bg-red-500/20 rounded-lg transition-all"
                                                    >
                                                        <Trash2 size={16} className="text-red-400" />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}

                {/* QUIZ MCQS MODAL */}
                {showQuizModal && selectedLesson && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-dark-800 rounded-2xl p-8 max-w-4xl w-full border border-white/10 max-h-[90vh] overflow-y-auto"
                        >
                            <div className="flex justify-between items-center mb-6">
                                <div>
                                    <h2 className="text-2xl font-bold text-white mb-1 flex items-center gap-2">
                                        <Brain className="text-yellow-400" size={24} />
                                        Manage Quiz MCQs
                                    </h2>
                                    <p className="text-gray-400 text-sm">Lesson: {selectedLesson.lessonName}</p>
                                </div>
                                <button
                                    onClick={() => {
                                        setShowQuizModal(false);
                                        setSelectedLesson(null);
                                        setLessonQuizzes([]);
                                    }}
                                    className="text-gray-400 hover:text-white"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            {/* Add Quiz Form */}
                            <div className="bg-white/5 rounded-xl p-6 border border-white/10 mb-8">
                                <h3 className="text-lg font-bold text-white mb-4">Add Custom Quiz Question</h3>
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-gray-300 mb-2">Question</label>
                                        <input
                                            type="text"
                                            value={quizForm.question}
                                            onChange={(e) => setQuizForm({...quizForm, question: e.target.value})}
                                            className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                            placeholder="e.g. What is the purpose of useEffect in React?"
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-semibold text-gray-300 mb-2">Option A</label>
                                            <input
                                                type="text"
                                                value={quizForm.optionA}
                                                onChange={(e) => setQuizForm({...quizForm, optionA: e.target.value})}
                                                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                                placeholder="Option A"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-semibold text-gray-300 mb-2">Option B</label>
                                            <input
                                                type="text"
                                                value={quizForm.optionB}
                                                onChange={(e) => setQuizForm({...quizForm, optionB: e.target.value})}
                                                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                                placeholder="Option B"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-semibold text-gray-300 mb-2">Option C</label>
                                            <input
                                                type="text"
                                                value={quizForm.optionC}
                                                onChange={(e) => setQuizForm({...quizForm, optionC: e.target.value})}
                                                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                                placeholder="Option C (optional)"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-semibold text-gray-300 mb-2">Option D</label>
                                            <input
                                                type="text"
                                                value={quizForm.optionD}
                                                onChange={(e) => setQuizForm({...quizForm, optionD: e.target.value})}
                                                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                                placeholder="Option D (optional)"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-semibold text-gray-300 mb-2">Correct Answer</label>
                                            <select
                                                value={quizForm.correctOption}
                                                onChange={(e) => setQuizForm({...quizForm, correctOption: parseInt(e.target.value, 10)})}
                                                className="w-full px-4 py-3 bg-dark-900 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                            >
                                                <option value={0}>Option A (Index 0)</option>
                                                <option value={1}>Option B (Index 1)</option>
                                                <option value={2}>Option C (Index 2)</option>
                                                <option value={3}>Option D (Index 3)</option>
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-sm font-semibold text-gray-300 mb-2">Explanation</label>
                                            <input
                                                type="text"
                                                value={quizForm.explanation}
                                                onChange={(e) => setQuizForm({...quizForm, explanation: e.target.value})}
                                                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-neon-cyan"
                                                placeholder="Why is this answer correct?"
                                            />
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleCreateQuiz}
                                        disabled={saving}
                                        className="w-full px-6 py-3 bg-yellow-500 text-dark-900 font-bold rounded-xl hover:bg-yellow-400 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Plus size={20} />
                                        {saving ? 'Adding Question...' : 'Add Quiz Question'}
                                    </button>
                                </div>
                            </div>

                            {/* Existing Quiz Questions */}
                            <div>
                                <h3 className="text-lg font-bold text-white mb-4">
                                    Lesson Quiz Questions ({lessonQuizzes.length})
                                </h3>

                                {lessonQuizzes.length === 0 ? (
                                    <div className="text-center py-8 text-gray-400">
                                        <p>No custom quiz questions added yet</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {lessonQuizzes.map((quiz, qIdx) => (
                                            <div
                                                key={quiz.id || qIdx}
                                                className="p-4 rounded-xl border border-white/10 bg-white/5"
                                            >
                                                <p className="font-bold text-white text-base mb-2">
                                                    Q{qIdx + 1}: {quiz.question}
                                                </p>
                                                <div className="grid grid-cols-2 gap-2 text-xs text-gray-300 mb-2">
                                                    {Array.isArray(quiz.options) && quiz.options.map((opt, oIdx) => (
                                                        <span
                                                            key={oIdx}
                                                            className={`p-2 rounded-lg border ${
                                                                oIdx === quiz.correctOption
                                                                    ? 'bg-green-500/20 border-green-500/50 text-green-300 font-semibold'
                                                                    : 'bg-white/5 border-white/10'
                                                            }`}
                                                        >
                                                            {String.fromCharCode(65 + oIdx)}: {opt} {oIdx === quiz.correctOption && '✓'}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminPageNew;
