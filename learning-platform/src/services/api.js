// Node.js (Express) backend - Phase 1 cloud migration
import axios from 'axios';

const API_BASE_URL =
    process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

class ApiService {
    // ============================================
    // COURSE METHODS
    // ============================================

    async getAllCourses() {
        try {
            const response = await fetch(`${API_BASE_URL}/courses`, {
                credentials: 'include'
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();
            return Array.isArray(data) ? data : (data.courses || []);
        } catch (error) {
            console.error('❌ Error fetching courses:', error);
            return [];
        }
    }

    async getCourseById(id) {
        try {
            console.log('🎯 ApiService: Fetching course ID:', id);
            const response = await fetch(`${API_BASE_URL}/courses/${id}`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const course = await response.json();
            console.log('✅ ApiService: Course received:', course);
            return course;
        } catch (error) {
            console.error('❌ ApiService: Error fetching course:', error);
            throw error;
        }
    }

    // ============================================
    // LESSON METHODS (WITH RESOURCES)
    // ============================================

    async getLessonsByCourse(courseId) {
        try {
            console.log('🎯 ApiService: Fetching lessons for course:', courseId);
            const response = await fetch(`${API_BASE_URL}/courses/${courseId}/lessons`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const lessons = await response.json();
            console.log('✅ ApiService: Found lessons:', lessons);
            return lessons;
        } catch (error) {
            console.error('❌ ApiService: Error fetching lessons:', error);
            return [];
        }
    }

    async getLessonById(courseId, lessonId) {
        try {
            console.log('🎯 ApiService: Fetching lesson:', lessonId, 'from course:', courseId);
            const response = await fetch(`${API_BASE_URL}/courses/${courseId}/lessons/${lessonId}`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const lesson = await response.json();
            console.log('✅ ApiService: Lesson received:', lesson);
            return lesson;
        } catch (error) {
            console.error('❌ ApiService: Error fetching lesson:', error);
            throw error;
        }
    }

    // ============================================
    // RESOURCE METHODS
    // ============================================

    async getResourcesByLesson(courseId, lessonId) {
        try {
            console.log('🎯 ApiService: Fetching resources for lesson:', lessonId);
            const response = await fetch(`${API_BASE_URL}/courses/${courseId}/lessons/${lessonId}/resources`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const resources = await response.json();
            console.log('✅ ApiService: Found resources:', resources);
            return resources;
        } catch (error) {
            console.error('❌ ApiService: Error fetching resources:', error);
            return [];
        }
    }

    async addResourceToLesson(courseId, lessonId, resource) {
        try {
            console.log('🎯 ApiService: Adding resource to lesson:', lessonId);
            console.log('   📦 Resource data received:', resource);

            const resourceData = {
                title: resource.title || resource.name || resource.resourceTitle || '',
                type: resource.type || resource.resourceType || '',
                url: resource.url || resource.resourceUrl || '',
                description: resource.description || ''
            };

            console.log('   📤 Sending to backend:', resourceData);

            const response = await fetch(`${API_BASE_URL}/courses/${courseId}/lessons/${lessonId}/resources`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(resourceData),
            });

            if (!response.ok) {
                let errMsg = `HTTP error! status: ${response.status}`;
                try {
                    const err = await response.json();
                    if (err && err.error) errMsg = err.error;
                } catch (_) { /* non-JSON body */ }
                console.error('❌ Backend error:', errMsg);
                throw new Error(errMsg);
            }

            const savedResource = await response.json();
            console.log('✅ ApiService: Resource added:', savedResource);
            return savedResource;
        } catch (error) {
            console.error('❌ ApiService: Error adding resource:', error);
            throw error;
        }
    }

    async deleteResource(courseId, lessonId, resourceId) {
        try {
            console.log('🎯 ApiService: Deleting resource:', resourceId);
            const response = await fetch(`${API_BASE_URL}/courses/${courseId}/lessons/${lessonId}/resources/${resourceId}`, {
                method: 'DELETE',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                let errMsg = `HTTP error! status: ${response.status}`;
                try {
                    const err = await response.json();
                    if (err && err.error) errMsg = err.error;
                } catch (_) { /* non-JSON body */ }
                console.error('❌ Backend error:', errMsg);
                throw new Error(errMsg);
            }

            console.log('✅ ApiService: Resource deleted');
            return true;
        } catch (error) {
            console.error('❌ ApiService: Error deleting resource:', error);
            throw error;
        }
    }

    // ============================================
    // PROGRESS TRACKING APIs
    // ============================================

    async recordVideoPlay(userId, lessonId) {
        try {
            const response = await fetch(`${API_BASE_URL}/progress/play`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: `userId=${userId}&lessonId=${lessonId}`
            });
            return response.json();
        } catch (error) {
            console.error('❌ Error recording video play:', error);
            return null;
        }
    }

    async recordVideoPause(userId, lessonId, currentPosition) {
        try {
            const response = await fetch(`${API_BASE_URL}/progress/pause`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: `userId=${userId}&lessonId=${lessonId}&currentPosition=${currentPosition}`
            });
            return response.json();
        } catch (error) {
            console.error('❌ Error recording video pause:', error);
            return null;
        }
    }

    async markLessonComplete(userId, lessonId) {
        try {
            const response = await fetch(`${API_BASE_URL}/progress/complete`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: `userId=${userId}&lessonId=${lessonId}`
            });
            return response.json();
        } catch (error) {
            console.error('❌ Error marking lesson complete:', error);
            return null;
        }
    }

    async updateWatchTime(userId, lessonId, watchTimeSeconds) {
        try {
            const response = await fetch(`${API_BASE_URL}/progress/watch-time`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: `userId=${userId}&lessonId=${lessonId}&watchTimeSeconds=${watchTimeSeconds}`
            });
            return response.json();
        } catch (error) {
            console.error('❌ Error updating watch time:', error);
            return null;
        }
    }

    async getUserProgress(userId) {
        try {
            const response = await fetch(`${API_BASE_URL}/progress/users/${userId}/dashboard`, {
                credentials: 'include'
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        } catch (error) {
            console.error('❌ Error fetching user progress:', error);
            return null;
        }
    }

    // ============================================
    // AUTH METHODS
    // ============================================

    async getCurrentUser() {
        try {
            console.log('🔐 Fetching current user...');
            const response = await fetch(`${API_BASE_URL}/auth/me`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                }
            });

            if (!response.ok) {
                console.log('❌ Response not OK:', response.status);
                return null;
            }

            const data = await response.json();
            console.log('✅ User data received:', data);
            console.log('  - isAdmin:', data.isAdmin);
            return data;
        } catch (error) {
            console.error('❌ Error fetching current user:', error);
            return null;
        }
    }

    async logout() {
        try {
            const response = await fetch(`${API_BASE_URL}/auth/logout`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                }
            });
            return response.ok;
        } catch (error) {
            console.error('❌ Error during logout:', error);
            return false;
        }
    }

