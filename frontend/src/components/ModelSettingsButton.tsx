import { useNimiShell } from "../lib/nimi-shell-context";

interface Props {
  slotId: "main" | "compare" | "image" | "locate";
  children: React.ReactNode;
  className?: string;
}

export default function ModelSettingsButton({ slotId, children, className }: Props) {
  const { shell, scope } = useNimiShell();
  return (
    <button
      type="button"
      className={className ?? "text-sm underline"}
      disabled={!shell}
      onClick={() => shell?.openCenter(scope ? { section: "models", slotId } : { section: "account" })}
    >
      {children}
    </button>
  );
}
