import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import DemoLesson from "./pages/DemoLesson.jsx";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import rootReducer from "./redux/reducer/index.jsx";
import { configureStore } from "@reduxjs/toolkit";
import { Toaster } from "react-hot-toast";
import { GoogleOAuthProvider } from "@react-oauth/google";

const App = lazy(() => import("./App.jsx"));

const store = configureStore({
  reducer: rootReducer,
});

createRoot(document.getElementById("root")).render(
  <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
    <Provider store={store}>
      <BrowserRouter>
        <Routes>
          <Route path="/demo/lesson" element={<DemoLesson />} />
          <Route path="*" element={
            <Suspense fallback={<p role="status">Loading StudyNotion…</p>}>
              <App />
            </Suspense>
          } />
        </Routes>
        <Toaster />
      </BrowserRouter>
    </Provider>
  </GoogleOAuthProvider>
);