    // ============================================
    // STREAK METHODS
    // ============================================

    async getUserStreak(userId) {
        try {
            console.log('🔥 ApiService: Fetching streak for user:', userId);
            const response = await fetch(`${API_BASE_URL}/streaks/${userId}`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const streak = await response.json();
            console.log('✅ ApiService: Streak data:', streak);
            return streak;
        } catch (error) {
            console.error('❌ ApiService: Error fetching streak:', error);
            return {
                currentStreak: 0,
                longestStreak: 0,
                totalLessonsCompleted: 0
            };
        }
    }

    // ============================================
    // VIDEO UPLOAD APIs (Phase 2: MinIO/S3 + RabbitMQ)
    // ============================================

    // Step 1: ask backend for a presigned PUT URL
    async getUploadUrl(data) {
        try {
            const response = await fetch(`${API_BASE_URL}/videos/upload-url`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data), // { filename, fileType, lessonId, courseId }
            });
            if (!response.ok) {
                const errorText = await response.text();
                console.error('❌ upload-url error:', errorText);
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json(); // { uploadUrl, s3Key, videoId }
        } catch (error) {
            console.error('❌ Error requesting upload URL:', error);
            throw error;
        }
    }

    // Step 2: direct browser -> MinIO/S3 upload with live progress (0-100%)
    async uploadToS3(uploadUrl, file, onProgress) {
        try {
            const response = await axios.put(uploadUrl, file, {
                headers: { 'Content-Type': file.type || 'video/mp4' },
                onUploadProgress: (progressEvent) => {
                    if (!onProgress) return;
                    if (progressEvent.total) {
                        const percent = Math.round(
                            (progressEvent.loaded * 100) / progressEvent.total
                        );
                        onProgress(percent, progressEvent);
                    } else {
                        onProgress(null, progressEvent); // indeterminate
                    }
                },
            });
            return response.status === 200;
        } catch (error) {
            console.error('❌ Error uploading to S3/MinIO:', error);
            throw error;
        }
    }

