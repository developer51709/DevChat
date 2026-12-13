import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { branding } from "./lib/branding";

document.title = branding.appName;
document
  .querySelector('meta[name="description"]')
  ?.setAttribute("content", branding.description);

createRoot(document.getElementById("root")!).render(<App />);
