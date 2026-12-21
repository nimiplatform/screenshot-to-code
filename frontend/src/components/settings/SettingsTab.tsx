import type { Dispatch, SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { isNimiConnectionRequiredResult, requireNimiRuntime } from '@nimiplatform/app-shell';
import { editorText as t } from '../../lib/editor-language';
import { useNimiShell } from '../../lib/nimi-shell-context';
import { AppTheme, EditorTheme, type Settings } from '../../types';
import { Switch } from '../ui/switch';
import ModelSettingsButton from '../ModelSettingsButton';

interface Props {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  appTheme: AppTheme;
  setAppTheme: Dispatch<SetStateAction<AppTheme>>;
}

export default function SettingsTab({ settings, setSettings, appTheme, setAppTheme }: Props) {
  const { scope } = useNimiShell();
  const connected = Boolean(scope);

  async function toggleRecordRuns(recordRuns: boolean) {
    if (recordRuns && (!scope || scope.signal.aborted)) {
      const gate = await requireNimiRuntime({
        feature: t('Record generation runs', '记录生成过程'),
        action: 'storage',
      });
      if (!gate.ok) {
        if (isNimiConnectionRequiredResult(gate) && gate.prompted) return;
        return;
      }
    }
    setSettings(s => ({ ...s, recordRuns }));
  }

  return (
    <section className="mx-auto w-full max-w-4xl flex-1 space-y-7 overflow-y-auto px-5 py-6">
      <h1 className="text-xl font-semibold">{t('Settings', '设置')}</h1>
      <section className="space-y-3">
        <h2 className="font-semibold">{t('Editor preferences', '编辑器偏好')}</h2>
        <label className="flex items-center gap-3">{t('App theme', '应用外观')}
          <select value={appTheme} onChange={e => setAppTheme(e.target.value as AppTheme)}>
            <option value={AppTheme.SYSTEM}>{t('System', '跟随系统')}</option>
            <option value={AppTheme.LIGHT}>{t('Light', '浅色')}</option>
            <option value={AppTheme.DARK}>{t('Dark', '深色')}</option>
          </select>
        </label>
        <label className="flex items-center gap-3">{t('Code editor theme', '代码配色')}
          <select value={settings.editorTheme} onChange={e => setSettings(s => ({ ...s, editorTheme: e.target.value as EditorTheme }))}>
            {Object.values(EditorTheme).map(v => <option key={v}>{v}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-3">{t('Generate images', '允许生成图片')}
          <Switch checked={settings.isImageGenerationEnabled} onCheckedChange={enabled => setSettings(s => ({ ...s, isImageGenerationEnabled: enabled }))} />
        </label>
        <div className="flex flex-wrap gap-4 pt-1">
          <ModelSettingsButton slotId="main">{t('Choose a code model', '选择代码生成模型')}</ModelSettingsButton>
          <ModelSettingsButton slotId="compare">{t('Choose a comparison model', '选择对比模型')}</ModelSettingsButton>
          <ModelSettingsButton slotId="image">{t('Choose an image model', '选择图片生成模型')}</ModelSettingsButton>
          <ModelSettingsButton slotId="locate">{t('Choose a model to locate assets', '选择素材定位模型')}</ModelSettingsButton>
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">{t('Generation history', '生成记录')}</h2>
        <label className="flex items-center gap-3">{t('Record future model and tool calls', '记录后续模型和工具调用')}
          <Switch checked={connected && settings.recordRuns} onCheckedChange={enabled => void toggleRecordRuns(enabled)} />
        </label>
        <p className="max-w-2xl text-sm">{t('Recording saves prompts, model responses, tool inputs and outputs, and generated HTML in your Nimi App storage. You can prune runs older than seven days.', '开启后，提示词、模型回复、工具输入与输出以及生成的 HTML 将保存在 Nimi 应用存储中。你可以清理超过七天的记录。')}</p>
        <Link className="underline" to="/evals/agent-runs">{t('View agent runs', '查看生成记录')}</Link>
      </section>
    </section>
  );
}
