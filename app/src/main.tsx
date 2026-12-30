import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

const saved = localStorage.getItem("theme");
document.documentElement.dataset.theme = saved === "dark" || (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
