import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Navigate, useLocation } from "react-router-dom";

import { api, getToken, setToken, setUnauthorizedHandler } from "./api/client";
import type { User } from "./api/types";

interface AuthState {
  user: User | undefined;
  /** `true` enquanto confere o token salvo. */
  checking: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

/** Sessão do painel: JWT em localStorage (Q27), usuário vindo de `/api/auth/me`. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [token, setTokenState] = useState(getToken);

  const me = useQuery({
    queryKey: ["me", token],
    queryFn: () => api<{ user: User }>("/api/auth/me").then((r) => r.user),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });

  const logout = useCallback(() => {
    setToken(null);
    setTokenState(null);
    client.clear();
  }, [client]);

  // Token vencido ou revogado em qualquer chamada: volta para o login.
  useEffect(() => setUnauthorizedHandler(logout), [logout]);

  const authenticate = useCallback(
    async (path: string, email: string, password: string) => {
      const { token: newToken, user } = await api<{ token: string; user: User }>(path, {
        method: "POST",
        json: { email, password },
      });
      setToken(newToken);
      client.setQueryData(["me", newToken], user);
      setTokenState(newToken);
    },
    [client],
  );

  const value = useMemo<AuthState>(
    () => ({
      user: me.data,
      checking: !!token && me.isPending,
      login: (email, password) => authenticate("/api/auth/login", email, password),
      signup: (email, password) => authenticate("/api/auth/signup", email, password),
      logout,
    }),
    [me.data, me.isPending, token, authenticate, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth fora do AuthProvider");
  return context;
}

/** Rotas do painel: sem login, vai para /login e volta depois. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}
