import type { Dispatch, SetStateAction } from 'react';
import { useNimiAppSession } from '@nimiplatform/kit/auth/app';
import { AppModelConfigSurface } from '@nimiplatform/kit/features/model-config';
import { AppTheme, EditorTheme, type Settings } from '../../types';
import { Switch } from '../ui/switch';
import { Link } from 'react-router-dom';

interface Props {settings: Settings; setSettings: Dispatch<SetStateAction<Settings>>; appTheme: AppTheme; setAppTheme: Dispatch<SetStateAction<AppTheme>>}
export default function SettingsTab({ settings, setSettings, appTheme, setAppTheme }: Props) {
  const { snapshot } = useNimiAppSession();
  return <section className="flex-1 overflow-y-auto p-5 space-y-5"><h1 className="text-lg font-semibold">Settings</h1>
    <h2>AI models</h2>{snapshot.runtime.status === 'connected' ? <AppModelConfigSurface scope={snapshot.runtime.scope} appId="io.github.nimiplatform.screenshot-to-code" capabilityContracts={['text.generate', 'image.generate', 'vision.locate']} /> : <p>Connect to your PC to choose models.</p>}
    <label className="block">App theme <select value={appTheme} onChange={e => setAppTheme(e.target.value as AppTheme)}>{Object.values(AppTheme).map(v => <option key={v}>{v}</option>)}</select></label>
    <label className="block">Code editor theme <select value={settings.editorTheme} onChange={e => setSettings(s => ({...s, editorTheme:e.target.value as EditorTheme}))}>{Object.values(EditorTheme).map(v => <option key={v}>{v}</option>)}</select></label>
    <label className="flex gap-2 items-center">Generate images <Switch checked={settings.isImageGenerationEnabled} onCheckedChange={enabled => setSettings(s => ({...s, isImageGenerationEnabled:enabled}))}/></label>
    <section className="space-y-1"><h2>Generation history</h2><label className="flex items-center gap-2">Record future model and tool calls <Switch checked={settings.recordRuns} onCheckedChange={recordRuns=>setSettings(s=>({...s,recordRuns}))}/></label><p>Off by default. Recording saves prompts, public model responses, tool inputs and outputs, and generated HTML in your Nimi App storage. You can prune runs older than seven days.</p><Link className="underline" to="/evals/agent-runs">View agent runs</Link></section>
  </section>;
}
