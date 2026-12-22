// Runs inside the opaque, untrusted preview, never in the editor's document.
import { previewEditor } from './preview-frame';
import { describeElementContext } from '../select-and-edit/utils';
import { applySelectModeCursor, hideHoverOverlay, removeHoverOverlay, removeSelectModeCursor, removeSelectionOverlay, showHoverOverlay, showSelectionOverlay } from '../select-and-edit/overlays';

const editor = previewEditor();
let selecting = false;
let selected: HTMLElement | null = null;
let hovered: HTMLElement | null = null;
window.addEventListener('message', e => {
  if (e.source !== editor || e.data?.type !== 'selection-mode') return;
  selecting = e.data.enabled === true;
  if (!e.data.hasSelection) { selected = null; removeSelectionOverlay(document); }
  if (selecting) applySelectModeCursor(document);
  else { hovered = null; removeHoverOverlay(document); removeSelectModeCursor(document); }
});
for (const type of ['pointerdown', 'mousedown', 'mouseup', 'submit', 'click']) {
  window.addEventListener(type, event => {
    if (!selecting) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (type !== 'click' || !(event.target instanceof HTMLElement)) return;
    selected = event.target; hovered = null;
    hideHoverOverlay(document);
    editor.postMessage({type:'selected-element', tagName:selected.tagName, outerHTML:selected.outerHTML.slice(0,12000), context:describeElementContext(selected).slice(0,4096)}, '*');
    showSelectionOverlay(selected);
  }, true);
}
window.addEventListener('mouseover', event => {
  if (!selecting || !(event.target instanceof HTMLElement)) return;
  hovered = selected?.contains(event.target) ? null : event.target;
  if (hovered) showHoverOverlay(hovered); else hideHoverOverlay(document);
});
window.addEventListener('mouseout', event => { if (!event.relatedTarget) { hovered = null; hideHoverOverlay(document); } });
const reposition = () => { if (hovered?.isConnected) showHoverOverlay(hovered); if (selected?.isConnected) showSelectionOverlay(selected); };
window.addEventListener('scroll', reposition, true); window.addEventListener('resize', reposition);
window.addEventListener('keydown', event => { if (selecting && event.key === 'Escape') { event.preventDefault(); editor.postMessage({ type:'exit-selection' }, '*'); } });

editor.postMessage({ type: 'inspector-ready' }, '*');
