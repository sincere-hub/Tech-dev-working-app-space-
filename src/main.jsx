import "./mochi-blueprint.css";
import "./attendance-page-light.css";
import "./task-page-light.css";
import "./components/people-workspaces.css";
import "./components/people-growth.css";
import "./components/onboarding-journeys.css";
import "./components/engagement-alignment.css";
import "./components/internal-social-workspace.css";
import "./components/recognition-workspace.css";
import "./components/culture-engagement-workspace.css";
import "./components/culture-feedback-contrast.css";
import "./components/gesture-document-preview.css";
import "./components/mobile-knowledge-hub.css";
import "./components/pc-knowledge-hub.css";
import "./desktop-dashboard-v2.css";
import "./mobile-dashboard-v2.css";
import "./mobile-intro-smooth.css";
import "./intro-and-records-fix.css";
import "./mobile-global-layout.css";
import "./mobile-chat-repair.css";
import "./upright-layout-fix.css";
import "./mobile-layout-repair.css";
import "./intro-playback-performance.css";
import "./december-repair.css";
import "./components/developer-roadmap.css";
import OperationsPager from "./components/OperationsPager.jsx";
import {captureOperationsError} from "./lib/operationsErrors.js";
import "./enterprise-polish.css";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import MotionPerformance from "./components/MotionPerformance.jsx";
import { registerOfflineShell } from "./lib/offlineWorkspace.js";
import { startTechDevPwa } from "./lib/techdevPwa.js";
import { TechDevUpdateNotice } from "./components/TechDevInstall.jsx";
import "./styles.css";
import "./calm-workspace.css";
import "./workspace-appearance.css";
import "./dashboard-layout.css";
import "./components/motion-performance.css";
import "./components/desktop-dashboard.css";

class AppBoundary extends React.Component {

    /* TD_OPERATIONS_ERROR_TRACKING */

    componentDidCatch() {
        captureOperationsError("react_boundary");
    }

  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <main className="setup-screen app-crash-screen"><section className="setup-card app-crash-card"><img src="/techdev-mark.png" width="96" height="96" alt="TechDev"/><h1>Let’s reopen your workspace.</h1><p>TechDev could not open this screen. Reload and try again, or contact your administrator if the problem continues.</p><button className="primary-button" onClick={() => window.location.reload()}>Reload workspace</button></section></main>;
    return this.props.children;
  }
}
startTechDevPwa();
createRoot(document.getElementById("root")).render(<AppBoundary><MotionPerformance /><App /><OperationsPager /><TechDevUpdateNotice /></AppBoundary>);
registerOfflineShell();
import "./pc-forest-theme.css";

import "./search-chat-pc-fix.css";

import "./pc-chat-brand-repair.css";

import "./cycle-visibility.css";

import './dark-blue-theme.css';

import './lib/darkBlueTheme.js';

import './notice-chat-visibility.css';

import './blue-grey-accents.css';

import './components/chat-status-colours.css';

import "./deven-calls.css";

import "./deven-refinement.css";

import "./deven-final-polish.css";

import "./deven-intelligence-polish.css";

import "./socialite.css";
