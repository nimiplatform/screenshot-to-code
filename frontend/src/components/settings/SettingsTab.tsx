import type { Dispatch, SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { useNimiAppSession } from '@nimiplatform/kit/auth/app';
import { AppModelConfigSurface } from '@nimiplatform/kit/features/model-config';
import { editorLanguage, editorText as t } from '../../lib/editor-language';
import { AppTheme, EditorTheme, type Settings } from '../../types';
import { Switch } from '../ui/switch';

interface Props {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  appTheme: AppTheme;
  setAppTheme: Dispatch<SetStateAction<AppTheme>>;
}

export default function SettingsTab({ settings, setSettings, appTheme, setAppTheme }: Props) {
  const { snapshot } = useNimiAppSession();
  const connected = snapshot.runtime.status === 'connected';
  return (
    <section className="mx-auto w-full max-w-4xl flex-1 space-y-7 overflow-y-auto px-5 py-6">
      <h1 className="text-xl font-semibold">{t('Settings', '设置')}</h1>
      <section className="space-y-2">
        <h2 className="font-semibold">{t('AI models', 'AI 模型')}</h2>
        {snapshot.runtime.status === 'connected'
          ? <AppModelConfigSurface scope={snapshot.runtime.scope} language={editorLanguage}
              appId="io.github.nimiplatform.screenshot-to-code"
              capabilityContracts={['text.generate', 'image.generate', 'vision.locate']} />
          : <p>{t('Connect to your PC to choose models.', '连接主电脑后即可选择模型。')}</p>}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">{t('Editor preferences', '编辑器偏好')}</h2>
        <label className="flex items-center gap-3">{t('App theme', '应用外观')}
          <select disabled={!connected} value={appTheme} onChange={e=>setAppTheme(e.target.value as AppTheme)}>
            <option value={AppTheme.SYSTEM}>{t('System', '跟随系统')}</option>
            <option value={AppTheme.LIGHT}>{t('Light', '浅色')}</option>
            <option value={AppTheme.DARK}>{t('Dark', '深色')}</option>
          </select>
        </label>
        <label className="flex items-center gap-3">{t('Code editor theme', '代码配色')}
          <select disabled={!connected} value={settings.editorTheme} onChange={e=>setSettings(s=>({...s, editorTheme:e.target.value as EditorTheme}))}>
            {Object.values(EditorTheme).map(v=><option key={v}>{v}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-3">{t('Generate images', '允许生成图片')}
          <Switch disabled={!connected} checked={settings.isImageGenerationEnabled} onCheckedChange={enabled=>setSettings(s=>({...s,isImageGenerationEnabled:enabled}))}/>
        </label>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">{t('Generation history', '生成记录')}</h2>
        <label className="flex items-center gap-3">{t('Record future model and tool calls', '记录后续模型和工具调用')}
          <Switch disabled={!connected} checked={settings.recordRuns} onCheckedChange={recordRuns=>setSettings(s=>({...s,recordRuns}))}/>
        </label>
        <p className="max-w-2xl text-sm">{t('Recording saves prompts, model responses, tool inputs and outputs, and generated HTML in your Nimi App storage. You can prune runs older than seven days.', '开启后，提示词、模型回复、工具输入与输出以及生成的 HTML 将保存在 Nimi 应用存储中。你可以清理超过七天的记录。')}</p>
        <Link className="underline" to="/evals/agent-runs">{t('View agent runs', '查看生成记录')}</Link>
      </section>
    </section>
  );
}
