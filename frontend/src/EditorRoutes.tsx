import type { NimiAppScope } from '@nimiplatform/app-shell';
import { useLayoutEffect } from 'react';
import { useNimiShell } from './lib/nimi-shell-context';
import { useAppStore } from './store/app-store';
import { useProjectStore } from './store/project-store';
import { HashRouter, Route, Routes } from 'react-router-dom';
import App from './App';
import BestOfNEvalsPage from './components/evals/BestOfNEvalsPage';
import AllEvalsPage from './components/evals/AllEvalsPage';
import AgentRunsPage from './components/evals/AgentRunsPage';
import RunEvalsPage from './components/evals/RunEvalsPage';
import OpenAIInputComparePage from './components/evals/OpenAIInputComparePage';
import PromptReportsPage from './components/evals/PromptReportsPage';
import EvalSessionsPage from './components/evals/EvalSessionsPage';
import EvalComparePage from './components/evals/EvalComparePage';

export function ConnectedEditorRoutes() {
  const { scope, viewKey } = useNimiShell();
  return <EditorRoutes key={viewKey ?? 'disconnected'} scope={scope} />;
}

export default function EditorRoutes({ scope }: { scope: NimiAppScope | null }) {
  useLayoutEffect(() => () => {
    useProjectStore.setState(useProjectStore.getInitialState(), true);
    useAppStore.setState(useAppStore.getInitialState(), true);
  }, []);
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<App scope={scope} />} />
        <Route path="/evals" element={<AllEvalsPage />} />
        <Route path="/evals/best-of-n" element={<BestOfNEvalsPage scope={scope} />} />
        <Route path="/evals/run" element={<RunEvalsPage scope={scope} />} />
        <Route path="/evals/openai-input-compare" element={<OpenAIInputComparePage />} />
        <Route path="/evals/prompt-reports" element={<PromptReportsPage scope={scope} />} />
        <Route path="/evals/agent-runs" element={<AgentRunsPage scope={scope} />} />
        <Route path="/evals/sessions" element={<EvalSessionsPage scope={scope} />} />
        <Route path="/evals/compare" element={<EvalComparePage scope={scope} />} />
      </Routes>
    </HashRouter>
  );
}
