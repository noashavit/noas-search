import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// After a redeploy, old chunk filenames 404. Reload once to pick up the new build.
window.addEventListener("vite:preloadError", () => {
  if (sessionStorage.getItem("chunk-reload")) return;
  sessionStorage.setItem("chunk-reload", "1");
  window.location.reload();
});
window.addEventListener("load", () => setTimeout(() => sessionStorage.removeItem("chunk-reload"), 10000));

createRoot(document.getElementById("root")!).render(<App />);
