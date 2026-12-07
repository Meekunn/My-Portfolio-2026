import { createRoot } from "react-dom/client";
import "./styles/index.css";

const root = createRoot(document.getElementById("root")!);
if (/^\/journal(?:\/|$)/.test(window.location.pathname)) {
  void import("./journal/Journal").then(({ default: Journal }) => root.render(<Journal />));
} else if (window.location.pathname === "/") {
  void import("./app/App").then(({ default: App }) => root.render(<App />));
}
