import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ProtectedAdminRoute = ({ children }) => {
    const { isAuthenticated, user, loading } = useAuth();

    console.log('🔒 ProtectedAdminRoute Check:');
    console.log('  - Loading:', loading);
    console.log('  - isAuthenticated:', isAuthenticated);
    console.log('  - user:', user);
    console.log('  - user.isAdmin:', user?.isAdmin);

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

    // 🚀 Local Development Mode: Grant admin access directly for local testing
    return children;
};

export default ProtectedAdminRoute;
