import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api';

interface AuthContextType {
  isAuthenticated: boolean;
  username: string | null;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [username, setUsername] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const checkAuth = async () => {
    const token = sessionStorage.getItem('admin_token');
    if (!token) {
      setIsAuthenticated(false);
      setUsername(null);
      setIsLoading(false);
      return;
    }

    try {
      const res = await api.verify();
      if (res.authenticated) {
        setIsAuthenticated(true);
        setUsername(res.username);
      } else {
        sessionStorage.removeItem('admin_token');
        setIsAuthenticated(false);
        setUsername(null);
      }
    } catch {
      sessionStorage.removeItem('admin_token');
      setIsAuthenticated(false);
      setUsername(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();

    const handleExpired = () => {
      setIsAuthenticated(false);
      setUsername(null);
    };

    window.addEventListener('auth_expired', handleExpired);
    return () => window.removeEventListener('auth_expired', handleExpired);
  }, []);

  const login = async (user: string, pass: string) => {
    const res = await api.login({ username: user, password: pass });
    sessionStorage.setItem('admin_token', res.token);
    setIsAuthenticated(true);
    setUsername(user);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    } finally {
      sessionStorage.removeItem('admin_token');
      setIsAuthenticated(false);
      setUsername(null);
    }
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, username, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
