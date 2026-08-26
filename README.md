# 📚 LearnForge – Free Learning Platform  

LearnForge is an open-source **learning platform** that provides structured roadmaps for programming, including **Spring Boot, React, DSA, and Databases**.  
It curates **YouTube videos, blogs, and resources** into a clean and distraction-free experience.  

🚀 Our goal is to make high-quality education accessible, free, and well-organized.  


## 📌 Project Overview
**LearnForge** is a fully cloud-native e-learning platform built as part of a Cloud Computing subject project. It demonstrates real-world cloud concepts including:
- ☁️ **Cloud Object Storage** — Video uploads to MinIO (S3-compatible)
- 🎥 **Adaptive Bitrate Streaming (HLS)** — FFmpeg transcodes videos to 360p / 720p / 1080p
- 📨 **Message Queue Decoupling** — RabbitMQ for async background video processing
- ⚡ **Elastic Compute / Autoscaling** — Workers dynamically scale based on queue depth
- 🧠 **AI Recommendation Engine** — Python FastAPI + Scikit-Learn (Cosine Similarity)
- 🔴 **In-Memory Caching** — Redis for sessions and API response caching
---
## 🏗️ System Architecture
```
┌─────────────────────────────────────────────────────────────┐
│                    React Frontend (:3000)                    │
│         Student View · Admin Portal · AI Recommendations     │
└──────────────────────────┬──────────────────────────────────┘
                           │ REST API
┌──────────────────────────▼──────────────────────────────────┐
│              Node.js Express API Gateway (:5000)             │
│   Auth · Courses · Lessons · Quizzes · Videos · Metrics     │
└────┬─────────┬───────────┬───────────────┬──────────────────┘
     │         │           │               │
┌────▼──┐ ┌───▼───┐ ┌─────▼──────┐ ┌─────▼────────────────┐
│ Redis │ │  PG   │ │  RabbitMQ  │ │  Python FastAPI       │
│ Cache │ │  DB   │ │  Queue     │ │  Recommendation (:8000)│
└───────┘ └───────┘ └─────┬──────┘ └──────────────────────┘
                           │
                   ┌───────▼────────┐
                   │  FFmpeg Worker  │
                   │  (Autoscaler)  │
                   └───────┬────────┘
                           │ HLS Upload
                   ┌───────▼────────┐
                   │  MinIO / S3    │
                   │  (:9000/:9001) │
                   └────────────────┘
```
---
## 🛠️ Tech Stack
| Layer | Technology |
|-------|-----------|
| **Frontend** | React 18, Tailwind CSS, Framer Motion, HLS.js |
| **Backend API** | Node.js, Express.js, JWT Auth, GitHub OAuth |
| **Database** | PostgreSQL 16 |
| **Cache / Sessions** | Redis 7 |
| **Object Storage** | MinIO (S3-compatible) |
| **Message Queue** | RabbitMQ 3 |
| **Video Processing** | FFmpeg (360p / 720p / 1080p HLS transcoding) |
| **AI / ML Service** | Python 3.11, FastAPI, Scikit-Learn, Pandas |
| **Containerization** | Docker, Docker Compose |
---
## 📁 Project Structure
```
LearnForge/
├── backend/                  # Node.js Express API server
│   ├── src/
│   │   ├── config/           # DB, Redis, S3, Queue connections
│   │   ├── controllers/      # Route logic (courses, lessons, videos, quizzes...)
│   │   ├── routes/           # API route definitions
│   │   ├── middleware/       # Auth (JWT), error handling
│   │   └── server.js         # App entry point
│   └── package.json
│
├── learning-platform/        # React frontend
│   ├── src/
│   │   ├── pages/            # CoursesPage, CourseDetailPage, AdminPageNew...
│   │   ├── components/       # VideoPlayer, LessonQuiz, Navbar...
│   │   ├── context/          # AuthContext, ProgressContext
│   │   └── services/api.js   # All backend API calls
│   └── package.json
│
├── worker/                   # FFmpeg video transcoding worker
│   ├── src/
│   │   ├── worker.js         # RabbitMQ consumer + transcode pipeline
│   │   ├── transcoder.js     # FFmpeg HLS ladder (360p/720p/1080p)
│   │   └── autoscaler.js     # Dynamic worker scaling engine
│   └── package.json
│
├── recommendation/           # Python AI microservice
│   └── app/
│       ├── main.py           # FastAPI routes (/health, /recommend)
│       └── recommender.py    # Scikit-Learn cosine similarity model
│
├── docker-compose.yml        # All 6 cloud services orchestrated
└── .gitignore
```
---
## 🚀 Getting Started
### Prerequisites
- [Node.js](https://nodejs.org/) v18+
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- Git

### 1. Start All Cloud Services (Docker)
```bash
docker compose up -d --build
```
This starts 6 containers automatically:
| Container | Service | Port |
|---|---|---|
| `learnforge-postgres` | PostgreSQL Database | 5432 |
| `learnforge-redis` | Redis Cache | 6379 |
| `learnforge-minio` | S3 Object Storage | 9000 / 9001 |
| `learnforge-rabbitmq` | Message Queue | 5672 / 15672 |
| `learnforge_worker` | FFmpeg Transcoder + Autoscaler | — |
| `learnforge_recommendation` | Python AI Service | 8000 |
### 2. Start the Backend
```bash
cd backend
npm install
npm run dev
```
Backend runs at: `http://localhost:5000`
### 3. Start the Frontend
```bash
cd learning-platform
npm install
npm start
```
Frontend runs at: `http://localhost:3000`
---
## 🌐 Access the Platform
| Portal | URL | Credentials |
|--------|-----|-------------|
| **Student App** | http://localhost:3000 | — |
| **Admin Panel** | http://localhost:3000/admin | — |
| **MinIO S3 Console** | http://localhost:9001 | `minioadmin` / `minioadmin` |
| **RabbitMQ Dashboard** | http://localhost:15672 | `guest` / `guest` |
| **AI Service Health** | http://localhost:8000/health | — |
| **Backend Health** | http://localhost:5000/api/health | — |
---
## ✨ Key Features
### 👨‍🎓 Student Experience
- 📚 Browse course catalog with search and category filters
- 🎬 Watch lectures with **Adaptive Quality Switcher** (Auto / 1080p / 720p / 360p)
- 🧠 Take **3-Question Interactive MCQ Quiz** at end of each lesson
- 🔥 Build **Daily Learning Streaks** (Duolingo-style)
- ✨ See **AI-Powered Course Recommendations** based on quiz performance
### 🛠️ Admin Experience
- ➕ Create, edit, and delete courses and lessons
- 📤 Upload raw `.mp4` video files directly to Cloud Storage
- 📊 **Live Cloud Metrics Dashboard** — RabbitMQ queue depth + active workers
- ⚡ **Simulate Traffic Spike** — Watch workers auto-scale from 1 to 6 live
---

## 📊 Cloud Computing Concepts Demonstrated
| Concept | Implementation |
|---------|---------------|
| **Cloud Object Storage** | MinIO S3 — video upload with pre-signed URLs |
| **Message Queue / Decoupling** | RabbitMQ — async video transcoding jobs |
| **Adaptive Bitrate Streaming** | HLS.js + FFmpeg — 360p/720p/1080p ladder |
| **Elastic Compute / Autoscaling** | Custom autoscaler monitors queue depth → spawns/kills workers |
| **In-Memory Caching** | Redis — course catalog cache (TTL 300s), session store |
| **Microservices Architecture** | Python FastAPI AI service runs independently |
| **Container Orchestration** | Docker Compose — 6 services with health checks |
