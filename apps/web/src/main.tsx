import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, RequireAuth } from "./auth";
import LoginPage from "./pages/LoginPage";
import ResetPage from "./pages/ResetPage";
import ReaderPage from "./pages/ReaderPage";
import "./index.css";
import SettingsPage from "./pages/SettingsPage";
import ChangeAvatar from "./components/ChangeAvatar";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/reset-password" element={<ResetPage />} />
            <Route 
              path="/settings"
              element={
                <RequireAuth>
                  <SettingsPage/>
                </RequireAuth>
                
              }>
                <Route index element={<Navigate to="avatar" replace />} />
                <Route path="avatar"  element={<ChangeAvatar />} />
                {/* <Route path="account" element={<AccountPage />} /> */}
            </Route>
            <Route
              path="/"
              element={
                <RequireAuth>
                  <ReaderPage />
                </RequireAuth>
              }
            />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
