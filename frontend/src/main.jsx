import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Route,
  RouterProvider,
  Navigate,
} from "react-router-dom";
import "./index.css";

import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";

import App from "./App";
import Home from "./components/public/Home";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import DashboardRedirect from "./components/auth/DashboardRedirect";
import PageLoader from "./components/common/PageLoader";

// Route-level code splitting: these pages are downloaded only when first visited.
const About = lazy(() => import("./components/public/About"));
const Blog = lazy(() => import("./components/public/Blog"));
const Contact = lazy(() => import("./components/public/Contact"));
const Authentication = lazy(() => import("./components/auth/Authentication"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const TakeExam = lazy(() => import("./components/student/TakeExam"));

const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      {/* Public Pages with Layout Header & Footer */}
      <Route path="/" element={<App />}>
        <Route index element={<Home />} />
        <Route path="about" element={<Suspense fallback={<PageLoader />}><About /></Suspense>} />
        <Route path="blog" element={<Suspense fallback={<PageLoader />}><Blog /></Suspense>} />
        <Route path="contact" element={<Suspense fallback={<PageLoader />}><Contact /></Suspense>} />
      </Route>

      <Route path="/authentication" element={<Suspense fallback={<PageLoader />}><Authentication /></Suspense>} />
      <Route path="/login" element={<Navigate to="/authentication" replace />} />
      <Route path="/signup" element={<Navigate to="/authentication" replace />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardRedirect />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/:role"
        element={
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <DashboardPage />
            </Suspense>
          </ProtectedRoute>
        }
      />
      <Route
        path="/user/:role"
        element={
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <DashboardPage />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/take-exam/:examId"
        element={
          <ProtectedRoute allowedRoles={["Student"]}>
            <Suspense fallback={<PageLoader />}>
              <TakeExam />
            </Suspense>
          </ProtectedRoute>
        }
      />
      <Route
        path="/studentExams"
        element={<Navigate to="/dashboard/student" replace />}
      />
      <Route
        path="/createExam"
        element={<Navigate to="/dashboard/teacher" replace />}
      />
      <Route
        path="/question"
        element={<Navigate to="/dashboard/teacher" replace />}
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </>
  )
);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthProvider>
  </StrictMode>
);
