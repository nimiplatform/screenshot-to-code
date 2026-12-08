import { mountEditor } from './mount-editor';

const dispose = mountEditor();
if (import.meta.hot) import.meta.hot.dispose(dispose);
