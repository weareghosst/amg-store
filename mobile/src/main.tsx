import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "../../shared/store.css";
import "./styles.css";
import { listenForProducts } from "./product-alerts";

document.documentElement.dataset.theme=localStorage.getItem("amg:theme")||"light";
listenForProducts();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
