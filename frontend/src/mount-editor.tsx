import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import { NimiThemeProvider, TooltipProvider } from '@nimiplatform/kit/ui';
import { NimiAppChrome } from '@nimiplatform/kit/ui/app-chrome';
import { NimiAppAccessGate, NimiAppSessionProvider, type NimiAppSession } from '@nimiplatform/kit/auth/app';
import iconUrl from '../../assets/app-icon.png';
import { editorLanguage, editorText } from './lib/editor-language';
import EditorRoutes from './EditorRoutes';
import './index.css';

declare const __EDITOR_VERSION__: string;

export function mountEditor(session: NimiAppSession, carrier: 'desktop' | 'web') {
  const root = createRoot(document.getElementById('root')!);
  const language = editorLanguage;
  const description = editorText('Turn a screenshot into a working page, then select a detail to revise.', '上传一张截图，将它变成能操作的页面，再点选想改的细节。');
  document.documentElement.lang = language;
  void session.start();
  root.render(
    <NimiThemeProvider accentPack="nimi-accent" defaultScheme={window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"}><TooltipProvider><NimiAppSessionProvider session={session}>
      <div className="flex h-full min-h-0 flex-col">
        {carrier === 'desktop' && <NimiAppChrome locale={language} metadata={{name:'Screenshot to Code',version:__EDITOR_VERSION__,license:'MIT'}}/>}
        <main className="relative flex min-h-0 flex-1 flex-col overflow-auto" style={{contain:'layout paint'}}>
          {carrier === 'web' ? (
            <NimiAppAccessGate title="Screenshot to Code" language={language} retainWebView
              webApp={{ iconUrl, description, introductionUrl: '/apps/screenshot-to-code' }}>
              {view => <EditorRoutes key={view.viewKey} scope={view.scope} carrier="web"/>}
            </NimiAppAccessGate>
          ) : (
            <NimiAppAccessGate title="Screenshot to Code" language={language}>
              {scope => <EditorRoutes key={scope.viewKey} scope={scope} carrier="desktop"/>}
            </NimiAppAccessGate>
          )}
        </main>
      </div>
      <Toaster/>
    </NimiAppSessionProvider></TooltipProvider></NimiThemeProvider>
  );
  return () => { session.dispose(); root.unmount(); };
}
