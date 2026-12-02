import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { 
  Rocket, Code, Heart, Zap, Target, Award, 
  BookOpen, Users, TrendingUp, Coffee, Brain,
  Sparkles, Globe, Shield, ChevronRight, Cpu, Server, Activity
} from 'lucide-react';
import ApiService from '../services/api';

const AboutPage = ({ setCurrentPage }) => {
  const { user } = useAuth();
  const [stats, setStats] = useState({
    totalCourses: 0,
    totalLessons: 0,
    totalHours: 0
  });

  useEffect(() => {
    setCurrentPage('about');
    fetchStats();
  }, [setCurrentPage]);

  const fetchStats = async () => {
    try {
      const courses = await ApiService.getAllCourses();
      setStats({
        totalCourses: courses.length,
        totalLessons: 25,
        totalHours: courses.length * 8
      });
    } catch (error) {
      console.error('Error fetching stats:', error);
    }
  };

  const journey = [
    {
      year: "Phase 1",
      title: "Core Architecture & API Gateway",
      description: "Migrated to a Node.js Express microservices gateway with PostgreSQL and Redis caching",
      icon: <Server className="text-neon-purple" />
    },
    {
      year: "Phase 2 & 3",
      title: "Object Storage & Adaptive Streaming",
      description: "Integrated MinIO S3 bucket, RabbitMQ queue, and FFmpeg HLS 360p/720p/1080p transcoder",
      icon: <Zap className="text-neon-cyan" />
    },
    {
      year: "Phase 4",
      title: "Elastic Autoscaler & AI Engine",
      description: "Deployed FastAPI Scikit-Learn recommendation microservice & dynamic queue-depth autoscaler",
      icon: <Brain className="text-neon-pink" />
    }
  ];

  const values = [
    {
      icon: <Cpu className="text-neon-cyan" />,
      title: "Elastic Autoscaling",
      description: "Dynamic worker pool scaling based on live RabbitMQ transcode queue depth."
    },
    {
      icon: <Zap className="text-neon-pink" />,
      title: "Adaptive Streaming",
      description: "Multi-bitrate HLS streaming (360p/720p/1080p) powered by MinIO S3 object storage."
    },
    {
      icon: <Brain className="text-neon-purple" />,
      title: "AI-Driven Learning",
      description: "Scikit-Learn recommendation microservice guiding students based on quiz mastery."
    },
    {
      icon: <Activity className="text-yellow-400" />,
      title: "Cloud Performance",
      description: "High-speed Redis caching layer delivering sub-50ms API response times."
    }
  ];

  const techStack = [
    { name: "React 18", color: "#61DAFB" },
    { name: "Node.js API", color: "#68A063" },
    { name: "PostgreSQL 16", color: "#336791" },
    { name: "Redis 7 Cache", color: "#DC382D" },
    { name: "Docker Compose", color: "#2496ED" },
    { name: "MinIO S3", color: "#00A8E8" },
    { name: "RabbitMQ Queue", color: "#FF6600" },
    { name: "FFmpeg Transcoder", color: "#0078D7" },
    { name: "Python FastAPI", color: "#059669" },
    { name: "Scikit-Learn AI", color: "#F59E0B" }
  ];

  return (
    <div className="min-h-screen pt-24 pb-12">
      {/* Hero Section */}
      <section className="relative min-h-[60vh] flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-neon-purple/10 rounded-full blur-3xl animate-pulse" />
          <div className="absolute bottom-1/3 right-1/3 w-96 h-96 bg-neon-cyan/10 rounded-full blur-3xl animate-pulse delay-1000" />
        </div>

        <div className="container mx-auto px-6 text-center z-10">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
          >
            <h1 className="text-5xl md:text-7xl font-orbitron font-bold mb-6 bg-gradient-to-r from-neon-purple via-neon-cyan to-neon-pink bg-clip-text text-transparent">
              About LearnForge
            </h1>
            <p className="text-xl md:text-2xl text-gray-300 max-w-3xl mx-auto leading-relaxed mb-8">
              A Cloud-Native E-Learning Platform engineered with <span className="text-neon-cyan font-bold">Adaptive HLS Streaming</span>, <span className="text-neon-pink font-bold">Elastic Compute Autoscaling</span>, and <span className="text-neon-purple font-bold">AI Course Recommendations</span>.
            </p>

            <div className="flex items-center justify-center gap-4 flex-wrap">
              {[
                { icon: <BookOpen size={20} />, label: `${stats.totalCourses}+ Courses` },
                { icon: <Code size={20} />, label: `${stats.totalLessons}+ Lessons` },
                { icon: <Users size={20} />, label: "Cloud Native" }
              ].map((stat, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: index * 0.2 }}
                  className="flex items-center gap-2 px-6 py-3 bg-white/10 backdrop-blur-lg rounded-full"
                >
                  <span className="text-neon-cyan">{stat.icon}</span>
                  <span className="text-white font-semibold">{stat.label}</span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* The Story / Architecture Section */}
      <section className="py-20 bg-dark-800/50">
        <div className="container mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto"
          >
            <h2 className="text-4xl font-orbitron font-bold mb-8 text-center bg-gradient-to-r from-neon-purple to-neon-cyan bg-clip-text text-transparent">
              The Architecture Behind LearnForge
            </h2>

            <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 md:p-12 border border-white/20">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-16 h-16 rounded-full bg-gradient-to-r from-neon-purple to-neon-cyan flex items-center justify-center">
                  <Brain size={32} className="text-white" />
                </div>
                <div>
                  <h3 className="text-2xl font-bold text-white">Cloud Computing Platform ☁️</h3>
                  <p className="text-neon-cyan">Distributed Microservices Architecture</p>
                </div>
              </div>

              <div className="space-y-6 text-gray-300 leading-relaxed text-lg">
                <p>
                  LearnForge was developed to solve real-world cloud engineering challenges: handling heavy video workloads asynchronously, serving video content with minimal latency, and scaling compute dynamically during traffic spikes.
                </p>

                <p className="text-white font-semibold">
                  Built from the ground up for resilience and scalability:
                </p>

                <ul className="list-disc list-inside space-y-2 text-gray-300">
                  <li><strong className="text-white">MinIO S3 Storage:</strong> Direct-to-bucket pre-signed URL uploads for raw video files.</li>
                  <li><strong className="text-white">RabbitMQ Job Queue:</strong> Asynchronous decoupling of heavy FFmpeg video transcoding jobs.</li>
                  <li><strong className="text-white">HLS Adaptive Streaming:</strong> Multi-bitrate video playlists (360p, 720p, 1080p) for seamless playback on any device.</li>
                  <li><strong className="text-white">Elastic Autoscaling Engine:</strong> Monitors transcode queue depth and dynamically adjusts worker capacity.</li>
                  <li><strong className="text-white">FastAPI ML Microservice:</strong> Uses Scikit-Learn cosine similarity guided by quiz mastery to suggest next steps.</li>
                </ul>

                <div className="pt-6 border-t border-white/20">
                  <p className="text-neon-purple font-semibold italic">
                    "Cloud architecture isn't just about hosting applications—it's about building responsive, elastic systems that adapt in real time."
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Development Phases */}
      <section className="py-20">
        <div className="container mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="text-center mb-16"
          >
            <h2 className="text-4xl font-orbitron font-bold mb-4 bg-gradient-to-r from-neon-cyan to-neon-pink bg-clip-text text-transparent">
              System Progression
            </h2>
            <p className="text-gray-300 text-lg">Evolution from monolithic backend to distributed cloud microservices</p>
          </motion.div>

          <div className="max-w-4xl mx-auto relative">
            <div className="absolute left-8 md:left-1/2 top-0 bottom-0 w-1 bg-gradient-to-b from-neon-purple via-neon-cyan to-neon-pink transform -translate-x-1/2 hidden md:block" />

            {journey.map((item, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, x: index % 2 === 0 ? -50 : 50 }}
                whileInView={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: index * 0.2 }}
                className={`flex items-center mb-12 ${
                  index % 2 === 0 ? 'md:flex-row' : 'md:flex-row-reverse'
                }`}
              >
                <div className={`w-full md:w-5/12 ${index % 2 === 0 ? 'md:text-right md:pr-12' : 'md:pl-12'}`}>
                  <div className="bg-white/10 backdrop-blur-lg rounded-xl p-6 hover:bg-white/15 transition-all">
                    <div className="text-3xl mb-2">{item.icon}</div>
                    <span className="text-neon-cyan font-bold text-lg">{item.year}</span>
                    <h3 className="text-xl font-bold text-white mb-2">{item.title}</h3>
                    <p className="text-gray-300">{item.description}</p>
                  </div>
                </div>

                <div className="hidden md:block absolute left-1/2 transform -translate-x-1/2 w-4 h-4 bg-white rounded-full border-4 border-dark-900 z-10" />
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Cloud Pillars / Values Section */}
      <section className="py-20 bg-dark-800/50">
        <div className="container mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="text-center mb-16"
          >
            <h2 className="text-4xl font-orbitron font-bold mb-4 bg-gradient-to-r from-neon-purple to-neon-cyan bg-clip-text text-transparent">
              Core Cloud Pillars
            </h2>
            <p className="text-gray-300 text-lg">Architectural highlights powering the platform</p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
            {values.map((value, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.1 }}
                whileHover={{ scale: 1.05, y: -5 }}
                className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 border border-white/20 hover:border-neon-purple/50 transition-all"
              >
                <div className="text-5xl mb-4">{value.icon}</div>
                <h3 className="text-2xl font-bold text-white mb-3">{value.title}</h3>
                <p className="text-gray-300 leading-relaxed">{value.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Tech Stack */}
      <section className="py-20">
        <div className="container mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="text-center mb-16"
          >
            <h2 className="text-4xl font-orbitron font-bold mb-4 bg-gradient-to-r from-neon-cyan to-neon-pink bg-clip-text text-transparent">
              Built With Cloud Technologies
            </h2>
            <p className="text-gray-300 text-lg">The tech stack orchestrating LearnForge</p>
          </motion.div>

          <div className="flex flex-wrap justify-center gap-6 max-w-4xl mx-auto">
            {techStack.map((tech, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, scale: 0.8 }}
                whileInView={{ opacity: 1, scale: 1 }}
                transition={{ delay: index * 0.1 }}
                whileHover={{ scale: 1.1, y: -5 }}
                className="px-8 py-4 bg-white/10 backdrop-blur-lg rounded-xl border border-white/20 hover:border-neon-purple/50 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div 
                    className="w-4 h-4 rounded-full"
                    style={{ backgroundColor: tech.color }}
                  />
                  <span className="text-white font-semibold text-lg">{tech.name}</span>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Mission Statement */}
      <section className="py-20 bg-dark-800/50">
        <div className="container mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto text-center"
          >
            <Target size={64} className="text-neon-purple mx-auto mb-8" />
            <h2 className="text-4xl font-orbitron font-bold mb-8 bg-gradient-to-r from-neon-purple to-neon-cyan bg-clip-text text-transparent">
              Project Mission
            </h2>
            <p className="text-2xl text-gray-300 leading-relaxed mb-8">
              To deliver an interactive learning platform powered by <span className="text-neon-cyan font-bold">cloud elasticity, adaptive video streaming</span>, and intelligent AI recommendations.
            </p>
            <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 border border-white/20">
              <p className="text-gray-300 leading-relaxed text-lg">
                LearnForge demonstrates how distributed systems can seamlessly handle high-bandwidth multimedia workloads while maintaining low latency, high availability, and dynamic scaling under load.
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20">
        <div className="container mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto"
          >
            <div className="bg-gradient-to-r from-neon-purple/20 to-neon-cyan/20 rounded-3xl p-12 text-center border border-white/20">
              <Coffee size={64} className="text-neon-cyan mx-auto mb-8" />
              <h2 className="text-4xl font-orbitron font-bold text-white mb-6">
                Explore the Platform
              </h2>
              <p className="text-xl text-gray-300 mb-8 max-w-2xl mx-auto">
                Discover courses, experience HLS adaptive video streaming, take quizzes, and monitor cloud metrics in real time.
              </p>
              
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Link to="/courses">
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className="px-12 py-4 bg-white text-dark-900 font-bold rounded-xl hover:bg-gray-100 transition-all text-lg flex items-center gap-2"
                  >
                    Browse Courses
                    <ChevronRight size={20} />
                  </motion.button>
                </Link>
                
                {user?.isAdmin && (
                  <Link to="/admin">
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      className="px-12 py-4 border-2 border-white text-white font-bold rounded-xl hover:bg-white/10 transition-all"
                    >
                      Cloud Metrics & Admin
                    </motion.button>
                  </Link>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
};

export default AboutPage;
