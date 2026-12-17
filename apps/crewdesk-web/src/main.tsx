import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { Workspace } from "./workspace";

const root = document.getElementById("root");
if (!root) throw new Error("Crewdesk has no root element");
createRoot(root).render(
  <StrictMode>
    <Workspace />
  </StrictMode>,
);
