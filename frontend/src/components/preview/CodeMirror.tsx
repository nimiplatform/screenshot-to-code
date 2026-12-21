import { useRef, useEffect, useLayoutEffect } from "react";
import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, ViewUpdate } from "@codemirror/view";
import { espresso, cobalt } from "thememirror";
import {
  defaultKeymap,
  history,
  indentWithTab,
  redo,
  undo,
} from "@codemirror/commands";
import { bracketMatching } from "@codemirror/language";
import { html } from "@codemirror/lang-html";
import { EditorTheme } from "@/types";

const theme = new Compartment();
const editable = new Compartment();

interface Props {
  code: string;
  editorTheme: EditorTheme;
  onCodeChange: (code: string) => void;
  readOnly?: boolean;
}

function CodeMirror({ code, editorTheme, onCodeChange, readOnly = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChange = useRef(onCodeChange);
  useLayoutEffect(() => { onChange.current = onCodeChange; }, [onCodeChange]);
  useEffect(() => {
    if (!ref.current) return;
    const editor = new EditorView({
      parent: ref.current,
      state: EditorState.create({
        extensions: [
          history(),
          keymap.of([
            ...defaultKeymap,
            indentWithTab,
            { key: "Mod-z", run: undo, preventDefault: true },
            { key: "Mod-Shift-z", run: redo, preventDefault: true },
          ]),
          lineNumbers(),
          bracketMatching(),
          html(),
          theme.of([]),
          editable.of([]),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update: ViewUpdate) => {
            if (update.docChanged && !update.transactions.some(tr => tr.annotation(Transaction.remote))) {
              const updatedCode = update.state.doc.toString();
              onChange.current(updatedCode);
            }
          }),
        ],
      }),
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, []);

  useEffect(() => {
    view.current?.dispatch({ effects: theme.reconfigure(editorTheme === EditorTheme.ESPRESSO ? espresso : cobalt) });
  }, [editorTheme]);

  useEffect(() => {
    view.current?.dispatch({
      effects: editable.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  useEffect(() => {
    if (view.current && view.current.state.doc.toString() !== code) {
      view.current.dispatch({
        annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)],
        changes: { from: 0, to: view.current.state.doc.length, insert: code },
      });
    }
  }, [code]);

  return (
    <div
      className="overflow-x-scroll overflow-y-scroll mx-2 border-[4px] border-black rounded-[20px]"
      ref={ref}
    />
  );
}

export default CodeMirror;
