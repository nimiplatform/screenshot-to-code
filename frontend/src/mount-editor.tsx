import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import { editorLanguage } from './lib/editor-language';
import { NimiShellProvider } from './lib/nimi-shell';
import { ConnectedEditorRoutes } from './EditorRoutes';
import './index.css';

export function mountEditor() {
  const root = createRoot(document.getElementById('root')!);
  document.documentElement.lang = editorLanguage;
  root.render(
    <NimiShellProvider>
      <div className="flex h-full min-h-0 flex-col">
        <main className="relative flex min-h-0 flex-1 flex-col overflow-auto" style={{ contain: 'layout paint' }}>
          <ConnectedEditorRoutes />
        </main>
      </div>
      <Toaster />
    </NimiShellProvider>,
  );
  return () => {
    root.unmount();
  };
}