    // Step 3: tell the backend the upload finished -> enqueue RabbitMQ job
    async notifyUploadComplete(data) {
        try {
            const response = await fetch(`${API_BASE_URL}/videos/upload-complete`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data), // { videoId, lessonId, s3Key, fileSize }
            });
            if (!response.ok) {
                const errorText = await response.text();
                console.error('❌ upload-complete error:', errorText);
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        } catch (error) {
            console.error('❌ Error notifying upload complete:', error);
            throw error;
        }
    }

    // Poll transcoding status: PENDING | UPLOADING | QUEUED | PROCESSING | READY | FAILED
    async getVideoStatus(videoId) {
        try {
            const response = await fetch(`${API_BASE_URL}/videos/${videoId}/status`, {
                method: 'GET',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        } catch (error) {
            console.error('❌ Error fetching video status:', error);
            return null;
        }
    }

    // ============================================
    // QUIZ APIs (Phase 4: interactive lesson quizzes)
    // ============================================

    async getQuizzesForLesson(lessonId) {
        try {
            const response = await fetch(`${API_BASE_URL}/quizzes/lesson/${lessonId}`, {
                method: 'GET',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json(); // { lessonId, count, quizzes: [...] }
        } catch (error) {
            console.error('❌ Error fetching quizzes:', error);
            return { lessonId, count: 0, quizzes: [] };
        }
    }

    async submitQuiz({ userId, lessonId, answers }) {
        try {
            const response = await fetch(`${API_BASE_URL}/quizzes/submit`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, lessonId, answers }),
            });
            if (!response.ok) {
                const errText = await response.text();
                console.error('❌ quiz submit error:', errText);
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json(); // { score, total, percentage, passed, results }
        } catch (error) {
            console.error('❌ Error submitting quiz:', error);
            throw error;
        }
    }

    async createQuiz({ lessonId, question, options, correctOption, explanation }) {
        try {
            const response = await fetch(`${API_BASE_URL}/quizzes`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lessonId, question, options, correctOption, explanation }),
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        } catch (error) {
            console.error('❌ Error creating quiz:', error);
            throw error;
        }
    }

    // ============================================
    // AI RECOMMENDATION APIs (Phase 4: FastAPI microservice)
    // ============================================

    async getRecommendations(userId) {
        try {
            const response = await fetch(`${API_BASE_URL}/recommendations/user/${userId}`, {
                method: 'GET',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json(); // { userId, count, recommendations: [...] }
        } catch (error) {
            console.error('❌ Error fetching recommendations:', error);
            return { userId, count: 0, recommendations: [] };
        }
    }

    // Invalidate the Redis cache so recommendations regenerate instantly
    async refreshRecommendations(userId) {
        try {
            await fetch(`${API_BASE_URL}/recommendations/${userId}/refresh`, {
                method: 'POST',
                credentials: 'include',
            });
            return true;
        } catch (error) {
            console.error('❌ Error refreshing recommendations:', error);
            return false;
        }
    }

    // ============================================
    // AUTOSCALER / CLOUD METRICS APIs (Phase 4)
    // ============================================

    async getAutoscalerMetrics() {
        try {
            const response = await fetch(`${API_BASE_URL}/autoscaler/metrics`, {
                method: 'GET',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        } catch (error) {
            console.error('❌ Error fetching autoscaler metrics:', error);
            return null;
        }
    }

    // Queue 10 simulated transcode jobs to demo live worker scale-out
    async simulateTrafficSpike() {
        try {
            const response = await fetch(`${API_BASE_URL}/autoscaler/simulate-spike`, {
                method: 'POST',
                credentials: 'include',
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        } catch (error) {
            console.error('❌ Error simulating traffic spike:', error);
            return null;
        }
    }

}

export default new ApiService();
