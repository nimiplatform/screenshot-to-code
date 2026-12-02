import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import { NimiThemeProvider, TooltipProvider } from '@nimiplatform/kit/ui';
import { NimiAppChrome } from '@nimiplatform/kit/ui/app-chrome';
import { NimiAppAccessGate, NimiAppSessionProvider, NimiConnectionDock, type NimiAppSession } from '@nimiplatform/kit/auth/app';
import EditorRoutes from './EditorRoutes';
import './index.css';
declare const __EDITOR_VERSION__: string;

export function mountEditor(session:NimiAppSession, carrier:'desktop'|'web') {
  const root = createRoot(document.getElementById('root')!);
  const language = navigator.language.startsWith('zh') ? 'zh' : 'en';
  root.render(<NimiThemeProvider accentPack="nimi-accent"><TooltipProvider><NimiAppSessionProvider session={session}>
    <div className="flex h-full min-h-0 flex-col">{carrier==='desktop' ? <NimiAppChrome locale={language} metadata={{name:'Screenshot to Code',version:__EDITOR_VERSION__,license:'MIT'}}/> : <NimiConnectionDock language={language}/>}
      <main className="relative min-h-0 flex-1 overflow-auto" style={{contain:'layout paint'}}>{carrier === 'web' ? <NimiAppAccessGate title="Screenshot to Code" language={language} webApp={{}} retainWebView>{view=><EditorRoutes key={view.viewKey} scope={view.scope} carrier="web"/>}</NimiAppAccessGate> : <NimiAppAccessGate title="Screenshot to Code" language={language}>{scope=><EditorRoutes key={scope.viewKey} scope={scope} carrier="desktop"/>}</NimiAppAccessGate>}</main>
    </div><Toaster/></NimiAppSessionProvider></TooltipProvider></NimiThemeProvider>);
  void session.start(); return () => {session.dispose(); root.unmount();};
}
