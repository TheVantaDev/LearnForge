import React from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ProtectedAdminRoute = ({ children }) => {
    const { isAuthenticated, user, loading } = useAuth();
    const navigate = useNavigate();
    const isLocalDev = process.env.NODE_ENV !== 'production' && window.location.hostname === 'localhost';

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-dark-900">
                <div className="text-center">
                    <div className="w-16 h-16 border-4 border-neon-cyan border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-white text-xl">Loading...</p>
                </div>
            </div>
        );
    }

    if (!isAuthenticated && !isLocalDev) {
        return <Navigate to="/login" replace />;
    }

    if (user && user.isAdmin === false && !isLocalDev) {
        return <Navigate to="/" replace />;
    }

    if (!user && !isLocalDev) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-dark-900 px-6">
                <div className="text-center max-w-md">
                    <h2 className="text-2xl font-bold text-white mb-3">Admin access required</h2>
                    <p className="text-gray-300 mb-6">Please sign in with an admin account to access the admin panel.</p>
                    <button
                        onClick={() => navigate('/login')}
                        className="px-6 py-3 rounded-xl bg-gradient-to-r from-neon-purple to-neon-cyan text-white font-semibold"
                    >
                        Go to login
                    </button>
                </div>
            </div>
        );
    }

    return children;
};

export default ProtectedAdminRoute;
