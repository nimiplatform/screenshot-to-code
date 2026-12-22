import { useEffect, useRef } from 'react';
import { getNimiShell } from '@nimiplatform/app-shell';
import useThrottle from '../../hooks/useThrottle';
import { useAppStore } from '../../store/app-store';
import { connectPreview } from './preview-frame';

declare const __PREVIEW_INSPECTOR__: string;
export const DESKTOP_VIEWPORT_WIDTH = 1366;
interface Props { code: string; device: 'mobile' | 'desktop'; onScaleChange?: (scale: number) => void; viewMode?: 'fit' | 'actual' }
export default function PreviewComponent({ code, device, onScaleChange, viewMode = 'fit' }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const source = useThrottle(code, 200);
  const sandboxUrl = getNimiShell()?.bootstrap.previewSandboxUrl;
  const preview = useRef<ReturnType<typeof connectPreview> | null>(null);
  const { inSelectAndEditMode, selectedElement, setSelectedElement } = useAppStore();

  useEffect(() => {
    const connection = connectPreview(frame.current!, sandboxUrl, __PREVIEW_INSPECTOR__, ({ data }) => {
      const state = useAppStore.getState();
      if (data?.type === 'inspector-ready') {
        connection.post({ type: 'selection-mode', enabled: state.inSelectAndEditMode, hasSelection: !!state.selectedElement });
        return;
      }
      if (!state.inSelectAndEditMode) return;
      if (data?.type === 'exit-selection') useAppStore.getState().disableInSelectAndEditMode();
      if (data?.type === 'selected-element' && typeof data.tagName === 'string' && /^[a-z][a-z\d-]{0,80}$/i.test(data.tagName) && typeof data.outerHTML === 'string' && data.outerHTML.length <= 12000 && typeof data.context === 'string' && data.context.length <= 4096) {
        setSelectedElement({tagName:data.tagName, outerHTML:data.outerHTML, context:data.context});
      }
    });
    preview.current = connection;
    return () => {
      connection.dispose();
      preview.current = null;
      setSelectedElement(null);
    };
  }, [sandboxUrl, setSelectedElement]);
  useEffect(() => {
    setSelectedElement(null);
    preview.current?.update(source);
  }, [source, sandboxUrl, setSelectedElement]);
  useEffect(() => {
    preview.current?.post({ type: 'selection-mode', enabled: inSelectAndEditMode, hasSelection: !!selectedElement });
  }, [inSelectAndEditMode, selectedElement]);
  useEffect(() => {
    const box = wrapper.current!, iframe = frame.current!;
    const resize = () => {
      const width = device === 'desktop' ? DESKTOP_VIEWPORT_WIDTH : 375;
      const scale = device === 'desktop' && viewMode === 'fit' ? Math.min(1, box.clientWidth / width) : 1;
      if (scale <= 0) return;
      onScaleChange?.(scale);
      Object.assign(iframe.style, {width:`${width}px`, height:`${box.clientHeight / scale}px`, transform:`scale(${scale})`, transformOrigin:'top left'});
    };
    const observer = new ResizeObserver(resize); observer.observe(box); resize(); return () => observer.disconnect();
  }, [device, viewMode, onScaleChange]);
  return <div className={`flex-1 min-h-0 relative ${device === 'mobile' ? 'flex justify-center overflow-hidden bg-gray-100 dark:bg-gray-900' : viewMode === 'fit' ? 'overflow-hidden' : 'overflow-auto'}`}>
    <div ref={wrapper} className={`w-full h-full ${device === 'mobile' ? 'flex justify-center' : ''}`}>
      <iframe id={`preview-${device}`} ref={frame} title="Preview" sandbox="allow-scripts allow-forms" className="border-0" />
    </div></div>;
}
